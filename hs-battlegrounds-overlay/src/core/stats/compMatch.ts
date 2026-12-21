/**
 * Comp tracker: which comp the local player's board and hand are heading towards, and which
 * tavern minions belong to it. Pure functions (no React, no Electron), shared by the overlay
 * and the tests.
 */
import type { CompGuide, ShopOffer, Tribe } from '@shared/types';
import { SHARED_SUPPORT } from './comps';

/** Golden -> normal card id (CardDb.normalOf); identity when not given. */
export type NormalizeId = (cardId: string) => string;

export interface CompMatch {
  comp: CompGuide;
  /** Higher is closer. */
  score: number;
  /** Core minions owned / still missing (normal card ids, in the comp's order). */
  ownedCore: string[];
  missingCore: string[];
  /** Add-on (and cycle) minions owned. */
  ownedAddons: string[];
  coreTotal: number;
}

export interface CompMatchOptions {
  /** The lobby's tribes; when known, comps of other tribes are skipped (tribe-less comps stay). */
  tribes?: readonly Tribe[];
  normalize?: NormalizeId;
}

/** Points per owned card. A shared support card (Brann, Rogers...) says little about the comp. */
const W_CORE = 3;
const W_CORE_SHARED = 1;
const W_ADDON = 1;
const W_ADDON_SHARED = 0.5;
/** Bonus for how much of the core is complete (0..1 of it). */
const W_COMPLETION = 2;
/** A second candidate is shown when it scores at least this share of the first. */
export const SECOND_CANDIDATE_RATIO = 0.8;

/** Pin key for the standing pin: the comp to aim for in every game where its tribe is in the lobby. */
export const STANDING_PIN = '*';

/**
 * The comp pinned for a game: the game's own pin (an empty string means "unpinned for this
 * game"), else the standing pin when that comp exists and its tribe is in the lobby (or the
 * lobby's tribes are not known yet, or the comp has no tribe).
 */
export function resolvePin(
  pins: Readonly<Record<string, string>>,
  gameId: string | undefined,
  comps: readonly CompGuide[],
  tribes: readonly Tribe[] | undefined,
): { id?: string; standing: boolean } {
  if (!gameId) return { standing: false };
  if (Object.prototype.hasOwnProperty.call(pins, gameId)) return { id: pins[gameId] || undefined, standing: false };
  const comp = comps.find((c) => c.id === pins[STANDING_PIN]);
  if (!comp) return { standing: false };
  if (comp.tribe && tribes?.length && !tribes.includes(comp.tribe)) return { standing: false };
  return { id: comp.id, standing: true };
}

const identity: NormalizeId = (id) => id;

/** Comps possible in a lobby: its tribes (when known) plus tribe-less comps. */
export function compsForLobby(comps: readonly CompGuide[], tribes: readonly Tribe[] | undefined): CompGuide[] {
  return tribes?.length ? comps.filter((c) => !c.tribe || tribes.includes(c.tribe)) : [...comps];
}

/** Distinct normal card ids of the given cards (golden copies count as the normal card). */
export function ownedIds(cardIds: readonly string[], normalize: NormalizeId = identity): Set<string> {
  const out = new Set<string>();
  for (const id of cardIds) if (id) out.add(normalize(id));
  return out;
}

/** How far the owned cards are into one comp (no eligibility check). */
export function compProgress(comp: CompGuide, owned: ReadonlySet<string>, normalize: NormalizeId = identity): CompMatch {
  const ownedCore: string[] = [];
  const missingCore: string[] = [];
  const ownedAddons: string[] = [];
  let score = 0;
  const seen = new Set<string>();
  for (const c of comp.cards) {
    const id = normalize(c.cardId);
    if (seen.has(id)) continue;
    seen.add(id);
    const shared = SHARED_SUPPORT.has(id);
    if (c.role === 'core') {
      if (owned.has(id)) {
        ownedCore.push(id);
        score += shared ? W_CORE_SHARED : W_CORE;
      } else missingCore.push(id);
    } else if (owned.has(id)) {
      ownedAddons.push(id);
      score += shared ? W_ADDON_SHARED : W_ADDON;
    }
  }
  const coreTotal = ownedCore.length + missingCore.length;
  if (coreTotal) score += (W_COMPLETION * ownedCore.length) / coreTotal;
  return { comp, score: Math.round(score * 100) / 100, ownedCore, missingCore, ownedAddons, coreTotal };
}

