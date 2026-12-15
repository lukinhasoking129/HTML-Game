import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { puppetPose, PUPPET_PERIOD, HURT_TIME } from '../src/render/puppetpose.js';
import { frameIndex, FRAMES } from '../src/render/puppet.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { drawFrame } from '../src/render/draw.js';

const DEG = Math.PI / 180;
const TYPES = ['crawler', 'flyer', 'brute', 'spitter'];
const STILL = { moving: false, windup: false, hurtT: 0, reducedMotion: false };

// Every number in a pose, flattened: the body and each part, as [dx, dy, rot].
function numbers(pose) {
  return [pose.body, ...Object.values(pose.parts)].flatMap((q) => [q.dx, q.dy, q.rot]);
}

test('a still puppet moves only a little, and reduced motion moves it even less', () => {
  for (const type of TYPES) {
    for (let i = 0; i < 40; i++) {
      const t = i * 0.05;
      const normal = numbers(puppetPose(type, t, 0.7, STILL));
      const reduced = numbers(puppetPose(type, t, 0.7, { ...STILL, reducedMotion: true }));
      for (let j = 0; j < normal.length; j += 3) {
        assert.ok(Math.abs(normal[j]) <= 1.5 && Math.abs(normal[j + 1]) <= 1.5, `${type} t=${t} displacement`);
        assert.ok(Math.abs(normal[j + 2]) <= 5 * DEG, `${type} t=${t} turn`);
      }
      const biggest = (a) => Math.max(...a.map(Math.abs));
      assert.ok(biggest(reduced) <= biggest(normal) + 1e-12, `${type} t=${t} reduced is not smaller`);
    }
  }
});

test('reduced motion makes a moving puppet swing less', () => {
  for (const type of TYPES) {
    let big = 0;
    let small = 0;
    for (let i = 0; i < 60; i++) {
      const t = i * 0.021;
      const moving = { ...STILL, moving: true, windup: 0.5 };
      big = Math.max(big, ...numbers(puppetPose(type, t, 0, moving)).map(Math.abs));
      small = Math.max(small, ...numbers(puppetPose(type, t, 0, { ...moving, reducedMotion: true })).map(Math.abs));
    }
    assert.ok(small < big, `${type}: reduced ${small} is not below normal ${big}`);
  }
});

test('every pose repeats after PUPPET_PERIOD, for any state and phase', () => {
  const states = [STILL, { ...STILL, moving: true }, { ...STILL, moving: true, windup: 0.6 }, { ...STILL, windup: true }];
  for (const type of TYPES) {
    for (const state of states) {
      for (const phase of [0, 2.1]) {
        for (const t of [0, 0.013, 0.2, 0.37, 0.91, 1.7]) {
          const a = numbers(puppetPose(type, t, phase, state));
          const b = numbers(puppetPose(type, t + PUPPET_PERIOD[type], phase, state));
          a.forEach((x, j) => assert.ok(Math.abs(x - b[j]) < 1e-9, `${type} t=${t} phase=${phase} value ${j}: ${x} vs ${b[j]}`));
        }
      }
    }
  }
});

test('a hit changes the pose and pushes the body back', () => {
  for (const type of TYPES) {
    const calm = puppetPose(type, 0.3, 0, STILL);
    const hit = puppetPose(type, 0.3, 0, { ...STILL, hurtT: HURT_TIME });
    assert.notDeepEqual(hit, calm, `${type}: a hit did not change the pose`);
    assert.ok(hit.body.dx < 0, `${type}: the body did not recoil`);
  }
});

const rigFile = new URL('../assets/parts/enemy-crawler.json', import.meta.url);

