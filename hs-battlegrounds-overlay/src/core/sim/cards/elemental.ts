/** Elemental handlers. */
import { registerMinion } from './registry';
import { buff, buffAll, dealDamage, neighbours, sd, tribeFilter } from './helpers';
import { getsCards } from './aberration';
import { TAG } from '../engine/constants';

const isElemental = tribeFilter('ELEMENTAL');

export function registerElementals(): void {
  // Wildfire Elemental (T3): After this attacks and kills a minion, deal excess damage to an
  // adjacent enemy (golden: both adjacent enemies).
  registerMinion('BGS_126', {
    afterAttack: (b, self, info) => {
      if (!info.killed || info.excess <= 0) return;
      const adj = neighbours(info.target);
      const targets = self.golden ? adj : b.rng.sample(adj, 1);
      for (const t of targets) dealDamage(b, self, t, info.excess);
    },
  });

  // Ultraviolet Ascendant (T6): Start of Combat: Give your other Elementals +4/+4 (improves; tags).
  registerMinion('BG31_810', {
    startOfCombat: (b, self) =>
      buffAll(b, self.side, sd(b, self, 1, 4 * self.mult), sd(b, self, 2, 4 * self.mult), isElemental, self),
  });

  // Flourishing Frostling (token): Has +2/+1 for each Elemental you played this game.
  registerMinion('BG26_537', {
    init: (b, self) => {
      if (self.snapshot) return; // snapshot stats already include the bonus
      const played = self.side.playerTags[TAG.ELEMENTALS_PLAYED] ?? 0;
      self.attack += sd(b, self, 1, 2 * self.mult) * played;
      self.health += sd(b, self, 2, self.mult) * played;
      self.maxHealth = self.health;
    },
  });

  // Land Upheaver (T6): Deathrattle: Give your Elementals +2/+2 (golden: twice), improved by each
  // Elemental played this game (current value: script data 1/2).
  registerMinion('BG37_014', {
    deathrattle: (b, self, ctx) => {
      for (let i = 0; i < ctx.mult; i++) buffAll(b, self.side, sd(b, self, 1, 2), sd(b, self, 2, 2), isElemental);
    },
  });

  // Whenever a friendly minion gains a Bonus Keyword: Driftaway Djinni (T3) gains +3/+4, Desert
  // Duelist (T6) gives your minions +6/+6 (golden: twice each).
  registerMinion('BG37_887', {
    onFriendlyKeywordGained: (b, self) => {
      for (let i = 0; i < self.mult; i++) buff(b, self, sd(b, self, 1, 3), sd(b, self, 2, 4));
    },
  });
  registerMinion('BG37_888', {
    onFriendlyKeywordGained: (b, self) => {
      for (let i = 0; i < self.mult; i++) buffAll(b, self.side, sd(b, self, 1, 6), sd(b, self, 2, 6));
    },
  });

  // Effusive Dancer (T4): Battlecry and Deathrattle: Get a random Elemental Invocation (golden: 2).
  registerMinion('BG37_016', getsCards(1, 'deathrattle'));

  registerMinion(
    [
      'BG37_015', // Tsunami Surfer (end of turn: get a card)
      'BG37_886', // Crafty Cookfire (mission reward: a card; the progress is not in the input)
      'BG37_013', // Thunder Knight (when sold)
      'BG37_883', // Wave Watcher (end of turn)
      'BG31_815', // Dune Dweller
      'BG31_816', // Fire Baller
      'BGS_115', // Sellemental
      'BG31_818', // Snow Baller
      'BGDUO31_201', // Gathering Stormer
      'BG34_856', // Waveling (deathrattle affects the Tavern)
      'BG36_181', // Air Baller
      'BG34_865', // En-Djinn Blazer
      'BG35_881', // Leyline Surfacer (deathrattle: get a card)
      'BG36_180', // Living Prison
      'BGS_116', // Refreshing Anomaly
      'BGS_123', // Tavern Tempest
      'BGDUO_110', // Feisty Freshwater (deathrattle: refreshes)
      'BG31_812', // Ichoron the Protector
      'BG34_858', // Air Revenant
      'BG35_882', // Firelands Fugitive
      'BG28_707', // Living Azerite (buffs the Tavern)
      'BG26_175', // Elemental of Surprise
      'BG36_352', // Unbound Tempest
      'BG34_950', // Stone Age Slab
      'BGS_119', // Crackling Cyclone (keywords only: Divine Shield, Windfury)
    ],
    { noCombatEffect: true },
  );
}
