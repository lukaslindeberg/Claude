import { describe, expect, it } from 'vitest';
import type { CompGuide, ShopOffer } from '@shared/types';
import { CardDb } from '../../src/core/cards/cardDb';
import { bundledCompGuides } from '../../src/core/stats/comps';
import { compProgress, compTarget, compsForLobby, matchComps, ownedIds, resolvePin, shopHighlights, SECOND_CANDIDATE_RATIO, STANDING_PIN } from '../../src/core/stats/compMatch';

const db = CardDb.bundled();
const normalize = (id: string) => db.normalOf(id);

const comp = (id: string, tribe: CompGuide['tribe'], core: string[], addon: string[] = []): CompGuide => ({
  id,
  name: id,
  tribe,
  cards: [...core.map((cardId) => ({ cardId, role: 'core' as const })), ...addon.map((cardId) => ({ cardId, role: 'addon' as const }))],
});

// Synthetic ids keep the scoring tests independent of the card data.
const SLUDGE = comp('sludge', 'ABERRATION', ['A1', 'A2', 'A3', 'A4', 'A5'], ['X1']);
const ROBOTS = comp('robots', 'MECHANICAL', ['M1', 'M2', 'M3'], ['X1', 'M9']);
const BRANN = 'BG_LOE_077';
const BALINDA = 'BG35_883';
const SHOPPERS = comp('shoppers', 'DEMON', [BRANN, BALINDA, 'D1'], ['D2']);
const COMPS = [ROBOTS, SLUDGE, SHOPPERS];

