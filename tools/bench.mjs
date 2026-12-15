// Frame-time bench: serves the game folder, opens it in a real Chrome window with ?stress=1, reads the game's own
// timing (window.__debugStats) once per second over the DevTools protocol and prints a table.
// Usage: node tools/bench.mjs [--seconds 30] [--seed 1] [--headless] [--profile]
// Environment: CHROME_PATH sets the browser executable.
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sleep, connect, findPageTarget, killProcessTree } from './cdp.mjs';
import { parseArgs, summarize, topFunctions } from './benchstats.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_DEFAULT = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const WIDTH = 1600;
const HEIGHT = 900;
const WARMUP_MS = 5_000;
const PROFILE_MS = 10_000;
const PROFILE_ROWS = 20;
const EXTRA_MS = 60_000; // margin for starting the browser and loading the page
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

// Static file server on a free localhost port; never serves a path outside ROOT.
function startServer() {
  const server = http.createServer((req, res) => {
    let file;
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      file = path.join(ROOT, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (!file.startsWith(ROOT + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// DevTools needs a fixed port up front; ask the OS for a free one.
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function launchChrome(opts, port, userDataDir, session) {
  const exe = process.env.CHROME_PATH || CHROME_DEFAULT;
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-backgrounding-occluded-windows', // a covered window must keep its frame rate
    '--disable-renderer-backgrounding',
    ...(opts.headless ? ['--headless=new'] : []),
    'about:blank',
  ];
  const child = spawn(exe, args, { stdio: 'ignore' });
  child.on('error', (err) => {
    session.launchError = new Error(`could not start Chrome (set CHROME_PATH if it is elsewhere): ${err.message}`);
  });
  return child;
}

async function evaluate(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
  if (res.exceptionDetails) throw new Error(`page script failed: ${res.exceptionDetails.text}`);
  return res.result.value ?? null;
}

// Loads the game, waits out the start-up, then samples once per second; the optional profile comes after.
async function measure(opts, session) {
  session.server = await startServer();
  const base = `http://127.0.0.1:${session.server.address().port}`;
  session.port = await freePort();
  session.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abyss-bench-'));
  session.chrome = launchChrome(opts, session.port, session.userDataDir, session);
  const chrome = session.chrome;
  const wsUrl = await findPageTarget(session.port, 15_000, () => session.launchError
    ?? (chrome.exitCode !== null ? new Error(`Chrome exited early (code ${chrome.exitCode})`) : null));

  const cdp = connect(wsUrl);
  session.cdp = cdp;
  await cdp.open;
  await cdp.send('Page.enable');
  const loaded = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: `${base}/?stress=1&seed=${opts.seed}&debug=1` });
  await loaded;
  await sleep(WARMUP_MS);

  const samples = [];
  let last = null;
  for (let i = 0; i < opts.seconds; i++) {
    await sleep(1000);
    const raw = await evaluate(cdp, 'window.__debugStats ? JSON.stringify(window.__debugStats) : null');
    if (raw !== null && raw !== last) { // the game refreshes its numbers once per second; skip repeats
      samples.push(JSON.parse(raw));
      last = raw;
    }
  }
  const canvas = await evaluate(cdp, `(() => {
    const c = document.getElementById('game');
    return { width: c.width, height: c.height, dpr: window.devicePixelRatio, innerWidth: window.innerWidth, innerHeight: window.innerHeight, alive: window.__game ? window.__game.enemies.items.length : null };
  })()`);

  let profileRows = null;
  if (opts.profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.start');
    await sleep(PROFILE_MS);
    const { profile } = await cdp.send('Profiler.stop');
    profileRows = topFunctions(profile, PROFILE_ROWS);
  }
  return { samples, canvas, profileRows };
}

function printReport(opts, { samples, canvas, profileRows }) {
  if (samples.length === 0) throw new Error('no samples: the game did not publish window.__debugStats');
  const fps = summarize(samples.map((s) => s.fps));
  const update = summarize(samples.map((s) => s.update));
  const draw = summarize(samples.map((s) => s.draw));
  const num = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-');
  const fpsRow = (name, s) => `${name.padEnd(12)}${num(s.mean).padStart(8)}${num(s.min).padStart(10)}${'-'.padStart(10)}`;
  const msRow = (name, s) => `${name.padEnd(12)}${num(s.mean).padStart(8)}${'-'.padStart(10)}${num(s.p95).padStart(10)}`;

  const target = opts.headless ? 'headless' : `window ${WIDTH}x${HEIGHT}`;
  console.log(`Bench: ${opts.seconds} s, seed ${opts.seed}, ${target}, ${samples.length} samples (1 per second)`);
  console.log(`Canvas: ${canvas.width}x${canvas.height} px, devicePixelRatio ${canvas.dpr}, viewport ${canvas.innerWidth}x${canvas.innerHeight}, enemies alive at the end ${canvas.alive}`);
  console.log('');
  console.log(`${'Metric'.padEnd(12)}${'mean'.padStart(8)}${'min'.padStart(10)}${'p95'.padStart(10)}`);
  console.log(fpsRow('FPS', fps));
  console.log(msRow('update ms', update));
  console.log(msRow('draw ms', draw));
  if (profileRows) {
    console.log('');
    console.log(`Top ${profileRows.length} functions by self time (${PROFILE_MS / 1000} s profile)`);
    console.log(`${'#'.padStart(3)}  ${'ms'.padStart(9)}  ${'%'.padStart(6)}  function  file:line`);
    profileRows.forEach((row, i) => {
      const where = `${row.file}:${row.line ?? '-'}`;
      console.log(`${String(i + 1).padStart(3)}  ${row.ms.toFixed(1).padStart(9)}  ${row.pct.toFixed(1).padStart(5)}%  ${row.name}  ${where}`);
    });
  }
}

async function cleanup(session) {
  try { session.cdp?.close(); } catch { /* socket already gone */ }
  if (session.chrome?.pid) killProcessTree(session.chrome.pid);
  if (session.server) {
    session.server.closeAllConnections();
    session.server.close();
  }
  if (session.userDataDir) {
    // Chrome releases its profile files a moment after the kill, so retry for a few seconds.
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        fs.rmSync(session.userDataDir, { recursive: true, force: true });
        return;
      } catch {
        await sleep(500);
      }
    }
    console.error(`could not remove the temporary browser profile: ${session.userDataDir}`);
  }
}

async function run(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    console.error(`${err.message}\nusage: node tools/bench.mjs [--seconds N] [--seed N] [--headless] [--profile]`);
    return 2;
  }
  const session = {};
  const limitMs = WARMUP_MS + opts.seconds * 1000 + (opts.profile ? PROFILE_MS : 0) + EXTRA_MS;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`global ${limitMs / 1000} s timeout`)), limitMs);
  });
  try {
    printReport(opts, await Promise.race([measure(opts, session), deadline]));
    return 0;
  } catch (err) {
    console.error(`bench failed: ${err.message}`);
    return 1;
  } finally {
    clearTimeout(timer);
    await cleanup(session);
  }
}

process.exit(await run(process.argv.slice(2)));
