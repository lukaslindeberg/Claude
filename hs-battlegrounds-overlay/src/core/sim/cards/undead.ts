/** Undead handlers. */
import { registerEnchantment, registerMinion } from './registry';
import {
  aliveMinions,
  attackImmediately,
  buff,
  buffAll,
  hasDeathrattle,
  highestBy,
  copyMinion,
  counter,
  destroy,
  giveDivineShield,
  giveReborn,
  improveUndeadAttack,
  neighbours,
  randomFriendlies,
  randomFriendly,
  randomPoolMinion,
  rightMost,
  sd,
  setCounter,
  summon,
  summonForDeath,
  summonRightOf,
  tribeFilter,
} from './helpers';
import { avengeGetsCards, cardsAddedToHand, getsCards } from './aberration';
import type { DeathrattleFn, Minion } from '../engine/types';
import { REBORN_HEALTH_BONUS } from '../engine/minion';

const isUndead = tribeFilter('UNDEAD');
const SKELETON = 'BG_ICC_026t';
const ETERNAL_KNIGHT = 'BG25_008';
const ETERNAL_KNIGHT_G = 'BG25_008_G';

function isEternalKnight(m: Minion): boolean {
  return m.cardId === ETERNAL_KNIGHT || m.cardId === ETERNAL_KNIGHT_G;
}

/** Unholy Ritual (spell; Scaretaker, Patrolling Gargoyle): "Deathrattle: Summon two 1/1 Skeletons." */
const UNHOLY_RITUAL_DR: DeathrattleFn = (b, self, ctx) => {
  summonForDeath(b, self, ctx, SKELETON, 2);
};

/**
 * Recurring Nightmare (T7) / Timewarped Nightmare (T5): "Deathrattle: Give a different friendly Undead
 * 'Deathrattle: Summon a <this card>.'" (golden: a Golden one). "Different": not another copy of the card.
 */
export function nightmareDeathrattle(cardId: string, enchantmentId: (golden: boolean) => string): DeathrattleFn {
  const summonIt = (golden: boolean): DeathrattleFn => (b, self, ctx) => {
    summonForDeath(b, self, ctx, cardId, 1, { golden });
  };
  return (b, self, ctx) => {
    const t = randomFriendly(b, self.side, (m) => isUndead(m) && b.db.normalOf(m.cardId) !== cardId && m.cardId !== cardId, self);
    if (t) t.extraDeathrattles.push({ sourceCardId: enchantmentId(ctx.golden), golden: ctx.golden, fn: summonIt(ctx.golden) });
  };
}

