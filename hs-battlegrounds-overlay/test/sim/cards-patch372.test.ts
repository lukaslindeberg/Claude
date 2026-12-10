/**
 * Patch 37.2.0 (card build 258741): the Resilient Bonus Keyword, "gains a Bonus Keyword" / "Divine Shield
 * prevents damage" / "excess minion" triggers, per-Deity awaken thresholds (N'Zoth), and the new or
 * newly pooled minions with an in-combat effect (normal and golden).
 */
import { describe, expect, it } from 'vitest';
import type { BattleSimInput, MinionSnapshot, SimSide, Tribe } from '@shared/types';
import { ensureCardsRegistered, getMinionHandler } from '../../src/core/sim/cards';
import { triggerBattlecry } from '../../src/core/sim/cards/battlecries';
import {
  buff,
  castSpell,
  dealDamage,
  giveDivineShield,
  giveReborn,
  giveTaunt,
  playBloodGem,
  summon,
} from '../../src/core/sim/engine/actions';
import { attackImmediately } from '../../src/core/sim/engine/attack';
import { createBattle } from '../../src/core/sim/engine/battle';
import { endAnchor } from '../../src/core/sim/engine/board';
import { resolveDeaths } from '../../src/core/sim/engine/deaths';
import { minionFromCard } from '../../src/core/sim/engine/minion';
import { Rng } from '../../src/core/sim/engine/rng';
import { startOfCombat } from '../../src/core/sim/engine/startOfCombat';
import type { Battle, Minion } from '../../src/core/sim/engine/types';
import { findUnsupportedCards } from '../../src/core/sim/simulate';
import { battle, db, minion, side, vanilla } from './helpers';

ensureCardsRegistered();

const CHEFS_CHOICE = 'BG28_518'; // targeted Tavern spell without stats
const BONEHEAD = 'BG28_300'; // Deathrattle: Summon two 1/1 Skeletons
const SKELETON = 'BG_ICC_026t';
const TENTACLE = 'BGFYM_002t';
const AUTOMATON = 'BG_TTN_401';

const newBattle = (input: BattleSimInput, seed = 1) => createBattle(input, db, new Rng(seed));
const dummy = () => side([vanilla(0, 1000)]);
const stats = (m: { attack: number; health: number }) => [m.attack, m.health];
const tribal = (attack: number, health: number, tribes: Tribe[], keywords: MinionSnapshot['keywords'] = {}) =>
  minion('TEST_VANILLA', { attack, health, tribes, keywords });
const ours = (minions: MinionSnapshot[], opts: Partial<SimSide> = {}, seed = 1) => newBattle(battle(side(minions, opts), dummy()), seed);
const board = (b: Battle) => b.sides[0].board;
const ids = (b: Battle) => board(b).map((m) => m.cardId);
const kill = (b: Battle, ...ms: Minion[]) => {
  for (const m of ms) m.health = 0;
  resolveDeaths(b);
};
const deityTags = (cardId: string, attack = 5, health = 5) => ({
  BACON_GLOBAL_OLD_GOD_DBID: db.get(cardId)!.dbfId,
  BACON_OLD_GOD_ATTACK: attack,
  BACON_OLD_GOD_HEALTH: health,
});
const aberration = (attack = 1, health = 1) => tribal(attack, health, ['ABERRATION']);
const token = (b: Battle, cardId: string) => summon(b, b.sides[0], minionFromCard(b, b.sides[0], cardId), endAnchor(b.sides[0]));

describe('Resilient: takes half damage (rounded down) when attacked', () => {
  it('Hardy Felhound takes half of the attacker damage, but full damage when it attacks', () => {
    expect(db.get('BG37_005')?.mechanics).toContain('RESILIENT');
    let b = newBattle(battle(side([minion('BG37_005')]), side([vanilla(7, 10)])));
    attackImmediately(b, b.sides[1].board[0], board(b)[0]);
    expect(stats(board(b)[0])).toEqual([1, 1]); // 1/4 - 3
    expect(stats(b.sides[1].board[0])).toEqual([7, 9]);
    b = newBattle(battle(side([minion('BG37_005')]), side([vanilla(3, 10)])));
    attackImmediately(b, board(b)[0], b.sides[1].board[0]);
    expect(stats(board(b)[0])).toEqual([1, 1]); // full 3 damage when it is the attacker
  });

  it('a keyword-only snapshot flag works for any minion', () => {
    const b = newBattle(battle(side([vanilla(1, 10, { resilient: true })]), side([vanilla(9, 10)])));
    attackImmediately(b, b.sides[1].board[0], board(b)[0]);
    expect(board(b)[0].health).toBe(6);
  });
});

