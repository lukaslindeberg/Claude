import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import type { CompGuide, CompGuidesBundle } from '@shared/types';
import { useApp } from '../../store/appStore';
import { HeroTierBadge, TribeEmblem } from '../../components/Bits';
import { MinionToken } from '../../components/MinionToken';
import { num } from '../../lib/format';
import { tribeLabel } from '../../lib/tribes';
import { useLobbyTribes } from '../../lib/synergy';
import { DragHandle, FloatingWidget } from '../Widget';

const OPEN_KEY = 'tl-comps-open';

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Comp guides for the overlay, loaded once per window. */
let cache: Promise<CompGuidesBundle | undefined> | undefined;
function useCompGuides(): CompGuidesBundle | undefined {
  const bridge = useApp((s) => s.bridge);
  const [bundle, setBundle] = useState<CompGuidesBundle | undefined>();
  useEffect(() => {
    if (!bridge?.getCompGuides) return;
    cache ??= bridge.getCompGuides().catch(() => undefined);
    let alive = true;
    void cache.then((b) => alive && setBundle(b));
    return () => {
      alive = false;
    };
  }, [bridge]);
  return bundle;
}

/**
 * In-game comp list: a small "Comps" plaque in the top-left corner that opens into the comps
 * possible in this lobby (best tier first). Click a comp for its objective, tip, when to
 * commit and add-ons. Draggable; the open/closed state is remembered.
 */
export function CompsWidget() {
  const game = useApp((s) => s.game);
  const bundle = useCompGuides();
  const lobby = useLobbyTribes();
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
  if (!visible || !comps.length) return null;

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
          {open ? (
            <div className="tl-ocomps__list">
              {comps.map((c) => (
                <CompRow key={c.id} comp={c} expanded={expanded === c.id} onToggle={() => setExpanded(expanded === c.id ? null : c.id)} />
              ))}
            </div>
          ) : null}
        </div>
      )}
    </FloatingWidget>
  );
}

function CompRow({ comp, expanded, onToggle }: { comp: CompGuide; expanded: boolean; onToggle: () => void }) {
  const db = useApp((s) => s.cardDb);
  const token = (cardId: string) => {
    const card = db.get(cardId);
    return { cardId, name: card?.name ?? cardId, attack: card?.attack ?? 0, health: card?.health ?? 0, tier: card?.tier, tribes: card?.tribes };
  };
  const core = comp.cards.filter((c) => c.role === 'core');
  const addons = comp.cards.filter((c) => c.role !== 'core');
  return (
    <div className={clsx('tl-ocomp', expanded && 'is-expanded')}>
      <button type="button" className="tl-ocomp__head" onClick={onToggle}>
        <HeroTierBadge tier={comp.tier as 'S' | 'A' | 'B' | 'C' | 'D' | undefined} size="sm" />
        {comp.tribe ? <TribeEmblem tribe={comp.tribe} size={15} title={tribeLabel(comp.tribe)} /> : null}
        <span className="tl-ocomp__name">{comp.name}</span>
        {comp.avgPlacement ? <span className="tl-ocomp__avg">{num(comp.avgPlacement, 2)}</span> : null}
        {comp.difficulty ? <span className="tl-muted tl-small">{comp.difficulty}</span> : null}
      </button>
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
