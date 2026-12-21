/** Beast handlers. */
import { registerMinion } from './registry';
import {
  buff,
  buffAll,
  counter,
  hasDeathrattle,
  hasTribe,
  improveBeetles,
  isRallyMinion,
  leftMost,
  randomFriendly,
  randomPoolMinion,
  rightOfAnchor,
  sd,
  setCounter,
  summonBeetles,
  summonForDeath,
  summonRightOf,
  triggerDeathrattlesArtificially,
  tribeFilter,
} from './helpers';
import { getsCards } from './aberration';
import type { CardHandler } from '../engine/types';

const isBeast = tribeFilter('BEAST');

/** "Deathrattle: Summon a 2/2 Beetle" (golden: two). */
const beetleDeathrattle: CardHandler['deathrattle'] = (b, self, ctx) => {
  summonBeetles(b, self.side, ctx.mult, ctx.anchor);
};

export function registerBeasts(): void {
  // Buzzing Vermin (T1): Taunt. Deathrattle: Summon a 2/2 Beetle.
  registerMinion('BG31_803', { deathrattle: beetleDeathrattle });
  // Forest Rover (T2): Battlecry: Beetles +X/+X. Deathrattle: Summon a 2/2 Beetle.
  registerMinion('BG31_801', { deathrattle: beetleDeathrattle });
  // Nest Swarmer: Deathrattle: Summon three 2/2 Beetles.
  registerMinion('BG31_807', {
    deathrattle: (b, self, ctx) => {
      summonBeetles(b, self.side, 3 * ctx.mult, ctx.anchor);
    },
  });
  // Turquoise Skitterer (T5): Deathrattle: Your Beetles have +X/+X this game. Summon a 2/2 Beetle.
  registerMinion('BG31_809', {
    deathrattle: (b, self, ctx) => {
      improveBeetles(b, self.side, sd(b, self, 3, 5 * ctx.mult), sd(b, self, 4, 5 * ctx.mult));
      summonBeetles(b, self.side, ctx.mult, ctx.anchor);
    },
  });
  // Runed Progenitor: Avenge (3): Your Beetles have +X/+X this game. Deathrattle: Summon a 2/2 Beetle.
  registerMinion('BG31_808', {
    avenge: 3,
    onAvenge: (b, self) => improveBeetles(b, self.side, sd(b, self, 3, 3 * self.mult), sd(b, self, 4, 2 * self.mult)),
    deathrattle: beetleDeathrattle,
  });
  // Silky Shimmermoth: Whenever this takes damage, Beetles +X/+X. Deathrattle: Summon a 2/2 Beetle.
  registerMinion('BG32_204', {
    onDamaged: (b, self) => improveBeetles(b, self.side, sd(b, self, 3, 2 * self.mult), sd(b, self, 4, 2 * self.mult)),
    deathrattle: beetleDeathrattle,
  });
  // Timewarped Nest Swarmer: Battlecry, Deathrattle and Rally: Beetles +X/+X. Summon a 2/2 Beetle.
  registerMinion('BG34_Giant_687', {
    rally: (b, self) => {
      improveBeetles(b, self.side, sd(b, self, 3, 2 * self.mult), sd(b, self, 4, 2 * self.mult));
      summonBeetles(b, self.side, self.mult, rightOfAnchor(self));
    },
    deathrattle: (b, self, ctx) => {
      improveBeetles(b, self.side, sd(b, self, 3, 2 * ctx.mult), sd(b, self, 4, 2 * ctx.mult));
      summonBeetles(b, self.side, ctx.mult, ctx.anchor);
    },
  });
  // Ravaging Scorpid (T6): After a friendly minion attacks, your Beetles have +X/+X this game.
  // Deathrattle: Summon a 2/2 Beetle.
  registerMinion('BG36_209', {
    afterFriendlyAttack: (b, self) =>
      improveBeetles(b, self.side, sd(b, self, 3, 4 * self.mult), sd(b, self, 4, 4 * self.mult)),
    deathrattle: beetleDeathrattle,
  });

  // Flittering Bat (T1): Rally: Summon a 1/1 Beast (golden: two). Token stats from script data.
  registerMinion('BG36_200', {
    rally: (b, self) => {
      summonRightOf(b, self, 'BG36_200t', self.mult, {
        attack: Math.max(1, sd(b, self, 1, 1)),
        health: Math.max(1, sd(b, self, 2, 1)),
      });
    },
  });

  // Humming Bird (T2): Start of Combat: For the rest of this combat, your Beasts have +1 Attack.
  registerMinion('BG26_805', {
    startOfCombat: (b, self) => {
      const a = self.mult;
      buffAll(b, self.side, a, 0, isBeast);
      self.side.summonBuffs.push({ tribe: 'BEAST', attack: a, health: 0 });
    },
  });

  // Tasty Lobster (T3): Deathrattle: Give a random friendly Beast +2/+1. Improve your future Tasty
  // Lobsters. The shown +X/+Y is 2/1 x (improves + 1) (golden doubled); every trigger (Titus,
  // Deathstrider included) improves all of the player's Lobsters at once (Power.log: player tag 4803
  // goes up by one per trigger and the next buff is one step larger).
  registerMinion('BG36_202', {
    deathrattle: (b, self, ctx) => {
      const k = ++self.side.tastyLobsterImproves;
      const t = randomFriendly(b, self.side, isBeast, self);
      if (t) buff(b, t, 2 * ctx.mult * k, ctx.mult * k);
    },
  });

  // Wolf Pup (T3): Rally: Give your other minions +4/+1.
  registerMinion('BG36_207', {
    rally: (b, self) => buffAll(b, self.side, sd(b, self, 1, 4 * self.mult), sd(b, self, 2, 1 * self.mult), undefined, self),
  });

  // Banana Slamma (T4): After you summon a Beast in combat, double (golden: triple) its Attack.
  registerMinion('BG26_802', {
    afterFriendlySummon: (b, self, summoned) => {
      if (!hasTribe(summoned, 'BEAST')) return;
      buff(b, summoned, summoned.attack * (self.golden ? 2 : 1), 0);
    },
  });

  // Cage Gnawer (T4): Whenever a friendly Beast attacks, give your Beasts +2/+1.
  registerMinion('BG36_211', {
    onFriendlyAttack: (b, self, attacker) => {
      if (!hasTribe(attacker, 'BEAST')) return;
      buffAll(b, self.side, sd(b, self, 1, 2 * self.mult), sd(b, self, 2, 1 * self.mult), isBeast);
    },
  });

  // Hoarding Hyena (T4): Rally: Summon a Tasty Lobster (golden: a Golden Tasty Lobster).
  registerMinion('BG36_210', {
    rally: (b, self) => {
      summonRightOf(b, self, 'BG36_202', 1, { golden: self.golden });
    },
  });

  // Ghastcoiler (T5): Deathrattle: Summon 2 random Deathrattle minions.
  registerMinion('BGS_008', {
    deathrattle: (b, self, ctx) => {
      const n = 2 * ctx.mult;
      for (let i = 0; i < n; i++) {
        const card = randomPoolMinion(b, 'deathrattle-no-ghast', (c) => c.mechanics.includes('DEATHRATTLE') && c.id !== 'BGS_008');
        if (!card) break;
        if (!summonForDeath(b, self, ctx, card.id, 1).length) break;
      }
    },
  });

  // Goldrinn, the Great Wolf (T6): Deathrattle: Your Beasts have +5/+5 this game, wherever they are
  // (golden +10/+10). In combat: current Beasts and Beasts summoned later.
  registerMinion('BGS_018', {
    deathrattle: (b, self, ctx) => {
      const a = sd(b, self, 1, 5 * ctx.mult);
      const h = sd(b, self, 2, 5 * ctx.mult);
      buffAll(b, self.side, a, h, isBeast);
      self.side.summonBuffs.push({ tribe: 'BEAST', attack: a, health: h });
    },
  });

  // Lurking Leviathan (T5): Whenever you summon a Beast, give it +2 Attack (golden +4; and improve - not
  // simulated).
  registerMinion('BG35_602', {
    onFriendlySummon: (b, self, summoned) => {
      if (hasTribe(summoned, 'BEAST')) buff(b, summoned, sd(b, self, 2, 2 * self.mult), 0);
    },
  });

  // Sewer Lord (T5): Deathrattle: Summon two Sewer Rats (golden: two Golden Sewer Rats).
  registerMinion('BG35_604', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, 'BG19_010', 2, { golden: ctx.golden });
    },
  });
  // Sewer Rat: Deathrattle: Summon a 2/3 Turtle with Taunt (golden: 4/6).
  registerMinion('BG19_010', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, 'BG19_010t', 1, { golden: ctx.golden });
    },
  });

  // Deathstrider (T6): After a friendly Rally minion attacks, trigger your left-most Deathrattle.
  registerMinion('BG36_208', {
    afterFriendlyAttack: (b, self, info) => {
      if (!isRallyMinion(b, info.attacker)) return;
      const dr = leftMost(self.side, hasDeathrattle);
      if (dr) triggerDeathrattlesArtificially(b, dr, self.mult);
    },
  });

  // Stalwart Kodo (T7): After you summon a different minion in combat, give it double
  // (golden: triple) this minion's maximum stats. (3 times per combat.)
  registerMinion('BG34_322', {
    afterFriendlySummon: (b, self, summoned) => {
      const left = counter(self, 'left', 3);
      if (left <= 0) return;
      setCounter(self, 'left', left - 1);
      const k = self.golden ? 3 : 2;
      buff(b, summoned, self.attack * k, self.maxHealth * k);
    },
  });

  // Fish of N'Zoth: After a different friendly Deathrattle minion dies, gain its Deathrattle.
  registerMinion('TB_BaconShop_HP_105t', {
    onFriendlyDeath: (b, self, dead) => {
      if (dead === self) return;
      const times = self.golden ? 2 : 1;
      for (let i = 0; i < times; i++) {
        const own = dead.handler?.deathrattle;
        if (own) self.extraDeathrattles.push({ sourceCardId: dead.cardId, golden: dead.golden, fn: own });
        for (const g of dead.extraDeathrattles) self.extraDeathrattles.push(g);
      }
    },
  });

  // Cave Hydra: Also damages the minions next to whomever this attacks.
  registerMinion('BG_LOOT_078', { init: (_b, self) => void (self.cleave = true) });

  // Stomping Stegodon (portrait): Rally: Give your other Beasts +3 Attack (and this Rally - not simulated).
  registerMinion('BG33_840', {
    rally: (b, self) => buffAll(b, self.side, sd(b, self, 1, 3 * self.mult), 0, isBeast, self),
  });

  // Fishbait: Deathrattle: Give the minion that killed this +5/+5.
  registerMinion('BG36_205', {
    deathrattle: (b, self, ctx) => {
      if (ctx.killer && !ctx.killer.removed) buff(b, ctx.killer, sd(b, self, 1, 5 * ctx.mult), sd(b, self, 2, 5 * ctx.mult));
    },
  });

  // Manasaber (T1): Deathrattle: Summon two 0/1 Cublings with Taunt (golden: four).
  registerMinion('BG26_800', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, 'BG26_800t', 2 * ctx.mult);
    },
  });

  // Monstrous Macaw (T3): Rally: Trigger your left-most Deathrattle, except this minion's (golden: twice).
  registerMinion('BGS_078', {
    rally: (b, self) => {
      const dr = leftMost(self.side, (m) => m !== self && hasDeathrattle(m));
      if (dr) triggerDeathrattlesArtificially(b, dr, self.mult);
    },
  });

  // U'cha the Mighty (T4): Deathrattle: Summon a 2/2 Monkey (golden 4/4), improved by each Tavern
  // spell cast this game: the current Monkey stats are script data 1/2 (spells cast during this
  // combat do not improve it here).
  registerMinion('BG37_330', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, 'BG37_330t', 1, {
        golden: ctx.golden,
        attack: sd(b, self, 1, 2 * ctx.mult),
        health: sd(b, self, 2, 2 * ctx.mult),
      });
    },
  });

  // Elder Moonbeast (T6): Whenever you cast a spell on this, give your Beasts +2/+2 this game,
  // wherever they are (golden +4/+4).
  registerMinion('BG37_328', {
    onSpellCast: (b, self, _spell, target) => {
      if (target !== self) return;
      const a = sd(b, self, 1, 2 * self.mult);
      const h = sd(b, self, 2, 2 * self.mult);
      buffAll(b, self.side, a, h, isBeast);
      self.side.summonBuffs.push({ tribe: 'BEAST', attack: a, health: h });
    },
  });

  // Ribbiting Magician (T5): Avenge (4): Your Tavern spells give an extra +1/+X this game (golden
  // +2/+X; script data 2/3).
  registerMinion('BG37_323', {
    avenge: 4,
    onAvenge: (b, self) => {
      self.side.spellAttackBonus += sd(b, self, 2, self.mult);
      self.side.spellHealthBonus += sd(b, self, 3, 2 * self.mult);
    },
  });

  // Cards gained in combat (only the hand count matters; golden: 2):
  registerMinion('BG37_326', getsCards(2, 'deathrattle')); // Flying Monkey: DR: Get 2 Tavern Dish Bananas
  registerMinion('BG37_327', getsCards(1, 'rally')); // Great Direwolf: Rally: Get a Goldrinn's Blessing

  // Shop-only beasts (no combat effect beyond keywords/stats).
  registerMinion(
    [
      'BG36_201', // Lurking Lionfish
      'BG27_084', // Sprightly Scarab
      'BG36_204', // Headhunter Gryphon (Rally: get a card)
      'BG36_206', // Snarky Shark
      'BGDUO31_203', // Shifty Snake (deathrattle: teammate gets a card)
      'BG37_322', // Great Wolf Cub (battlecry: get a card)
      'BG37_325', // Young Mukla (battlecry: get cards)
      'BG37_321', // Cunning Chameleon (its copied Deathrattle enchantment is reported, see simulate.ts)
      'BG37_324', // Loti, Devilsaur Form (mission reward: a card; the progress is not in the input)
      'BG26_800t', // Cubling (Taunt)
      'BG37_330t', // Monkey
    ],
    { noCombatEffect: true },
  );
}