describe('"gains a Bonus Keyword" triggers', () => {
  it('Driftaway Djinni gains +3/+4 per new keyword (golden: twice); an existing keyword does not count', () => {
    const b = ours([minion('BG37_887'), vanilla(1, 1)]);
    giveTaunt(b, board(b)[1]);
    giveTaunt(b, board(b)[1]);
    expect(stats(board(b)[0])).toEqual([9, 9]);
    const g = ours([minion('BG37_887', { golden: true }), vanilla(1, 1)]);
    giveReborn(g, board(g)[1]);
    expect(stats(board(g)[0])).toEqual([18, 18]); // 12/10 + 2 x 3/4
  });

  it('Desert Duelist gives your minions +6/+6; Voidtouched Geopriestess plays 2 Blood Gems on all', () => {
    const b = ours([minion('BG37_888'), vanilla(1, 1)]);
    giveDivineShield(b, board(b)[1]);
    expect(board(b).map(stats)).toEqual([
      [12, 12],
      [7, 7],
    ]);
    const q = ours([minion('BG37_034'), vanilla(1, 1)]);
    giveReborn(q, board(q)[1]);
    expect(board(q).map(stats)).toEqual([
      [7, 9],
      [3, 3],
    ]);
  });
});

describe('Divine Shield triggers', () => {
  it('Timewarped Hardlight gains the Attack a friendly Divine Shield prevented (golden: twice)', () => {
    const b = ours([minion('BG37_176'), vanilla(1, 1, { divineShield: true })]);
    dealDamage(b, null, board(b)[1], 5);
    expect(stats(board(b)[0])).toEqual([12, 7]);
    const g = ours([minion('BG37_176', { golden: true }), vanilla(1, 1, { divineShield: true })]);
    dealDamage(g, null, board(g)[1], 5);
    expect(board(g)[0].attack).toBe(24);
  });

  it('Timewarped Mecherel regains Divine Shield after another minion loses one', () => {
    const b = ours([minion('BG37_181'), vanilla(1, 1, { divineShield: true })]);
    dealDamage(b, null, board(b)[0], 1);
    expect(board(b)[0].divineShield).toBe(false);
    dealDamage(b, null, board(b)[1], 1);
    expect(board(b)[0].divineShield).toBe(true);
  });

  it('Hammer Hero gives +1/+1, Light Generator +1 spell Attack after a shield breaks', () => {
    const b = ours([minion('BG37_019'), minion('BG37_178'), vanilla(1, 1, { divineShield: true })]);
    dealDamage(b, null, board(b)[2], 1);
    expect(board(b).map(stats)).toEqual([
      [5, 5],
      [7, 7],
      [2, 2],
    ]);
    expect(b.sides[0].spellAttackBonus).toBe(1);
  });

  it('Defense Mechanism gives a different minion Divine Shield when attacked (golden: two)', () => {
    const b = newBattle(battle(side([minion('BG37_182'), vanilla(1, 1)]), side([vanilla(1, 100)])));
    attackImmediately(b, b.sides[1].board[0], board(b)[0]);
    expect(board(b).map((m) => m.divineShield)).toEqual([false, true]);
    const g = newBattle(battle(side([minion('BG37_182', { golden: true }), vanilla(1, 1), vanilla(1, 1)]), side([vanilla(1, 100)])));
    attackImmediately(g, g.sides[1].board[0], board(g)[0]);
    expect(board(g).map((m) => m.divineShield)).toEqual([false, true, true]);
  });

  it('Deflect-o-Bot gains +2 Attack and Divine Shield when you summon a Mech', () => {
    const b = ours([minion('BGS_071')]);
    dealDamage(b, null, board(b)[0], 1);
    token(b, 'BG_BOT_312t'); // Microbot
    expect([board(b)[0].attack, board(b)[0].divineShield]).toEqual([5, true]);
  });

  it('Timewarped Bubblebot: adjacent minions get Divine Shield, or 2 more hits on an existing one', () => {
    const b = ours([vanilla(1, 1, { divineShield: true }), minion('BG37_Giant_172'), vanilla(1, 1)]);
    startOfCombat(b);
    expect(board(b)[2].divineShield).toBe(true);
    for (let i = 0; i < 2; i++) dealDamage(b, null, board(b)[0], 1);
    expect(board(b)[0].divineShield).toBe(true);
    dealDamage(b, null, board(b)[0], 1);
    expect(board(b)[0].divineShield).toBe(false);
  });
});

