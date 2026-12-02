/** Murloc handlers (several interact with the hand). */
import { registerMinion } from './registry';
import {
  buff,
  buffAll,
  buffHandCard,
  endAnchor,
  giveVenomous,
  handMinions,
  hasTribe,
  highestInHand,
  minionFromSnapshot,
  queueSpaceSummon,
  randomFriendlies,
  sd,
  summon,
  summonFromHand,
  tribeFilter,
} from './helpers';
import { getsCards } from './aberration';
import type { Battle, HandMinion, SideState } from '../engine/types';

const isMurloc = tribeFilter('MURLOC');

/** "Give a minion in your hand +X/+Y": a random minion card in hand. */
function buffRandomHandMinion(b: Battle, side: SideState, attack: number, health: number): void {
  const h = b.rng.pick(handMinions(b, side));
  if (h) buffHandCard(b, side, h, attack, health);
}

export function registerMurlocs(): void {
  // Flighty Scout (T1): Start of Combat: If this minion is in your hand, summon a copy of it
  // (golden: with double stats).
  registerMinion('BG32_330', {
    handStartOfCombat: (b, card, side) => {
      const m = minionFromSnapshot(b, side, { ...card.snapshot, entityId: b.nextEntityId++ });
      if (card.golden) {
        m.attack *= 2;
        m.health *= 2;
        m.maxHealth = m.health;
      }
      summon(b, side, m, endAnchor(side));
    },
  });

  // Diremuck Forager (T3): Start of Combat: When you have space, summon the highest-Attack Murloc
  // from your hand for this combat only (golden: two).
  registerMinion('BG27_556', {
    startOfCombat: (b, self) => {
      const side = self.side;
      queueSpaceSummon(side, {
        remaining: self.mult,
        make: (bb, s) => {
          const card = highestInHand(bb, s, 'attack', (h) => hasTribe(h, 'MURLOC'));
          if (!card) return null;
          const i = s.hand.indexOf(card);
          if (i >= 0) s.hand.splice(i, 1);
          return minionFromSnapshot(bb, s, { ...card.snapshot, entityId: bb.nextEntityId++ });
        },
      });
    },
  });

  // Bile Spitter (T5): Venomous. Rally: Give another friendly Murloc Venomous (golden: 2).
  registerMinion('BG33_318', {
    rally: (b, self) => {
      const pool = (m: Parameters<typeof isMurloc>[0]) => isMurloc(m) && !m.venomous;
      for (const t of randomFriendlies(b, self.side, self.mult, pool, self)) giveVenomous(b, t);
    },
  });

  // Costume Enthusiast (T5): Divine Shield. Start of Combat: Gain the Attack of the highest-Attack
  // minion in your hand (golden: double).
  registerMinion('BG34_142', {
    startOfCombat: (b, self) => {
      const card = highestInHand(b, self.side, 'attack');
      if (card) buff(b, self, card.attack * self.mult, 0);
    },
  });

  // Choral Mrrrglr (T6): Start of Combat: Gain the stats of all the minions in your hand (golden: twice).
  registerMinion('BG26_354', {
    startOfCombat: (b, self) => {
      let a = 0;
      let h = 0;
      for (const c of handMinions(b, self.side)) {
        a += c.attack;
        h += c.health;
      }
      buff(b, self, a * self.mult, h * self.mult);
    },
  });

  // Shamanic Tidecaller (T5): Whenever you cast a spell on a Murloc, give Murlocs in your hand and
  // board +3/+4.
  registerMinion('BG36_704', {
    onSpellCast: (b, self, _spell, target) => {
      if (!target || !hasTribe(target, 'MURLOC')) return;
      const a = sd(b, self, 1, 3 * self.mult);
      const h = sd(b, self, 2, 4 * self.mult);
      buffAll(b, self.side, a, h, isMurloc);
      for (const c of handMinions(b, self.side)) if (hasTribe(c, 'MURLOC')) buffHandCard(b, self.side, c, a, h);
    },
  });

  // Murcules (T2): Whenever this kills a minion, give a minion in your hand +3/+3 (golden +6/+6).
  registerMinion('BG27_023', {
    onKill: (b, self) => buffRandomHandMinion(b, self.side, sd(b, self, 1, 3 * self.mult), sd(b, self, 2, 3 * self.mult)),
  });

  // Very Hungry Winterfinner (T2): Taunt. Whenever this takes damage, give a minion in your hand
  // +2/+1 (golden +4/+2).
  registerMinion('BG29_300', {
    onDamaged: (b, self) => buffRandomHandMinion(b, self.side, sd(b, self, 1, 2 * self.mult), sd(b, self, 2, self.mult)),
  });

  // Twilight Tidehunter (T4): Whenever you cast a spell on this, give the left-most minion in your
  // hand +9/+9 (golden +18/+18).
  registerMinion('BG36_703', {
    onSpellCast: (b, self, _spell, target) => {
      if (target !== self) return;
      const h = handMinions(b, self.side)[0];
      if (h) buffHandCard(b, self.side, h, sd(b, self, 1, 9 * self.mult), sd(b, self, 2, 9 * self.mult));
    },
  });

  // Bassgill: Deathrattle: Summon the highest-Health Murloc from your hand for this combat only.
  registerMinion('BG26_350', {
    deathrattle: (b, self, ctx) => {
      for (let i = 0; i < ctx.mult; i++) {
        const card = highestInHand(b, self.side, 'health', (h) => hasTribe(h, 'MURLOC'));
        if (!card || !summonFromHand(b, self.side, card, ctx.anchor)) break;
      }
    },
  });

  // Deepwater Chieftain (T4): Battlecry and Deathrattle: Get a Deepwater Clan (golden: 2).
  registerMinion('BG35_143', getsCards(1, 'deathrattle'));

  registerMinion(
    [
      'BG37_863', // Greymist Infiltrator (mission reward: a card; the progress is not in the input)
      'BG37_862', // Squirky (Activate: improves a spell in hand)
      'BG37_864', // Ambitious Recruit (battlecry: hand buff, see battlecries.ts)
      'BG32_332', // Apprentice of Sefin (end of turn)
      'BG37_023', // Bloodfin Scholar (end of turn)
      'BG37_022', // Gorloc Gardener (after you play minions)
      'BG33_893', // Primitive Painter (after you play a card)
      'BG31_149', // Bubble Gunner
      'BG22_202', // Tad
      'BG32_860', // Shoalfin Mystic
      'BG26_137', // Bream Counter
      'BG36_701', // Kelp Keeper
      'BG32_336', // Gormling Gourmet (deathrattle: get a card)
      'BG36_764', // Gearfin
      'BG31_148', // Hackerfin
      'BGS_020', // Primalfin Lookout
      'BG36_700', // Sewer Escapee
      'BG33_891', // Magicfin Mycologist
      'BG22_403', // Young Murk-Eye
      'BG34_145', // Futurefin
      'BGDUO_117', // Puddle Prancer
      'BGDUO33_140', // Bottom Feeder
    ],
    { noCombatEffect: true },
  );
}
