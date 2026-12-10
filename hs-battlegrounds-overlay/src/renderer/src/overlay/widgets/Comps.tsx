import { useMemo, useState } from 'react';
import clsx from 'clsx';
import type { CompGuide } from '@shared/types';
import type { CompMatch, ShopHighlight } from '@core/stats/compMatch';
import { useApp } from '../../store/appStore';
import { HeroTierBadge, TribeEmblem } from '../../components/Bits';
import { MinionToken } from '../../components/MinionToken';
import { PinIcon } from '../../components/Icons';
import { num } from '../../lib/format';
import { tribeLabel } from '../../lib/tribes';
import { useLobbyTribes } from '../../lib/synergy';
import { useCompGuides, useCompTarget, usePinnedComp, useShopHighlights } from '../../lib/compTracker';
import { DragHandle, FloatingWidget } from '../Widget';

const OPEN_KEY = 'tl-comps-open';

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** A comp card as a token (card data stats). */
function useToken() {
  const db = useApp((s) => s.cardDb);
  return (cardId: string) => {
    const card = db.get(cardId);
    return { cardId, name: card?.name ?? cardId, attack: card?.attack ?? 0, health: card?.health ?? 0, tier: card?.tier, tribes: card?.tribes };
  };
}

/**
 * In-game comp list: a small "Comps" plaque in the top-left corner that opens into the comps
 * possible in this lobby (best tier first). Click a comp for its objective, tip, when to
 * commit and add-ons. Draggable; the open/closed state is remembered.
 *
 * With the comp tracker on, the plaque also says which comp the board and hand are heading
 * to (or the comp pinned for this game) with the core minions still missing, and (with shop
 * highlights on) which of them Bob is offering.
 */
export function CompsWidget({ tracker = true, shopNames = true }: { tracker?: boolean; shopNames?: boolean }) {
  const game = useApp((s) => s.game);
  const bundle = useCompGuides();
  const lobby = useLobbyTribes();
  const target = useCompTarget(bundle);
  const inShop = useShopHighlights(target);
  const pins = useApp((s) => s.setCompPin);
  const pinnedId = target.pinned?.comp.id;
  const standing = usePinnedComp(bundle).standing;
  const [open, setOpenState] = useState(readOpen);
  const [expanded, setExpanded] = useState<string | null>(null);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    try {
      localStorage.setItem(OPEN_KEY, v ? '1' : '0');
    } catch {
      /* per-viewer convenience only */
    }
  };
  const comps = useMemo(() => {
    const all = bundle?.comps ?? [];
    return lobby.tribes.length ? all.filter((c) => !c.tribe || lobby.tribes.includes(c.tribe)) : all;
  }, [bundle, lobby.tribes]);

  const visible = !!game?.active && game.phase !== 'idle' && game.phase !== 'gameOver' && !game.trinketOptions?.length;
  if (!visible || !comps.length || !game) return null;
  const gameId = game.gameId;
  const setPin = (compId: string | null) => pins(gameId, compId);

  return (
    <FloatingWidget id="comps" defaultPosition={(vp) => ({ left: 10, top: Math.round(vp.height * 0.012) })} zIndex={21}>
      {(handle) => (
        <div className={clsx('tl-panel tl-ocomps', open && 'is-open')}>
          <div className="tl-ocomps__head">
            <DragHandle handle={handle} />
            <button type="button" className="tl-ocomps__toggle" onClick={() => setOpen(!open)}>
              <span className="tl-plate">Comps</span>
              <span className="tl-muted tl-small">
                {comps.length}
                {lobby.tribes.length ? ' for this lobby' : ''}
              </span>
              <span className="tl-ocomps__chev">{open ? '▾' : '▸'}</span>
            </button>
          </div>
          {tracker && target.target ? (
            <CompTracker pinned={target.pinned} standing={standing} detected={target.detected} inShop={shopNames ? inShop : []} onUnpin={() => setPin(null)} />
          ) : null}
          {open ? (
            <div className="tl-ocomps__list">
              {comps.map((c) => (
                <CompRow
                  key={c.id}
                  comp={c}
                  expanded={expanded === c.id}
                  onToggle={() => setExpanded(expanded === c.id ? null : c.id)}
                  pinned={pinnedId === c.id}
                  onPin={tracker ? () => setPin(pinnedId === c.id ? null : c.id) : undefined}
                />
              ))}
            </div>
          ) : null}
        </div>
      )}
    </FloatingWidget>
  );
}