describe('excess summons ("would summon an excess minion")', () => {
  // Bonehead dies on a full board: the first Skeleton fits, the second is excess.
  const full = (first: MinionSnapshot) => ours([first, minion(BONEHEAD), ...Array.from({ length: 5 }, () => vanilla(1, 1))]);

  it('Saronite Colossus gives the highest-Health minion +10/+10 (golden +20/+20)', () => {
    const b = full(minion('BG37_039'));
    kill(b, board(b)[1]);
    expect(board(b).length).toBe(7);
    expect(stats(board(b)[0])).toEqual([14, 16]);
    const g = full(minion('BG37_039', { golden: true }));
    kill(g, board(g)[1]);
    expect(stats(board(g)[0])).toEqual([28, 32]);
  });

  it('Catacomb Crasher gives your minions +2/+2; Thundering Abomination +2/+2 per Undead, +6/+6 if it does not fit', () => {
    const b = full(minion('BG30_129'));
    kill(b, board(b)[1]);
    expect(stats(board(b)[0])).toEqual([6, 12]);
    expect(stats(board(b)[1])).toEqual([3, 3]); // the Skeleton that fit
    const t = full(minion('BG30_124'));
    kill(t, board(t)[1]);
    expect(stats(board(t)[0])).toEqual([10, 14]); // 2/6 + 2/2 + 6/6
  });
});

describe('Deities (patch 37.2: "Deity (X)")', () => {
  it("N'Zoth awakens after 3 Aberrations, returns to sleep when it dies and reawakens after 3 more", () => {
    const b = ours(Array.from({ length: 6 }, () => aberration()), { playerTags: deityTags('BGFYM_009') });
    const d = b.sides[0].deity!;
    expect(d.threshold).toBe(3);
    kill(b, ...board(b).slice(0, 3));
    const nzoth = board(b).find((m) => m.isDeity)!;
    expect([nzoth.name, nzoth.taunt, ...stats(nzoth)]).toEqual(["N'Zoth", true, 5, 5]);
    buff(b, nzoth, 2, 2);
    kill(b, nzoth);
    expect([d.awakened, d.attack, d.health]).toEqual([false, 7, 7]);
    kill(b, board(b)[0], board(b)[1]);
    expect(board(b).some((m) => m.isDeity)).toBe(false);
    kill(b, board(b)[0]);
    expect(board(b).filter((m) => m.isDeity).map(stats)).toEqual([[7, 7]]);
  });

  it("Y'Shaarj (Deity (4)) summons its first 2 dead Aberrations (script data 2), not 4", () => {
    const b = ours([aberration(1, 1), aberration(2, 2), aberration(3, 3), aberration(4, 4), aberration(5, 5)], {
      playerTags: deityTags('BGFYM_011'),
    });
    expect(b.sides[0].deity!.threshold).toBe(4);
    kill(b, ...board(b).slice(0, 4));
    const y = board(b).find((m) => m.isDeity)!;
    kill(b, y);
    expect(board(b).map(stats)).toEqual([
      [5, 5],
      [1, 1],
      [2, 2],
    ]);
  });

  it('Erupting Eyestalk, Vindictive Preacher, Timewarped Soldier / Converter / Spawn feed the Deity', () => {
    const b = ours([minion('BG37_050'), minion('BG37_054'), vanilla(1, 1), vanilla(1, 1), vanilla(1, 1)], {
      playerTags: deityTags('BGFYM_000', 10, 10),
    });
    token(b, TENTACLE);
    expect(stats(board(b)[0])).toEqual([3, 7]);
    kill(b, board(b)[2], board(b)[3], board(b)[4]); // Avenge (3): +7/+7
    const d = b.sides[0].deity!;
    expect([d.attack, d.health]).toEqual([19, 18]); // 10/10 + 2/1 + 7/7
    const s = ours([minion('BG37_Giant_521'), minion('BG37_Giant_528'), minion('BG37_Giant_531')], {
      playerTags: deityTags('BGFYM_000', 0, 0),
    });
    buff(s, board(s)[0], 2, 3);
    kill(s, board(s)[1], board(s)[2]);
    expect([s.sides[0].deity!.attack, s.sides[0].deity!.health]).toEqual([2 + 4 + 7, 3 + 4 + 7]);
  });

  it("Timewarped Eye of Go'rath gains the Deity's stats at Start of Combat (golden: double)", () => {
    const b = ours([minion('BG37_Giant_534')], { playerTags: deityTags('BGFYM_000', 6, 4) });
    startOfCombat(b);
    expect(stats(board(b)[0])).toEqual([7, 5]);
    const g = ours([minion('BG37_Giant_534', { golden: true })], { playerTags: deityTags('BGFYM_000', 6, 4) });
    startOfCombat(g);
    expect(stats(board(g)[0])).toEqual([14, 10]);
  });
});

