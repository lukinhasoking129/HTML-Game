// Screenshot of a running game: starts headless Edge, plays about 200 s of game time through the
// game's own modules with a four-weapon kit, and saves a PNG. Usage: node tools/screenshot.mjs <url> <out.png> [dpr]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 9334;
const WIDTH = 1280;
const HEIGHT = 720;
const GLOBAL_TIMEOUT_MS = 60_000;
const EDGE_DEFAULT = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs inside the page (serialized with toString): plays a run with the game's loop frozen,
// then draws one frame by hand so the picture is exactly the chosen moment.
async function playGame(dpr) {
  for (let i = 0; i < 100 && !document.querySelector('.ag-btn-big'); i++) {
    await new Promise((resolve) => setTimeout(resolve, 100)); // title screen still mounting
  }
  document.querySelector('.ag-btn-big').click();
  window.requestAnimationFrame = () => 0; // freeze the game's own loop
  await new Promise((resolve) => setTimeout(resolve, 150)); // let its last pending frame run
  const W = await import('/src/game/world.js');
  const L = await import('/src/game/levelup.js');
  const { spawnEnemy } = await import('/src/game/enemies.js');
  const { BOTS } = await import('/tools/sim.js');
  const hud = await import('/src/ui/hud.js');
  const { drawFrame } = await import('/src/render/draw.js');
  const { loadSprites, createSpriteCache } = await import('/src/render/sprites.js');
  const { createCamera } = await import('/src/core/camera.js');
  const F = await import('/src/fx/fxworld.js');
  const fx = F.createFx(); // effects state, fed only for the last steps so the picture shows numbers and particles
  const g = window.__game;
  g.invincible = true;
  // A full kit of four, as a mid-run hero would carry, so several weapons show at once.
  g.inventory.weapons = { clawSwipe: 4, gazeBeam: 3, boneOrbit: 4, veinPools: 3 };
  const move = BOTS.circle({ x: g.player.x, y: g.player.y }); // orbits and collects, like a player
  let feedFx = false;
  const tick = () => {
    if (g.state === 'levelup') L.applyCard(g, L.rollCards(g, 3)[0]);
    W.stepWorld(g, 1 / 60, move(g));
    if (feedFx) {
      F.fxEvents(fx, g.events, g, { numbers: true });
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
    'hero', 'hero-blink', 'enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter',
    'floor', 'gem-small', 'gem-medium', 'gem-large',
    'spit', 'item-heal', 'item-magnet', 'item-chest', 'item-ichor', 'bone-shard', 'vein-pool',
  ];
  g.view.dpr = dpr;
  const cache = createSpriteCache(await loadSprites(names), dpr);
  const cam = createCamera();
  cam.x = g.player.x;
  cam.y = g.player.y;
  drawFrame(document.getElementById('game').getContext('2d'), g, cam, g.view, cache, g.player.animT, fx, {
    shake: false,
    numbers: true,
    reducedMotion: true,
  });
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

async function pageTarget(session) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (session.spawnError) {
      throw new Error(`could not start Edge (set EDGE_PATH if it is elsewhere): ${session.spawnError.message}`);
    }
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Edge is not listening yet
    }
    await sleep(200);
  }
  throw new Error(`no page target on port ${PORT} within 10 s`);
}

// Minimal CDP client: commands by id, and one-shot waits for events.
function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  const waiters = new Map();
  let nextId = 1;
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id !== undefined) {
      const call = pending.get(msg.id);
      if (!call) return;
      pending.delete(msg.id);
      if (msg.error) call.reject(new Error(`${call.method}: ${msg.error.message}`));
      else call.resolve(msg.result);
    } else if (msg.method && waiters.has(msg.method)) {
      waiters.get(msg.method)();
      waiters.delete(msg.method);
    }
  };
  ws.onclose = () => {
    for (const call of pending.values()) call.reject(new Error('DevTools socket closed'));
    pending.clear();
  };
  const open = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('could not open the DevTools socket'));
  });
  return {
    open,
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject, method });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    once(event) {
      return new Promise((resolve) => waiters.set(event, resolve));
    },
    close() {
      ws.close();
    },
  };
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
  if (session.edge?.pid) {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(session.edge.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      session.edge.kill('SIGKILL');
    }
  }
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
