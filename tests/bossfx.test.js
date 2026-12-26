import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, BOSS_COLORS, BONE, BOSS_DEATH_LIFE, SHUT_LIFE, SLAM_LIFE } from '../src/fx/fxworld.js';
import { bossDeathPose, DEATH } from '../src/render/bosspose.js';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnBoss } from '../src/game/boss.js';
import { bossFill } from '../src/ui/hud.js';
import { warnStage } from '../src/render/bossfx.js';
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

test('bossDeath: max trauma, and one body that falls apart where she stood', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossDeath', x: 40, y: -20, facing: -1 }], noBoss);
  assert.equal(fx.trauma, 1);
  assert.equal(fx.explosions.length, 1);
  const { x, y, facing, still } = fx.explosions[0];
  assert.deepEqual({ x, y, facing, still }, { x: 40, y: -20, facing: -1, still: false });
  assert.equal(fx.particles.length, 0, 'no loose squares');
});

test('bossSlam breaks the floor where the blow lands and shakes; reduced motion keeps the floor and drops the shake', () => {
  for (const reducedMotion of [false, true]) {
    const fx = createFx(1);
    fxEvents(fx, [{ type: 'bossSlam', x: 12, y: 34 }], noBoss, { reducedMotion });
    const [d] = fx.decals;
    assert.deepEqual([d.kind, d.x, d.y, d.still], ['slam', 12, 34, reducedMotion]);
    assert.equal(fx.trauma > 0, !reducedMotion);
    updateFx(fx, SLAM_LIFE - 0.01, 0);
    assert.equal(fx.decals.length, 1);
    updateFx(fx, 0.02, 0);
    assert.equal(fx.decals.length, 0);
  }
});

test('sweepEnd keeps the ray for the moment it takes to break up', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'sweepEnd', x: 1, y: 2, angle: 0.5, dir: -1, len: 700, width: 34 }], noBoss);
  assert.equal(fx.gazes.length, 1);
  updateFx(fx, SHUT_LIFE - 0.01, 0);
  assert.equal(fx.gazes.length, 1);
  updateFx(fx, 0.02, 0);
  assert.equal(fx.gazes.length, 0);
});