describe('new Aberrations', () => {
  it('Underrot Infestor summons two 1/1 Tentacles with its Attack (golden: four)', () => {
    const b = ours([minion('BG37_051')]);
    kill(b, board(b)[0]);
    expect(board(b).map(stats)).toEqual([
      [7, 1],
      [7, 1],
    ]);
    const g = ours([minion('BG37_051', { golden: true })]);
    kill(g, board(g)[0]);
    expect(board(g).map(stats)).toEqual(Array.from({ length: 4 }, () => [13, 1]));
  });

  it('Tainted Tormentor gives summoned Aberrations +3 Attack; Merciless Warden hits the highest-Health enemy', () => {
    const b = ours([minion('BG37_049')]);
    token(b, TENTACLE);
    expect(stats(board(b)[1])).toEqual([4, 1]);
    const w = newBattle(battle(side([minion('BG37_510', { golden: true }), ...Array.from({ length: 4 }, () => vanilla(1, 1))]), side([vanilla(0, 30), vanilla(0, 25)])));
    kill(w, ...board(w).slice(1));
    // Golden 10/22: twice 10 damage to the highest-Health enemy (30 -> 20, then 25 -> 15).
    expect(w.sides[1].board.map((m) => m.health)).toEqual([20, 15]);
  });
});

describe('new / returning Beasts', () => {
  it('Manasaber summons two 0/1 Taunt Cublings (golden: four)', () => {
    const b = ours([minion('BG26_800')]);
    kill(b, board(b)[0]);
    expect(board(b).map((m) => [m.name, m.attack, m.health, m.taunt])).toEqual([
      ['Cubling', 0, 1, true],
      ['Cubling', 0, 1, true],
    ]);
    const g = ours([minion('BG26_800', { golden: true })]);
    kill(g, board(g)[0]);
    expect(board(g).length).toBe(4);
  });

  it("Monstrous Macaw's Rally triggers the left-most other Deathrattle (golden: twice)", () => {
    const b = ours([minion('BGS_078'), minion(BONEHEAD)]);
    attackImmediately(b, board(b)[0], b.sides[1].board[0]);
    expect(ids(b).filter((id) => id === SKELETON)).toHaveLength(2);
    const g = ours([minion('BGS_078', { golden: true }), minion(BONEHEAD)]);
    attackImmediately(g, board(g)[0], g.sides[1].board[0]);
    expect(ids(g).filter((id) => id === SKELETON)).toHaveLength(4);
  });

  it("U'cha summons a Monkey with its script data stats; Elder Moonbeast and Ribbiting Magician", () => {
    const b = ours([minion('BG37_330', { tags: { TAG_SCRIPT_DATA_NUM_1: 7, TAG_SCRIPT_DATA_NUM_2: 5 } })]);
    kill(b, board(b)[0]);
    expect(board(b).map((m) => [m.name, m.attack, m.health])).toEqual([['Monkey', 7, 5]]);
    const m = ours([minion('BG37_328'), tribal(1, 1, ['BEAST']), vanilla(1, 1)]);
    castSpell(m, m.sides[0], CHEFS_CHOICE, board(m)[0]);
    expect(board(m).map(stats)).toEqual([
      [11, 11],
      [3, 3],
      [1, 1],
    ]);
    expect(m.sides[0].summonBuffs).toEqual([{ tribe: 'BEAST', attack: 2, health: 2 }]);
    const r = ours([minion('BG37_323'), ...Array.from({ length: 4 }, () => vanilla(1, 1))]);
    kill(r, ...board(r).slice(1));
    expect([r.sides[0].spellAttackBonus, r.sides[0].spellHealthBonus]).toEqual([1, 2]);
  });

  it("Timewarped Cage Gnawer casts Goldrinn's Blessing when another Beast attacks", () => {
    const b = ours([minion('BG37_Giant_303'), tribal(2, 2, ['BEAST'])]);
    attackImmediately(b, board(b)[1], b.sides[1].board[0]);
    expect(board(b).map(stats)).toEqual([
      [5, 13],
      [3, 3],
    ]);
    expect(b.sides[0].spellsCastThisCombat).toBe(1);
  });
});

