# Tavern Lens — Hearthstone Battlegrounds overlay

Tavern Lens is a desktop overlay for **Hearthstone Battlegrounds** (solo and duos), in the spirit of
Firestone and Hearthstone Deck Tracker. It reads the game's own log file — no memory reading, no
injection — and draws a transparent, click-through layer on top of the game.

> Windows only (Windows 10/11). Tested against recorded real Battlegrounds games (HearthSim test data) and
> in real games on Windows.

## Features

| In game | What it shows |
| --- | --- |
| **Hero pick ranking** | Above each offered hero: its rank among the offer (#1 gets a crown and "Best pick"), expected placement, the tribes it does best and worst with, and a short "How to play" note. Tick the lobby's tribes on the tribe picker (11 emblems, mouse only) and the heroes are re-ranked for this lobby; once the game reveals the tribes they are used automatically. More numbers on hover. |
| **Trinket pick ranking** | Above each offered trinket (lesser and greater): the game's own card, its rank by average placement, pick rate, a check or warning for the tribes it needs in this lobby (a trinket whose tribe is missing ranks last) and how to play it. |
| **Opponents panel** | Every player by leaderboard place: hero, health + armor, tavern tier, triples, last board seen, last result against you, next-opponent highlight. Hover a row to see that board as the game's cards with their current stats; click a row for trinkets, tier timings and health history. |
| **Battle odds** | One compact plaque: win / tie / loss, average damage, lethal chance when there is any, and the actual result afterwards (it stays through the next shop as "Last battle"). When the boards contain effects the simulator doesn't model, the odds are greyed out behind "Unreliable: N effects not simulated" (the cards are listed on hover) instead of being shown as confident numbers. |
| **Comps** | A small "Comps" plaque in the top-left corner that opens into this patch's comps for the lobby's tribes (tier, core minions; click one for its objective, tips, when to commit and add-ons). **Comp tracker:** the plaque says which comp your board and hand are heading to ("Heading to: Ooze Aberrations · 2/5 core", with the missing core minions; a close second candidate too). It matches core minions (worth most) and add-ons, golden copies count as the normal card, only comps of the lobby's tribes, and it needs two core minions or a core minion plus an add-on, so nothing shows at hero pick or on the first turns. Pin a comp to follow it instead: its progress and when to commit. On the companion's Comps page you can pin one any time (pins are saved in the settings, so the overlay picks them up at once): outside a game it becomes *your comp*, used in every game where its tribe is in the lobby (× on the plaque turns it off for one game); during a game, or from the pin button in the overlay's list, the pin is for that game only. **Shop highlights:** a glowing gold ring and a star on Bob's minions that belong to that comp (strong for core, lighter for add-ons) and their names on the plaque ("In shop: Felboar"), recruit phase only. **Comps at hero pick:** once the lobby's tribes are known, the top 3 comps for the lobby on the left of the hero picker. Each has its own toggle in Settings → Overlay (*Comp tracker*, *Shop highlights*, *Comps at hero pick*). |
| **Counters** | A small panel beside the game's refresh button: your APM (shop actions per minute: live during the shop, the last shop during combat; game average on hover), Blood Gem stats, Beetle stats, extra (or overdrawn) Gold next turn and free refreshes. Each appears only when it applies. |
| **Lobby and session plaque** | One small plaque: turn, the lobby's tribes, your hero's expected placement in this lobby, an optional tier-up pace chip (Settings → *Tier-up timing*, off by default; "on curve" / "1 turn behind" / "2 turns ahead" against the median tier-up turns of your own top-4 games with this hero, or with any hero; shown only when your history backs it), the anomaly; games today, average and recent placements. Details on hover (the pace chip lists the usual turn per tier next to this game's). |
| **Post-match summary** | Placement, final board as the game's cards, tier timings, an APM graph (shop actions per minute per turn, with the game average), a small health graph (your health + armor per turn against the other players' faint lines, the fights that cost the most marked in red with turn, opponent and damage on hover; team health in Duos), combat timeline with predicted vs. actual results, on a scroll docked at the right edge. Closes with its button, any overlay hotkey, or by itself after 40 s (paused while hovered). |

The **companion window** (tray icon → *Open Tavern Lens*) has six pages: **Overview** (the current game, recent
games and today), **Matches** (history and statistics), **Heroes** and **Trinkets** (ranked lists with a tribe
filter that re-ranks them for a lobby, per-tribe effects, your own record and "How to play" notes), **Comps** (this patch's strong boards with
their key minions, a short tip, when to commit and their average placement, filtered by lobby tribes; during a game,
*Pin* makes one the overlay's target comp) and
**Settings** (with setup checks, diagnostics and about). A **demo mode** replays a recorded game so you can see everything
without launching Hearthstone.

### Screenshots

The overlay screenshots come from the browser demo, which draws a placeholder game behind the overlay.
Minions, trinkets and heroes are drawn with the game's own card renders and art from HearthstoneJSON; with
card images turned off they fall back to cards drawn from the card data.

| | |
| --- | --- |
| ![Hero pick](docs/screenshots/overlay-hero-selection-lobby.jpg) Hero pick: heroes ranked for the lobby's tribes, top comps for the lobby | ![Trinket pick](docs/screenshots/overlay-trinket-pick.jpg) Trinket pick: ranked offer, missing-tribe warning |
| ![Recruit phase](docs/screenshots/overlay-recruit.jpg) Recruit phase: comp tracker with shop highlights, last battle, leaderboard panel, lobby and session plaque | ![Opponent board](docs/screenshots/overlay-opponent-hover.jpg) Hovering an opponent: their board as cards |
| ![Pinned comp](docs/screenshots/overlay-comp-pinned.jpg) A pinned comp: progress, when to commit, its minion marked in the shop | ![Comps page](docs/screenshots/companion-comps.jpg) Companion: comps for the lobby, pin one for this game |
| ![Battle odds](docs/screenshots/overlay-combat.jpg) Battle odds with the actual result | ![Unreliable odds](docs/screenshots/overlay-combat-unreliable.jpg) Odds flagged as unreliable |
| ![Post-match summary](docs/screenshots/overlay-game-over.jpg) Post-match summary | ![Companion overview](docs/screenshots/companion-overview.jpg) Companion: overview |
| ![Heroes](docs/screenshots/companion-heroes.jpg) Companion: heroes ranked for a lobby | ![Trinkets](docs/screenshots/companion-trinkets.jpg) Companion: trinkets |

More in [`docs/screenshots/`](docs/screenshots/); regenerate them with `node docs/screenshots/capture.mjs`
while `npm run demo:web` is running.

## Install & run

Requirements: Windows 10/11, Hearthstone installed, Node.js 22+ (to build from source).

```bash
cd hs-battlegrounds-overlay
```

```bash
npm install
```

```bash
npm run dev
```

To build an installer (`release/`):

```bash
npm run dist:win
```

CI (`.github/workflows/tavern-lens.yml`) also builds the Windows packages, uploads them as
workflow artifacts and publishes them to the rolling
[`tavern-lens-latest` release](https://github.com/lukaslindeberg/Claude/releases/tag/tavern-lens-latest). The packages are unsigned, so Windows SmartScreen will warn on
first launch.

### Updates

Every CI build gets a new version (`1.0.<build number>`). The Windows installer version checks that release
at start-up, after every game and every four hours, downloads a newer build in the background and installs it between games: it restarts by itself
45 s after a game ends (after the post-match summary), never during a game; Settings → *Install updates between
games* turns that off, and then it installs when Tavern Lens quits (or right away: tray → *Restart to update*, or
About → *Restart now*). The portable
build can't replace itself: About shows when a newer version is out, with a download button.

### First launch

1. Tavern Lens finds your Hearthstone install (registry / default paths; you can pick it manually in
   Settings), enables Hearthstone's `Power` log in `log.config` and lifts Hearthstone's 10 MB log limit
   (`[Log] FileSizeLimit.Int=-1` in `client.config` in the install folder; without it Hearthstone stops
   writing `Power.log` partway through long games). **If Hearthstone was already running, restart it
   once** so these settings take effect. If the app can't write `client.config` (folder permissions),
   add those two lines to it by hand.
2. Start a Battlegrounds game. The overlay appears over the game window while Hearthstone is focused.
3. Hotkeys (active while Hearthstone is in front): `Ctrl+Shift+H` toggle overlay, `Ctrl+Shift+O`
   opponents panel (configurable).

Hearthstone must run in windowed or borderless ("fullscreen window") mode for any overlay to be visible.

## How it works

```
Power.log ──► log tailer ──► BgTracker (parser + entity store + BG rules) ──► BgGameState / events
                (main)            src/core/log, game, bg                          │ IPC
                                                                                  ▼
             history.json ◄── match records             overlay + companion windows (React)
                                                                    │
                                                         battle simulator (Web Worker, src/core/sim)
```

- **`src/core/log`, `src/core/game`, `src/core/bg`** — streaming `Power.log` parser, entity/tag store and the
  Battlegrounds tracker (players, leaderboard, boards seen at combat start, combat results, tribes,
  anomaly, duos teammates, match records). See `src/core/bg/README.md` for the log quirks it handles.
- **`src/core/sim`** — an original Monte-Carlo combat simulator with a per-card effect registry. See
  `src/core/sim/README.md` for coverage and how to add cards.
- **`src/core/cards`** — card data for the current patch (bundled: 37.2.0, build 258741), generated from HearthSim's
  [hsdata](https://github.com/HearthSim/hsdata) (`CardDefs.Bacon.xml`), refreshed at runtime when a new
  Hearthstone build ships. Regenerate the bundled copy with `npm run cards`.
- **`src/main`** — Electron main process: Hearthstone discovery, `log.config`, log tailing, game-window
  tracking (PowerShell helper), tray, hotkeys, persistence, demo mode,
  hero stats.
- **`src/renderer`** — React overlay widgets and the companion window.

### Data sources

- Card data: HearthSim hsdata (bundled + auto-refresh).
- Card art: [HearthstoneJSON](https://hearthstonejson.com/) image CDN (can be turned off in Settings).
- Comp guides: a bundled list (`src/core/cards/data/comps.json`, 19 comps based on HSReplay's comp tier list of
  December 2026, patch 37.2, notes in our own words) with Firestone's comp statistics (average placement) matched
  onto it where a Firestone comp clearly is the same comp (both sides share at least half of their specific core
  minions; otherwise no placement is shown). When a new patch rotates a quarter or more of the bundled core
  minions out of the pool, Firestone's public community comp strategies (refreshed every 6 hours, tip authors
  credited) are shown instead until the bundled list is updated.
- Hero stats: your own match history, plus optional community statistics from Firestone's public data
  files (Settings → *Community hero stats*). Firestone's files have no tier-up timings, so the tier-up
  pace chip uses your own history only.
- Test fixtures and the demo game: [HearthSim hsreplay-test-data](https://github.com/HearthSim/hsreplay-test-data) (CC0).

All match history stays on your machine (`%APPDATA%/Tavern Lens`).

## Reporting a problem

Tavern Lens keeps a rotating log of what it sees and does (`logs/tavern-lens.log`) and a record of every
simulated combat with its actual outcome (`logs/sim-cases.jsonl`) in its data folder. After playing, open
Tavern Lens → **About → Diagnostics → Export diagnostics**: it saves one `TavernLens-diagnostics-….zip` to
your Desktop with the logs, settings, recent matches and (optionally) your latest Hearthstone `Power.log`.
Attach that zip to a bug report. It contains your BattleTag and your opponents' names. Turn on
**Verbose logging** there to capture more detail while reproducing a problem.

## Development

```bash
npm test
```

```bash
npm run typecheck
```

`npm run demo:web` serves the UI in a normal browser with sample scenes
(`?scene=heroSelection|trinketPick|recruit|combat|gameOver|replay&window=overlay|settings`).

## Known limitations

- Hearthstone's log has no MMR, so rating tracking is manual.
- Hearthstone's log does not list the lobby's tribes. On Windows, Tavern Lens reads them from the hero-pick
  screen (the tribe banner under "Choose a Hero", or the "In this game" panel) with Windows' built-in text recognition (English game client; only the
  Hearthstone window is captured, nothing is saved or sent). Elsewhere, or if that fails, tick them on the
  hero-pick tribe picker, or wait until they are inferred from the minions offered in the shop (turn 1–2).
- Lobby-adjusted placements add up one-tribe-at-a-time community statistics, so they are estimates.
- The simulator implements the in-combat effects of 114 of the 278 current-pool minions (patch 37.2.0);
  the other 164 were checked one by one and have no effect inside combat (their stats and keywords are
  simulated). Trinkets, hero powers, quest rewards and anomalies are modelled except Lock and Load /
  Deadeye after use and two greater trinkets; Cunning Chameleon's and Timewarped Graverobber's copied
  Deathrattles and older cards missing from the card data aren't. Results involving them are marked
  *unreliable* and list the cards (3 of 275 live fights with the 37.0.2 data). Start-of-combat ordering
  between the two sides is a best estimate, and Resilient ("takes half damage when attacked") is
  assumed to round down.

Tavern Lens is a fan project, not affiliated with or endorsed by Blizzard Entertainment.