test('in the game, a sweep ends in one sweepEnd where the ray stopped, and a blow in one bossSlam at its disc', () => {
  const world = createWorld({ seed: 3 });
  world.spawning = false;
  world.invincible = true;
  spawnBoss(world);
  let sweep = null;
  let warn = null;
  const seen = new Set();
  for (let i = 0; i < 60 * 60 && seen.size < 2; i++) {
    stepWorld(world, DT, { x: 0, y: 0 });
    for (const e of world.events) {
      if (e.type === 'sweepEnd') {
        seen.add(e.type);
        assert.ok(Math.abs(e.angle - (sweep.angle0 + sweep.dir * Math.PI / 2)) < 1e-9);
        assert.deepEqual([e.x, e.y, e.dir, e.len, e.width], [sweep.x, sweep.y, sweep.dir, sweep.len, sweep.width]);
      }
      if (e.type === 'bossSlam') {
        seen.add(e.type);
        assert.deepEqual([e.x, e.y], [warn.x, warn.y]);
      }
    }
    world.events.length = 0;
    sweep = world.effects.find((e) => e.type === 'sweep') ?? sweep;
    warn = world.effects.find((e) => e.type === 'slamWarn') ?? warn;
  }
  assert.deepEqual([...seen].sort(), ['bossSlam', 'sweepEnd']);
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
    pools: { items: [] }, harpoons: [], brood: [],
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

const SWEEP_WARN = { type: 'sweepWarn', x: 0, y: 0, angle: 0.3, dir: 1, len: 700, width: 34, life: 1, t: 0.5 };
const SWEEP = { type: 'sweep', x: 0, y: 0, angle0: 0, dir: 1, len: 700, width: 34, life: 1.2, t: 0.6 };

test('drawFrame draws every boss effect at any moment of it, with and without reduced motion', () => {
  globalThis.DOMMatrix ??= class {};
  for (const reducedMotion of [false, true]) {
    for (const k of [0, 0.3, 0.7, 0.999]) {
      const effects = [
        { ...SWEEP_WARN, t: k }, { ...SWEEP, t: 1.2 * k },
        { type: 'slamWarn', x: 50, y: 50, r: 100, life: 1.1, t: 1.1 * k },
        { ...SWEEP_WARN, follow: 0.5, t: k }, { type: 'slamWarn', x: 50, y: 50, r: 100, follow: 0.5, life: 1.1, t: 1.1 * k },
        { type: 'slamRing', x: 50, y: 50, rMax: 300, width: 28, life: 0.6, t: 0.6 * k },
      ];
      const fx = createFx(1);
      fxEvents(fx, [{ type: 'bossSlam', x: 0, y: 0 }, { type: 'sweepEnd', x: 0, y: 0, angle: 1, dir: 1, len: 700, width: 34 }, { type: 'bossDeath', x: 0, y: 0, facing: 1 }], noBoss, { reducedMotion });
      fx.decals[0].t = SLAM_LIFE * k;
      fx.gazes[0].t = SHUT_LIFE * k;
      fx.explosions[0].t = BOSS_DEATH_LIFE * k;
      const { ctx, calls } = fakeCtx();
      drawFrame(ctx, fakeWorld(effects), { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, fakeCache, 1, fx, { shake: false, reducedMotion });
      assert.ok(calls.fill > 0);
    }
  }
});

test('her death runs in real time, even in slow motion', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossDeath', x: 0, y: 0 }], noBoss);
  for (let real = 0; real < BOSS_DEATH_LIFE - 0.05; real += DT) updateFx(fx, DT * 0.25, DT);
  assert.equal(fx.explosions.length, 1);
  for (let i = 0; i < 6; i++) updateFx(fx, DT * 0.25, DT);
  assert.equal(fx.explosions.length, 0);
});

test('her body tips and sinks but never spins, and it has dropped when the victory screen comes (1.5 s)', () => {
  const start = bossDeathPose(0);
  for (const part of Object.values(start.parts)) assert.deepEqual([part.sx, part.sy].map((v) => +v.toFixed(3)), [1, 1]);
  let prev = start;
  for (let t = 0; t < DEATH.gone; t += DT) {
    const pose = bossDeathPose(t);
    for (const [name, part] of Object.entries(pose.parts)) {
      for (const v of Object.values(part)) assert.ok(Number.isFinite(v), `${name} at ${t}`);
      assert.ok(Math.abs(part.rot) < Math.PI / 2, `${name} turned ${part.rot} at ${t}`);
      assert.ok(part.sx > 0 && part.sy > 0, `${name} is turned inside out at ${t}`);
      assert.ok(Math.abs(part.rot - prev.parts[name].rot) < 0.35, `${name} jumps at ${t}`);
    }
    prev = pose;
  }
  assert.ok(bossDeathPose(1.5).parts.bulb.dy > 60, 'on the floor by then');
  assert.equal(bossDeathPose(DEATH.gone), null);
  assert.equal(Math.abs(bossDeathPose(0.3, true).body.dx), 0, 'no trembling with reduced motion');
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

test('while a warning follows the hero it does not show the danger area; from the lock on it does', () => {
  globalThis.DOMMatrix ??= class {};
  const draw = (fx) => {
    const { ctx, log } = recordingCtx();
    drawFrame(ctx, fakeWorld([fx]), { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, fakeCache, 1, createFx(1), { shake: false });
    return log;
  };
  const wedges = (t) => draw({ ...SWEEP_WARN, follow: 0.6, life: 1.3, t }).filter((e) => e[0] === 'arc' && e[3] === 700).length;
  assert.equal(wedges(0.3), 0);
  assert.equal(wedges(0.61), 1);
  assert.deepEqual(warnStage({ t: 0.35, follow: 0.7, life: 1.45 }), { aim: 0.5, k: 0, flash: 0 });
  assert.equal(warnStage({ t: 0.7, follow: 0.7, life: 1.45 }).flash, 1);
  assert.ok(Math.abs(warnStage({ t: 1.45, follow: 0.7, life: 1.45 }).k - 1) < 1e-9);
  assert.deepEqual(warnStage({ t: 0, life: 0.5 }), { aim: 1, k: 0, flash: 0 }, 'one that never follows is locked from the start');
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

test('with reduced motion the ray holds one drawing while it turns; without it, the line round it runs', () => {
  globalThis.DOMMatrix ??= class {};
  const lines = (t, reducedMotion) => {
    const { ctx, log } = recordingCtx();
    drawFrame(ctx, fakeWorld([{ ...SWEEP, t }]), { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, fakeCache, 1, createFx(1), { shake: false, reducedMotion });
    return JSON.stringify(log.filter((e) => e[0] === 'lineTo'));
  };
  assert.notEqual(lines(0.3, false), lines(0.4, false));
  assert.equal(lines(0.3, true), lines(0.4, true));
});
