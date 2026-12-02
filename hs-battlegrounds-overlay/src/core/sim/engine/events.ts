/**
 * Event bus: dispatches combat events to minion handlers (in board order) and
 * side-level effects (hero powers, trinkets, quest rewards, anomalies and
 * temporary listeners) of the relevant side.
 *
 * Listeners must be alive (mortally wounded minions don't trigger). The board is
 * copied before dispatch so handlers may summon/kill freely.
 */
import { LIMITS } from './constants';
import { isAlive } from './board';
import type { AttackInfo, Battle, HandMinion, Minion, SideState } from './types';

function listeners(side: SideState): Minion[] {
  return side.board.slice();
}

export function emitFriendlyAttack(b: Battle, attacker: Minion, target: Minion): void {
  const side = attacker.side;
  for (const m of listeners(side)) {
    if (m.handler?.onFriendlyAttack && isAlive(m)) m.handler.onFriendlyAttack(b, m, attacker, target);
  }
  for (const e of side.effects.slice()) e.handler.onFriendlyAttack?.(b, e, attacker, target);
}

/** "Whenever a friendly minion is attacked": minions of the defending side. */
export function emitFriendlyAttacked(b: Battle, attacker: Minion, target: Minion): void {
  const board = target.side.board;
  let any = false;
  for (let i = 0; i < board.length; i++) {
    if (board[i].handler?.onFriendlyAttacked) {
      any = true;
      break;
    }
  }
  if (!any) return;
  for (const m of listeners(target.side)) {
    if (m.handler?.onFriendlyAttacked && isAlive(m)) m.handler.onFriendlyAttacked(b, m, attacker, target);
  }
}

/** A minion gained Attack through `buff` (only called while `b.watchAttackGain` is set). */
export function emitAttackGained(b: Battle, target: Minion, amount: number): void {
  for (const m of listeners(target.side)) {
    if (m.handler?.onFriendlyGainedAttack && isAlive(m)) m.handler.onFriendlyGainedAttack(b, m, target, amount);
  }
}

/** A minion gained stats through `buff` (only called while `b.watchStatGain` is set). */
export function emitStatsGained(b: Battle, target: Minion, attack: number, health: number): void {
  for (const m of listeners(target.side)) {
    if (m.handler?.onFriendlyGainedStats && isAlive(m)) m.handler.onFriendlyGainedStats(b, m, target, attack, health);
  }
}

/** A card in `side`'s hand gained stats in combat (only called while `b.watchStatGain` is set). */
export function emitHandStatsGained(b: Battle, side: SideState, card: HandMinion, attack: number, health: number): void {
  for (const m of listeners(side)) {
    if (m.handler?.onFriendlyHandGainedStats && isAlive(m)) m.handler.onFriendlyHandGainedStats(b, m, card, attack, health);
  }
}

/** A minion lost Venomous (side-level effects only). */
export function emitVenomousLost(b: Battle, m: Minion): void {
  for (const e of m.side.effects.slice()) e.handler.onFriendlyVenomousLost?.(b, e, m);
}

export function emitAfterAttack(b: Battle, info: AttackInfo): void {
  const attacker = info.attacker;
  const side = attacker.side;
  if (attacker.handler?.afterAttack && isAlive(attacker)) attacker.handler.afterAttack(b, attacker, info);
  for (const m of listeners(side)) {
    if (m.handler?.afterFriendlyAttack && isAlive(m)) m.handler.afterFriendlyAttack(b, m, info);
  }
  for (const e of side.effects.slice()) e.handler.afterFriendlyAttack?.(b, e, info);
}

export function emitFriendlyDeath(b: Battle, dead: Minion): void {
  const side = dead.side;
  for (const m of listeners(side)) {
    if (m.handler?.onFriendlyDeath && isAlive(m)) m.handler.onFriendlyDeath(b, m, dead);
  }
  for (const e of side.effects.slice()) e.handler.onFriendlyDeath?.(b, e, dead);
  const opp = side.opponent;
  for (const m of listeners(opp)) {
    if (m.handler?.onEnemyDeath && isAlive(m)) m.handler.onEnemyDeath(b, m, dead);
  }
  for (const e of opp.effects.slice()) e.handler.onEnemyDeath?.(b, e, dead);
}

/** A friendly minion took damage: side-level listeners (Tiger Carving). */
export function emitFriendlyDamaged(b: Battle, damaged: Minion, amount: number): void {
  for (const e of damaged.side.effects.slice()) e.handler.onFriendlyDamaged?.(b, e, damaged, amount);
}

