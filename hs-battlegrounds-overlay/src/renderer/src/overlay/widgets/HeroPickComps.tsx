import { useMemo } from 'react';
import { compsForLobby } from '@core/stats/compMatch';
import { useApp } from '../../store/appStore';
import { useViewport } from '../../hooks/useViewport';
import { HeroTierBadge, TribeEmblem } from '../../components/Bits';
import { MinionToken } from '../../components/MinionToken';
import { num } from '../../lib/format';
import { tribeLabel } from '../../lib/tribes';
import { useLobbyTribes } from '../../lib/synergy';
import { useCompGuides } from '../../lib/compTracker';
import { DragHandle, FloatingWidget } from '../Widget';
import { effectiveScale, heroPickCompsPlacement } from '../layout';

/** Comps shown at hero pick. */
const COUNT = 3;

/**
 * Hero pick: once the lobby's tribes are known (read from the screen, inferred, or ticked on
 * the tribe picker), the best comps for this lobby (tier, name, core minions) on a compact
 * plaque on the left, below the Comps plaque: clear of the heroes, their stat cards and the
 * game's Confirm button.
 */
export function HeroPickCompsWidget() {
  const game = useApp((s) => s.game);
  const db = useApp((s) => s.cardDb);
  const bundle = useCompGuides();
  const lobby = useLobbyTribes();
  const vp = useViewport();
  const s = useApp((st) => effectiveScale(st.settings.scale, vp));
  const top = useMemo(() => (lobby.tribes.length ? compsForLobby(bundle?.comps ?? [], lobby.tribes).slice(0, COUNT) : []), [bundle, lobby.tribes]);
  const visible = !!game?.active && game.phase === 'heroSelection' && !!game.heroOptions.length;
  if (!visible || !top.length || !game) return null;
  const place = heroPickCompsPlacement(game.heroOptions.length, vp, s);
  const token = (cardId: string) => {
    const card = db.get(cardId);
    return { cardId, name: card?.name ?? cardId, attack: card?.attack ?? 0, health: card?.health ?? 0, tier: card?.tier, tribes: card?.tribes };
  };
  return (
    <FloatingWidget id="heroPickComps" defaultPosition={() => ({ left: place.left, top: place.top })} zIndex={20} maxWidth={place.maxWidth}>
      {(handle) => (
        <div className="tl-panel tl-hpcomps">
          <div className="tl-hpcomps__head">
            <DragHandle handle={handle} />
            <span className="tl-plate">Top comps</span>
            <span className="tl-muted tl-small">for this lobby</span>
          </div>
          {top.map((c) => (
            <div key={c.id} className="tl-hpcomp">
              <div className="tl-hpcomp__title">
                <HeroTierBadge tier={c.tier as 'S' | 'A' | 'B' | 'C' | 'D' | undefined} size="sm" />
                {c.tribe ? <TribeEmblem tribe={c.tribe} size={14} title={tribeLabel(c.tribe)} /> : null}
                <span className="tl-hpcomp__name">{c.name}</span>
                {c.avgPlacement ? <span className="tl-hpcomp__avg">{num(c.avgPlacement, 2)}</span> : null}
              </div>
              <div className="tl-hpcomp__units">
                {c.cards
                  .filter((x) => x.role === 'core')
                  .slice(0, 6)
                  .map((x) => (
                    <MinionToken key={x.cardId} minion={token(x.cardId)} size="xs" />
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </FloatingWidget>
  );
}
