import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { BURST_LIFE, createFx, fxEvents, updateFx } from '../src/fx/fxworld.js';
import { drawFrame } from '../src/render/draw.js';
import { drawRewardAir, drawRewardBehind, drawRewardFloor, CHEST, LEVEL, REVIVE } from '../src/render/rewardfx.js';

// Canvas stub: the area painted, how far it reaches and the values set; fails on a number that is not finite.
function recordingCtx() {
  const sets = [];
  const shapes = [];
  let m = [1, 0, 0, 1, 0, 0];
  const saved = [];
  const mul = (a, b, c, d, e, f) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
  const own = {
    save: () => saved.push(m),
    restore: () => { m = saved.pop(); },
    setTransform: (...a) => { m = a; },
    scale: (x, y) => mul(x, 0, 0, y, 0, 0),
    translate: (x, y) => mul(1, 0, 0, 1, x, y),
    rotate: (a) => mul(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0),
    moveTo: (x, y) => { shapes.push([]); own.lineTo(x, y); },
    lineTo: (x, y) => { if (!shapes.length) shapes.push([]); shapes.at(-1).push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]); },
  };
  const ctx = new Proxy({}, {
    get: (t, k) => (...a) => {
      for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`);
      return own[k]?.(...a);
    },
    set: (t, k, v) => { sets.push([k, v]); return true; },
  });
  const areaOf = (s) => Math.abs(s.reduce((sum, p, i) => sum + p[0] * s[(i + 1) % s.length][1] - s[(i + 1) % s.length][0] * p[1], 0)) / 2;
  return {
    ctx, sets, shapes,
    area: () => shapes.reduce((sum, s) => sum + areaOf(s), 0),
    far: () => Math.max(0, ...shapes.flat().map(([x, y]) => Math.hypot(x, y))),
  };
}
const HERO = { x: 0, y: 0, facing: 1, moving: false };
const burst = (kind, t, more = {}) => ({ kind, x: 0, y: 0, side: -1, big: false, still: false, life: BURST_LIFE[kind], t, ...more });
const draw = (b, zd = 1) => {
  const r = recordingCtx();
  drawRewardFloor(r.ctx, b, 0, 0, zd);
  drawRewardBehind(r.ctx, b, 0, 0, zd);
  drawRewardAir(r.ctx, b, 0, 0, zd, 52, -20);
  return r;
};
const KINDS = Object.keys(BURST_LIFE);
const PEAK = { level: LEVEL.open + 0.02, revive: REVIVE.open + 0.02, chest: 0.4 };

test('a level, a Second Chance and a chest each start their own burst; other pickups start none', () => {
  for (const [event, kind] of [[{ type: 'levelup' }, 'level'], [{ type: 'revive' }, 'revive'], [{ type: 'item', kind: 'chest' }, 'chest'], [{ type: 'item', kind: 'bigChest' }, 'chest']]) {
    const fx = createFx(1);
    fxEvents(fx, [event], { player: HERO });
    assert.deepEqual(fx.bursts.map((b) => [b.kind, b.big]), [[kind, event.kind === 'bigChest']]);
    updateFx(fx, BURST_LIFE[kind] - 0.01, 0.1);
    assert.equal(fx.bursts.length, 1);
    updateFx(fx, 0.02, 0.1);
    assert.equal(fx.bursts.length, 0);
  }
  const fx = createFx(1);
  fxEvents(fx, ['heal', 'magnet', 'ichor'].map((kind) => ({ type: 'item', kind })), { player: HERO });
  assert.equal(fx.bursts.length, 0);
});

test('two levels at once show one eye, and chests stay a few at most', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'levelup' }, { type: 'levelup' }], { player: HERO });
  assert.equal(fx.bursts.length, 1);
  fxEvents(fx, Array.from({ length: 30 }, () => ({ type: 'item', kind: 'chest' })), { player: HERO });
  assert.ok(fx.bursts.length <= 6);
});

test('a chest opens behind the hero, a big one farther away', () => {
  for (const facing of [1, -1]) {
    const at = ['chest', 'bigChest'].map((kind) => {
      const fx = createFx(1);
      fxEvents(fx, [{ type: 'item', kind }], { player: { ...HERO, x: 500, facing } });
      return (fx.bursts[0].x - 500) * facing;
    });
    assert.ok(at[0] < -40 && at[1] < at[0], `at ${at}`);
  }
});

test('the bursts take nothing from the effects rng', () => {
  const fx = createFx(9);
  const same = createFx(9);
  fxEvents(fx, [{ type: 'levelup' }, { type: 'revive' }, { type: 'item', kind: 'chest' }], { player: HERO });
  assert.equal(fx.rng.range(0, 1), same.rng.range(0, 1));
});

test('each burst starts small, peaks and ends by shape: nothing fades and almost nothing is left at the end', () => {
  for (const kind of KINDS) {
    const life = BURST_LIFE[kind];
    const peak = draw(burst(kind, PEAK[kind])).area();
    assert.ok(draw(burst(kind, life - 0.005)).area() < peak * 0.2, `${kind}: ${draw(burst(kind, life - 0.005)).area()} of ${peak} left`);
    for (let t = 0; t < life; t += 0.01) {
      const r = draw(burst(kind, t));
      assert.ok(!r.sets.some(([k]) => k === 'globalAlpha'), `${kind} changes its opacity`);
      assert.ok(r.far() < 175, `${kind} at ${t.toFixed(2)} reaches ${r.far()}`);
    }
  }
  assert.ok(draw(burst('level', 0.005)).area() < draw(burst('level', PEAK.level)).area() * 0.2);
});

test('the eye is open before the cards cover the screen, and still open when they leave', () => {
  // The slow motion of a level lasts 0.3 s real, about 0.19 s of effects time.
  const full = draw(burst('level', LEVEL.hold - 0.05, { still: true })).far();
  const r = recordingCtx();
  drawRewardFloor(r.ctx, burst('level', 0.187), 0, 0, 1);
  assert.ok(r.far() > full * 0.98);
});

test('reduced motion: one still picture for the whole life of the burst', () => {
  for (const kind of KINDS) {
    const first = draw(burst(kind, 0, { still: true })).shapes;
    assert.ok(first.length > 0, `${kind} draws nothing`);
    for (const t of [0.2, 0.5, BURST_LIFE[kind] - 0.01]) assert.deepEqual(draw(burst(kind, t, { still: true })).shapes, first, `${kind} at ${t}`);
  }
});

test('the gold runs to where the hero is', () => {
  const near = (hx) => {
    const r = recordingCtx();
    drawRewardAir(r.ctx, burst('chest', CHEST.fold), 0, 0, 1, hx, 0);
    return r.shapes.flat().reduce((sum, [x]) => sum + x, 0) / r.shapes.flat().length;
  };
  assert.ok(near(200) > 60 && near(-200) < -60);
});

test('enemy shots are drawn over the arms of the Second Chance', () => {
  const world = createWorld({ seed: 2 });
  const p = world.player;
  Object.assign(world.shots.spawn(), { x: p.x + 20, y: p.y, vx: 60, vy: 0, t: 0.1, radius: 8, ang: 0 });
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'revive' }], world);
  updateFx(fx, REVIVE.shut + 0.05, 0.1);
  const order = [];
  const canvas = { width: 800, height: 600 };
  const ctx = new Proxy({ canvas }, {
    get: (t, k) => (k === 'canvas' ? canvas : k === 'createPattern' ? () => ({ setTransform() {} }) : k.startsWith?.('create') ? () => ({ addColorStop() {} }) : () => {}),
    set: (t, k, v) => { if (k === 'fillStyle') order.push(v); return true; },
  });
  globalThis.DOMMatrix ??= class {};
  const cache = { get: () => ({ width: 64, height: 64 }), worldSize: () => ({ w: 64, h: 64 }) };
  drawFrame(ctx, world, { x: p.x, y: p.y }, { zoom: 1, dpr: 1, w: 800, h: 600 }, cache, 0, fx, { shake: false });
  const sucker = order.lastIndexOf('#3fc4c0');
  assert.ok(sucker >= 0, 'the arms are drawn');
  assert.ok(order.lastIndexOf('#9cc22a') > sucker, 'the shot comes after them');
});
