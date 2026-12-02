/** Mech handlers. */
import { registerEffect, registerMinion } from './registry';
import { TAG } from '../engine/constants';
import {
  aliveMinions,
  BONUS_KEYWORDS,
  buff,
  buffAll,
  castSpell,
  dealDamage,
  giveDivineShield,
  hasTribe,
  isAlive,
  minionFromCard,
  queueSpaceSummon,
  randomFriendlies,
  sd,
  summonForDeath,
} from './helpers';
import { getsCards } from './aberration';
import type { Battle, CardHandler, DeathrattleFn, Minion } from '../engine/types';

const AUTOMATON = 'BG_TTN_401';
const SANCTIFY = 'BG33_817';

const AUTO_ASSEMBLER_DR: DeathrattleFn = (b, self, ctx) => {
  summonForDeath(b, self, ctx, AUTOMATON, 1, { golden: ctx.golden });
};

/** Mech handlers may react to a Magnetization made in combat (Glambot's Satellites). */
export interface MagnetHandler extends CardHandler {
  onMagnetize?(b: Battle, self: Minion, host: Minion): void;
}

const BEATBOXER = 'BG26_149';

/**
 * Magnetize a Mech with `attack`/`health` to `host` during combat: the host gains the stats,
 * then "whenever you Magnetize" triggers run (Mechagnome Interpreter), then Polarizing
 * Beatboxer copies the Magnetization to itself (golden: twice). Echoes do not echo again.
 */
export function magnetize(b: Battle, host: Minion, attack: number, health: number, echo = true): void {
  if (host.removed) return;
  buff(b, host, attack, health);
  for (const m of aliveMinions(host.side)) (m.handler as MagnetHandler | undefined)?.onMagnetize?.(b, m, host);
  if (!echo) return;
  for (const m of aliveMinions(host.side)) {
    if (m === host || b.db.normalOf(m.cardId) !== BEATBOXER) continue;
    for (let i = 0; i < m.mult; i++) magnetize(b, m, attack, health, false);
  }
}