export function registerUndead(): void {
  // Harmless Bonehead (T1): Deathrattle: Summon two 1/1 Skeletons (golden: four).
  registerMinion('BG28_300', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, SKELETON, 2 * ctx.mult);
    },
  });

  // Cadaver Caretaker (T3): Deathrattle: Summon three 1/1 Skeletons (golden: six).
  registerMinion('BG30_125', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, SKELETON, 3 * ctx.mult);
    },
  });

  // Rot Hide Gnoll (T1): Has +1 Attack for each friendly minion that died this combat.
  registerMinion('BG25_013', {
    onFriendlyDeath: (b, self, dead) => {
      if (dead !== self) buff(b, self, self.mult, 0);
    },
  });

  // Eternal Knight (T2): Has +4/+2 for each friendly Eternal Knight that died this game.
  registerMinion(ETERNAL_KNIGHT, {
    init: (b, self) => {
      if (self.snapshot) return; // snapshot stats already include the bonus
      const n = self.side.eternalKnightsDead;
      const health = sd(b, self, 2, 2 * self.mult) * n;
      self.attack += sd(b, self, 1, 4 * self.mult) * n;
      self.health += health;
      self.maxHealth = self.health;
      setCounter(self, REBORN_HEALTH_BONUS, health);
    },
    onSelfDeath: (_b, self) => {
      self.side.eternalKnightsDead++;
    },
    onFriendlyDeath: (b, self, dead) => {
      if (dead !== self && isEternalKnight(dead)) buff(b, self, sd(b, self, 1, 4 * self.mult), sd(b, self, 2, 2 * self.mult));
    },
  });

  // Scarlet Skull (T2): Reborn. Deathrattle: Give a friendly Undead +1/+2.
  registerMinion('BG25_022', {
    deathrattle: (b, self, ctx) => {
      const t = randomFriendly(b, self.side, isUndead, self);
      if (t) buff(b, t, ctx.mult, 2 * ctx.mult);
    },
  });

  // Handless Forsaken (T3): Deathrattle: Summon a 2/1 Hand with Reborn (golden: two).
  registerMinion('BG25_010', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, 'BG25_010t', ctx.mult);
    },
  });

  // Mummifier (T3): Deathrattle: Give a different friendly Undead Reborn (golden: 2).
  registerMinion('BG28_309', {
    deathrattle: (b, self, ctx) => {
      // "Different": not another Mummifier (normal or golden).
      const pool = (m: Minion) => isUndead(m) && !m.reborn && m.cardId !== 'BG28_309' && m.cardId !== 'BG28_309_G';
      for (const t of randomFriendlies(b, self.side, ctx.mult, pool, self)) giveReborn(b, t);
    },
  });

  // Plaguerunner (T4): Deathrattle: Your Undead have +2 Attack this game, wherever they are.
  registerMinion('BG34_690', {
    deathrattle: (b, self, ctx) => improveUndeadAttack(b, self.side, sd(b, self, 1, 2 * ctx.mult)),
  });

  // Barrier Banshee (T5): After a friendly minion is Reborn, gain Divine Shield and +8/+8.
  registerMinion('BG36_514', {
    onFriendlyReborn: (b, self) => {
      giveDivineShield(b, self);
      buff(b, self, sd(b, self, 1, 8 * self.mult), sd(b, self, 2, 8 * self.mult));
    },
  });

  // Eternal Summoner (T5): Reborn. Deathrattle: Summon 1 Eternal Knight (golden: a Golden one).
  registerMinion('BG25_009', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, ETERNAL_KNIGHT, 1, { golden: ctx.golden });
    },
  });

  // Eternal Tycoon (T5): Avenge (5): Summon an Eternal Knight. It attacks immediately.
  registerMinion('BG34_403', {
    avenge: 5,
    onAvenge: (b, self) => {
      const [k] = summonRightOf(b, self, ETERNAL_KNIGHT, 1, { golden: self.golden });
      if (k) attackImmediately(b, k);
    },
  });

  // Deathly Striker (T6): Avenge (4): Get a random Undead. Deathrattle: Summon it from your hand
  // for this combat only (golden: 2 each).
  registerMinion('BG31_835', {
    avenge: 4,
    onAvenge: (b, self) => setCounter(self, 'got', counter(self, 'got', 0) + cardsAddedToHand(b, self.side, self.mult)),
    deathrattle: (b, self, ctx) => {
      const n = counter(self, 'got', 0);
      for (let i = 0; i < n; i++) {
        const card = randomPoolMinion(b, 'undead', (c) => c.tribes.includes('UNDEAD'));
        if (!card || !summonForDeath(b, self, ctx, card.id, 1).length) break;
      }
      if (!ctx.artificial) setCounter(self, 'got', 0);
    },
  });

  // Forsaken Weaver (T6): After you cast a Tavern spell, your Undead have +3 Attack this game.
  registerMinion('BG34_692', {
    onSpellCast: (b, self) => improveUndeadAttack(b, self.side, sd(b, self, 1, 3 * self.mult)),
  });

  // Snazzy Phantom (T6): After a friendly minion is Reborn, give stats equal to its Attack to your
  // right-most Undead (golden: double).
  registerMinion('BG36_515', {
    onFriendlyReborn: (b, self, reborn) => {
      const t = rightMost(self.side, isUndead);
      const x = reborn.attack * self.mult;
      if (t && x > 0) buff(b, t, x, x);
    },
  });

  // Stitched Salvager (T7): Start of Combat: Destroy the minion to the left (golden: adjacent
  // minions). Deathrattle: Summon an exact copy of it.
  registerMinion('BG31_999', {
    startOfCombat: (b, self) => {
      const board = self.side.board;
      const i = board.indexOf(self);
      const adj = neighbours(self);
      const victims = self.golden ? adj : adj.filter((n) => board.indexOf(n) < i);
      for (const v of victims) {
        if (v.cardId === 'BG31_999' || v.cardId === 'BG31_999_G') continue;
        (self.stash ??= []).push(copyMinion(b, v));
        destroy(b, v, self);
      }
    },
    deathrattle: (b, self, ctx) => {
      for (const s of self.stash ?? []) {
        const m = copyMinion(b, s);
        if (!summon(b, self.side, m, ctx.anchor)) break;
      }
    },
  });

  // San'layn Scribe (Duos): Has +4/+4 for each of your team's Scribes that died this game.
  registerMinion('BGDUO31_208', {
    onFriendlyDeath: (b, self, dead) => {
      if (dead !== self && dead.cardId.startsWith('BGDUO31_208')) buff(b, self, 4 * self.mult, 4 * self.mult);
    },
  });

  // Crypt Crawler (T3): Mission: Once X friendly minions die, your Undead have +10 Attack this game
  // (golden +20). Script data: 1 = X, 2 = the Attack, 3 = deaths left (the mission is done at 0).
  registerMinion('BG37_042', {
    onFriendlyDeath: (b, self, dead) => {
      if (dead === self) return;
      const left = counter(self, 'left', sd(b, self, 3, sd(b, self, 1, 18)));
      if (left <= 0) return;
      setCounter(self, 'left', left - 1);
      if (left - 1 === 0) improveUndeadAttack(b, self.side, sd(b, self, 2, 10 * self.mult));
    },
  });

  // Ossifier (T4): Whenever you cast a spell on this, summon a 1/1 Skeleton (golden: two). (3 times per
  // turn: the uses left are script data 2.)
  registerMinion('BG37_110', {
    onSpellCast: (b, self, _spell, target) => {
      if (target !== self) return;
      const left = counter(self, 'left', sd(b, self, 2, 3));
      if (left <= 0) return;
      setCounter(self, 'left', left - 1);
      summonRightOf(b, self, SKELETON, self.mult);
    },
  });

  // Saronite Colossus (T4): Whenever you would summon an excess minion, give your highest-Health minion
  // +10/+10 (golden +20/+20).
  registerMinion('BG37_039', {
    onExcessSummon: (b, self) => {
      const t = highestBy(b, aliveMinions(self.side), (m) => m.health);
      if (t) buff(b, t, sd(b, self, 1, 10 * self.mult), sd(b, self, 2, 10 * self.mult));
    },
  });

  // Catacomb Crasher (T6): Whenever you would summon an excess minion, give your minions +2/+2
  // permanently (golden +4/+4).
  registerMinion('BG30_129', {
    onExcessSummon: (b, self) => buffAll(b, self.side, sd(b, self, 1, 2 * self.mult), sd(b, self, 2, 2 * self.mult)),
  });

  // Thundering Abomination (T5): Whenever you summon an Undead, gain +2/+2 permanently (golden +4/+4;
  // +X/+X - script data 3/4 - if it doesn't fit).
  registerMinion('BG30_124', {
    onFriendlySummon: (b, self, summoned) => {
      if (isUndead(summoned)) buff(b, self, sd(b, self, 1, 2 * self.mult), sd(b, self, 2, 2 * self.mult));
    },
    onExcessSummon: (b, self, excess) => {
      if (isUndead(excess)) buff(b, self, sd(b, self, 3, 6 * self.mult), sd(b, self, 4, 6 * self.mult));
    },
  });

  // Shackled Shade (T5): Whenever a friendly Deathrattle minion dies, your Undead have +2 Attack this
  // game (golden +4).
  registerMinion('BG37_876', {
    onFriendlyDeath: (b, self, dead) => {
      if (dead !== self && hasDeathrattle(dead)) improveUndeadAttack(b, self.side, sd(b, self, 1, 2 * self.mult));
    },
  });

  // Recurring Nightmare (T7, not in the pool): see `nightmareDeathrattle`.
  registerMinion('BG26_055', { deathrattle: nightmareDeathrattle('BG26_055', (g) => (g ? 'BG26_055_Ge' : 'BG26_055e')) });
  // Its granted Deathrattle when the snapshot already carries it ("Nightmare Inside").
  registerEnchantment('BG26_055e', { deathrattle: (b, self, ctx) => void summonForDeath(b, self, ctx, 'BG26_055', 1) });
  registerEnchantment('BG26_055_Ge', { deathrattle: (b, self, ctx) => void summonForDeath(b, self, ctx, 'BG26_055', 1, { golden: true }) });
  // Unholy Ritual: the enchantment it leaves on an Undead.
  registerEnchantment('BG37_900e', { deathrattle: UNHOLY_RITUAL_DR });

  // Wintergrasp Ghoul (T5): Deathrattle: Get a Tomb Turning (golden: 2).
  registerMinion('BG34_694', getsCards(1, 'deathrattle'));

  // Friendly Geist (T4): Deathrattle: Your Tavern spells give an extra +1 Attack this game.
  registerMinion('BG32_880', {
    deathrattle: (b, self, ctx) => void (self.side.spellAttackBonus += sd(b, self, 1, ctx.mult)),
  });
  // Drustfallen Butcher (T5): Avenge (4): Get a Butchering. Lichling Hoarder (T5): Avenge (3): Get a
  // plain copy of a minion (golden: 2). Only the cards reaching the hand matter in combat.
  registerMinion('BG32_324', avengeGetsCards(4, 1));
  registerMinion('BG36_848', avengeGetsCards(3, 1));

  registerMinion(
    [
      'BG25_001', // Risen Rider (keywords)
      'BG25_011', // Nerubian Deathswarmer (battlecry)
      'BG28_303', // Disguised Graverobber
      'BG36_511', // Dead Bellringer
      'BG32_340', // Maw Caster
      'BGDUO_112', // Grave Narrator (Avenge: teammate gets a card)
      'BG34_Giant_330', // Timewarped Radio Star (deathrattle: get a card)
      'BG37_041', // Patrolling Gargoyle (battlecry: get a card)
      'BG37_870', // Graveyard Skulker (Activate: destroy for Gold)
      'BG37_871', // Scaretaker (Activate: Unholy Ritual - its Deathrattle enchantment is simulated)
      SKELETON,
      'BG25_010t', // Helping Hand (Reborn)
    ],
    { noCombatEffect: true },
  );

}
