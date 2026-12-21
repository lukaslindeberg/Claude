/** Demon handlers. */
import { registerMinion } from './registry';
import { buff, buffAll, hasTribe, randomFriendly, sd, summonRightOf } from './helpers';
import { cardsAddedToHand, getsCards } from './aberration';
import { adjacentTo } from './timewarped';

/** Impulsive Portrait (trinket): "Your Impulsive Tricksters' Deathrattles target adjacent minions." */
const IMPULSIVE_PORTRAIT = 'BG32_MagicItem_820';

export function registerDemons(): void {
  // Devout Hellcaller (T3): After another friendly Demon deals damage, gain +2/+2 permanently.
  registerMinion('BG33_155', {
    onFriendlyDealtDamage: (b, self, dealer) => {
      if (dealer !== self && hasTribe(dealer, 'DEMON')) buff(b, self, sd(b, self, 1, 2 * self.mult), sd(b, self, 2, 2 * self.mult));
    },
  });

  // Impulsive Trickster: Deathrattle: Give this minion's maximum Health to another friendly minion.
  // With Impulsive Portrait it targets the adjacent minions instead.
  registerMinion('BG21_006', {
    deathrattle: (b, self, ctx) => {
      if (self.side.effects.some((e) => e.cardId === IMPULSIVE_PORTRAIT)) {
        for (let i = 0; i < ctx.mult; i++) for (const t of adjacentTo(self, ctx)) buff(b, t, 0, self.maxHealth);
        return;
      }
      for (let i = 0; i < ctx.mult; i++) {
        const t = randomFriendly(b, self.side, undefined, self);
        if (t) buff(b, t, 0, self.maxHealth);
      }
    },
  });

  // Imp Gang Boss: Whenever this minion takes damage, summon a 1/1 Imp (golden 2/2).
  registerMinion('BG_BRM_006', {
    onDamaged: (b, self) => {
      summonRightOf(b, self, 'BG_BRM_006t', 1, { golden: self.golden });
    },
  });

  // Dream Inquisitor (T5): Whenever you cast a Tavern spell, deal 1 damage to your hero (no effect in
  // combat) and give your Demons +1/+1 (golden: twice).
  registerMinion('BG32_892', {
    onSpellCast: (b, self) => {
      for (let i = 0; i < self.mult; i++) buffAll(b, self.side, sd(b, self, 1, 1), sd(b, self, 2, 1), (m) => hasTribe(m, 'DEMON'));
    },
  });

  // Nonchalant Napper (T5): Resilient. Whenever this is attacked, get a random Tavern spell (golden: 2).
  registerMinion('BG37_006', {
    onFriendlyAttacked: (b, self, _attacker, target) => {
      if (target === self) cardsAddedToHand(b, self.side, self.mult);
    },
  });

  // Shadowdancer (T4): Taunt. Deathrattle: Get a Staff of Enrichment (golden: 2).
  registerMinion('BG32_891', getsCards(1, 'deathrattle'));

  registerMinion(
    [
      'BG37_005', // Hardy Felhound (Resilient: keyword)
      'BG37_008', // Imp-erial (Taunt, Resilient; mission reward: a card, progress not in the input)
      'BG37_007', // Pain Promoter (hero damage taken this game: in the snapshot stats)
      'BG31_871', // Batty Terrorguard (consumes a minion in the Tavern)
      'BG35_152', // Void Pup Trainer (battlecry: Tavern buff)
      'BGS_004', // Wrath Weaver
      'BG31_330', // Ominous Seer
      'BG35_150', // Laboratory Assistant
      'BG23_357', // Mind Muck
      'BG26_174', // Soul Rewinder (hero damage rewind: shop)
      'BG26_524', // Malchezaar
      'BG36_730', // Trapped Clapper (deathrattle affects the Tavern)
      'BG32_873', // Ashen Corruptor
      'BG36_731', // Imp-lusionist (deathrattle: get a card)
      'BG26_525', // Imposing Percussionist
      'BG36_362', // Sacrificial Wrathguard (deathrattle affects the Tavern)
      'BG36_503', // Soulkeeping Jailer
      'BG34_500', // Flaming Enforcer
      'BG36_621', // Deft Deserter
      'BG36_762', // Devilish Distractor (buffs the Tavern)
      'BG28_633', // Felboar
      'BG21_004', // Insatiable Ur'zul
      'BG26_523', // Tichondrius (hero damage happens outside combat)
      'BG36_733', // Eredar Escapist
      'BG35_155', // Twisted Wrathguard
      'BG27_016', // Champion of Sargeras (deathrattle affects the Tavern)
      'BGDUO_121', // Man'ari Messenger
      'BGDUO33_150', // Dark Dazzler
    ],
    { noCombatEffect: true },
  );
}