export function emitSummon(b: Battle, summoned: Minion): void {
  const side = summoned.side;
  const ls = listeners(side);
  const effects = side.effects.slice();
  for (const m of ls) {
    if (m !== summoned && m.handler?.onFriendlySummon && isAlive(m)) m.handler.onFriendlySummon(b, m, summoned);
  }
  for (const e of effects) e.handler.onFriendlySummon?.(b, e, summoned);
  for (const m of ls) {
    if (m !== summoned && m.handler?.afterFriendlySummon && isAlive(m)) m.handler.afterFriendlySummon(b, m, summoned);
  }
  for (const e of effects) e.handler.afterFriendlySummon?.(b, e, summoned);
}

export function emitReborn(b: Battle, reborn: Minion): void {
  const side = reborn.side;
  for (const m of listeners(side)) {
    if (m.handler?.onFriendlyReborn && isAlive(m)) m.handler.onFriendlyReborn(b, m, reborn);
  }
  for (const e of side.effects.slice()) e.handler.onFriendlyReborn?.(b, e, reborn);
}

export function emitDeathrattleTriggered(b: Battle, source: Minion): void {
  const side = source.side;
  side.deathrattlesTriggered++;
  for (const m of listeners(side)) {
    if (m.handler?.onDeathrattleTriggered && isAlive(m)) m.handler.onDeathrattleTriggered(b, m, source);
  }
  for (const e of side.effects.slice()) e.handler.onDeathrattleTriggered?.(b, e, source);
}

export function emitDivineShieldLost(b: Battle, lost: Minion): void {
  for (const m of listeners(lost.side)) {
    if (m.handler?.onFriendlyDivineShieldLost && (m === lost || isAlive(m))) {
      m.handler.onFriendlyDivineShieldLost(b, m, lost);
    }
  }
  for (const e of lost.side.effects.slice()) e.handler.onFriendlyDivineShieldLost?.(b, e, lost);
}

export function emitDamageDealt(b: Battle, dealer: Minion, target: Minion, amount: number): void {
  for (const m of listeners(dealer.side)) {
    if (m !== dealer && m.handler?.onFriendlyDealtDamage && isAlive(m)) {
      m.handler.onFriendlyDealtDamage(b, m, dealer, target, amount);
    }
  }
}

export function emitSpellCast(b: Battle, side: SideState, spellId: string, target: Minion | null): void {
  side.spellsCastThisCombat++;
  for (const m of listeners(side)) {
    if (m.handler?.onSpellCast && isAlive(m)) m.handler.onSpellCast(b, m, spellId, target);
  }
  for (const e of side.effects.slice()) e.handler.onSpellCast?.(b, e, spellId, target);
}

export function emitBoardEmpty(b: Battle, side: SideState): void {
  for (const e of side.effects.slice()) e.handler.onBoardEmpty?.(b, e);
}

/** "Whenever a friendly minion gains a Bonus Keyword": `target` just gained one. */
export function emitKeywordGained(b: Battle, target: Minion): void {
  for (const m of listeners(target.side)) {
    if (m.handler?.onFriendlyKeywordGained && isAlive(m)) m.handler.onFriendlyKeywordGained(b, m, target);
  }
}

/** "After a friendly Divine Shield prevents damage": `amount` was absorbed by `target`'s shield. */
export function emitShieldPrevented(b: Battle, target: Minion, amount: number): void {
  for (const m of listeners(target.side)) {
    if (m.handler?.onFriendlyShieldPrevented && (m === target || isAlive(m))) m.handler.onFriendlyShieldPrevented(b, m, target, amount);
  }
}

/** "Whenever you would summon an excess minion": `m` did not fit on `side`'s board. */
export function emitExcessSummon(b: Battle, side: SideState, m: Minion): void {
  for (const l of listeners(side)) {
    if (l.handler?.onExcessSummon && isAlive(l)) l.handler.onExcessSummon(b, l, m);
  }
}

/** Run `fn` with a nesting guard; returns false (and skips) beyond LIMITS.maxDepth. */
export function guarded(b: Battle, fn: () => void): boolean {
  if (b.depth >= LIMITS.maxDepth) return false;
  b.depth++;
  try {
    fn();
  } finally {
    b.depth--;
  }
  return true;
}