describe('comp matcher', () => {
  it('needs two core minions, or a core minion and an add-on', () => {
    expect(matchComps(['A1'], COMPS)).toEqual([]);
    expect(matchComps(['X1'], COMPS)).toEqual([]);
    expect(matchComps(['A1', 'A2'], COMPS).map((m) => m.comp.id)).toEqual(['sludge']);
    expect(matchComps(['A1', 'X1'], COMPS).map((m) => m.comp.id)).toEqual(['sludge']);
  });

  it('scores core minions above add-ons and lists owned / missing core', () => {
    // Two robots core vs one sludge core + the shared add-on.
    const [first, second] = matchComps(['M1', 'M2', 'A1', 'X1'], COMPS);
    expect(first.comp.id).toBe('robots');
    expect(first.ownedCore).toEqual(['M1', 'M2']);
    expect(first.missingCore).toEqual(['M3']);
    expect(first.ownedAddons).toEqual(['X1']);
    expect(first.coreTotal).toBe(3);
    expect(second.comp.id).toBe('sludge');
    expect(first.score).toBeGreaterThan(second.score);
  });

  it('counts duplicates once', () => {
    const m = matchComps(['A1', 'A1', 'A1', 'A2'], COMPS)[0];
    expect(m.ownedCore).toEqual(['A1', 'A2']);
  });

  it('shared support cards (Brann, Balinda...) are not enough on their own', () => {
    expect(matchComps([BRANN, BALINDA], COMPS)).toEqual([]);
    expect(matchComps([BRANN, BALINDA, 'D2'], COMPS)).toEqual([]);
    const m = matchComps([BRANN, 'D1'], COMPS)[0];
    expect(m.comp.id).toBe('shoppers');
    // A shared core minion scores less than a specific one.
    expect(compProgress(SHOPPERS, new Set([BRANN])).score).toBeLessThan(compProgress(SHOPPERS, new Set(['D1'])).score);
  });

  it('normalizes golden minions to their normal card', () => {
    const lobster = 'BG36_202'; // Tasty Lobster
    const golden = db.goldenOf(lobster)!;
    expect(golden).toBeTruthy();
    expect(normalize(golden)).toBe(lobster);
    const beasts = comp('lobster', 'BEAST', [lobster, 'BG36_204', 'BG36_208']);
    expect(matchComps([golden, 'BG36_204'], [beasts])).toEqual([]);
    const m = matchComps([golden, 'BG36_204'], [beasts], { normalize })[0];
    expect(m.ownedCore).toEqual([lobster, 'BG36_204']);
    expect(ownedIds([golden, lobster], normalize).size).toBe(1);
  });

  it("keeps to the lobby's tribes when they are known (tribe-less comps always)", () => {
    const neutral = comp('neutral', undefined, ['A1', 'A2']);
    expect(compsForLobby([SLUDGE, ROBOTS, neutral], ['MECHANICAL']).map((c) => c.id)).toEqual(['robots', 'neutral']);
    expect(compsForLobby([SLUDGE, ROBOTS, neutral], []).map((c) => c.id)).toEqual(['sludge', 'robots', 'neutral']);
    expect(matchComps(['A1', 'A2'], [SLUDGE, neutral], { tribes: ['MECHANICAL'] }).map((m) => m.comp.id)).toEqual(['neutral']);
    // Unknown tribes: every comp (the complete 2/2 neutral comp first).
    expect(matchComps(['A1', 'A2'], [SLUDGE, neutral]).map((m) => m.comp.id)).toEqual(['neutral', 'sludge']);
  });

  it('shows a second candidate only when it is close', () => {
    // sludge 3/5 vs robots 1 core + add-on: far apart.
    const far = compTarget(['A1', 'A2', 'A3', 'M1', 'M9'], COMPS);
    expect(far.detected.map((m) => m.comp.id)).toEqual(['sludge']);
    expect(far.target?.comp.id).toBe('sludge');
    // 2 core each: close.
    const close = compTarget(['A1', 'A2', 'M1', 'M2'], COMPS);
    expect(close.detected.map((m) => m.comp.id)).toEqual(['robots', 'sludge']);
    expect(close.detected[1].score).toBeGreaterThanOrEqual(close.detected[0].score * SECOND_CANDIDATE_RATIO);
    expect(compTarget([], COMPS)).toEqual({ detected: [], target: undefined });
  });

  it('a pinned comp overrides the detection, whatever the evidence or tribe', () => {
    const t = compTarget(['A1', 'A2', 'A3'], COMPS, { pinnedId: 'robots', tribes: ['ABERRATION'] });
    expect(t.target?.comp.id).toBe('robots');
    expect(t.pinned?.ownedCore).toEqual([]);
    expect(t.pinned?.missingCore).toEqual(['M1', 'M2', 'M3']);
    expect(t.detected).toEqual([]);
    // An unknown pin (comp list changed) falls back to the detection.
    expect(compTarget(['A1', 'A2'], COMPS, { pinnedId: 'gone' }).target?.comp.id).toBe('sludge');
  });

  it('matches a real board against the bundled comps', () => {
    // Ominous Ooze + Shambling Shadowfiend (golden) + Underrot Infestor + filler: Ooze Aberrations.
    const board = ['BG37_514', db.goldenOf('BG37_052') ?? 'BG37_052', 'BG37_051', 'BG19_010', 'BGS_078'];
    const t = compTarget(board, bundledCompGuides().comps, { tribes: ['ABERRATION', 'BEAST', 'MECHANICAL', 'NAGA', 'UNDEAD'], normalize });
    expect(t.target?.comp.id).toBe('aberration_ooze');
    expect([...(t.target?.ownedCore ?? [])].sort()).toEqual(['BG37_051', 'BG37_052', 'BG37_514']);
  });

  it('shared support cards alone do not pick an end-of-turn comp', () => {
    // Drakkari + Efficient Engineer are core in four comps: no comp-specific minion yet.
    expect(compTarget(['BG26_ICC_901', 'BG31_301'], bundledCompGuides().comps, { normalize }).target).toBeUndefined();
  });
});

const offer = (entityId: number, cardId: string, type: ShopOffer['type'] = 'MINION'): ShopOffer => ({ entityId, cardId, name: cardId, tribes: [], attack: 1, health: 1, golden: false, type });

