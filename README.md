# Abyss Gazer

![CI](https://github.com/tiltedcrowngames/abyss-gazer/actions/workflows/ci.yml/badge.svg)

**[Play now](https://tiltedcrowngames.github.io/abyss-gazer/)**

![Gameplay: The Watcher fighting the horde, taking a weapon evolution and facing the Matriarch](docs/gameplay.gif)

Abyss Gazer is a survival arena game in the style of *Vampire Survivors*, built with plain HTML5 Canvas and ES modules. There are no dependencies and no build step.

You play as **The Watcher**, a hooded creature of the abyss with one enormous eye glowing in the dark of its hood. You only move; your weapons attack on their own. Collect the crystals that enemies drop, pick upgrades when you level up, and stay alive as the swarm grows.

## Features

- **Shafts of light**: light falls through holes far above and lands in an oval pool on the floor. The hero, the enemies, the Matriarch, shots, crystals and pickups light up when they stand in the pool (not behind the shaft) and cast a second shadow away from it, and whatever moves through stirs the dust and the mist. *Mist and lights* in Settings turns it all off
- **Cutscenes** in cut-paper shadow style: the opening, the Matriarch's birth in the middle of the fight, the Boss Rush intro and win, and the normal and Hard endings. The birth plays in every mode, Boss Rush included. All of them can be skipped
- **Cut-paper effects**: every weapon, enemy death, elite, Spitter shot, chest, level up and attack of the Matriarch is drawn as cut paper, in the same style as the figures
- **Death and arrival**: a run starts with The Watcher rising out of the abyss and ends with the abyss taking him back. The defeat screen shows what killed him and how close the run came to the Matriarch
- **Paper-puppet enemies**: every regular enemy is cut into paper pieces (legs, wings, arms, a spout) that turn on their own joints. Crawlers scuttle, flyers flap, brutes stomp and spitters rear their spout before they spit. A hit jolts the whole body, and a kill breaks the foe into its pieces, which tumble away and fade. Elites are puppets of their own, on the same joints
- **Paper-puppet hero**: The Watcher is a paper puppet too, with its own poses and blinking. Each passive adds a piece to its body, and the pieces change at passive levels 3 and 5
- **Phones in portrait**: portrait is the main layout and landscape still works. The joystick starts anywhere except the pause button, the view zoom follows the screen area, the level-up cards stack, the menus compact on short screens, and the HUD keeps clear of notches. On touch screens the whole HUD sits at the top (level, time and pause, the health bar with its number, the weapons in one row), away from the thumb and easy to read on the move, and the Skip button of the cutscenes is in the top left corner
- **Start screen**: *Tap to start* (or *Click or press any key*), so the music and sound start with the first click, tap or key (browsers do not count a gamepad button as one, so with only a gamepad the sound waits for a key or a tap)
- **Faster frames**: one transform per enemy, no per-frame allocations in the enemy poses and sprite lookups, and enemies, crystals, pickups, particles and damage numbers off the canvas are skipped. See the [Benchmark](#benchmark)
- **Upgrade shop**: spend the Ichor you bank at the end of each run on permanent upgrades: Vitality (+10 max HP), Swiftness (+5% speed), Power (+5% damage), Magnetism (+10% pickup radius), Recovery (+0.2 HP per second) and **Second Chance**, which revives you once per run at half health, pushes the foes around you away and leaves you 3 seconds of invulnerability. *Refund all* gives every Ichor back (it asks for a second tap first)
- **Achievements**: 12 goals, each paying Ichor once when it is first earned, and most of them open something: a mode, a difficulty, a cape colour, a head accessory or a hero effect (see the [table](#achievements) below). The Achievements screen lists them with their progress
- **Wardrobe**: dress The Watcher in a cape colour, a head accessory and a hero effect (a wine claw strike, an ink trail or a bone burst). Each one is unlocked by an achievement, and the preview on the screen shows your choice
- **Records**: each mode keeps its own bests. Normal runs: best time, most kills and the first victory. Hard: the same three, kept apart from normal runs. Endless: the longest time and the most Matriarchs killed. Boss Rush: the fastest Matriarch kill. The end screen shows the Ichor gained, damage per weapon and a *New record!* badge; the title shows your bests and your Ichor
- **Save** in the browser: options, Ichor, shop levels, records, achievements and wardrobe choices under one key, with a version number (now 3). Older saves are read and migrated, and a blocked storage (private mode) never stops the game
- **Gamepad**: left stick or D-pad to move, Start to pause, and full menu navigation (A confirms, B goes back)
- **Touch**: a floating joystick appears where your finger lands (anywhere on the screen except the pause button), with a pause button on touch screens
- **Living title screen**: the menu sits inside the opening scene, with the Watcher on his ledge and the Matriarch's eye below. The eye sleeps until you start, then blinks and follows the mouse. The first time the menu opens, the letters of the logo fly in like cut paper and the eye in the A opens and looks around. The scene reacts to the mode in focus: Endless brings the horde, Boss Rush moves closer to the eye, and Hard turns the light red. Each mode shows its own record, or how to unlock it. On an upright phone the buttons are in the lower half, within reach of the thumb. A first Play goes straight into a run with the claw, and two short lines over the game show how to move (on the device you are using) and how to level up; a first Boss Rush opens *How to play*
- **The Matriarch**, the boss at 8:00: the spawner stops, she rises from above and every attack is telegraphed first. She is a paper puppet as well: she sinks into the ground and rises out of it
  - **Aim**: the warnings of the sweep, the slam and the burrow follow you, a little slower than you run. Then they flash and lock, with a sound, and the blow lands there about 0.7 seconds later. A disc never catches a hero who keeps running; the sweep is dodged by crossing back over its line
  - **Sweep**: a thin red line follows you; when it locks it shows the wedge her eye will sweep, then a beam turns 90 degrees
  - **Brood**: a ring of 12 crawlers bursts out around her
  - **Slam**: a hollow circle follows you, locks and fills with blood; when it is full the blow lands, and a shockwave ring spreads from it
  - Two phase changes (at 66% and 33% health) speed her up and add attacks to the cycle; a boss health bar with the phase marks sits under the XP bar
  - **Hunting**: she walks faster (90, up from 40), and only between attacks. If you are more than 600 units away when a pause starts (at most every 6 seconds), she sinks into the ground and a warning disc comes after you; she erupts where it locks, so keep moving
  - **Off-screen arrow**: when she is out of view, an arrow on the edge of the screen points to her
  - Beating her ends the run with a slow-motion death and the victory screen, *The Abyss Blinks*
- **Boss Rush**: from the title, start at 7:30 at level 20 with a random build (three weapons and two to four passives at uneven levels, sometimes with one weapon already evolved), and go straight to the boss. The end screen shows the fight time, and Retry keeps the mode. Link: **[Boss Rush](https://tiltedcrowngames.github.io/abyss-gazer/?mode=bossrush)**
- **Endless**: unlocked by beating the Matriarch. After 8:00 she comes back every 5 minutes, each round with more health and harder hits. From round 2 the rounds take turns: a double sweep, a brute brood and a double burrow. The horde grows every minute past 8:00, and only half of the Ichor earned after 8:00 is kept. When a level-up has only heals and Ichor left to offer, it gives stacking rewards instead, and the Matriarch's chest gives big ones. Only here, foes can drop a **bomb** (at most one a minute, from 1:00 on): it kills every foe on the screen and takes 15% of the Matriarch's max health, but it never kills her
- **Hard**: a switch on the title, unlocked by beating Boss Rush (*Rush Breaker*). It applies to normal runs only. The horde is much denser, elites come every 45 seconds instead of 90, crystals give less XP so the hero levels at a normal pace, hearts drop half as often, foes hit harder, and the Matriarch has a new trick in each phase: a double sweep, a brute brood, then a double burrow. Hard has its own records
- **Starting weapon**: from your second Play on, pick it before a run. Claw Swipe and Gaze Beam are open from the start; evolve any other weapon once and you can start with it too. Retry keeps your pick, and Boss Rush still draws its own build
- Eight weapons that fire on their own, each with 5 levels and an evolution:
  - **Claw Swipe** slashes in an arc at the nearest foe; it reaches farther from level 2, and from level 3 it also swings back the opposite way
  - **Gaze Beam** fires a piercing beam from the drawn eye at the nearest foe
  - **Bone Orbit** keeps bone shards circling you
  - **Tentacle Lash** whips the nearest foe and the one behind you
  - **Blood Nova** bursts a ring of blood that pushes foes away
  - **Vein Pools** opens pools of corrupt blood under foes that keep hurting them
  - **Bone Harpoon** runs a line of foes through, then comes back through them
  - **Brood Eyes** lets out small eyes that hunt foes and burst on them
  - Up to 4 weapons and 4 passives per run
- Eight passives: Thick Hide, Quick Tendrils, Abyssal Pull, Sharp Bone, Many Eyes, Hunger, Racing Pulse (weapons strike 6% faster per level) and Weak Spots (6% chance per level to deal double damage). Sharp Bone and Weak Spots are offered from 1:30 on. With Sharp Bone at level 5 the claw becomes a scythe, and Claw Swipe cuts in one wide slash instead of three
- **Evolutions**: a weapon at level 5 evolves when you also hold its paired passive (at any level). The next level-up always offers the evolution as a gold card, and a chest can give it too. The evolved weapon keeps its slot and gets a new effect (see the table below)
- Four enemy types: Crawler, Flyer, Brute and the **Spitter**, a ranged enemy that keeps its distance and spits acid shots you can dodge
- Foes hit harder as the run goes on: up to twice as hard at 8:00, and two and a half times on Hard
- Elites every 90 seconds (every 45 on Hard), and outside Hard an early crawler elite at 0:40: an evolved form of each enemy with a drawing of its own, much tougher; they hit harder and drop a chest
- **Chests you cannot miss**: a gold beam and rays mark each one, and an arrow on the edge of the screen points to the ones out of view
- Pickups: heal (+30 HP), magnet (pulls every XP crystal on the map), ichor (the shop's currency), chests (a free upgrade plus 25 ichor, announced with a toast) and, in Endless only, the bomb (clears the screen)
- Special waves at 2:00, 4:00, 6:00 and 7:30, each in small bursts a few seconds apart: rings of crawlers, flyer swarms from one side, brute pairs, and a mixed final wave
- Weapon and passive icons on the level-up cards and in the HUD slots
- Continuous spawner that ramps up over time, gently until the middle of the run
- Contact damage and HP, with XP crystals that fly to you; old crystals merge into bigger ones to keep the map readable
- Level-up cards: choose 1 of 3 upgrades (a new weapon, a weapon level or a passive); in Endless, once everything is maxed, 1 of 4 small bonuses
- Title screen, HUD, game over, and a pause screen with the run's weapons, passives and the hero's numbers
- Auto-pause when the tab loses focus
- Impact: white hit flash, damage numbers (bigger for hits of 50 or more), a short, eased hit-stop on elite kills, screen shake, death particles and bone chips, ground stains that fade in 4 seconds
- Level-up slow motion (0.3 seconds at a quarter speed, with the hero invulnerable), and a red low-health vignette that pulses when HP is under 25%
- Level-up cards slide in
- Settings screen, on the title and pause screens: Master, Music and Effects volumes; Screen shake, Reduced motion, Damage numbers, Mist and lights, and Show FPS toggles; Fullscreen. Saved in the browser. Reduced motion is off by default; when it is on, there is no screen shake, the level-up cards do not slide, the pulses stop, and the puppets move with calmer, smaller motion

### Evolutions

| Weapon | Passive | Evolution | What changes |
| --- | --- | --- | --- |
| Claw Swipe | Sharp Bone | Rending Talons | Your claws sweep a full circle around you. |
| Gaze Beam | Many Eyes | Thousand Gaze | Five piercing beams strike the nearest foes. |
| Bone Orbit | Thick Hide | Ossuary Ward | Six bone shards orbit you, and a shard that touches an enemy shot clears it. |
| Tentacle Lash | Quick Tendrils | Writhing Mass | Eight lashes: the four straight ones and four diagonal ones. |
| Blood Nova | Hunger | Crimson Tide | Two blood rings. Each foe a ring hits heals you a little. |
| Vein Pools | Abyssal Pull | Abyssal Maw | Four pools open under foes and pull them toward their centre. |
| Bone Harpoon | Weak Spots | Leviathan Hooks | Three great harpoons run through everything, both ways. |
| Brood Eyes | Racing Pulse | Ravenous Brood | Six eyes hunt at once, and each one bursts on two foes. |

### Achievements

Each achievement pays its Ichor once (from 50 to 150). *Untouched* pays Ichor only.

| Achievement | Goal | Unlocks |
| --- | --- | --- |
| Matriarch Slain | Defeat the Matriarch | Endless mode |
| Rush Breaker | Defeat the Matriarch in Boss Rush | Hard difficulty |
| First Evolution | Evolve a weapon | Bone cape colour |
| Thousandfold | Kill 1,000 foes in one run | Wine cape colour |
| Nothing Left to Buy | Buy every upgrade | Abyss cape colour |
| Hard Won | Win on Hard | Old Gold cape colour |
| Fully Grown | Win with four passives at level 5 | Bone Crown |
| Twenty Minutes Deep | Survive 20 minutes in Endless | Horns |
| Elite Hunter | Slay 50 elites | Wine Claw strike |
| Every Shape | Evolve every weapon | Ink Trail |
| Bare Handed | Win with no upgrades bought | Bone Burst |
| Untouched | Take no damage in the first 3 minutes | Nothing (Ichor only) |

## Sound

Every sound effect is synthesized in the browser: 47 effects are rendered once with `OfflineAudioContext`, and each one is brought to a set loudness, measured without the lows a phone's speaker cannot play. Every attack of the Matriarch, every item and every cutscene has its own sounds. Five of them (her roar, her death, her sweep, the chest and the opening eye) then give way to recorded versions, made with Suno and layered with reverb (`assets/sfx/`). The menus, the runs and the Matriarch's fight have their own music tracks, made with Suno (`assets/music/`), that loop on bar lines, cross-fade into each other, duck under the menus and drop for a moment under the Matriarch's roar. A lookahead sequencer that generates music live in D Phrygian covers any moment whose track is still loading or failed, with layers that join at minutes 0, 1, 3 and 6 and a heavier boss theme at 132 BPM; `?music=live` keeps it on everywhere. Repeated sounds are limited to 4 per 50 ms with a little pitch variation, gem pickups climb a semitone when chained, and a heartbeat plays below 25% health. Audio starts on the first click or key press, as browsers require.

## Technical highlights

- Fixed-step loop with a frame cap
- Spatial hash grid for collisions
- Swap-remove object pools (450 enemies, 1200 gems, 200 pickups, 200 enemy shots, 32 vein pools)
- Seeded RNG (mulberry32), so a run can be repeated with `?seed=N`
- Pure game logic tested in Node with `node:test`; the DOM and canvas stay out of it
- Headless balance simulator: bots play full runs in Node for normal runs, Boss Rush and Endless (`tools/sim.js`, with the CLI in `tools/simulate.mjs`), and balance tests pin the level curve and the time to the first level-up

## Architecture

`src/main.js` is the entry point: it runs the loop, switches the screens and reads and writes the save. The rules in `src/game` read the balance tables in `src/data` and write the world and its events. `fx`, `render`, `audio` and `ui` read that world and its events to draw, play or show them (the dotted arrows; the solid ones are calls and imports). `src/game/combat.js` also imports the pose maths from `src/render/puppetpose.js`.

```mermaid
flowchart LR
  main["main.js: loop, screens, save"]
  core["core: camera, input, save, settings"]
  data["data: balance and content tables"]
  game["game: rules, weapons, boss, shop"]
  render["render: drawing, sprites, puppets"]
  fx["fx: particles, numbers, shake"]
  audio["audio: sound effects and music"]
  ui["ui: DOM screens and HUD"]

  main --> core
  main --> data
  main --> game
  main --> render
  main --> fx
  main --> audio
  main --> ui
  game --> data
  game --> core
  game -. "world and events" .-> render
  game -. "world and events" .-> fx
  game -. "world and events" .-> audio
  game -. "world and events" .-> ui
  core --> data
  render --> data
  render --> fx
  fx --> core
  ui --> data
  ui --> game
  ui --> core
```

## Controls

| Action | Keys |
| --- | --- |
| Move | `W` `A` `S` `D` or Arrow keys |
| Pause | `Esc` or `P` |
| Pick a level-up card | `1` to `4` (the cards on screen), or `Left` / `Right` + `Enter`, or click |
| Mute | `M` |

With a gamepad: left stick or D-pad to move, Start to pause, D-pad to move between buttons, left and right to move the Settings sliders, A to confirm, B to go back. On a touch screen, drag to move and tap **II** to pause.

## Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Tests

```bash
node --test "tests/*.test.js"
```

Requires Node.js 22 or newer. CI runs `node --test` on Node 24 for every push and pull request. Game logic in `src/core`, `src/data` and `src/game` never touches the DOM or the canvas, so it runs in Node.

## Balance simulation

```bash
node tools/simulate.mjs --bot dodger --seeds 1,2,3 --mortal
```

For each seed it prints the level reached at each minute, the time of the first level-up, when the hero died, the kill count and the damage per weapon. Bots: `circle`, `skirmish`, `dodger`, `kite`, `flee`, `still` and `survivor`. Without `--mortal` the hero is invincible. Every mode is headless and writes no files.

| Option | What it runs |
| --- | --- |
| `--bossrush` | A Boss Rush fight (from her arrival to her death), one row per seed |
| `--full` | A normal run from 0:00 until the Matriarch dies, the hero dies or 15 minutes pass, then "won X of Y seeds". Add `--hard` to play it on Hard |
| `--endless` | An Endless run, one row per seed with the Matriarchs killed and the fight lengths. `--minutes N` sets its length (default 20) |
| `--shop max` | Buys every shop upgrade to its maximum level, in any mode (the default is `none`) |

Boss Rush has its own mode, which reports the fight length (from the Matriarch's arrival to her death):

```bash
node tools/simulate.mjs --bossrush --bot circle --seeds 1,2,3,4,5
```

Add `--shop max` to any mode to play with every shop upgrade bought. With it, the mortal `dodger` bot reaches 8:00 on 2 of seeds 1 to 5; without it, on 1 of them, and dies between 207 and 381 s on the others.

The Matriarch has 4080 health, and up to 6120 as you buy shop upgrades. With the mortal `survivor` bot and the full shop, 12 normal runs gave fights of 39 to 83 seconds. In Boss Rush she always has 3672, and the invincible `circle` bot gives fights of 52 to 117 seconds, depending on the build:

| Seed | Build | Fight |
| --- | --- | --- |
| 1 | Vein Pools 4, Claw Swipe 4, Blood Nova 4 | 78.0 s |
| 2 | Vein Pools 3, Bone Orbit 5, Gaze Beam 4 | 108.4 s |
| 3 | Abyssal Maw, Claw Swipe 3, Tentacle Lash 3 | 64.5 s |
| 4 | Ravenous Brood, Bone Orbit 3, Gaze Beam 3 | 52.3 s |
| 5 | Vein Pools 4, Bone Harpoon 4, Gaze Beam 4 | 80.6 s |

## Benchmark

```bash
node tools/bench.mjs --seconds 15
```

It serves the folder, opens the game in a real Chrome window on a stress run (450 enemies kept alive) and reads the game's own frame timing once per second. Options: `--seed N`, `--headless`, and `--profile`, which also prints the functions that take the most time. `CHROME_PATH` sets the browser.

Measured in December 2026 on the development laptop (Intel UHD graphics, 1584x805 canvas, DPR 1), with little else running:

| Enemies alive | When it happens | FPS (average) | Drawing per frame |
| --- | --- | --- | --- |
| 150 | the busiest minutes of a normal run | 67 | 4.6 to 5.0 ms |
| 450 | the limit, reached on Hard | 44 | 9.2 to 9.8 ms |

*Mist and lights* off in Settings gives about 6 FPS back at 150 enemies. Other busy programs on the same machine bring all of this down, so compare runs made under the same conditions.

## Debug switches

Add these to the URL:

- `?debug=1` shows a panel with FPS, frame time, entity counts, and buttons for Invincible, +1 minute, Level up, Boss (jumps the clock to 7:59), Elite (spawns an elite next to you) and All weapons (gives every weapon at level 5)
- `?seed=N` fixes the random seed, so a run can be repeated
- `?mode=bossrush` skips the start screen and opens the title with the Boss Rush button focused (the run starts on a click, because browsers only allow sound after one)
- `?cloud=test` turns on the save in the player's account with a stand-in that lives in the browser (see [Save data](#save-data))
- `?ads=test` turns on the ads and the *Remove Ads* purchase with stand-ins: a placeholder ad with a countdown and a store that charges nothing (see [Ads](#ads))
- `?cutscene=win`, `hard`, `rush` or `rushwin` plays that scene after the opening click
- `?music=live` plays the generated music instead of the recorded tracks
- `?stress=1` starts a stress run straight away: 450 enemies kept alive, spawner off, hero invincible

## Ads

The site has no ads, and without an ad service none of this is on screen. The rules are ready for a mobile build, and `?ads=test` shows them with stand-ins (`src/ads/simulated.js`):

- **Rewarded ads**, always the player's choice: come back once per run with half the life and the foes pushed away for 2 seconds, reroll the level-up cards after the run's free reroll (once per card screen), or double the Ichor of the run on the end screen
- **Full-screen ad** between runs: only after *Continue* on the end screen, never after the player's first run, at most once every 3 finished runs, and never within a minute of play of a rewarded ad
- **Remove Ads**, one payment in Settings, ends the full-screen ads and keeps the rewarded ones. *Restore Purchases* brings it back on a new device
- An ad that fails, never answers or is closed early gives no reward, and the game goes on

A real service and store plug into `createAds` (`src/ads/ads.js`) with the functions described at the top of `src/ads/simulated.js`.

## Save data

The progress is kept in the browser. *Settings*, *Save data* shows where it is and deletes it.

The Android app can also keep a copy in the player's Google Play Games account (`src/cloud/`). If the account has a save this device has not seen, the game shows both and asks which one to keep; until then nothing is sent and nothing is replaced. The sound and screen options, the purchase and the ad counts never leave the device. `?cloud=test` shows it with a stand-in account that starts with a save from another device.

## Project structure

```
index.html            page shell and canvas
style.css             screen and HUD styles
privacy.html          privacy policy, linked from Credits; terms.html (terms of use) and delete-data.html (how to delete
                      data) sit beside it, and page.css styles the three
src/
  main.js             entry point: loop, screens, sprite loading
  core/               engine basics: camera, keyboard, gamepad, touch, loop, grid, object pool, seeded RNG, save, settings,
                      retry with growing waits, the app around the page
  data/               balance and content tables: weapons, passives, enemies, items, waves, boss, shop, achievements, cosmetics
  game/               game rules: world step, player, enemies, combat, pickups, level-up, boss, Boss Rush and Endless setup,
                      Hard, shop, achievements, end-of-run results, title crowd
  game/weapons/       one module per weapon
  render/             drawing, sprite cache, hero pose, paper puppets (poses, baked walk frames, the hero's passive pieces)
  ui/                 DOM screens: start, title, starting weapon, HUD, cards, pause, game over, settings, upgrades, achievements, wardrobe,
                      credits, how to play, touch joystick, gamepad focus, debug panel
  ads/                ads and the Remove Ads purchase: when a full-screen ad is due, the one door to the ad service and
                      the store, and the stand-ins for tests
  cloud/              the save in the player's account: what is sent, when to ask which save to keep, the Play Games
                      account of the Android app and a stand-in for tests
  fx/                 visual effects: time freeze and slow motion, particles, decals, damage numbers, shake
                      (pure and tested; they read world events and never write to the world)
  audio/              sound: cue rules (pure and tested), synthesized effects, music tracks and live music
assets/               procedural SVG sprites and logo (generated), assets/music/ (the three music tracks), assets/sfx/ (the recorded sounds), assets/icons/ (weapon and passive icons),
                      assets/parts/ (the enemies, the hero and the Matriarch cut into puppet pieces)
tools/                generate_art.py (art generator), generate_cutscene_art.py (the layers of the cutscenes), screenshot.mjs (README screenshot tool), record_gif.mjs (gameplay GIF
                      recorder), bench.mjs (frame-time bench), benchstats.mjs (its pure helpers), cdp.mjs (shared browser helpers),
                      captura.py (headless capture that checks the game draws), sim.js (headless balance simulator),
                      simulate.mjs (its CLI)
tests/                node:test suites
docs/                 images and GIFs used in this README
.github/workflows/    CI: runs node --test on push and pull request
```

## Art

Every sprite, and the logo, is a procedural SVG generated by:

```bash
python tools/generate_art.py
```

It also cuts each enemy, the hero and the Matriarch into puppet pieces under `assets/parts/` (one SVG per piece and a JSON with the joints and drawing order), and checks that the pieces, put back in order, rebuild the sprite byte for byte.

The script uses Python 3 and only the standard library, with fixed seeds, so the output is reproducible. Sprites and puppet walk frames are baked into offscreen canvases the first time they are drawn at a zoom, and rebaked after a resize or DPR change, so each frame only copies them.

## Roadmap

| Version | Goal | Status |
| --- | --- | --- |
| v0.1 | Playable foundation: hero, 3 enemies, 2 weapons, 6 passives, title, HUD, pause, game over | Done |
| v0.2 | Full arsenal: 4 more weapons, a ranged enemy, elites and chests, more pickups, special waves, weapon icons | Done |
| v0.3 | Impact and sound: hit flash, damage numbers, hit-stop, screen shake, particles, synthesized sound effects and music, settings | Done |
| v0.4 | Boss and Boss Rush: The Matriarch with telegraphed attacks and phases, victory screen, boss music, Boss Rush mode | Done |
| v0.5 | Meta progression and platforms: save, shop, records, new title and screens, gamepad, touch joystick | Done |
| v0.6 | Evolutions, the hunting Matriarch (faster, burrows toward distant heroes), off-screen boss arrow | Done |
| v0.7 | Paper-puppet enemies, phones in portrait, start screen, faster frames | Done |
| v0.9 | Paper-puppet hero and Matriarch (passives on the hero's body), 12 achievements, Endless, Hard, the Wardrobe | Done |
| v1.0 | Cutscenes, cut-paper effects, arena light and mist, new menus, sounds for every weapon, random Boss Rush builds, save data screen | Built, in final playtest |
| Android | The game as an Android app that plays offline, with the save in the player's Google Play Games account | In progress |

## License

Copyright (c) 2026 Tilted Crown. All rights reserved. The code is public to read, not to reuse: see [LICENSE](LICENSE).