describe('Demons, Dragons, Elementals, Mechs, Pirates', () => {
  it('Dream Inquisitor gives Demons +1/+1 per Tavern spell (golden: twice)', () => {
    const b = ours([minion('BG32_892'), tribal(1, 1, ['DEMON']), vanilla(1, 1)]);
    castSpell(b, b.sides[0], CHEFS_CHOICE);
    expect(board(b).map(stats)).toEqual([
      [6, 6],
      [2, 2],
      [1, 1],
    ]);
    const g = ours([minion('BG32_892', { golden: true }), tribal(1, 1, ['DEMON'])]);
    castSpell(g, g.sides[0], CHEFS_CHOICE);
    expect(stats(board(g)[1])).toEqual([3, 3]);
  });

  it('Nonchalant Napper gets a card when attacked (Peggy Sturdybone buffs another Pirate)', () => {
    const b = newBattle(battle(side([minion('BG37_006'), minion('BG25_032'), tribal(1, 1, ['PIRATE'])]), side([vanilla(1, 100)])));
    attackImmediately(b, b.sides[1].board[0], board(b)[0]);
    expect(stats(board(b)[2])).toEqual([3, 3]);
    expect(stats(board(b)[1])).toEqual([2, 2]); // Peggy: "another" Pirate
  });

  it('Fire-forged Evoker (Start of Combat) and Land Upheaver (Deathrattle, golden twice)', () => {
    const b = ours([minion('BG32_822'), tribal(1, 1, ['DRAGON']), vanilla(1, 1)]);
    startOfCombat(b);
    expect(board(b).map(stats)).toEqual([
      [10, 8],
      [3, 3],
      [1, 1],
    ]);
    const g = ours([minion('BG37_014', { golden: true }), tribal(1, 1, ['ELEMENTAL'])]);
    kill(g, board(g)[0]);
    expect(stats(board(g)[0])).toEqual([5, 5]);
  });

  it('Prototype Builder summons an Ancestral Automaton with its Bonus Keywords once there is space', () => {
    const b = ours([minion('BG37_018', { keywords: { taunt: true, resilient: true } })]);
    startOfCombat(b);
    const a = board(b)[1];
    expect([a.cardId, a.taunt, a.resilient, a.divineShield]).toEqual([AUTOMATON, true, true, false]);
    // Full board: it waits for space.
    const f = ours([minion('BG37_018'), ...Array.from({ length: 6 }, () => vanilla(1, 1))]);
    startOfCombat(f);
    expect(ids(f)).not.toContain(AUTOMATON);
    kill(f, board(f)[6]);
    expect(ids(f)).toContain(AUTOMATON);
  });

  it('Auto Assembler summons an Ancestral Automaton (golden: a Golden one); Assembler Portrait magnetizes it', () => {
    const b = ours([minion('BG32_172', { golden: true })]);
    kill(b, board(b)[0]);
    expect(board(b).map((m) => [m.name, m.golden])).toEqual([['Ancestral Automaton', true]]);
    const p = ours([tribal(1, 1, ['MECHANICAL']), vanilla(1, 1)], { trinkets: [{ cardId: 'BG36_MagicItem_841' }] });
    startOfCombat(p);
    expect(board(p).map(stats)).toEqual([
      [3, 3],
      [1, 1],
    ]);
    kill(p, board(p)[0]);
    expect(ids(p)).toEqual([AUTOMATON, 'TEST_VANILLA']);
    expect(findUnsupportedCards(battle(side([vanilla(1, 1)], { trinkets: [{ cardId: 'BG36_MagicItem_841' }] }), dummy()))).toEqual([]);
  });

  it('Surging Sanctifier casts Sanctify (+4 Attack to Divine Shield minions) after a spell on it', () => {
    const b = ours([minion('BG37_173'), vanilla(1, 1, { divineShield: true }), vanilla(1, 1)]);
    castSpell(b, b.sides[0], CHEFS_CHOICE, board(b)[0]);
    expect(board(b).map(stats)).toEqual([
      [4, 8],
      [5, 1],
      [1, 1],
    ]);
  });

  it('Wizened Captain gives Pirates +3/+2 per Tavern spell (golden: twice)', () => {
    const b = ours([minion('BG33_826', { golden: true }), tribal(1, 1, ['PIRATE'])]);
    castSpell(b, b.sides[0], CHEFS_CHOICE);
    expect(stats(board(b)[1])).toEqual([7, 5]);
  });
});

