# Battlegrounds combat simulator (`src/core/sim`)

Original Monte Carlo simulator for Hearthstone Battlegrounds combat (patch 37.2.0 card data, build 258741).
No third-party simulator code is used.

```ts
import { simulateBattle } from '@core/sim';

const result = simulateBattle(input, { iterations: 4000, maxDurationMs: 1500, seed: 1 });
// { win, tie, loss, avgDamageDealt, avgDamageTaken, lethalWin, lethalLoss,
//   iterations, durationMs, unsupported, damageDistribution }
```

- `simulateBattle(input, options?, cardDb?)` is pure and synchronous, deterministic for a given
  `options.seed`, stops at `iterations` (default 4000) or `maxDurationMs` (default 1500), and never
  throws: an iteration that crashes counts as a tie.
- `unsupported` lists card ids in the input (minions, hero powers incl. second hero powers, trinkets,
  quest rewards, anomaly, and the Duos teammate's) that have combat-relevant mechanics/text but no
  handler, or whose handler says the effect is only partly modelled for this input
  (`EffectHandler.unsupportedWhen`). Unknown cards fight as vanilla minions. See "Unsupported detection".
- `damageDistribution`: key = signed damage (`"7"` = we deal 7, `"-4"` = we take 4, `"0"` = tie),
  value = probability.
- Worker: `src/core/sim/worker.ts` takes `{ id, input, options? }` and answers `{ id, result }` or
  `{ id, error }` (types `SimWorkerRequest` / `SimWorkerResponse`):

  ```ts
  const worker = new Worker(new URL('../../core/sim/worker.ts', import.meta.url), { type: 'module' });
  ```

## Layout

```
sim/
  index.ts            public API
  simulate.ts         Monte Carlo driver + unsupported-card detection
  worker.ts           Web Worker entry
  engine/
    types.ts          Minion, SideState, Battle, CardHandler, EffectHandler, ...
    rng.ts            mulberry32 seeded RNG
    battle.ts         build a Battle from BattleSimInput, attack loop, outcome & damage
    startOfCombat.ts  Start of Combat phase ordering
    attack.ts         attacker/target selection, the attack sequence, "attacks immediately"
    actions.ts        primitives: buff, dealDamage, destroy, summon, Blood Gems, spells, Deity
    deaths.ts         death phase: Avenge, Deathrattles (Titus...), Reborn, "when you have space"
    board.ts          insert/remove bookkeeping (attack pointer, dead-minion slots)
    events.ts         event bus (dispatch to minion handlers and side-level effects)
    auras.ts          static aura recalculation
    minion.ts         minions from snapshots / card ids, copies, Reborn copies
    constants.ts      tag names read from the input, safety limits
  cards/
    registry.ts       registerMinion / registerEffect / registerEnchantment
    helpers.ts        building blocks for handlers (re-exports the engine actions)
    neutral.ts beast.ts demon.ts dragon.ts elemental.ts mech.ts murloc.ts naga.ts
    pirate.ts quilboar.ts undead.ts aberration.ts
    heroPowers.ts trinkets.ts questRewards.ts anomalies.ts
    timewarped.ts     Timewarped minions
    buddies.ts        hero Buddies and hero-power tokens (Protoss, Zerg, Sneed's Shredder)
    legacy.ts         out-of-pool minions seen in older games (Rat Pack, Mantid Queen, Ripsnarl Captain, ...)
    battlecries.ts    Battlecries triggered in combat (Greenskeeper, Rylak, Battle Horn), Brann/Dragon's Eye
    index.ts          ensureCardsRegistered(): registers everything (add new files here)
```

## Combat model

1. **Setup** (`battle.ts`): minions are built from the snapshots (stats already include buffs and
   auras), sorted by `position`. Hero power, trinkets, quest rewards and the anomaly (added to
   both sides) become side-level `EffectInstance`s. The side with more minions attacks first
   (random if equal), decided before Start of Combat.
2. **Start of Combat** (`startOfCombat.ts`): hero powers, quest rewards, trinkets, anomaly (first
   attacker's side first at each step), then hand effects (Flighty Scout), then minion effects
   alternating between the sides starting with the first attacker's left-most minion. Deaths are
   resolved after each effect.
3. **Attacks** (`attack.ts`): sides alternate. Each side has a pointer to its next attacker: after
   a minion attacks the pointer moves right of it and wraps around at the end. Removing a minion
   left of the pointer shifts it left, inserting left of it shifts it right, and minions
   summoned into the slot of the minion the pointer refers to (for example the Deathrattle tokens
   of an attacker that died) attack next. 0-Attack minions are skipped. Windfury attacks 2 times,
   Mega-Windfury 4.
   - Target: random Taunt minion, else random non-Stealth minion, else any.
   - Rally ("whenever this attacks") and "whenever a friendly minion attacks" triggers, then a
     death phase. If the attacker or the target died, the attack fizzles.
   - Simultaneous damage: attacker to target (+ Cleave on its neighbours), target to attacker.
     Divine Shield absorbs a hit (0 damage never pops it). Venomous/Poisonous destroy a minion they
     damage; Venomous is then lost (not lost when the hit was absorbed by Divine Shield). A Resilient
     target ("Takes half damage when attacked", Bonus Keyword since 37.2) takes half of the attacker's
     damage, rounded down (the rounding is an assumption; Cleave neighbours take full damage).
   - Kill/overkill (`onKill`) and "after attack" triggers, then a death phase.
4. **Death phase** (`deaths.ts`), repeated until stable: remove dead minions (the active side
   first, left to right, remembering their slots); per death, bookkeeping, Avenge counters and
   "when a friendly minion dies" triggers; fire completed Avenges; Deathrattles in the same order
   (own + granted by enchantments, repeated for Titus / Turbulent Tombs / Echoes of Argus); Reborn
   (base card, 1 Health, right of its deathrattle summons); "when you have space" summons. Summons
   are capped at 7 minions.
5. **End**: a side has no minions left. Damage = winner's tavern tier + tiers of surviving minions
   (tokens without tier count 1), capped by `input.damageCap`. Tie when both boards are empty,
   neither side can attack, or after 400 attacks (loop guard). Lethal = damage ≥ health + armor.
6. **Duos**: when a side's board is exhausted its `teammate` board joins (no Start of Combat).
   The winner's damage also counts the minions of a teammate board that never had to join (tavern
   tier + surviving minions + waiting teammate's minions, then the damage cap).

## Writing a card handler

Handlers live in the tribe file of the card and are keyed by the **normal** card id; golden ids
resolve to the same handler (`self.golden`, `self.mult` = 1 or 2). Prefer reading numbers with
`sd(b, self, n, fallback)`: it returns the minion's `TAG_SCRIPT_DATA_NUM_n` from the snapshot (it
reflects in-game improvements), else the card's own value (golden cards carry doubled values), else
the fallback. Mark shop-only cards with `{ noCombatEffect: true }` so they are not reported as
unsupported.

```ts
// cards/beast.ts - a deathrattle that summons into the dead minion's slot
registerMinion('BG28_300', {
  deathrattle: (b, self, ctx) => {
    summonForDeath(b, self, ctx, 'BG_ICC_026t', 2 * ctx.mult); // golden: four Skeletons
  },
});

// a Rally (whenever this attacks) buffing other minions, values from script data
registerMinion('BG36_207', {
  rally: (b, self) => buffAll(b, self.side, sd(b, self, 1, 4 * self.mult), sd(b, self, 2, self.mult), undefined, self),
});

// Avenge + a trigger reacting to keyword changes
registerMinion('BG34_405', {
  init: (_b, self) => void (self.taunt = self.divineShield),
  onDivineShieldChanged: (_b, self, has) => void (self.taunt = has),
  avenge: 3,
  onAvenge: (b, self) => giveDivineShield(b, self),
});

// side-level effect (hero power / trinket / quest reward / anomaly)
registerEffect('BG30_MagicItem_970', { startOfCombat: (b, e) => buffAll(b, e.side, 2, 2) });

// deathrattle granted by an enchantment found in MinionSnapshot.enchantments
registerEnchantment('BG22_HERO_001p_t1e', { deathrattle: EARTH_DR });
```

### `CardHandler` hooks (minions; all optional)

| Hook | When |
|---|---|
| `init(b, self)` | minion created (snapshot, summon, Reborn). Set static flags (e.g. `cleave`). |
| `onSummoned(b, self)` | after this minion was summoned in combat |
| `startOfCombat(b, self)` | Start of Combat (repeated by Wind Chimes / Promo Portrait) |
| `handStartOfCombat(b, card, side)` | Start of Combat while in hand |
| `deathrattle(b, self, ctx)` | `ctx.anchor` (summon slot), `ctx.killer`, `ctx.golden`, `ctx.mult`, `ctx.artificial` |
| `avenge` + `onAvenge(b, self)` | after N friendly deaths while alive; counter resets |
| `rally(b, self, target)` | whenever this attacks, before damage |
| `onFriendlyAttack(b, self, attacker, target)` | any friendly attack incl. self (check `attacker !== self` for "another") |
| `afterAttack(b, self, info)` | after this attacked and survived (`info.killed`, `info.excess`, `info.targetIndex`) |
| `afterFriendlyAttack(b, self, info)` | after any friendly attack |
| `onDamaged(b, self, amount, source)` | whenever this takes damage (also fatal) |
| `onFriendlyDealtDamage(b, self, dealer, target, amount)` | another friendly minion dealt damage |
| `onDivineShieldChanged(b, self, has)` / `onFriendlyDivineShieldLost(b, self, lost)` | shield changes |
| `onFriendlyShieldPrevented(b, self, shielded, amount)` | a friendly Divine Shield absorbed `amount` damage (Timewarped Hardlight) |
| `onFriendlyKeywordGained(b, self, target)` | a friendly minion gained a Bonus Keyword it did not have (`giveTaunt` / `giveDivineShield` / `giveReborn` / `giveVenomous` / `giveWindfury` / `giveResilient`) |
| `onExcessSummon(b, self, excess)` | "whenever you would summon an excess minion": a summon did not fit (`summon` returned false; `summonTokens` reports every token that did not fit) |
| `onFriendlyDeath(b, self, dead)` / `onEnemyDeath(b, self, dead)` / `onSelfDeath(b, self)` | deaths |
| `onFriendlySummon` / `afterFriendlySummon(b, self, summoned)` | "whenever" / "after" you summon (not self) |
| `onFriendlyReborn(b, self, reborn)` | after a friendly minion was Reborn |
| `onKill(b, self, victim, excess)` | this killed a minion with attack damage (overkill = `excess`) |
| `onDeathrattleTriggered(b, self, source)` | after a friendly Deathrattle triggered |
| `onBloodGem(b, self)` | after a Blood Gem was played on this |
| `onStatsChanged(b, self)` | after `buff` / `setStats` |
| `onFriendlyGainedStats(b, self, target, attack, health)` | a friendly minion (incl. self) gained stats via `buff` (only while `b.watchStatGain`; set it in `init`) |
| `onFriendlyHandGainedStats(b, self, card, attack, health)` | a card in hand gained stats via `buffHandCard` (needs `b.watchStatGain`) |
| `onSpellCast(b, self, spellId, target)` | owner cast a Tavern spell in combat (`target === self`: "on this") |
| `aura(b, self, target)` | static aura bonus `{attack, health}` for `target`, recomputed on board changes |
| `battlecry(b, self)` | its Battlecry when another effect triggers it in combat (`triggerBattlecry` applies Brann / Deios / Dragon's Eye) |

`EffectHandler` (side-level) has `init`, `startOfCombat`, `avenge`/`onAvenge`, `onFriendlyDeath`,
`onFriendlyAttack`, `afterFriendlyAttack`, `onFriendlySummon`, `afterFriendlySummon`,
`onFriendlyReborn`, `onDeathrattleTriggered`, `onBoardEmpty`, `onDeityAwakened`, `onEnemyDeath`,
`onFriendlyDamaged`, `onFriendlyDivineShieldLost`, `onFriendlyVenomousLost`, `onSpellCast`; `e.side`,
`e.scriptData1/2/3` (trinket / hero power script data), `e.data` scratch, and
`unsupportedWhen({ side, cardId, used })` for effects that stay reported in some inputs (Lock and Load
and Deadeye after the hero power was used). `side.summonBuffs` (`{ tribe?, maxTier?, attack, health }`)
gives minions summoned in combat an aura that the snapshot stats already include for the starting board.

Useful helpers (`cards/helpers.ts`): `summonForDeath`, `summonRightOf`, `summonTokens`, `summon`,
`buff`, `buffAll`, `dealDamage`, `destroy`, `giveDivineShield`, `giveReborn`, `giveTaunt`,
`giveVenomous`, `giveWindfury`, `giveResilient` (all `(b, m)`; they fire the "gains a Bonus Keyword"
event), `BONUS_KEYWORDS`, `giveRandomBonusKeyword`, `bonusKeywordCount` ("each different Bonus Keyword
in your warband"), `removeBonusKeywords`, `playBloodGem`, `castSpell`, `giveDeity`, `attackImmediately`,
`triggerDeathrattlesArtificially`, `queueSpaceSummon`, `randomFriendly(ies)`, `randomPoolMinion`,
`highestBy`, `leftMost`, `rightMost`, `neighbours`, `highestInHand`, `summonFromHand`,
`summonBeetles`, `improveBeetles`, `buffHandCard` (stat gains of cards in hand), `improveUndeadAttack`, `counter`/`setCounter` (per-combat
counters), `sd`, `bloodGemStats` / `addBloodGemStats` (stats a minion got from Blood Gems: the
snapshot's `BG20_GEMe2` enchantment script data 1/2 plus gems played on it in combat). Debug: set `battle.log = []` before `runBattle` to get an attack/death/summon log.

### Player tags read from `SimSide.playerTags` (or `heroTags`)

| Key | Meaning (default) |
|---|---|
| `BACON_BLOODGEMBUFFATKVALUE` / `BACON_BLOODGEMBUFFHEALTHVALUE` | extra Blood Gem stats (a gem gives 1 + value) |
| `BACON_GLOBAL_OLD_GOD_DBID`, `BACON_OLD_GOD_ATTACK`, `BACON_OLD_GOD_HEALTH` | the Deity and its stats |
| `SIM_UNDEAD_ATTACK_BONUS` | "your Undead have +X Attack this game" - applied to Undead summoned / Reborn in combat (else the highest script data 1 of the side's Undead Army `BG25_011e2` enchantments, board and hand; else 0) |
| `SIM_BEETLE_ATTACK` / `SIM_BEETLE_HEALTH` | Beetle stats (else from Beetle cards' script data, else 2/2) |
| `SIM_ETERNAL_KNIGHTS_DEAD` | Eternal Knights that died this game (else an Eternal Knight's Eternal Legion `BG25_008_e` script data 1 / its per-death Attack, script data 1 of the knight; else 0) |
| `4803` | times Tasty Lobsters were improved (else from a Lobster's script data 1 = 2 x (n + 1), golden doubled; else 0) |
| `SIM_TAVERN_SPELL_ATTACK_BONUS` / `SIM_TAVERN_SPELL_HEALTH_BONUS` | extra stats of Tavern spells cast in combat (0) |
| `SIM_ELEMENTALS_PLAYED`, `SIM_AUTOMATONS_SUMMONED` | Flourishing Frostling / Ancestral Automaton tokens (0) |

`SIM_*` keys have no single game tag (they come from player enchantments); the tracker may fill
them in when it can, otherwise the defaults apply.

## Coverage (patch 37.2.0, 278 pool minions)

"Combat handler" = effect implemented; "no combat effect" = explicitly verified to only matter in
the shop (battlecries, sell effects, end/start of turn, Activate, missions whose progress is not in the
input, Tavern buffs) - their keywords and snapshot stats are still simulated. "Get a card" rallies /
deathrattles count as a combat handler when they notify the hand (`getsCards`). Counted by first tribe.

| Tribe | Combat handler | No combat effect | Keyword-only | Unsupported |
|---|---:|---:|---:|---|
| Undead | 17 | 6 | 1 | - |
| Mech | 15 | 8 | 1 | - |
| Beast | 15 | 8 | 0 | - |
| Quilboar | 14 | 10 | 0 | - |
| Aberration | 12 | 13 | 0 | - |
| Neutral | 8 | 24 | 1 | - |
| Dragon | 8 | 16 | 0 | - |
| Murloc | 7 | 18 | 0 | - |
| Pirate | 7 | 17 | 0 | - |
| Elemental | 6 | 17 | 1 | - |
| Demon | 3 | 19 | 1 | - |
| All-type | 2 | 2 | 0 | - |
| Naga | 0 | 1 | 0 | - |
| **Total** | **114** | **159** | **5** | **0** |

Patch 37.2 (build 258741) added 67 new pool minions (mostly `BG37_*`), brought 41 older ones back and
rotated 132 out: of the 108 new / returning minions 48 got a combat handler, 55 were verified to have no
combat effect (8 of them with a `battlecry` hook for Rylak/Greenskeeper triggers) and 5 were already
handled (Sewer Rat, Mantid Queen, Kangor's Apprentice, Gentle Djinni, Ancestral Automaton). Reworked cards
whose handler changed: Goldrinn (+5/+5 this game), Lurking Leviathan, Sanguine Champion, Hackerfin
("repeat for each different Bonus Keyword"), Sin'dorei Straight Shot (removes all Bonus Keywords),
Mantid Queen (+5/+5 and a random Bonus Keyword per type), Very Hungry Winterfinner, Y'Shaarj (its count
moved to script data 2: script data 1 is now "Deity (X)"), the Deity threshold (per Deity: C'Thun 4,
N'Zoth 3, Y'Shaarj 4) and the Timewarped Goldrinn (casts Goldrinn's Blessing), Hooktail, Hyena,
Saurolisk, Collector ("another Golden minion"), Lubber (+2/+2), Nalaa and Prismscale (now end of turn).

Timewarped minions (228, `cards/timewarped.ts`, not in the pool counts above):

| Group | Combat handler | No combat effect | Keyword-only | Unsupported |
|---|---:|---:|---:|---|
| Timewarped | 106 | 118 | 3 | 1: Festergut (random "Undead Creation": its parts are not in the card data) |

Engine hooks added for them: `onFriendlyAttacked` (Arm), `onFriendlyGainedAttack` (Whelp Smuggler; enabled by
`b.watchAttackGain`), `rallyMultiplier` / Deios in `deathrattleMultiplier`, `IMMUNE_WHILE_ATTACKING` (Viper) and
`FULL_REBORN` (Hag) counters. Simplifications: copied Rallies/Deathrattles (Stoneshell, Whirl-O-Tron) use the
source's script data but not its per-minion state; Astrogill (in-hand effect) and Jungle King's "improves" are
ignored; Peggy only sees cards counted by `cardsAddedToHand`.

Battlecries (`cards/battlecries.ts`): 22 pool/Timewarped/Duos Battlecries with a combat effect get a
`battlecry` hook (Hackerfin, Captain Sanders, Disguised Graverobber, Joyous, Forest Rover, Alleycat,
Dauntless Adventurer, Ambitious Recruit, ...); 37 "Get a card" Battlecries count as cards added to hand;
all other Battlecries do nothing in combat. They run when Timewarped Greenskeeper, Rylak Metalhead,
Timewarped Rylak, Rylak Portrait or Battle Horn trigger them.

Non-pool minions that current games can produce were found by following token ids, minion names in
card text and `BACON_EVOLUTION_CARD_ID` from the pool, Timewarped minions, the heroes (hero powers,
Buddies) and trinkets in play (community stats, patch 37.0.2; not redone for 37.2): 174 reachable. 104 have no combat
effect beyond keywords/stats; 68 are handled (47 Buddies / hero-power tokens added in
`cards/buddies.ts`, incl. Mishmash and Titanic Guardian through the `onFriendlyGainedStats` event, the rest
already elsewhere); 1 stays reported (Festergut).

Also implemented: 22 non-pool minions that appear through tokens/portraits/Ghastcoiler-style
effects (Sewer Rat, Kaboom Bot, Scallywag, Fish of N'Zoth, Selfless Hero, Harvest Golem, Cave Hydra,
Foe Reaper, Imp Gang Boss, Nest Swarmer, Runed Progenitor, Silky Shimmermoth, Impulsive Trickster,
Prized Promo-Drake, Bassgill, Stomping Stegodon, Fishbait, Ancestral Automaton, Flourishing
Frostling, Timewarped Nest Swarmer, C'Thun, N'Zoth and Y'Shaarj Deities, Recurring Nightmare); 26 hero
powers (+2 reported only after use), 105 trinket ids (incl. greater versions; Assembler Portrait since
37.2), 12 quest rewards, 4 anomalies. Enchantments carrying a combat effect: Unholy Ritual (`BG37_900e`)
and Nightmare Inside (`BG26_055e`) Deathrattles. Dark Paradox is handled per Dark Gift variant (`BG36_360t*`).

Out-of-pool minions (`cards/legacy.ts`): the cards most often reported when replaying the fixture logs of
older patches - 33 with a combat handler (Rat Pack, Icky Imp, Imprisoner, Tunnel Blaster, Arid Atrocity,
Kangor's Apprentice, Sneed's Old Shredder, Mecharoo, Security Rover, Imp Mama, Soul Juggler, Scavenging
Hyena, Pack Leader, Swampstriker, Saltscale Honcho, Salty Looter, Ripsnarl Captain, Dozy Whelp, Phaerix,
Mantid Queen, Yu'lon, The Glad-iator, Daggerspine Thrasher, Tough Tusk, Groundshaker, Master of
Realities, Spacefarer, Hunter of Gatherers and five "get a card" effects) and 6 with no combat effect.
Ripsnarl Captain (itself included), Dozy Whelp and Arid Atrocity (Golem = script data 1 x (1 + friendly
minion types that died this combat)) were checked against `bg_hero_reroll_213490.power.log.gz`. Cards whose
ids are missing from the bundled data (pre-2021 logs: `CFM_316`, `GVG_062`, `BGS_025`, ...) stay reported.

Replaying every fixture log, the anonymised `test/sim/fixtures/real-combats.json` and a private set of
275 live fights (Nov 2026, solo and duos; measured with the 37.0.2 card data), 38 of 366 fights are still reported (was 70): 3 of the
275 live fights (Lock and Load after use; was 9) and 35 of 87 fixture-log fights, all of those from three
2020-2022 logs with cards missing from the bundled data. The most likely result was called in 86.6% of
fights (was 85.5%), mean Brier score 0.188 (was 0.198).

## Known simplifications

- Magnetization in combat (Glambot's Satellites) triggers Mechagnome Interpreter and Polarizing
  Beatboxer; Enchanted Sentinel's spell bonus is assumed to be part of the player's
  `TAVERN_SPELL_*_INCREASE` tags and is removed when it dies (magnetized Sentinels are not tracked).
- Hand buffs in combat (Murcules, Winterfinner, Tidehunter, Tidecaller) carry over to minions summoned
  from hand later in the same combat (Diremuck Forager, Bassgill).
- "Improve this permanently" parts are not simulated within a combat (Lurking Leviathan, The Last
  One Standing); current values come from snapshot script data. Tasty Lobster is the exception: every
  trigger (Titus, Deathstrider included) gives 2/1 x (improves + 1) and improves the next one, as the
  Power.log shows (player tag 4803 goes up by one per trigger).
- Eternal Knights (summoned or Reborn) get the knights-dead bonus; a Reborn knight comes back with
  1 + its Health bonus (the bonus is "wherever this is", so it applies after Reborn's 1 Health; not
  confirmed in a log).
- Duos teammate inputs carry almost no player tags and can have stale minion script data (seen in a
  real game: a teammate's golden Tasty Lobster showed 4/2 while the game used 292/146), so values
  derived from them (Tasty Lobster improvements, ...) can be too low for the teammate's board.
- Start of Combat minion order alternates between sides; hero powers/trinkets before minions.
- Reborn minions return as the base card (1 Health) plus "this game" bonuses; summoned "copies"
  keep current stats and granted deathrattles.
- Deity: awakens after X friendly Aberration deaths (the tracker's Secret Deity value, else the Deity
  card's "Deity (X)" script data 1, else `BG_OldGod` data) at the right end of the board when there is
  space; C'Thun splits stats evenly (remainder random). N'Zoth "returns to sleep" when it dies (not
  when its Deathrattle is triggered by another effect) with the stats it had (buffs kept - assumed) and
  reawakens after 3 more Aberration deaths (its script data 2).
- Cards added to hand in combat are only counted (for The Shadow of Doubt, Peggy Sturdybone,
  Timewarped Peggy, 10-card limit) by the "get a card" effects registered with `getsCards` /
  `cardsAddedToHand` (`cards/aberration.ts`); "get a card" effects marked `noCombatEffect` (mostly
  older Beast/Dragon/Elemental/Mech/Murloc cards) do not count.
- Duos: the teammate board joins without Start of Combat; Sandy, Glorious Gloop and Summoning Sphere
  copy from `SimSide.teammate` (they do nothing without it).
- "Make Golden" in combat (Stolen Gold, Yu'lon Sticker, Golden Sandy) adds the card's base stats and
  switches to the golden card's script data.
- Unsupported (reported): Lock and Load and Deadeye when the hero power was used this turn or its
  state is unknown (the removed minion / chosen target is not in the input; unused, they do nothing),
  Cunning Chameleon / Timewarped Graverobber carrying their copied-Deathrattle enchantment
  (`BG37_321e`, `BG37_Giant_825e`: the copied minion is not in the input), the greater Mug of the Sire ("would summon a minion
  that doesn't fit": summons that fail are not all counted) and Thornspike Pauldron (the +X is unknown),
  Festergut. Dark Gift
  enchantments from the "Dark Gifts!" anomaly (Toreth's Blessing, Golemancy, ...) are ignored
  (which enchantment id carries the effect is unknown).
- Mantid Queen counts an all-type minion as one type (the one no other minion has); Titanic Guardian
  ignores Health gains of other Titanic Guardians (two would echo each other forever); Belcher Portrait
  only buffs a minion that survived the hit in which it lost Venomous.
- Battlecries triggered in combat pick random valid targets ("Give a Pirate", "Destroy a friendly
  Undead"); Brann and Timewarped Deios do not stack (the highest applies), Dragon's Eye adds one
  trigger per copy for Dragons.
- Assumptions where the input lacks a value: Wax Warband's X is hero power script data 3 (card
  default 1); Timewarped Stone Drake's shown (X/X) = its script data 1/2, golden doubling included;
  Timewarped Nellie's Ship summons a random Pirate of the owner's Tier or lower (the Discovered crew is
  unknown); Timewarped Magnanimoose copies a random minion of the current opponent's starting board
  (other opponents' warbands are unknown); Timewarped Bristler hands over its Blood Gem stats as
  plain stats (no "Blood Gem played" triggers); Jar o' Gems triggers after every friendly Quilboar
  attack (the card has no numbers; trinket script data 2, when set, is read as "every N attacks");
  Spirit Raptor calls upon the Elements of its `BG22_HERO_001_Buddy_e1..e4` enchantments.
- "Improve this" inside one combat is not simulated for Snarky Portrait and Carrier (values come
  from script data at combat start).
- End-of-turn effects (Insurrectionist's Blade, Blood Goblet) and hero-damage effects (Rewinder
  Portrait, Unearthed Underling) resolve in the shop: their results are in the snapshot.

- Patch 37.2 assumptions: Resilient rounds the halved damage down; Prototype Builder summons its
  Automaton only while it is alive and copies the Bonus Keywords it has at that moment; Defense
  Mechanism picks minions without Divine Shield; Timewarped Replicator needs 2 cards in hand (the combat
  hand holds every card); U'cha's Monkey, Land Upheaver, Tainted Tormentor, Fire-forged Evoker and
  Timewarped Sergeant use the improved values from script data (not improved again during the combat);
  Crypt Crawler's deaths left are script data 3; Ossifier's uses left are script data 2; Ancestral
  Automatons summoned in combat do not raise the count for later ones; Endurer, Reflector and Rot
  ("after you play a Blood Gem" / "cast a Tavern spell on a minion") are treated as shop-only.
- "Whenever a friendly minion gains a Bonus Keyword" fires when a `give*` action adds a keyword the
  minion did not have (Divine Shield regained in combat counts); keywords present at Start of Combat
  or carried by summoned minions do not.

## Unsupported detection (`findUnsupportedCards`)

A card without a handler is reported when it can change a combat:

- minions: a combat mechanic (Deathrattle, Start of Combat, Avenge, Rally, Overkill) or a triggered /
  aura text with combat wording (attacks, kills, dies, takes damage, summon, is Reborn, gains
  Health/stats, ...);
- hero powers / trinkets / rewards / anomalies: Start of Combat / Avenge mechanics or wording, or a
  persistent trigger with combat wording that is not shop-only ("after each combat", "end of your
  turn", "your hero takes damage", "in the Tavern", "you buy/sell/play", ...). For these, "attack" only
  counts as the lower-case verb (the "+2 Attack" stat is not a trigger); stat auras ("have +X")
  count because they also reach summoned minions.

`test/sim/unsupported.test.ts` and `test/sim/cards-gaps.test.ts` pin both directions;
`test/sim/calibration.test.ts` fails if a fixture combat ended with a result predicted under 5% while
nothing was reported.
