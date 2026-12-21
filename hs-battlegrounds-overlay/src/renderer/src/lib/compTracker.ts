/**
 * Renderer side of the comp tracker: the comp list for the overlay, the local player's
 * target comp (pinned, else detected from board + hand) and the tavern minions that belong
 * to it. The matching itself is in `@core/stats/compMatch` (pure, unit-tested).
 */
import { useEffect, useMemo, useState } from 'react';
import type { CompGuidesBundle } from '@shared/types';
import { compTarget, resolvePin, shopHighlights, type CompTarget, type ShopHighlight } from '@core/stats/compMatch';
import { useApp } from '../store/appStore';
import { useLobbyTribes } from './synergy';

/** Comp guides for the overlay, loaded once per window. */
let cache: Promise<CompGuidesBundle | undefined> | undefined;
const NO_PINS: Record<string, string> = {};

export function useCompGuides(): CompGuidesBundle | undefined {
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

/** The comp pinned for the current game (its own pin, else the standing pin when its tribe is in the lobby). */
export function usePinnedComp(bundle: CompGuidesBundle | undefined): { id?: string; standing: boolean } {
  const gameId = useApp((s) => s.game?.gameId);
  const pins = useApp((s) => s.settings.compPins ?? NO_PINS);
  const lobby = useLobbyTribes();
  return useMemo(() => resolvePin(pins, gameId, bundle?.comps ?? [], lobby.tribes), [pins, gameId, bundle, lobby.tribes]);
}

/** The local player's target comp: pinned (this game or standing), else detected from board + hand. */
export function useCompTarget(bundle: CompGuidesBundle | undefined): CompTarget {
  const board = useApp((s) => s.game?.localBoard);
  const hand = useApp((s) => s.game?.localHand);
  const active = useApp((s) => !!s.game?.active);
  const db = useApp((s) => s.cardDb);
  const lobby = useLobbyTribes();
  const pinnedId = usePinnedComp(bundle).id;
  // Re-match only when the cards change, not on every stat update.
  const key = [...(board ?? []), ...(hand ?? [])].map((m) => m.cardId).join(',');
  return useMemo(() => {
    if (!active || !bundle?.comps.length) return { detected: [] };
    const ids = key ? key.split(',') : [];
    return compTarget(ids, bundle.comps, { tribes: lobby.tribes, normalize: (id) => db.normalOf(id), pinnedId });
  }, [active, bundle, key, lobby.tribes, db, pinnedId]);
}

/** Tavern minions of the target comp (recruit phase only, no trinket offer covering the row). */
export function useShopHighlights(target: CompTarget): ShopHighlight[] {
  const shop = useApp((s) => s.game?.shop);
  const phase = useApp((s) => (s.game?.active && !s.game.trinketOptions?.length ? s.game.phase : 'idle'));
  const db = useApp((s) => s.cardDb);
  const comp = target.target?.comp;
  return useMemo(() => shopHighlights(shop ?? [], comp, { phase, normalize: (id) => db.normalOf(id) }), [shop, comp, phase, db]);
}
