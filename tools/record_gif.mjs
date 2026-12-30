// Records the README's gameplay GIF: headless Edge plays three short scenes through the game's own modules, frame by
// frame with the game's loop frozen, and ffmpeg packs the frames. Needs a running server and ffmpeg on the PATH.
// Usage: node tools/record_gif.mjs <url> <out.gif> [folder to keep the frames]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep, connect, findPageTarget, killProcessTree } from './cdp.mjs';

const PORT = 9338;
const WIDTH = 960;
const HEIGHT = 540;
const GIF_WIDTH = 640;
const TICKS = 6; // game steps of 1/60 s per frame: 10 frames a second
const ZOOM = 1.5; // closer than in play, so the puppets read at the GIF's size
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

// Runs inside the page (serialized with toString): builds window.__rec, which advances the game and draws one frame.
async function setup(ticks, zoom) {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 300 && !window.__ui; i++) await wait(100); // up to 30 s, on a busy computer
  window.__ui.setMode('title');
  await wait(300);
  document.querySelector('.ag-mode--play .ag-strip').click();
  document.querySelector('button.ag-starter')?.click(); // the claw; a first run starts with it at once
  if (window.__ui.mode === 'howto') [...document.querySelectorAll('button')].find((b) => /got it/i.test(b.textContent)).click();
  window.__ui.setMode('run'); // past the scene that starts a run
  window.requestAnimationFrame = () => 0; // freeze the game's own loop
  await wait(200);

  const W = await import('/src/game/world.js');
  const L = await import('/src/game/levelup.js');
  const F = await import('/src/fx/fxworld.js');
  const { BOTS } = await import('/tools/sim.js');
  const hud = await import('/src/ui/hud.js');
  const { drawFrame } = await import('/src/render/draw.js');
  const { loadSprites, createSpriteCache } = await import('/src/render/sprites.js');
  const { loadRig, loadEliteRigs, createPuppetCache } = await import('/src/render/puppet.js');
  const { createCamera, followCamera } = await import('/src/core/camera.js');
  const { computeStats } = await import('/src/data/passives.js');
  const { HERO } = await import('/src/data/balance.js');
  const { shaftAt } = await import('/src/render/lightshaft.js');
  const { spawnEnemy } = await import('/src/game/enemies.js');

  const g = window.__game;
  g.invincible = true;
  const foes = ['enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter'];
  const rigs = new Map((await Promise.all(foes.map((n) => loadRig(n)))).map((r) => [r.type, r]));
  const pieces = Object.fromEntries([...rigs].map(([type, rig]) => [type, rig.parts.map((part) => part.id)]));
  const names = ['hero', 'hero-blink', 'enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter', 'enemy-matriarch', 'floor',
    'gem-small', 'gem-medium', 'gem-large', 'spit', 'item-heal', 'item-magnet', 'item-chest', 'item-ichor', 'item-bomb', 'bone-shard'];
  const cache = createSpriteCache(await loadSprites(names), 1);
  const puppets = { cache: createPuppetCache(rigs, 1), rigs, elites: await loadEliteRigs(foes), hero: await loadRig('hero'), boss: await loadRig('enemy-matriarch') };
  const fx = F.createFx();
  const cam = createCamera();
  const ctx = document.getElementById('game').getContext('2d');

  // The harpoon and the brood at the last level with their passives: the next card screen offers both evolutions.
  // Sharp Bone at 5 turns the claw into the scythe.
  g.inventory.weapons = { boneHarpoon: 5, broodEyes: 5, clawSwipe: 4 };
  g.inventory.passives = { weakSpots: 3, racingPulse: 3, sharpBone: 5 };
  g.xp = -1e6; // no card screen but the one offer() opens
  g.heroStats = computeStats(HERO, g.inventory.passives, g.shop);
  g.player.hp = g.heroStats.maxHp;
  g.level = 18;

  // The scenes play around a shaft of light, so the hero and the horde walk in and out of its pool.
  let shaft = null;
  for (let i = 1; i < 9 && !shaft; i++) shaft = shaftAt(i, 1);
  if (shaft) Object.assign(g.player, { x: shaft.x, y: shaft.y - 60 });
  let bot = BOTS.circle({ x: g.player.x, y: g.player.y });
  const tick = (autoPick) => {
    if (g.state === 'levelup') {
      if (!autoPick) return;
      const cards = L.levelCards(g);
      L.applyCard(g, cards.find((c) => c.kind !== 'evolution') ?? cards[0]);
    }
    W.stepWorld(g, 1 / 60, bot(g));
    F.fxEvents(fx, g.events, g, { numbers: true, pieces });
    F.updateFx(fx, 1 / 60, 1 / 60);
    g.events.length = 0;
    followCamera(cam, g.player.x, g.player.y, 1 / 60);
  };
  const draw = () => {
    Object.assign(g.view, { zoom, dpr: 1 });
    drawFrame(ctx, g, cam, g.view, cache, g.player.animT, fx, { shake: false, numbers: true, atmosphere: true, puppets });
    hud.coach(null); // a first run's line has no place in the picture
    hud.update(g);
  };

  const elite = (type, dx, dy) => spawnEnemy(g, type, g.player.x + dx, g.player.y + dy, { elite: true });

  window.__rec = {
    // Plays up to `seconds` without drawing, stopping early when `until` turns true.
    skip(seconds, until = null) {
      for (let i = 0; i < seconds * 60; i++) {
        tick(true);
        if (until && until(g)) return true;
      }
      return false;
    },
    frame() {
      for (let i = 0; i < ticks; i++) tick(false);
      draw();
    },
    draw,
    jump(time) {
      g.time = time;
    },
    horde() {
      this.jump(215);
      this.skip(9);
      elite('brute', 190, -70);
      elite('crawler', -210, 60);
      elite('flyer', 120, 130);
      cam.x = g.player.x;
      cam.y = g.player.y;
      draw();
    },
    offer() {
      g.pendingLevelUps = 1;
      g.state = 'levelup';
      draw();
      window.__ui.setMode('levelup');
    },
    // The elites left are almost dead, so one falls to the evolved harpoons and leaves its chest.
    weaken() {
      for (const e of g.enemies.items) if (e.elite) e.hp = Math.min(e.hp, 40);
    },
    matriarch() {
      g.inventory.weapons.broodEyes = 6;
      g.bossCutsceneShown = true; // the GIF shows the fight, not her birth cutscene
      g.enemies.items.length = 0;
      g.items.items.length = 0; // the chests of the last scene
      g.gems.items.length = 0;
      this.jump(479.9);
      g.waveIndex = Infinity; // none of the special waves the jump skipped
      // A sweep with her close enough to be on screen, and still well alive: this build would fell her on the way there.
      const near = (w) => w.boss && (w.boss.hp = w.boss.maxHp * 0.95) && w.boss.ai.stage === 'sweepWarn' && Math.abs(w.boss.x - w.player.x) < 220 && Math.abs(w.boss.y - w.player.y) < 130;
      const warned = this.skip(60, near);
      bot = BOTS.circle({ x: g.player.x, y: g.player.y });
      cam.x = g.player.x;
      cam.y = g.player.y;
      draw();
      return { warned, stage: g.boss?.ai.stage ?? null };
    },
    state: () => ({ state: g.state, time: g.time, enemies: g.enemies.count, weapons: g.inventory.weapons, stage: g.boss?.ai.stage ?? null }),
  };
  return window.__rec.state();
}