describe('shop highlights', () => {
  const shop = [offer(1, 'M1'), offer(2, 'Z9'), offer(3, 'SPELL', 'SPELL'), offer(4, 'M9'), offer(5, 'M3')];

  it('marks core and add-on minions with their slot; the tavern spell takes the last slot of the row', () => {
    // real shop: 6 minions + 1 spell were laid out as 6 slots, so every ring sat half a slot right
    expect(shopHighlights(shop, ROBOTS, { phase: 'recruit' })).toEqual([
      { entityId: 1, cardId: 'M1', name: 'M1', role: 'core', slot: 0, count: 5 },
      { entityId: 4, cardId: 'M9', name: 'M9', role: 'addon', slot: 2, count: 5 },
      { entityId: 5, cardId: 'M3', name: 'M3', role: 'core', slot: 3, count: 5 },
    ]);
  });

  it('nothing without a target or outside the recruit phase', () => {
    expect(shopHighlights(shop, undefined, { phase: 'recruit' })).toEqual([]);
    for (const phase of ['heroSelection', 'combat', 'gameOver', 'idle']) expect(shopHighlights(shop, ROBOTS, { phase })).toEqual([]);
  });

  it('a golden offer counts as its normal card; a card both core and add-on is core', () => {
    const lobster = 'BG36_202';
    const golden = db.goldenOf(lobster)!;
    const beasts: CompGuide = { id: 'b', name: 'b', cards: [{ cardId: lobster, role: 'addon' }, { cardId: lobster, role: 'core' }] };
    expect(shopHighlights([offer(7, golden)], beasts, { phase: 'recruit', normalize })).toEqual([{ entityId: 7, cardId: golden, name: golden, role: 'core', slot: 0, count: 1 }]);
  });

  it('follows the pinned comp', () => {
    const t = compTarget(['A1', 'A2'], COMPS, { pinnedId: 'robots' });
    expect(shopHighlights(shop, t.target?.comp, { phase: 'recruit' }).map((h) => h.cardId)).toEqual(['M1', 'M9', 'M3']);
    const auto = compTarget(['A1', 'A2'], COMPS);
    expect(shopHighlights(shop, auto.target?.comp, { phase: 'recruit' })).toEqual([]);
  });
});

describe('pins', () => {
  const comps = [ROBOTS, SLUDGE, comp('anything', undefined, ['N1', 'N2'])];

  it("a game's own pin wins; an empty one means unpinned for that game", () => {
    expect(resolvePin({ g1: 'sludge', [STANDING_PIN]: 'robots' }, 'g1', comps, ['MECHANICAL'])).toEqual({ id: 'sludge', standing: false });
    expect(resolvePin({ g1: '', [STANDING_PIN]: 'robots' }, 'g1', comps, ['MECHANICAL'])).toEqual({ id: undefined, standing: false });
  });

  it('the standing pin applies when its tribe is in the lobby (or the lobby is not known yet)', () => {
    const pins = { [STANDING_PIN]: 'robots' };
    expect(resolvePin(pins, 'g2', comps, ['MECHANICAL', 'BEAST'])).toEqual({ id: 'robots', standing: true });
    expect(resolvePin(pins, 'g2', comps, [])).toEqual({ id: 'robots', standing: true });
    expect(resolvePin(pins, 'g2', comps, ['BEAST', 'UNDEAD'])).toEqual({ standing: false });
    expect(resolvePin({ [STANDING_PIN]: 'anything' }, 'g2', comps, ['BEAST'])).toEqual({ id: 'anything', standing: true });
  });

  it('nothing without a game, or when the pinned comp left the list', () => {
    expect(resolvePin({ [STANDING_PIN]: 'robots' }, undefined, comps, [])).toEqual({ standing: false });
    expect(resolvePin({ [STANDING_PIN]: 'gone' }, 'g3', comps, [])).toEqual({ standing: false });
  });
});
