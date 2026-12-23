import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, DECAL_LIFE } from '../src/fx/fxworld.js';
import { drawDeathAir, drawDeathFloor, deathReach, prepareDeaths, DEATHS, makeSheet } from '../src/render/deathfx.js';
import { drawDecals } from '../src/render/draw.js';
import { SPAWNABLE } from '../src/data/waves.js';

const hero = { player: { x: 0, y: 0 } };
const TYPES = Object.keys(DEATHS);

// Canvas stub: logs calls and sets, tracks the furthest point, and fails on a coordinate that is not a finite number.
function recordingCtx() {
  const log = [];
  const far = { r: 0 };
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const mul = (b) => {
    m = [m[0] * b[0] + m[2] * b[1], m[1] * b[0] + m[3] * b[1], m[0] * b[2] + m[2] * b[3], m[1] * b[2] + m[3] * b[3],
      m[0] * b[4] + m[2] * b[5] + m[4], m[1] * b[4] + m[3] * b[5] + m[5]];
  };
  const own = {
    canvas: { width: 800, height: 600 },
    save: () => stack.push(m),
    restore: () => { m = stack.pop(); },
    translate: (x, y) => mul([1, 0, 0, 1, x, y]),
    rotate: (r) => mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
    scale: (x, y) => mul([x, 0, 0, y, 0, 0]),
    setTransform: (...a) => { m = a; },
  };
  const point = (x, y) => { far.r = Math.max(far.r, Math.hypot(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])); };
  own.moveTo = point;
  own.lineTo = point;
  const ctx = new Proxy({}, {
    get: (t, p) => (...args) => {
      for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${String(p)} got ${a}`);
      log.push([p, ...args]);
      return own[p]?.(...args);
    },
    set: (t, p, v) => { log.push(['set', p, v]); return true; },
  });
  return { ctx: new Proxy(ctx, { get: (t, p) => (p === 'canvas' ? own.canvas : t[p]) }), log, far };
}
const fills = (log) => log.filter((e) => e[0] === 'fill').length;
function dead(enemyType, opts = {}, event = {}) {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'kill', x: 40, y: 0, enemyType, elite: false, ...event }], hero, opts);
  return fx.decals[0];
}

test('every kind of foe that spawns has its own death', () => {
  for (const type of SPAWNABLE) assert.ok(DEATHS[type], type);
});

test('each death paints finite shapes inside its reach through its whole life, and never by fading', () => {
  for (const type of TYPES) {
    for (let x = 40; x < 44; x++) { // every look
      const d = dead(type, {}, { x });
      for (d.t = 0; d.t < d.life; d.t += 0.05) {
        const { ctx, log, far } = recordingCtx();
        drawDeathFloor(ctx, d, 0, 0, 1);
        drawDeathAir(ctx, d, 0, 0, 1);
        assert.ok(!log.some((e) => e[0] === 'set' && e[1] === 'globalAlpha'), `${type} fades`);
        assert.ok(far.r <= deathReach(d), `${type} at ${d.t.toFixed(2)} reaches ${far.r.toFixed(0)} of ${deathReach(d).toFixed(0)}`);
      }
    }
  }
});

test('the stain has shrunk to a trace when its life ends', () => {
  for (const type of TYPES) {
    const d = dead(type);
    const size = (t) => {
      d.t = t;
      const { ctx, far } = recordingCtx();
      drawDeathFloor(ctx, d, 0, -(DEATHS[type].feet ?? 0), 1); // round its own middle
      return far.r;
    };
    assert.ok(size(d.life - 0.01) < size(d.life / 2) * 0.55, `${type}: ${size(d.life - 0.01)} of ${size(d.life / 2)}`);
  }
});

test('the air part is over in a moment, and an elite dies bigger', () => {
  for (const type of TYPES) {
    const d = dead(type);
    const air = recordingCtx();
    d.t = 0.1;
    drawDeathAir(air.ctx, d, 0, 0, 1);
    assert.ok(fills(air.log) > 0, type);
    const later = recordingCtx();
    d.t = 0.7;
    drawDeathAir(later.ctx, d, 0, 0, 1);
    assert.equal(fills(later.log), 0, type);
  }
  assert.ok(deathReach(dead('brute', {}, { elite: true, scale: 1.3 })) > deathReach(dead('brute')));
});

test('reduced motion: nothing flies, and the stain and the wing scraps are on the floor from the first frame', () => {
  for (const type of TYPES) {
    const d = dead(type, { reducedMotion: true });
    const air = recordingCtx();
    drawDeathAir(air.ctx, d, 0, 0, 1);
    assert.equal(fills(air.log), 0, `${type} throws something`);
    const at = (t) => {
      const { ctx, log } = recordingCtx();
      d.t = t;
      drawDeathFloor(ctx, d, 0, 0, 1);
      return JSON.stringify(log);
    };
    assert.equal(at(0), at(0.8), `${type} moves`);
  }
});

test('bone burst takes the place of the splash, and the stain stays', () => {
  const d = dead('spitter', { effect: 'boneBurst' });
  d.t = 0.1;
  const air = recordingCtx();
  drawDeathAir(air.ctx, d, 0, 0, 1);
  assert.equal(fills(air.log), 0);
  const floor = recordingCtx();
  drawDeathFloor(floor.ctx, d, 0, 0, 1);
  assert.ok(fills(floor.log) > 0);
});

test('drawDecals paints deaths on the screen and skips the ones off it', () => {
  const draws = (x) => {
    const fx = createFx(1);
    fxEvents(fx, [{ type: 'kill', x, y: 100, enemyType: 'crawler', elite: false }], hero);
    updateFx(fx, 0.5, 0.5);
    const { ctx, log } = recordingCtx();
    drawDecals(ctx, fx, (v) => v, (v) => v, 1);
    return fills(log);
  };
  assert.ok(draws(100) > 0);
  assert.equal(draws(3000), 0);
});

test('a stain lasts DECAL_LIFE and then leaves the list', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'kill', x: 40, y: 0, enemyType: 'brute', elite: false }], hero);
  updateFx(fx, DECAL_LIFE - 0.01, 0);
  assert.equal(fx.decals.length, 1);
  updateFx(fx, 0.02, 0);
  assert.equal(fx.decals.length, 0);
});

test('prepareDeaths paints every image ahead, so no death paints one in the middle of a fight', () => {
  const made = [];
  const g = new Proxy({}, { get: () => () => {}, set: () => true });
  globalThis.document = { createElement: () => { const c = { getContext: () => g }; made.push(c); return c; } };
  try {
    const ctx = new Proxy({}, { get: () => () => {}, set: () => true });
    for (let i = 0; i < 5000; i++) prepareDeaths(ctx, 1.5, 0); // ms 0: one image a call
    const total = made.length;
    assert.ok(total > 0);
    const mb = made.reduce((n, c) => n + c.width * c.height * 4, 0) / 2 ** 20;
    assert.ok(mb < 60, `${mb.toFixed(0)} MB at 1.5 px per unit`);
    for (const type of TYPES) {
      for (let x = 40; x < 60; x++) {
        const d = dead(type, {}, { x });
        for (d.t = 0; d.t < d.life; d.t += 0.01) {
          drawDeathFloor(ctx, d, 0, 0, 1.5);
          drawDeathAir(ctx, d, 0, 0, 1.5);
        }
      }
    }
    assert.equal(made.length, total, 'a death painted an image that was not ready');
  } finally {
    delete globalThis.document;
  }
});

test('makeSheet keeps the paintings apart on one image and draws each round its own 0, 0', () => {
  const box = (x0, y0, x1, y1) => (g) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x1, y1); g.lineTo(x0, y1); g.closePath(); g.fillStyle = '#fff'; g.fill(); };
  const boxes = [[-5, -5, 60, 20], [0, -30, 90, 10], [-2, -2, 40, 8], [0, 0, 70, 44]];
  const sheet = makeSheet('test-sheet', boxes.map((b) => box(...b)), 170);
  const g = new Proxy({}, { get: () => () => {}, set: () => true });
  let made = 0;
  globalThis.document = { createElement: () => { made++; return { getContext: () => g }; } };
  try {
    const from = [];
    boxes.forEach((b, i) => {
      sheet.draw({ drawImage: (img, sx, sy, sw, sh, dx, dy, dw, dh) => {
        const [left, top] = [sx + b[0] * 2 - dx, sy + b[1] * 2 - dy]; // where its painting is; round it there is a clear margin
        assert.ok(left >= 0 && top >= 0 && left + (b[2] - b[0]) * 2 <= img.width && top + (b[3] - b[1]) * 2 <= img.height, `part ${i} is off the image`);
        assert.ok(dx <= b[0] * 2 && dy <= b[1] * 2 && dx + dw >= b[2] * 2 && dy + dh >= b[3] * 2, `part ${i} is cut`);
        from.push([sx, sy, sx + sw, sy + sh]);
      } }, i, 2);
    });
    assert.equal(made, 1);
    for (const [i, a] of from.entries()) for (const b of from.slice(i + 1)) assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], 'two parts overlap');
  } finally {
    delete globalThis.document;
  }
});
