# Abyss Gazer

![CI](https://github.com/lukinhasoking129/HTML-Game/actions/workflows/ci.yml/badge.svg)

**[Play now](https://lukinhasoking129.github.io/HTML-Game/)**

![Gameplay at 3:22: The Watcher with eight weapons and passives against paper-puppet crawlers, flyers, spitters and brutes, with an elite brute and an elite spitter in their auras](docs/screenshot-v0.7.png)

Abyss Gazer is a survival arena game in the style of *Vampire Survivors*, built with plain HTML5 Canvas and ES modules. There are no dependencies and no build step.

You play as **The Watcher**, a hooded creature of the abyss with one enormous eye glowing in the dark of its hood. You only move; your weapons attack on their own. Collect the crystals that enemies drop, pick upgrades when you level up, and stay alive as the swarm grows.

## Features (v0.7)

- **Paper-puppet enemies**: every regular enemy is cut into paper pieces (legs, wings, arms, a spout) that turn on their own joints. Crawlers scuttle, flyers flap, brutes stomp and spitters rear their spout before they spit. A hit jolts the whole body, and a kill breaks the foe into its pieces, which tumble away and fade. Elites use the same puppets at their size
- **Phones in portrait**: portrait is the main layout and landscape still works. The joystick starts anywhere except the pause button, the view zoom follows the screen area, the level-up cards stack, the menus compact on short screens, and the HUD keeps clear of notches
- **Start screen**: *Tap to start* (or *Click or press any key*), so the music and sound start with the first click, tap or key (browsers do not count a gamepad button as one, so with only a gamepad the sound waits for a key or a tap)
- **Faster frames**: one transform per enemy, no per-frame allocations in the enemy poses and sprite lookups, and enemies, crystals, pickups, particles and damage numbers off the canvas are skipped. A stress run with 450 enemies averages 72 to 74 FPS on the development laptop when nothing else is running (see [Benchmark](#benchmark))
- **Upgrade shop**: spend the Ichor you bank at the end of each run on permanent upgrades: Vitality (+10 max HP), Swiftness (+5% speed), Power (+5% damage), Magnetism (+10% pickup radius), Recovery (+0.2 HP per second) and **Second Chance**, which revives you once per run at half health with 2 seconds of invulnerability. *Refund all* gives every Ichor back (it asks for a second tap first)
- **Records**: best time, most kills and the first victory for normal runs, and the fastest Matriarch kill in Boss Rush. The end screen shows the Ichor gained, damage per weapon and a *New record!* badge; the title shows your bests and your Ichor
- **Save** in the browser: options, Ichor, shop levels and records under one key, with a version number and a migration from the v0.4 save. A blocked storage (private mode) never stops the game
- **Gamepad**: left stick or D-pad to move, Start to pause, and full menu navigation (A confirms, B goes back)
- **Touch**: a floating joystick appears where your finger lands (anywhere on the screen except the pause button), with a pause button on touch screens
- New title screen with the logo and enemies circling the hero, plus Credits and a one-time *How to play* that shows the controls of the device you are using
- **The Matriarch**, the boss at 8:00: the spawner stops, she rises from above and every attack is telegraphed first
  - **Sweep**: a red line marks where her eye will fire, then a beam turns 90 degrees
  - **Brood**: a ring of 12 crawlers bursts out around her
  - **Slam**: a circle marks your spot, then a shockwave ring spreads from it
  - Two phase changes (at 66% and 33% health) speed her up and add attacks to the cycle; a boss health bar with the phase marks sits under the XP bar
  - **Hunting**: she walks faster (90, up from 40), and only between attacks. If you are more than 600 units away when a pause starts (at most every 6 seconds), she sinks into the ground and a warning disc appears where you stand; she erupts from the disc, which does not follow you, so keep moving
  - **Off-screen arrow**: when she is out of view, an arrow on the edge of the screen points to her
  - Beating her ends the run with a slow-motion death and the victory screen, *The Abyss Blinks*
- **Boss Rush**: from the title, start at 7:30 at level 20 with Claw Swipe, two seeded weapons at level 4 and two passives at level 3, and go straight to the boss. The end screen shows the fight time, and Retry keeps the mode. Link: **[Boss Rush](https://lukinhasoking129.github.io/HTML-Game/?mode=bossrush)**
- Six weapons that fire on their own, each with 5 levels and an evolution:
  - **Claw Swipe** slashes in an arc at the nearest foe; from level 3 it also swings back the opposite way
  - **Gaze Beam** fires a piercing beam from the drawn eye at the nearest foe
  - **Bone Orbit** keeps bone shards circling you
  - **Tentacle Lash** whips the nearest foe and the one behind you
  - **Blood Nova** bursts a ring of blood that pushes foes away
  - **Vein Pools** opens pools of corrupt blood under foes that keep hurting them
  - Up to 4 weapons and 4 passives per run
- Six passives: Thick Hide, Quick Tendrils, Abyssal Pull, Sharp Bone, Many Eyes, Hunger
- **Evolutions**: a weapon at level 5 evolves when you also hold its paired passive (at any level). The next level-up always offers the evolution as a gold card, and a chest can give it too. The evolved weapon keeps its slot and gets a new effect (see the table below)
- Four enemy types: Crawler, Flyer, Brute and the new **Spitter**, a ranged enemy that keeps its distance and spits acid shots you can dodge
- Elites every 90 seconds: bigger, much tougher, they hit harder and drop a chest
- Pickups: heal (+30 HP), magnet (pulls every XP crystal on the map), ichor (the shop's currency), and chests (a free upgrade plus 25 ichor, announced with a toast)
- Special waves at 2:00, 4:00, 6:00 and 7:30: rings of crawlers, flyer swarms from one side, a brute pack, and a mixed final wave
- Weapon and passive icons on the level-up cards and in the HUD slots
- Animated hero with idle bob, blinking and facing
- Continuous spawner that ramps up over time
- Contact damage and HP, with XP crystals that fly to you; old crystals merge into bigger ones to keep the map readable
- Level-up cards: choose 1 of 3 upgrades (a new weapon, a weapon level or a passive)
- Title screen, HUD, pause, game over
- Auto-pause when the tab loses focus
- Impact: white hit flash, damage numbers (bigger for hits of 50 or more), a short, eased hit-stop on elite kills, screen shake, death particles and bone chips, ground stains that fade in 4 seconds
- Level-up slow motion (0.3 seconds at a quarter speed, with the hero invulnerable), and a red low-health vignette that pulses when HP is under 25%
- Level-up cards slide in
- Settings screen, on the title and pause screens: Master, Music and Effects volumes; Screen shake, Reduced motion, Damage numbers and Show FPS toggles; Fullscreen. Saved in the browser. Reduced motion is off by default; when it is on, there is no screen shake, the level-up cards do not slide, the pulses stop, and the enemy puppets walk with calmer movement

### Evolutions

| Weapon | Passive | Evolution | What changes |
| --- | --- | --- | --- |
| Claw Swipe | Sharp Bone | Rending Talons | Three curved claws sweep a full circle around you. |
| Gaze Beam | Many Eyes | Thousand Gaze | Five piercing beams strike the nearest foes. |
| Bone Orbit | Thick Hide | Ossuary Ward | Six bone shards orbit you, and a shard that touches an enemy shot clears it. |
| Tentacle Lash | Quick Tendrils | Writhing Mass | Eight lashes: the four straight ones and four diagonal ones. |
| Blood Nova | Hunger | Crimson Tide | Two blood rings. Each foe a ring hits heals you a little. |
| Vein Pools | Abyssal Pull | Abyssal Maw | Four pools open under foes and pull them toward their centre. |

## Sound

Every sound effect is synthesized in the browser: 16 effects are rendered once with `OfflineAudioContext`, so there are no audio files. The music is generated live in D Phrygian at 100 BPM by a lookahead sequencer, with layers that join at minutes 0, 1, 3 and 6 and duck under the menus; when the Matriarch arrives it switches to a heavier boss theme at 132 BPM with a kick on every beat. Repeated sounds are limited to 4 per 50 ms with a little pitch variation, gem pickups climb a semitone when chained, and a heartbeat plays below 25% health. Audio starts on the first click or key press, as browsers require.

## Technical highlights

- Fixed-step loop with a frame cap
- Spatial hash grid for collisions
- Swap-remove object pools (450 enemies, 1200 gems, 200 pickups, 200 enemy shots, 32 vein pools)
- Seeded RNG (mulberry32), so a run can be repeated with `?seed=N`
- Pure game logic tested in Node with `node:test`; the DOM and canvas stay out of it
- Headless balance simulator: bots play full 8-minute runs in Node (`tools/sim.js`), and balance tests pin the level curve and the time to the first level-up

## Controls

| Action | Keys |
| --- | --- |
| Move | `W` `A` `S` `D` or Arrow keys |
| Pause | `Esc` or `P` |
| Pick a level-up card | `1` `2` `3`, or `Left` / `Right` + `Enter`, or click |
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
node --test
```

Requires Node.js 20 or newer. CI runs the tests on Node 24 for every push and pull request. Game logic in `src/core`, `src/data` and `src/game` never touches the DOM or the canvas, so it runs in Node.

## Balance simulation

```bash
node tools/simulate.mjs --bot dodger --seeds 1,2,3 --mortal
```

For each seed it prints the level reached at each minute, the time of the first level-up, when the hero died and the kill count. Bots: `circle`, `skirmish`, `dodger`, `kite`, `flee` and `still`. Without `--mortal` the hero is invincible.

Boss Rush has its own mode, which reports the fight length (from the Matriarch's arrival to her death):

```bash
node tools/simulate.mjs --bossrush --bot circle --seeds 1,2,3,4,5
```

Add `--shop max` to either mode to play with every shop upgrade bought. With it, the mortal `dodger` bot lives longer (230 to 266 s against 205 to 226 s on seeds 1 to 5) but still never reaches 8:00, so the shop helps without making the run trivial.

With the invincible `circle` bot, her health (1700) is tuned so the fight lasts 45 to 150 seconds:

| Seed | Build | Fight |
| --- | --- | --- |
| 1 | Claw Swipe, Blood Nova, Gaze Beam; Sharp Bone, Hunger | 62.1 s |
| 2 | Claw Swipe, Blood Nova, Bone Orbit; Quick Tendrils, Sharp Bone | 109.4 s |
| 3 | Claw Swipe, Blood Nova, Gaze Beam; Abyssal Pull, Thick Hide | 61.4 s |
| 4 | Claw Swipe, Vein Pools, Bone Orbit; Quick Tendrils, Thick Hide | 85.0 s |
| 5 | Claw Swipe, Blood Nova, Vein Pools; Quick Tendrils, Many Eyes | 54.1 s |

## Benchmark

```bash
node tools/bench.mjs --seconds 15
```

It serves the folder, opens the game in a real Chrome window on a stress run (450 enemies kept alive) and reads the game's own frame timing once per second. Options: `--seed N`, `--headless`, and `--profile`, which also prints the functions that take the most time. `CHROME_PATH` sets the browser.

On the development laptop (1584x805 canvas, DPR 1), with nothing else running: 72 to 74 FPS on average (60 to 67 at the lowest), with about 0.06 ms of update and 4.6 to 5.1 ms of drawing per frame. Other busy programs on the same machine bring it down to about 50 FPS, so compare runs made under the same conditions.

## Debug switches

Add these to the URL:

- `?debug=1` shows a panel with FPS, frame time, entity counts, and buttons for Invincible, +1 minute, Level up, Boss (jumps the clock to 7:59), Elite (spawns an elite next to you) and All weapons (gives every weapon at level 5)
- `?seed=N` fixes the random seed, so a run can be repeated
- `?mode=bossrush` skips the start screen and opens the title with the Boss Rush button focused (the run starts on a click, because browsers only allow sound after one)
- `?stress=1` starts a stress run straight away: 450 enemies kept alive, spawner off, hero invincible

## Project structure

```
index.html            page shell and canvas
style.css             screen and HUD styles
src/
  main.js             entry point: loop, screens, sprite loading
  core/               engine basics: camera, keyboard, gamepad, touch, loop, grid, object pool, seeded RNG, save
  data/               balance and content tables: weapons, passives, enemies, items, waves, boss, shop
  game/               game rules: world step, player, enemies, combat, pickups, level-up, boss, Boss Rush setup,
                      shop, end-of-run results, title crowd
  game/weapons/       one module per weapon
  render/             drawing, sprite cache, hero pose, paper puppets (poses and baked walk frames)
  ui/                 DOM screens: start, title, HUD, cards, pause, game over, settings, upgrades, credits, how to play,
                      touch joystick, gamepad focus, debug panel
  fx/                 visual effects: time freeze and slow motion, particles, decals, damage numbers, shake
                      (pure and tested; they read world events and never write to the world)
  audio/              sound: cue rules (pure and tested), synthesized effects, live music
assets/               procedural SVG sprites and logo (generated), assets/icons/ (weapon and passive icons)
                      and assets/parts/ (the enemies cut into puppet pieces)
tools/                generate_art.py (art generator), screenshot.mjs (README screenshot tool), bench.mjs (frame-time bench),
                      sim.js (headless balance simulator), simulate.mjs (its CLI)
tests/                node:test suites
docs/                 images used in this README
.github/workflows/    CI: runs node --test on push and pull request
```

## Art

Every sprite, and the logo, is a procedural SVG generated by:

```bash
python tools/generate_art.py
```

It also cuts each enemy into puppet pieces under `assets/parts/` (one SVG per piece and a JSON with the joints and drawing order), and checks that the pieces, put back in order, rebuild the sprite byte for byte.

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
| v1.0 | The Watcher as a puppet, passives that change its body, installable app, final README with GIF | Planned |
| v1.1 | Achievements and unlocks, endless mode, a harder difficulty | Planned |

## License

MIT. See [LICENSE](LICENSE).
