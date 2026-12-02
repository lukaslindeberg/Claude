/** Pirate handlers. */
import { registerMinion } from './registry';
import { attackImmediately, buff, buffAll, hasTribe, randomFriendly, sd, summonForDeath } from './helpers';
import { cardsAddedToHand, getsCards, type HandAddHandler } from './aberration';

export function registerPirates(): void {
  // Blade Collector (T4): Also damages the enemies next to whomever this attacks.
  registerMinion('BG26_817', { init: (_b, self) => void (self.cleave = true) });

  // Ship Master Eudora (T5): Deathrattle: Give your minions +8/+8 (golden: twice).
  registerMinion('BG33_828', {
    deathrattle: (b, self, ctx) => {
      for (let i = 0; i < ctx.mult; i++) buffAll(b, self.side, sd(b, self, 1, 8), sd(b, self, 2, 8));
    },
  });

  // Scallywag: Deathrattle: Summon a 1/1 Pirate. It attacks immediately.
  registerMinion('BGS_061', {
    deathrattle: (b, self, ctx) => {
      const [p] = summonForDeath(b, self, ctx, ctx.golden ? 'TB_BaconUps_141t' : 'BGS_061t', 1);
      if (p) attackImmediately(b, p);
    },
  });

  // Bigwig Bandit (T4): Rally: Get a random Bounty. Shipwrecked Rascal (T5): Battlecry and
  // Deathrattle: Get a random Bounty (golden: 2). Only the cards reaching the hand matter in combat.
  registerMinion('BG33_822', getsCards(1, 'rally'));
  registerMinion('BG33_821', getsCards(1, 'deathrattle'));
  // Locked-up Mutineer (T3): Deathrattle: Get a Lockbox. If you already have one, it opens sooner.
  registerMinion('BG36_521', {
    deathrattle: (b, self) => {
      if (!self.side.hand.some((h) => h.cardId.startsWith('BG36_520t'))) cardsAddedToHand(b, self.side, 1);
    },
  });

  // Peggy Sturdybone (T3): Whenever a card is added to your hand, give another friendly Pirate +2/+2
  // (golden: twice). Only cards added in combat by simulated "get" effects count.
  const peggy: HandAddHandler = {
    onCardsAddedToHand: (b, self, count) => {
      for (let i = 0; i < count * self.mult; i++) {
        const t = randomFriendly(b, self.side, (m) => hasTribe(m, 'PIRATE'), self);
        if (t) buff(b, t, sd(b, self, 1, 2), sd(b, self, 2, 2));
      }
    },
  };
  registerMinion('BG25_032', peggy);

  // Wizened Captain (T6): Whenever you cast a Tavern spell, give your Pirates +3/+2 (golden: twice).
  registerMinion('BG33_826', {
    onSpellCast: (b, self) => {
      for (let i = 0; i < self.mult; i++) buffAll(b, self.side, sd(b, self, 1, 3), sd(b, self, 2, 2), (m) => hasTribe(m, 'PIRATE'));
    },
  });

  registerMinion(
    [
      'BG37_238', // Cut-rate Crewman (Taunt; costs 2)
      'BG37_314', // Ambitious Cannoneer (mission checked at end of turn)
      'BG37_031', // Hostile Haggler (start of turn)
      'BG37_232', // Ruthless Pursuer (when sold)
      'BG37_231', // Crooked Banker (Activate: Tavern costs)
      'BG37_033', // Freedom Fighter (whenever you buy)
      'BG26_135', // Southsea Busker
      'BG36_520', // Bilgewater Breakout
      'BG36_342', // Clever Castaway
      'BG32_235', // Surfing Sylvar
      'BG33_830', // Azsharan Cutlassier
      'BG36_369', // Greedy Conniver
      'BG36_763', // Treasure Parrot
      'BGDUO31_207', // Wheeled Crewmate
      'BGDUO_118', // Plunder Pal
      'BG26_810', // Gunpowder Courier
      'BG26_814', // Lovesick Balladist
      'BG36_524', // Maritime Extortionist (stats in snapshot)
      'BG32_231', // Elite Navigator
      'BG36_523', // Enterprising Escapee
      'BG33_825', // Proud Privateer
      'BG36_344', // Hooktusk, Master Marauder
      'BG36_343', // Silent Deliverer
      'BG33_823', // Sky Admiral Rogers
      'BG25_034', // Captain Sanders
      'BGS_061t', // Sky Pirate
    ],
    { noCombatEffect: true },
  );
}