/** "Heading to: <comp> · 3/5 core", the missing core minions, Bob's matching offers. */
function CompTracker({ pinned, standing, detected, inShop, onUnpin }: { pinned?: CompMatch; standing?: boolean; detected: CompMatch[]; inShop: ShopHighlight[]; onUnpin: () => void }) {
  const token = useToken();
  const main = pinned ?? detected[0];
  if (!main) return null;
  const second = pinned ? undefined : detected[1];
  const names = [...new Set([...inShop].sort((a, b) => (a.role === b.role ? a.slot - b.slot : a.role === 'core' ? -1 : 1)).map((h) => h.name))];
  return (
    <div className={clsx('tl-ctrack', pinned && 'is-pinned')}>
      <div className="tl-ctrack__line">
        {pinned ? <PinIcon size={12} className="tl-ctrack__pin" title={standing ? 'Your pinned comp (Comps page): used in every game where its tribe is in the lobby' : 'Pinned for this game'} /> : null}
        <span className="tl-ctrack__label">{pinned ? (standing ? 'Your comp:' : 'Pinned:') : 'Heading to:'}</span>
        <b className="tl-ctrack__name">{main.comp.name}</b>
        <span className="tl-ctrack__count">
          · {main.ownedCore.length}/{main.coreTotal} core
        </span>
        {main.missingCore.length ? (
          <span className="tl-ctrack__missing" title="Core minions still missing">
            {main.missingCore.map((id) => (
              <MinionToken key={id} minion={token(id)} size="xs" showTier={false} />
            ))}
          </span>
        ) : (
          <span className="tl-ctrack__done">complete</span>
        )}
        {pinned ? (
          <button type="button" className="tl-ctrack__unpin" onClick={onUnpin} title={standing ? 'Off for this game: back to the detected comp (unpin it on the Comps page to stop for good)' : 'Unpin: back to the detected comp'}>
            ×
          </button>
        ) : null}
      </div>
      {pinned && main.comp.whenToCommit ? (
        <p className="tl-ctrack__commit" title={`Commit when: ${main.comp.whenToCommit}`}>
          <b>Commit when:</b> {main.comp.whenToCommit}
        </p>
      ) : null}
      {names.length ? (
        <div className="tl-ctrack__shop" title={`In shop: ${names.join(', ')}`}>
          <span className="tl-ctrack__shopmark" />
          In shop: <b>{names.join(', ')}</b>
        </div>
      ) : null}
      {second ? (
        <div className="tl-ctrack__alt tl-small">
          or {second.comp.name} · {second.ownedCore.length}/{second.coreTotal} core
        </div>
      ) : null}
    </div>
  );
}

function CompRow({ comp, expanded, onToggle, pinned, onPin }: { comp: CompGuide; expanded: boolean; onToggle: () => void; pinned?: boolean; onPin?: () => void }) {
  const token = useToken();
  const core = comp.cards.filter((c) => c.role === 'core');
  const addons = comp.cards.filter((c) => c.role !== 'core');
  return (
    <div className={clsx('tl-ocomp', expanded && 'is-expanded', pinned && 'is-pinned')}>
      <div className="tl-ocomp__top">
        <button type="button" className="tl-ocomp__head" onClick={onToggle}>
          <HeroTierBadge tier={comp.tier as 'S' | 'A' | 'B' | 'C' | 'D' | undefined} size="sm" />
          {comp.tribe ? <TribeEmblem tribe={comp.tribe} size={15} title={tribeLabel(comp.tribe)} /> : null}
          <span className="tl-ocomp__name">{comp.name}</span>
          {comp.avgPlacement ? <span className="tl-ocomp__avg">{num(comp.avgPlacement, 2)}</span> : null}
          {comp.difficulty ? <span className="tl-muted tl-small">{comp.difficulty}</span> : null}
        </button>
        {onPin ? (
          <button type="button" className={clsx('tl-pinbtn', pinned && 'is-on')} onClick={onPin} title={pinned ? 'Unpin (back to the detected comp)' : 'Pin as my target for this game'}>
            <PinIcon size={12} />
          </button>
        ) : null}
      </div>
      <div className="tl-ocomp__units">
        {core.map((c) => (
          <MinionToken key={c.cardId} minion={token(c.cardId)} size="xs" />
        ))}
      </div>
      {expanded ? (
        <div className="tl-ocomp__more">
          {comp.objective ? <p className="tl-ocomp__objective">{comp.objective}</p> : null}
          {comp.tip ? <p>{comp.tip}</p> : null}
          {comp.whenToCommit ? (
            <p>
              <b>Commit when:</b> {comp.whenToCommit}
            </p>
          ) : null}
          {addons.length ? (
            <div className="tl-ocomp__addons">
              <span className="tl-muted tl-small">Add-ons</span>
              <div className="tl-ocomp__units">
                {addons.map((c) => (
                  <MinionToken key={c.cardId} minion={token(c.cardId)} size="xs" />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