const [url, outPath, keep] = process.argv.slice(2);
if (!url || !outPath) {
  console.error('usage: node tools/record_gif.mjs <url> <out.gif> [frames folder]');
  process.exit(2);
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'abyss-gif-'));
const frames = keep ? path.resolve(keep) : path.join(work, 'frames');
fs.mkdirSync(frames, { recursive: true });
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', `--user-data-dir=${path.join(work, 'profile')}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
const limit = setTimeout(() => {
  console.error('recording timed out');
  killProcessTree(edge.pid);
  process.exit(1);
}, 240_000);

let exitCode = 0;
try {
  const cdp = connect(await findPageTarget(PORT, 15_000));
  await cdp.open;
  const js = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  let count = 0;
  const shoot = async () => {
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(frames, `f${String(count++).padStart(3, '0')}.png`), Buffer.from(shot.data, 'base64'));
  };
  const play = async (n) => {
    for (let i = 0; i < n; i++) {
      await js('window.__rec.frame()');
      await shoot();
    }
  };

  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  const loaded = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: `${url.replace(/\/$/, '')}/?seed=3` });
  await loaded;
  await js(`(${setup.toString()})(${TICKS}, ${ZOOM})`);

  await js('window.__rec.horde()'); // scene 1: the horde and the puppets
  await play(30);
  await js('window.__rec.offer()'); // scene 2: the evolution card, picked, then the great harpoons
  await sleep(700); // the cards slide in
  await shoot();
  for (let i = 0; i < 10; i++) fs.copyFileSync(path.join(frames, `f${String(count - 1).padStart(3, '0')}.png`), path.join(frames, `f${String(count++).padStart(3, '0')}.png`));
  await js(`[...document.querySelectorAll('.ag-card')].find((c) => c.textContent.includes('Leviathan Hooks')).click()`);
  await sleep(200);
  await js('window.__rec.weaken()');
  await play(28);
  console.log('matriarch', JSON.stringify(await js('window.__rec.matriarch()')));
  await sleep(4000); // her entrance banner fades out // scene 3: the Matriarch
  await play(40);
  console.log('end', JSON.stringify(await js('window.__rec.state()')));
  await cdp.send('Browser.close').catch(() => {});

  const filter = `scale=${GIF_WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const out = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(60 / TICKS), '-i', path.join(frames, 'f%03d.png'),
    '-vf', filter, '-loop', '0', path.resolve(outPath)], { stdio: 'inherit' });
  if (out.status !== 0) throw new Error('ffmpeg failed');
  console.log(`saved ${outPath}: ${count} frames, ${(fs.statSync(outPath).size / 1e6).toFixed(2)} MB`);
} catch (err) {
  console.error(`recording failed: ${err.message}`);
  exitCode = 1;
} finally {
  clearTimeout(limit);
  await sleep(1500);
  killProcessTree(edge.pid);
  try {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  } catch {
    console.log('temp folder left at', work);
  }
}
process.exit(exitCode);