describe('Quilboar and Undead', () => {
  it("Prickly Piper and Three Lil' Quilboar deathrattles", () => {
    const b = ours([minion('BG26_160', { golden: true })]);
    kill(b, board(b)[0]);
    expect(b.sides[0].bloodGemAttack).toBe(3);
    const q = ours([minion('BG26_867'), tribal(1, 1, ['QUILBOAR']), vanilla(1, 1)]);
    kill(q, board(q)[0]);
    expect(board(q).map(stats)).toEqual([
      [4, 4],
      [1, 1],
    ]);
  });

  it('Bloodsnout Warlord plays 3 Blood Gems on all minions when a Rally minion attacks', () => {
    const b = ours([minion('BG33_884'), minion('BG33_886'), vanilla(1, 1)]); // Tusked Camper (Rally)
    attackImmediately(b, board(b)[2], b.sides[1].board[0]);
    expect(stats(board(b)[0])).toEqual([5, 5]);
    attackImmediately(b, board(b)[1], b.sides[1].board[0]);
    expect(stats(board(b)[0])).toEqual([8, 8]);
  });

  it('Crypt Crawler: once the last deaths of its mission happen, Undead have +10 Attack this game', () => {
    const b = ours([minion('BG37_042', { tags: { TAG_SCRIPT_DATA_NUM_3: 2 } }), vanilla(1, 1), vanilla(1, 1), tribal(1, 1, ['UNDEAD'])]);
    kill(b, board(b)[1]);
    expect(b.sides[0].undeadAttackBonus).toBe(0);
    kill(b, board(b)[1]);
    expect(b.sides[0].undeadAttackBonus).toBe(10);
    expect(board(b).map((m) => m.attack)).toEqual([15, 11]);
  });

  it('Ossifier summons a Skeleton per spell cast on it (golden: two), uses left from script data 2', () => {
    const b = ours([minion('BG37_110', { golden: true, tags: { TAG_SCRIPT_DATA_NUM_2: 1 } })]);
    castSpell(b, b.sides[0], CHEFS_CHOICE, board(b)[0]);
    castSpell(b, b.sides[0], CHEFS_CHOICE, board(b)[0]);
    expect(ids(b).filter((id) => id === SKELETON)).toHaveLength(2);
  });

  it('Shackled Shade: a dying Deathrattle minion gives Undead +2 Attack this game', () => {
    const b = ours([minion('BG37_876'), minion(BONEHEAD)]);
    kill(b, board(b)[1]);
    expect(b.sides[0].undeadAttackBonus).toBe(2);
    expect(board(b).map((m) => m.attack)).toEqual([6, 3, 3]); // Skeletons: 1 + 2
  });

  it('Recurring Nightmare and Timewarped Nightmare pass on a summoning Deathrattle', () => {
    const b = ours([minion('BG26_055'), tribal(1, 1, ['UNDEAD'])]);
    kill(b, board(b)[0]);
    expect(board(b)[0].extraDeathrattles).toHaveLength(1);
    kill(b, board(b)[0]);
    expect(ids(b)).toEqual(['BG26_055']);
    const t = ours([minion('BG37_Giant_822', { golden: true }), tribal(1, 1, ['UNDEAD'])]);
    kill(t, board(t)[0]);
    kill(t, board(t)[0]);
    expect(board(t).map((m) => [m.name, m.golden])).toEqual([['Timewarped Nightmare', true]]);
  });

  it('Unholy Ritual (enchantment on a snapshot) summons two 1/1 Skeletons', () => {
    const b = ours([minion('TEST_VANILLA', { tribes: ['UNDEAD'], enchantments: ['BG37_900e'] }), vanilla(1, 1)]);
    kill(b, board(b)[0]);
    expect(ids(b)).toEqual([SKELETON, SKELETON, 'TEST_VANILLA']);
  });
});

