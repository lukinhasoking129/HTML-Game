// Screenshot of a running game: starts headless Edge, plays about 200 s of game time through the
// game's own modules with a four-weapon kit, and saves a PNG. Usage: node tools/screenshot.mjs <url> <out.png> [dpr]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep, connect, findPageTarget, killProcessTree } from './cdp.mjs';

const PORT = 9334;
const WIDTH = 1280;
const HEIGHT = 720;
const GLOBAL_TIMEOUT_MS = 60_000;
const EDGE_DEFAULT = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

// Runs inside the page (serialized with toString): plays a run with the game's loop frozen,
// then draws one frame by hand so the picture is exactly the chosen moment.
async function playGame(dpr) {
  for (let i = 0; i < 100 && !(window.__ui && document.querySelector('.ag-start, .ag-mode--play .ag-strip')); i++) {
    await new Promise((resolve) => setTimeout(resolve, 100)); // opening or title screen still mounting, or the UI handle not set yet
  }
  if (window.__ui.mode === 'start') window.__ui.setMode('title'); // the opening screen (src/ui/start.js) opens the title
  for (let i = 0; i < 100 && !document.querySelector('.ag-mode--play .ag-strip'); i++) {
    await new Promise((resolve) => setTimeout(resolve, 100)); // title screen still mounting
  }
  document.querySelector('.ag-mode--play .ag-strip').click();
  document.querySelector('button.ag-starter')?.click(); // the claw; a first run starts with it at once
  if (window.__ui.mode === 'howto') {
    // A first run shows How to play (a fresh profile every time): press its button, as a player would, so the run starts.
    [...document.querySelectorAll('button')].find((b) => /got it/i.test(b.textContent)).click();
  }
  window.__ui.setMode('run'); // past the scene that starts a run
  window.requestAnimationFrame = () => 0; // freeze the game's own loop
  await new Promise((resolve) => setTimeout(resolve, 150)); // let its last pending frame run
  const W = await import('/src/game/world.js');
  const L = await import('/src/game/levelup.js');
  const { spawnEnemy } = await import('/src/game/enemies.js');
  const { BOTS } = await import('/tools/sim.js');
  const hud = await import('/src/ui/hud.js');
  const { drawFrame } = await import('/src/render/draw.js');
  const { loadSprites, createSpriteCache } = await import('/src/render/sprites.js');
  const { loadRig, createPuppetCache } = await import('/src/render/puppet.js');
  const { createCamera } = await import('/src/core/camera.js');
  const F = await import('/src/fx/fxworld.js');
  const fx = F.createFx(); // effects state, fed only for the last steps so the picture shows numbers and particles
  const g = window.__game;
  g.invincible = true;
  // The same enemies as src/main.js RIG_NAMES: drawn from their paper-puppet parts, not their sprite.
  const RIG_NAMES = ['enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter'];
  const rigs = new Map((await Promise.all(RIG_NAMES.map((name) => loadRig(name)))).map((rig) => [rig.type, rig]));
  const debrisPieces = Object.fromEntries([...rigs].map(([type, rig]) => [type, rig.parts.map((part) => part.id)]));
  // A full kit of four, as a mid-run hero would carry, so several weapons show at once.
  g.inventory.weapons = { clawSwipe: 4, gazeBeam: 3, boneOrbit: 4, veinPools: 3 };
  const move = BOTS.circle({ x: g.player.x, y: g.player.y }); // orbits and collects, like a player
  let feedFx = false;
  const tick = () => {
    if (g.state === 'levelup') L.applyCard(g, L.rollCards(g, 3)[0]);
    W.stepWorld(g, 1 / 60, move(g));
    if (feedFx) {
      F.fxEvents(fx, g.events, g, { numbers: true, pieces: debrisPieces });
      F.updateFx(fx, 1 / 60, 1 / 60);
    }
    g.events.length = 0; // the game loop clears events each frame; the headless loop must too
  };
  const beamNow = () => g.effects.some((fx) => fx.kind === 'beam' && fx.t <= 0.4 * fx.life);
  const eliteNear = () => g.enemies.items.some((e) => e.elite
    && Math.abs(e.x - g.player.x) < 560 && Math.abs(e.y - g.player.y) < 300);
  // Big foes flashing white on a hit read as blank shapes in a still picture.
  const bigFlash = () => g.enemies.items.some((e) => e.flash > 0 && (e.elite || e.type === 'brute'));
  const ready = () => g.state === 'playing' && beamNow() && g.shots.count >= 1
    && g.gems.count >= 8 && eliteNear() && !bigFlash();
  for (let i = 0; i < 12000; i++) tick(); // 200 s of game time
  spawnEnemy(g, 'brute', g.player.x + 280, g.player.y - 110, { elite: true }); // one elite in frame
  let extraSteps = 0;
  feedFx = true; // from here on the effects run; numbers live 0.6 s, so the last hits are on screen
  while (!ready() && extraSteps < 1800) { tick(); extraSteps++; }
  while (g.state === 'levelup') L.applyCard(g, L.rollCards(g, 3)[0]);
  g.invincible = false;
  g.player.hp = Math.round(g.heroStats.maxHp * 0.72); // show some damage taken
  const names = [
    'hero', 'hero-blink', 'enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter', 'enemy-matriarch',
    'floor', 'gem-small', 'gem-medium', 'gem-large',
    'spit', 'item-heal', 'item-magnet', 'item-chest', 'item-ichor', 'item-bomb', 'bone-shard',
  ];
  g.view.dpr = dpr;
  const cache = createSpriteCache(await loadSprites(names), dpr);
  const heroRig = await loadRig('hero'); // the hero is a paper puppet too, as in src/main.js
  const bossRig = await loadRig('enemy-matriarch'); // and so is the Matriarch (not in RIG_NAMES, as in src/main.js)
  const puppets = { cache: createPuppetCache(rigs, dpr), rigs, hero: heroRig, boss: bossRig }; // built at this DPR, as main.js does on resize
  const cam = createCamera();
  cam.x = g.player.x;
  cam.y = g.player.y;
  drawFrame(document.getElementById('game').getContext('2d'), g, cam, g.view, cache, g.player.animT, fx, {
    shake: false,
    numbers: true,
    reducedMotion: true,
    puppets,
  });
  hud.coach(null); // a first run's line has no place in the picture
  hud.update(g);
  await Promise.all([...document.images].map((img) => img.decode().catch(() => {}))); // HUD icons
  const types = {};
  for (const e of g.enemies.items) types[e.type] = (types[e.type] ?? 0) + 1;
  return {
    time: g.time,
    level: g.level,
    enemies: g.enemies.count,
    gems: g.gems.count,
    shots: g.shots.count,
    items: g.items.count,
    pools: g.pools.count,
    beam: beamNow(),
    elite: eliteNear(),
    ichor: g.ichor,
    weapons: g.inventory.weapons,
    types,
    mode: window.__ui.mode,
    extraSteps,
    capped: !ready(),
    fxNumbers: fx.numbers.length,
    fxParticles: fx.particles.length,
  };
}

