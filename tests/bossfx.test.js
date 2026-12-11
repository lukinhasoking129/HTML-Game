import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, BOSS_COLORS, BONE } from '../src/fx/fxworld.js';
import { bossFill } from '../src/ui/hud.js';
import { drawFrame, warnAlpha } from '../src/render/draw.js';

const DT = 1 / 60;
const noBoss = { player: { x: 0, y: 0 }, boss: null };

test('bossIntro adds 0.8 trauma', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossIntro' }], noBoss);
  assert.ok(Math.abs(fx.trauma - 0.8) < 1e-9, `trauma ${fx.trauma}`);
});

test('bossPhase adds 0.5 trauma and a magenta burst around her', () => {
  const fx = createFx(1);
  const world = { player: { x: 0, y: 0 }, boss: { x: 100, y: -50 } };
  fxEvents(fx, [{ type: 'bossPhase', phase: 2 }], world);
  assert.ok(Math.abs(fx.trauma - 0.5) < 1e-9, `trauma ${fx.trauma}`);
  assert.equal(fx.particles.length, 16);
  const allowed = [BOSS_COLORS.hi, BOSS_COLORS.base, BONE];
  for (const p of fx.particles) {
    assert.ok(allowed.includes(p.color), `colour ${p.color}`);
    assert.equal(p.x, 100);
    assert.equal(p.y, -50);
  }
});

test('bossPhase with no boss alive adds trauma but no particles', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossPhase', phase: 3 }], noBoss);
  assert.ok(Math.abs(fx.trauma - 0.5) < 1e-9);
  assert.equal(fx.particles.length, 0);
});

test('bossAttack (slam) does nothing in fxworld', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossAttack', attack: 'slam', x: 0, y: 0 }], noBoss);
  assert.equal(fx.trauma, 0);
  assert.equal(fx.particles.length, 0);
});

test('bossDeath: max trauma, bursts from her spot for about 1.5 s, then they stop', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossDeath', x: 40, y: -20 }], noBoss);
  assert.equal(fx.trauma, 1);
  assert.equal(fx.explosions.length, 1);

  const bursts = []; // seconds at which new particles were born
  let now = 0;
  for (let i = 0; i < 120; i++) { // 2 s of game time
    now += DT;
    updateFx(fx, DT, DT);
    if (fx.particles.some((p) => p.t === 0)) bursts.push(now);
  }
  assert.ok(bursts.length >= 12, `bursts ${bursts.length}`);
  assert.ok(bursts[0] < 0.1, `first burst at ${bursts[0]}`);
  assert.ok(bursts[bursts.length - 1] > 1.3, `last burst at ${bursts[bursts.length - 1]}`);
  assert.ok(bursts[bursts.length - 1] < 1.55, `bursts go on past 1.5 s: ${bursts[bursts.length - 1]}`);
  assert.equal(fx.explosions.length, 0);
});

test('explosions are capped at 4', () => {
  const fx = createFx(1);
  const events = [];
  for (let i = 0; i < 6; i++) events.push({ type: 'bossDeath', x: i, y: 0 });
  fxEvents(fx, events, noBoss);
  assert.equal(fx.explosions.length, 4);
});

test('bossFill is hp over maxHp, clamped to 0..1, and 0 when maxHp is 0', () => {
  assert.equal(bossFill(3000, 6000), 0.5);
  assert.equal(bossFill(-5, 6000), 0);
  assert.equal(bossFill(7000, 6000), 1);
  assert.equal(bossFill(0, 0), 0);
});

// Canvas stub: records how many times each method is called and accepts any property.
function fakeCtx() {
  const calls = {};
  const target = { canvas: { width: 800, height: 600 } };
  const stub = () => ({ addColorStop() {}, setTransform() {} });
  return {
    calls,
    ctx: new Proxy(target, {
      get(t, p) {
        if (p in t) return t[p];
        return (...args) => {
          calls[p] = (calls[p] ?? 0) + 1;
          return stub(args);
        };
      },
    }),
  };
}

const fakeCache = {
  get: () => ({ width: 10, height: 10 }),
  worldSize: () => ({ w: 10, h: 10 }),
};

function fakeWorld(effects) {
  return {
    player: { x: 0, y: 0, hp: 100, animT: 0, moving: false, facing: 1 },
    heroStats: { maxHp: 100 },
    pools: { items: [] },
    gems: { items: [] },
    items: { items: [] },
    enemies: { items: [] },
    shots: { items: [] },
    orbit: { shards: [] },
    effects,
    novas: [],
    boss: null,
  };
}