describe('reworked and Timewarped cards', () => {
  it("Sin'dorei Straight Shot removes all Bonus Keywords from the target", () => {
    const enemy = vanilla(0, 100, { taunt: true, divineShield: true, reborn: true, venomous: true, windfury: true, resilient: true });
    const b = newBattle(battle(side([minion('BG25_016')]), side([enemy])));
    attackImmediately(b, board(b)[0], b.sides[1].board[0]);
    const t = b.sides[1].board[0];
    expect([t.taunt, t.divineShield, t.reborn, t.venomous, t.windfury, t.resilient]).toEqual([false, false, false, false, false, false]);
    expect(t.health).toBe(97); // the shield was removed before the hit; Resilient too
  });

  it('Timewarped Contortionist, Sergeant, Sabercat, Phalanx and Amalgadon', () => {
    const c = ours([minion('BG37_Giant_806', { golden: true })]);
    attackImmediately(c, board(c)[0], c.sides[1].board[0]);
    expect([c.sides[0].spellAttackBonus, c.sides[0].spellHealthBonus]).toEqual([2, 2]);
    const s = ours([minion('BG37_Giant_823'), minion('BG37_Giant_820'), vanilla(1, 1)]);
    kill(s, board(s)[1]);
    expect(stats(board(s)[1])).toEqual([1, 4]);
    expect(s.sides[0].spellAttackBonus).toBe(1);
    const p = ours([minion('BG37_Giant_894'), tribal(1, 1, ['BEAST']), tribal(1, 1, ['MURLOC']), vanilla(1, 1)]);
    kill(p, board(p)[0]);
    expect(board(p).map(stats)).toEqual([
      [3, 3],
      [3, 3],
      [1, 1],
    ]);
    const a = ours([minion('BG37_Giant_900', { golden: true })]);
    kill(a, board(a)[0]);
    expect(board(a).map((m) => m.name)).toEqual(['Plant', 'Plant', 'Plant', 'Plant']);
  });

  it('Timewarped Replicator discards the 2 right-most cards to summon another', () => {
    const b = ours([minion('BG37_515')], { hand: [vanilla(1, 1), vanilla(2, 2), vanilla(3, 3)] });
    kill(b, board(b)[0]);
    expect(ids(b)).toEqual(['BG37_515']);
    expect(b.sides[0].hand.map((h) => h.attack)).toEqual([1]);
    kill(b, board(b)[0]); // one card left: nothing
    expect(board(b)).toHaveLength(0);
  });

  it('Timewarped Rylak triggers the Battlecries of adjacent minions; new combat Battlecries', () => {
    const b = ours([minion('BG_CFM_315'), minion('BG37_Giant_300'), minion('BG26_159')]);
    kill(b, board(b)[1]);
    expect(ids(b)).toEqual(['BG_CFM_315', 'BG_CFM_315t', 'BG26_159']);
    expect(b.sides[0].bloodGemHealth).toBe(2);
    // Ambitious Recruit (hand buff), Dauntless Adventurer (Blood Gems on a Quilboar), Gem Smuggler, Slinger.
    const r = ours([minion('BG37_864'), minion('BG37_035'), tribal(1, 1, ['QUILBOAR'])], { hand: [vanilla(1, 1)] });
    triggerBattlecry(r, board(r)[0]);
    triggerBattlecry(r, board(r)[1]);
    expect(stats(r.sides[0].hand[0])).toEqual([7, 7]);
    expect(stats(board(r)[2])).toEqual([3, 3]);
    const s = ours([minion('BG37_Giant_812'), vanilla(1, 1), minion('BG27_023')]);
    triggerBattlecry(s, board(s)[0]);
    expect(stats(board(s)[1])).toEqual([3, 3]);
    const m = ours([minion('BG37_Giant_801'), minion('BG27_023')]);
    triggerBattlecry(m, board(m)[0]);
    expect(board(m)[1].golden).toBe(true);
  });

  it('copied Deathrattles that are not in the input are reported (Cunning Chameleon, Timewarped Graverobber)', () => {
    const chameleon = minion('BG37_321', { enchantments: ['BG37_321e'] });
    expect(findUnsupportedCards(battle(side([chameleon]), side([vanilla(1, 1)])))).toEqual(['BG37_321']);
    expect(findUnsupportedCards(battle(side([minion('BG37_321')]), side([vanilla(1, 1)])))).toEqual([]);
    expect(getMinionHandler('BG37_321', db)?.noCombatEffect).toBe(true);
  });
});