/**
 * Enough evidence to call it: two core minions, or a core minion and an add-on; and at least
 * one owned core minion specific to the comp (shared support cards alone match half the list).
 */
export function isEvidence(m: CompMatch): boolean {
  const specificCore = m.ownedCore.some((id) => !SHARED_SUPPORT.has(id));
  return specificCore && (m.ownedCore.length >= 2 || (m.ownedCore.length >= 1 && m.ownedAddons.length >= 1));
}

/**
 * Comps the cards are heading towards, best first (only those with enough evidence).
 * Ties: more core owned, then the comp list's own order (best tier first).
 */
export function matchComps(cardIds: readonly string[], comps: readonly CompGuide[], opts: CompMatchOptions = {}): CompMatch[] {
  const normalize = opts.normalize ?? identity;
  const owned = ownedIds(cardIds, normalize);
  if (!owned.size) return [];
  const list = compsForLobby(comps, opts.tribes);
  const out: { m: CompMatch; i: number }[] = [];
  list.forEach((comp, i) => {
    const m = compProgress(comp, owned, normalize);
    if (isEvidence(m)) out.push({ m, i });
  });
  out.sort((a, b) => b.m.score - a.m.score || b.m.ownedCore.length - a.m.ownedCore.length || a.i - b.i);
  return out.map((x) => x.m);
}

export interface CompTarget {
  /** The comp the user pinned for this game, with progress (shown whatever the evidence). */
  pinned?: CompMatch;
  /** Auto-detected candidates: the best match, plus a second one when it is close. */
  detected: CompMatch[];
  /** What the overlay steers towards: the pinned comp, else the best detected one. */
  target?: CompMatch;
}

/**
 * The comp target for the local player: a pinned comp overrides the detection (even one of
 * a tribe not in the lobby: the user chose it); otherwise the top 1-2 matches.
 */
export function compTarget(cardIds: readonly string[], comps: readonly CompGuide[], opts: CompMatchOptions & { pinnedId?: string } = {}): CompTarget {
  const normalize = opts.normalize ?? identity;
  const pinnedComp = opts.pinnedId ? comps.find((c) => c.id === opts.pinnedId) : undefined;
  if (pinnedComp) {
    const pinned = compProgress(pinnedComp, ownedIds(cardIds, normalize), normalize);
    return { pinned, detected: [], target: pinned };
  }
  const all = matchComps(cardIds, comps, opts);
  const detected = all.slice(0, 1);
  if (all[1] && all[1].score >= all[0].score * SECOND_CANDIDATE_RATIO) detected.push(all[1]);
  return { detected, target: detected[0] };
}

export interface ShopHighlight {
  entityId: number;
  cardId: string;
  name: string;
  role: 'core' | 'addon';
  /** 0-based slot in the tavern row (left to right) and the number of cards in it (minions + spells). */
  slot: number;
  count: number;
}

/**
 * Tavern minions that belong to the target comp: core (or add-on / cycle, shown lighter),
 * with their slot in the tavern row. `shop` is in the game's order (ZONE_POSITION). Minions fill
 * the row from the left and tavern spells follow on the right, so `count` includes the spells.
 * Nothing outside the recruit phase.
 */
export function shopHighlights(
  shop: readonly ShopOffer[],
  target: CompGuide | undefined,
  opts: { phase?: string; normalize?: NormalizeId } = {},
): ShopHighlight[] {
  if (!target || (opts.phase !== undefined && opts.phase !== 'recruit')) return [];
  const normalize = opts.normalize ?? identity;
  const roles = new Map<string, 'core' | 'addon'>();
  for (const c of target.cards) {
    const id = normalize(c.cardId);
    if (c.role === 'core') roles.set(id, 'core');
    else if (!roles.has(id)) roles.set(id, 'addon');
  }
  const minions = shop.filter((s) => s.type === 'MINION');
  // Tavern spells sit in the same row, right of the minions, and take a slot each.
  const count = minions.length + shop.filter((s) => s.type === 'SPELL').length;
  const out: ShopHighlight[] = [];
  minions.forEach((s, slot) => {
    const role = roles.get(normalize(s.cardId));
    if (role) out.push({ entityId: s.entityId, cardId: s.cardId, name: s.name, role, slot, count });
  });
  return out;
}