test('drawFrame draws the four boss effects without throwing', () => {
  globalThis.DOMMatrix ??= class {};
  const effects = [
    { type: 'sweepWarn', x: 0, y: 0, angle: 0.3, len: 700, width: 34, life: 1, t: 0.5 },
    { type: 'sweep', x: 0, y: 0, angle0: 0, dir: 1, len: 700, width: 34, life: 1.2, t: 0.6 },
    { type: 'slamWarn', x: 50, y: 50, r: 130, life: 0.8, t: 0.4 },
    { type: 'slamRing', x: 50, y: 50, rMax: 300, width: 28, life: 0.6, t: 0.3 },
  ];
  const { ctx, calls } = fakeCtx();
  const view = { zoom: 1, dpr: 1 };
  const cam = { x: 0, y: 0 };
  const fx = createFx(1);
  drawFrame(ctx, fakeWorld(effects), cam, view, fakeCache, 1, fx, { shake: false });
  assert.ok(calls.arc >= 3, `arc calls ${calls.arc}`); // slamWarn (2) and slamRing (1)
  assert.ok(calls.lineTo >= 2, `lineTo calls ${calls.lineTo}`); // sweepWarn and sweep
});

test('bossDeath bursts last 1.5 s of real time, even in slow motion', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossDeath', x: 0, y: 0 }], noBoss);
  let real = 0;
  let lastBurst = 0;
  for (let i = 0; i < 120; i++) { // 2 s of real time, game time at a quarter speed
    real += DT;
    updateFx(fx, DT * 0.25, DT);
    if (fx.particles.some((p) => p.t === 0)) lastBurst = real;
  }
  assert.ok(lastBurst > 1.3, `last burst at ${lastBurst} real s`);
  assert.ok(lastBurst < 1.55, `bursts go on past 1.5 real s: ${lastBurst}`);
  assert.equal(fx.explosions.length, 0);
});

// Canvas stub that logs every method call and every property set, in order.
function recordingCtx() {
  const log = [];
  const stub = { addColorStop() {}, setTransform() {} };
  const ctx = new Proxy({ canvas: { width: 800, height: 600 } }, {
    get(t, p) {
      if (p in t) return t[p];
      return (...args) => { log.push([p, ...args]); return stub; };
    },
    set(t, p, v) {
      log.push(['set', p, v]);
      t[p] = v;
      return true;
    },
  });
  return { ctx, log };
}

test('sweepWarn draws a 90 degree wedge on the side it turns to, and the band at its real width', () => {
  globalThis.DOMMatrix ??= class {};
  for (const dir of [1, -1]) {
    const { ctx, log } = recordingCtx();
    const effects = [{ type: 'sweepWarn', x: 0, y: 0, angle: 0.3, dir, len: 700, width: 34, life: 1, t: 0.5 }];
    drawFrame(ctx, fakeWorld(effects), { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, fakeCache, 1, createFx(1), { shake: false });
    const wedge = log.filter((e) => e[0] === 'arc' && e[3] === 700);
    assert.equal(wedge.length, 1, `dir ${dir}: one wedge of radius len`);
    assert.ok(Math.abs(wedge[0][5] - (0.3 + dir * Math.PI / 2)) < 1e-9, `dir ${dir}: ends at ${wedge[0][5]}`);
    assert.equal(wedge[0][6], dir < 0, `dir ${dir}: counter-clockwise only for -1`);
    assert.ok(log.some((e) => e[0] === 'set' && e[1] === 'lineWidth' && e[2] === 34), `dir ${dir}: band at width 34`);
  }
});

test('slamWarn disc is clearly visible when the blow is about to land', () => {
  globalThis.DOMMatrix ??= class {};
  const { ctx, log } = recordingCtx();
  const effects = [{ type: 'slamWarn', x: 0, y: 0, r: 100, life: 1.1, t: 1.05 }];
  drawFrame(ctx, fakeWorld(effects), { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, fakeCache, 1, createFx(1), { shake: false });
  const firstFill = log.findIndex((e) => e[0] === 'fill');
  assert.ok(firstFill > 0, 'the disc is filled');
  let alpha = 0;
  for (let i = 0; i < firstFill; i++) if (log[i][0] === 'set' && log[i][1] === 'globalAlpha') alpha = log[i][2];
  assert.ok(alpha >= 0.4, `disc alpha ${alpha} at the end of the warning`);
});

test('sweep centre line: pulses while motion is on, holds still with reduced motion and grows with k', () => {
  assert.notEqual(warnAlpha(0.5, 0, false), warnAlpha(0.5, 0.0625, false), 'pulses');
  assert.equal(warnAlpha(0.5, 0, true), warnAlpha(0.5, 0.0625, true), 'still');
  assert.ok(Math.abs(warnAlpha(0.5, 0.3, true) - 0.65) < 1e-9);
  assert.ok(warnAlpha(0.9, 0.3, true) > warnAlpha(0.2, 0.3, true), 'grows');
});
