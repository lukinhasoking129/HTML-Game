# Abyss Gazer

![CI](https://github.com/lukinhasoking129/HTML-Game/actions/workflows/ci.yml/badge.svg)

**[Play now](https://lukinhasoking129.github.io/HTML-Game/)**

![Gameplay: The Watcher with four weapons against a swarm and an elite brute, with damage numbers and particles](docs/screenshot-v0.3.png)

Abyss Gazer is a survival arena game in the style of *Vampire Survivors*, built with plain HTML5 Canvas and ES modules. There are no dependencies and no build step.

You play as **The Watcher**, a hooded creature of the abyss with one enormous eye glowing in the dark of its hood. You only move; your weapons attack on their own. Collect the crystals that enemies drop, pick upgrades when you level up, and stay alive as the swarm grows.

## Features (v0.3)

- Six weapons that fire on their own, each with 5 levels:
  - **Claw Swipe** slashes in an arc at the nearest foe; from level 3 it also swings back the opposite way
  - **Gaze Beam** fires a piercing beam from the drawn eye at the nearest foe
  - **Bone Orbit** keeps bone shards circling you
  - **Tentacle Lash** whips the nearest foe and the one behind you
  - **Blood Nova** bursts a ring of blood that pushes foes away
  - **Vein Pools** opens pools of corrupt blood under foes that keep hurting them
  - Up to 4 weapons and 4 passives per run
- Six passives: Thick Hide, Quick Tendrils, Abyssal Pull, Sharp Bone, Many Eyes, Hunger
- Four enemy types: Crawler, Flyer, Brute and the new **Spitter**, a ranged enemy that keeps its distance and spits acid shots you can dodge
- Elites every 90 seconds: bigger, much tougher, they hit harder and drop a chest
- Pickups: heal (+30 HP), magnet (pulls every XP crystal on the map), ichor (a currency counted on the HUD; spending it comes with the shop in v0.5), and chests (a free upgrade plus 25 ichor, announced with a toast)
- Special waves at 2:00, 4:00, 6:00 and 7:30: rings of crawlers, flyer swarms from one side, a brute pack, and a mixed final wave
- Weapon and passive icons on the level-up cards and in the HUD slots
- Animated hero with idle bob, blinking and facing
- Continuous spawner that ramps up over time
- Contact damage and HP, with XP crystals that fly to you; old crystals merge into bigger ones to keep the map readable
- Level-up cards: choose 1 of 3 upgrades (a new weapon, a weapon level or a passive)
- Title screen, HUD, pause, game over
- Auto-pause when the tab loses focus
- Impact: white hit flash, damage numbers (bigger for hits of 50 or more), a short hit-stop on brute and elite kills and when the hero is hurt, screen shake, death particles and bone chips, ground stains that fade in 4 seconds
- Each enemy type moves its own way: crawlers jitter, flyers beat their wings, brutes sway, spitters breathe
- Level-up slow motion (0.3 seconds at a quarter speed, with the hero invulnerable), and a red low-health vignette that pulses when HP is under 25%
- Level-up cards slide in
- Settings screen, on the title and pause screens: Master, Music and Effects volumes; Screen shake, Damage numbers and Show FPS toggles; Fullscreen. Saved in the browser. With the system's reduced-motion setting on, the shake and the card slide are off even if their toggles are on

## Sound

Every sound effect is synthesized in the browser: 13 effects are rendered once with `OfflineAudioContext`, so there are no audio files. The music is generated live in D Phrygian at 100 BPM by a lookahead sequencer, with layers that join at minutes 0, 1, 3 and 6 and duck under the menus. Repeated sounds are limited to 4 per 50 ms with a little pitch variation, gem pickups climb a semitone when chained, and a heartbeat plays below 25% health. Audio starts on the first click or key press, as browsers require.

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

## Debug switches

Add these to the URL:

- `?debug=1` shows a panel with FPS, frame time, entity counts, and buttons for Invincible, +1 minute, Level up, Elite (spawns an elite next to you) and All weapons (gives every weapon at level 5)
- `?seed=N` fixes the random seed, so a run can be repeated
- `?stress=1` starts a stress run: 450 enemies, spawner off, hero invincible

## Project structure

```
index.html            page shell and canvas
style.css             screen and HUD styles
src/
  main.js             entry point: loop, screens, sprite loading
  core/               engine basics: camera, input, loop, grid, object pool, seeded RNG
  data/               balance and content tables: weapons, passives, enemies, items, waves
  game/               game rules: world step, player, enemies, combat, pickups, level-up
  game/weapons/       one module per weapon
  render/             drawing, sprite cache, hero pose
  ui/                 DOM screens: title, HUD, cards, pause, game over, settings, debug panel
  fx/                 visual effects: time freeze and slow motion, particles, decals, damage numbers, shake
                      (pure and tested; they read world events and never write to the world)
  audio/              sound: cue rules (pure and tested), synthesized effects, live music
assets/               procedural SVG sprites (generated), plus assets/icons/ (weapon and passive icons)
tools/                generate_art.py (art generator), screenshot.mjs (README screenshot tool),
                      sim.js (headless balance simulator), simulate.mjs (its CLI)
tests/                node:test suites
docs/                 images used in this README
.github/workflows/    CI: runs node --test on push and pull request
```

## Art

Every sprite is a procedural SVG generated by:

```bash
python tools/generate_art.py
```

The script uses Python 3 and only the standard library, with fixed seeds, so the output is reproducible. Sprites are baked into offscreen canvases the first time they are drawn at a zoom, and rebaked after a resize or DPR change, so each frame only copies them.

## Roadmap

| Version | Goal | Status |
| --- | --- | --- |
| v0.1 | Playable foundation: hero, 3 enemies, 2 weapons, 6 passives, title, HUD, pause, game over | Done |
| v0.2 | Full arsenal: 4 more weapons, a ranged enemy, elites and chests, more pickups, special waves, weapon icons | Done |
| v0.3 | Impact and sound: hit flash, damage numbers, hit-stop, screen shake, particles, synthesized sound effects and music, settings | Done |
| v0.4 | Boss and Boss Rush | Planned |
| v0.5 | Meta progression and platforms: save, shop, gamepad, touch joystick | Planned |
| v1.0 | Polish and release: at least 55 FPS in stress mode, final README with GIF | Planned |

## License

MIT. See [LICENSE](LICENSE).