test('the crawler parts file lists every piece once, in drawing order, with parents that exist', () => {
  const info = JSON.parse(readFileSync(rigFile, 'utf8'));
  assert.equal(info.viewBox.length, 4);
  const ids = info.parts.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate piece ids');
  info.parts.forEach((p, j) => {
    if (j > 0) assert.ok(p.order > info.parts[j - 1].order, `order not increasing at ${p.id}`);
    assert.ok(p.parent === null || ids.includes(p.parent), `${p.id} has a parent that does not exist: ${p.parent}`);
    assert.ok(existsSync(new URL('../assets/parts/' + p.file, import.meta.url)), `missing file ${p.file}`);
  });
  assert.equal(info.parts.filter((p) => p.parent === null).length, 1, 'exactly one root piece');
  assert.deepEqual([...ids].sort(), Object.keys(puppetPose('crawler', 0, 0, STILL).parts).sort(),
    'the pose and the parts file name different pieces');
});

test('frameIndex stays in 0..n-1 and repeats every period', () => {
  const period = PUPPET_PERIOD.crawler;
  for (let i = 0; i < 200; i++) {
    const t = i * 0.0371 + 0.011;
    const phase = (i * 0.9) % (2 * Math.PI);
    const f = frameIndex(t, phase, period, FRAMES);
    assert.ok(Number.isInteger(f) && f >= 0 && f < FRAMES, `frame ${f} out of range`);
    assert.equal(frameIndex(t + period, phase, period, FRAMES), f, `not periodic at t=${t}`);
  }
});

test('frameIndex gives frame i at the time the baked frame i is posed for', () => {
  const period = PUPPET_PERIOD.crawler;
  for (let i = 0; i < FRAMES; i++) {
    assert.equal(frameIndex((i / FRAMES) * period, 0, period, FRAMES), i);
  }
});

test('a crawler with a rig is drawn from its walk frame, and a hit turns the frame', () => {
  globalThis.DOMMatrix ??= class {};
  const info = JSON.parse(readFileSync(rigFile, 'utf8'));
  const rig = { type: 'crawler', viewBox: info.viewBox, root: info.parts.find((p) => p.parent === null) };
  const frames = [];
  const fakeCanvas = { width: 52, height: 66, spriteW: 40, spriteH: 60, padX: 6, padTop: 6 }; // a frame with margins
  const puppets = {
    rigs: new Map([['crawler', rig]]),
    cache: { frame: (r, i) => (frames.push(i), fakeCanvas), part: () => fakeCanvas },
  };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => fakeCanvas };
  const log = [];
  const ctx = new Proxy({
    canvas: { width: 800, height: 600 },
    setTransform: (...a) => log.push(['setTransform', ...a]),
    translate: (...a) => log.push(['translate', ...a]),
    rotate: (...a) => log.push(['rotate', ...a]),
    drawImage: (...a) => log.push(['drawImage', ...a]),
    createPattern: () => ({ setTransform() {} }),
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const world = createWorld({ seed: 1 });
  const e = spawnEnemy(world, 'crawler', world.player.x + 100, world.player.y);
  const view = { zoom: 1, dpr: 1, w: 800, h: 600 };
  const draw = (reducedMotion) => drawFrame(ctx, world, { x: world.player.x, y: world.player.y }, view, cache, 0.4, null,
    { shake: false, puppets, reducedMotion });

  draw(true);
  assert.deepEqual(frames, [0], 'reduced motion always draws walk frame 0');

  frames.length = 0;
  log.length = 0;
  draw(false);
  assert.equal(frames.length, 1);
  assert.ok(frames[0] >= 0 && frames[0] < FRAMES);
  assert.ok(!log.some((x) => x[0] === 'rotate' && Math.abs(x[1] + 3 * DEG) < 1e-9), 'no hit, no body turn');
  const feet = log.find((x) => x[0] === 'setTransform' && x[5] === 500); // the foe is 100 px right of the centre
  assert.equal(feet[6], 300 + 30, 'the feet sit half a sprite (not half a frame) below the centre');
  assert.ok(log.some((x) => x[0] === 'drawImage' && x[2] === -26 && x[3] === -66), 'the frame is drawn from its bottom centre');

  e.hurtT = HURT_TIME;
  log.length = 0;
  draw(false);
  assert.ok(log.some((x) => x[0] === 'rotate' && Math.abs(x[1] + 3 * DEG) < 1e-9), 'a hit turns the body by 3 degrees');
});