async function portInUse() {
  try {
    await fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: AbortSignal.timeout(500) });
    return true;
  } catch {
    return false;
  }
}

function startEdge(session, dpr) {
  const exe = process.env.EDGE_PATH || EDGE_DEFAULT;
  session.edge = spawn(exe, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    `--force-device-scale-factor=${dpr}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${session.userDataDir}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  session.edge.on('error', (err) => { session.spawnError = err; });
}

function pageTarget(session) {
  return findPageTarget(PORT, 10_000, () => (session.spawnError
    ? new Error(`could not start Edge (set EDGE_PATH if it is elsewhere): ${session.spawnError.message}`)
    : null));
}

async function capture(url, outPath, session, dpr) {
  if (await portInUse()) throw new Error(`port ${PORT} is already in use; close that DevTools session first`);
  startEdge(session, dpr);
  session.cdp = connect(await pageTarget(session));
  await session.cdp.open;
  const cdp = session.cdp;
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: dpr, mobile: false });
  const loaded = cdp.once('Page.loadEventFired');
  const nav = await cdp.send('Page.navigate', { url });
  if (nav.errorText) throw new Error(`navigation failed: ${nav.errorText}`);
  await loaded;
  await sleep(1500);
  const evaluated = await cdp.send('Runtime.evaluate', {
    expression: `(${playGame.toString()})(${dpr})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (evaluated.exceptionDetails) {
    const text = evaluated.exceptionDetails.exception?.description ?? evaluated.exceptionDetails.text;
    throw new Error(`game script failed: ${text}`);
  }
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const target = path.resolve(outPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.from(shot.data, 'base64'));
  return { result: evaluated.result.value, saved: target };
}

function cleanup(session) {
  try { session.cdp?.close(); } catch { /* socket already gone */ }
  if (session.edge?.pid) killProcessTree(session.edge.pid);
  try { fs.rmSync(session.userDataDir, { recursive: true, force: true }); } catch { /* Edge may still hold files */ }
}

const [url, outPath, dprArg = '1'] = process.argv.slice(2);
const dpr = Number(dprArg);
if (!url || !outPath || !(dpr > 0)) {
  console.error('usage: node tools/screenshot.mjs <url> <out.png> [dpr]');
  process.exit(2);
}

const session = { userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'abyss-shot-')), edge: null, cdp: null };
let timer;
const timeout = new Promise((_, reject) => {
  timer = setTimeout(() => reject(new Error(`global ${GLOBAL_TIMEOUT_MS / 1000} s timeout`)), GLOBAL_TIMEOUT_MS);
});

let exitCode = 0;
try {
  const { result, saved } = await Promise.race([capture(url, outPath, session, dpr), timeout]);
  console.log(JSON.stringify(result));
  console.log(`saved ${saved}`);
} catch (err) {
  console.error(`screenshot failed: ${err.message}`);
  exitCode = 1;
} finally {
  clearTimeout(timer);
  cleanup(session);
}
process.exit(exitCode);
