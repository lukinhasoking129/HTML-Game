import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, BOSS_COLORS, BONE } from '../src/fx/fxworld.js';
import { bossFill } from '../src/ui/hud.js';
import { drawFrame } from '../src/render/draw.js';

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