export function registerMechs(): void {
  // Cord Puller (T1): Divine Shield. Deathrattle: Summon a 1/1 Microbot (golden: a 2/2 Microbot).
  registerMinion('BG29_611', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, ctx.golden ? 'TB_BaconUps_032t' : 'BG_BOT_312t', 1);
    },
  });

  // Relentless Deflector (T3): Has Taunt while this has Divine Shield. Avenge (3): Gain Divine Shield.
  registerMinion('BG34_405', {
    init: (_b, self) => {
      self.taunt = self.divineShield;
    },
    onDivineShieldChanged: (_b, self, has) => {
      self.taunt = has;
    },
    avenge: 3,
    onAvenge: (b, self) => giveDivineShield(b, self),
  });

  // Glambot (T4): Whenever you cast a spell on a Mech, Magnetize a 5/5 Satellite to it (golden: twice).
  registerMinion('BG36_853', {
    onSpellCast: (b, self, _spell, target) => {
      if (!target || !hasTribe(target, 'MECHANICAL')) return;
      for (let i = 0; i < self.mult; i++) magnetize(b, target, sd(b, self, 1, 5), sd(b, self, 2, 5));
    },
  });

  // Mechagnome Interpreter (T2): Whenever you play or Magnetize a Mech, give it +3/+1 (golden +6/+2).
  // In combat only Magnetizations happen (Glambot); the magnetized Mech's stats go to the host.
  const interpreter: MagnetHandler = {
    onMagnetize: (b, self, host) => buff(b, host, sd(b, self, 1, 3 * self.mult), sd(b, self, 2, self.mult)),
  };
  registerMinion('BG31_177', interpreter);

  // Polarizing Beatboxer (T7): Whenever you Magnetize to a different minion, it also Magnetizes to
  // this (golden: twice). Implemented inside `magnetize`.
  const beatboxer: MagnetHandler = {};
  registerMinion(BEATBOXER, beatboxer);

  // Enchanted Sentinel (T4): Magnetic. Your Tavern spells give an extra +1/+X (golden +2/+X).
  // The aura is part of the player's TAVERN_SPELL_*_INCREASE tags while it is on the board: remove it
  // when it dies, add it when one is summoned in combat. (Magnetized copies are not tracked.)
  registerMinion('BG35_341', {
    onSummoned: (b, self) => {
      self.side.spellAttackBonus += sd(b, self, 2, self.mult);
      self.side.spellHealthBonus += sd(b, self, 3, self.mult);
    },
    onSelfDeath: (b, self) => {
      const s = self.side;
      s.spellAttackBonus = Math.max(0, s.spellAttackBonus - sd(b, self, 2, self.mult));
      s.spellHealthBonus = Math.max(0, s.spellHealthBonus - sd(b, self, 3, self.mult));
    },
  });

  // Charging Czarina (T5): Whenever you cast a Tavern spell, give your minions with Divine Shield +4 Attack.
  registerMinion('BG28_741', {
    onSpellCast: (b, self) => {
      const a = sd(b, self, 1, 4 * self.mult);
      for (const m of aliveMinions(self.side)) if (m.divineShield) buff(b, m, a, 0);
    },
  });

  // Falling Sky Golem (T6): Has +4/+2 for each Deathrattle you've triggered this game (wherever this is).
  registerMinion('BG35_342', {
    onDeathrattleTriggered: (b, self) => buff(b, self, sd(b, self, 1, 4 * self.mult), sd(b, self, 2, 2 * self.mult)),
  });

  // Kaboom Bot: Deathrattle: Deal 4 damage to a random enemy minion (golden: twice).
  registerMinion('BG_BOT_606', {
    deathrattle: (b, self, ctx) => {
      // Kaboom Bot Portrait (trinket): "Your Kaboom Bots' Deathrattles deal 10 extra damage."
      const extra = 10 * self.side.effects.filter((e) => e.cardId === 'BG30_MagicItem_803').length;
      for (let i = 0; i < ctx.mult; i++) {
        const t = b.rng.pick(aliveMinions(self.side.opponent));
        if (t) dealDamage(b, self, t, sd(b, self, 1, 4) + extra);
      }
    },
  });

  // Harvest Golem: Deathrattle: Summon a 2/1 Damaged Golem.
  registerMinion('BG_EX1_556', {
    deathrattle: (b, self, ctx) => {
      summonForDeath(b, self, ctx, 'BG_EX1_556t', 1, { golden: ctx.golden });
    },
  });

  // Foe Reaper 4000: Also damages the minions next to whomever it attacks.
  registerMinion('BG_GVG_113', { init: (_b, self) => void (self.cleave = true) });

  // Ancestral Automaton: Has +3/+2 for each other Ancestral Automaton you've summoned this game.
  registerMinion('BG_TTN_401', {
    init: (_b, self) => {
      if (self.snapshot) return;
      const n = self.side.playerTags[TAG.AUTOMATONS_SUMMONED] ?? 0;
      self.attack += 3 * self.mult * n;
      self.health += 2 * self.mult * n;
      self.maxHealth = self.health;
    },
  });

  // Deflect-o-Bot (T3): Divine Shield. Whenever you summon a Mech during combat, gain +2 Attack and
  // Divine Shield (golden +4).
  registerMinion('BGS_071', {
    onFriendlySummon: (b, self, summoned) => {
      if (!hasTribe(summoned, 'MECHANICAL')) return;
      buff(b, self, sd(b, self, 1, 2 * self.mult), 0);
      giveDivineShield(b, self);
    },
  });

  // Prototype Builder (T3): Once you have space each combat, summon an Ancestral Automaton (golden: a
  // Golden one). Give it this minion's Bonus Keywords (those it has when the Automaton is summoned;
  // nothing is summoned once the Builder is dead).
  registerMinion('BG37_018', {
    init: (_b, self) => {
      queueSpaceSummon(self.side, {
        remaining: 1,
        make: (bb, s) => (isAlive(self) && self.side === s ? minionFromCard(bb, s, AUTOMATON, { golden: self.golden }) : null),
        after: (bb, m) => {
          for (const k of BONUS_KEYWORDS) if (k.has(self)) k.give(bb, m);
        },
      });
    },
  });

  // Auto Assembler (T4): Magnetic. Deathrattle: Summon an Ancestral Automaton (golden: a Golden one).
  registerMinion('BG32_172', { deathrattle: AUTO_ASSEMBLER_DR });

  // Assembler Portrait (trinket): Start of Combat: Magnetize an Auto Assembler (2/2, "Deathrattle: Summon
  // an Ancestral Automaton") to all your Mechs.
  registerEffect('BG36_MagicItem_841', {
    startOfCombat: (b, e) => {
      const card = b.db.get('BG32_172');
      for (const m of aliveMinions(e.side)) {
        if (!hasTribe(m, 'MECHANICAL')) continue;
        magnetize(b, m, card?.attack ?? 2, card?.health ?? 2);
        m.extraDeathrattles.push({ sourceCardId: 'BG32_172', golden: false, fn: AUTO_ASSEMBLER_DR });
      }
    },
  });

  // Hammer Hero (T4): After a friendly minion loses Divine Shield, give your minions +1/+1 (golden
  // +2/+2; improved by Magnetizations: script data 1/2).
  registerMinion('BG37_019', {
    onFriendlyDivineShieldLost: (b, self) => buffAll(b, self.side, sd(b, self, 1, self.mult), sd(b, self, 2, self.mult)),
  });

  // Defense Mechanism (T5): Taunt. Whenever this is attacked, give a different friendly minion Divine
  // Shield (golden: 2 different minions; picked among those without one).
  registerMinion('BG37_182', {
    onFriendlyAttacked: (b, self, _attacker, target) => {
      if (target !== self) return;
      for (const t of randomFriendlies(b, self.side, self.mult, (m) => !m.divineShield, self)) giveDivineShield(b, t);
    },
  });

  // Junk Jouster (T5): After you Magnetize a minion, give your minions +5/+5 (golden +10/+10).
  const jouster: MagnetHandler = {
    onMagnetize: (b, self) => buffAll(b, self.side, sd(b, self, 1, 5 * self.mult), sd(b, self, 2, 5 * self.mult)),
  };
  registerMinion('BG34_175', jouster);

  // Light Generator (T6): After a friendly minion loses Divine Shield, your Tavern spells give an extra
  // +1 Attack this game (golden +2).
  registerMinion('BG37_178', {
    onFriendlyDivineShieldLost: (_b, self) => void (self.side.spellAttackBonus += self.mult),
  });

  // Surging Sanctifier (T6): After you cast a spell on this, cast Sanctify (golden: twice).
  registerMinion('BG37_173', {
    onSpellCast: (b, self, _spell, target) => {
      if (target !== self) return;
      for (let i = 0; i < self.mult; i++) castSpell(b, self.side, SANCTIFY);
    },
  });

  // Cards gained in combat (only the hand count matters; golden: 2):
  registerMinion('BG33_809', getsCards(1, 'deathrattle')); // Divine Sparkbot: DR: Get a Sanctify
  registerMinion('BG26_148', getsCards(1, 'deathrattle')); // Scrap Scraper: DR: Get a random Magnetic Mech

  registerMinion(
    [
      'BG37_180', // Bot Launcher (Divine Shield; mission reward: cards, progress not in the input)
      'BG29_503', // Clunker Junker (battlecry: Discover + Magnetize)
      'BG26_146', // Lullabot
      'BG34_170t2', // Blue Volumizer
      'BG34_170t3', // Green Volumizer
      'BG34_170t', // Red Volumizer
      'BG26_147', // Accord-o-Tron
      'BG_BOT_911', // Annoy-o-Module (keywords)
      'BG34_170', // Auto Accelerator
      'BG36_854', // Rescue Bot (deathrattle: get a card)
      'BG_DEEP_015', // Prosthetic Hand (keywords)
      'BG34_171', // Conveyor Construct (deathrattle: get a card)
      'BG36_506', // Drone Duplicator
      'BG36_851', // Spark Snapper
      'BG36_366', // Resourceful Robot
      'BGDUO_109', // Support System
      'BG36_367', // Auto Reveille
      'BG26_152', // Utility Drone
      'BGDUO31_211', // Transport Reactor
      'BG31_171t', // Satellite
      'BG34_Giant_610t', // Satellite
      'BG_BOT_312t', // Microbot
      'BG_EX1_556t', // Damaged Golem
    ],
    { noCombatEffect: true },
  );
}
