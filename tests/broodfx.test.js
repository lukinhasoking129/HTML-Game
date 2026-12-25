import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { BOSS } from '../src/data/boss.js';
import { createFx, fxEvents, EARTH_COLORS } from '../src/fx/fxworld.js';
import { drawEnemy } from '../src/render/draw.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };
const A = BOSS.attacks;
const isAttack = (name) => (ev) => ev.type === 'bossAttack' && ev.attack === name;
const earth = (fx) => fx.particles.filter((p) => EARTH_COLORS.includes(p.color));
const mounds = (fx) => fx.decals.filter((d) => d.kind === 'mound');

// A fight with only her, as in boss.test.js: no spawner, no weapons.
function bossWorld(seed) {
  const world = createWorld({ seed });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.spawning = false;
  world.inventory.weapons = {};
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  return world;
}

function runUntil(world, pred, maxSeconds = 30) {
  for (let i = 0; i < maxSeconds / DT; i++) {
    stepWorld(world, DT, NO_MOVE);
    const ev = world.events.find(pred);
    world.events.length = 0;
    if (ev) return ev;
  }
  assert.fail(`no matching event within ${maxSeconds} s`);
}

const fakeWorld = { player: { x: 0, y: 0 } };
const points = Array.from({ length: 12 }, (_, i) => ({ x: 100 + i * 10, y: 200 - i * 5 }));

test('broodPrep and broodBirth carry the same 12 ring points, and the ring is at her radius plus the gap', () => {
  const world = bossWorld(29);
  world.invincible = true;
  runUntil(world, isAttack('brood'));
  const prep = runUntil(world, (ev) => ev.type === 'broodPrep');
  assert.equal(prep.points.length, 12);
  assert.equal(prep.time, A.brood.prep);
  const before = new Set(world.enemies.items);
  const birth = runUntil(world, (ev) => ev.type === 'broodBirth');
  assert.deepEqual(birth.points, prep.points);
  const b = world.boss;
  for (const p of birth.points) assert.ok(Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - (BOSS.radius + A.brood.gap)) < 1e-6);
  const fresh = world.enemies.items.filter((e) => e.type === 'crawler' && !before.has(e));
  assert.equal(fresh.length, 12);
  for (const c of fresh) {
    assert.ok(birth.points.some((p) => Math.abs(p.x - c.x) < 1e-9 && Math.abs(p.y - c.y) < 1e-9), 'born on a point');
    assert.ok(Math.abs(c.bornAt - world.time) <= DT + 1e-9, `bornAt ${c.bornAt} near world.time ${world.time}`);
  }
});

test('ordinary enemies have bornAt -1, and a reused pool object is reset to -1', () => {
  const world = createWorld({ seed: 2 });
  const e = spawnEnemy(world, 'crawler', 0, 0);
  assert.equal(e.bornAt, -1);
  e.bornAt = 5;
  world.enemies.release(e);
  const f = spawnEnemy(world, 'crawler', 0, 0);
  assert.equal(f, e, 'the pool hands back the same object');
  assert.equal(f.bornAt, -1);
});

test('broodPrep makes a mound and a crack at each point', () => {
  const fx = createFx(3);
  fxEvents(fx, [{ type: 'broodPrep', points, time: 0.4 }], fakeWorld);
  assert.equal(mounds(fx).length, 12);
  assert.equal(fx.decals.filter((d) => d.kind === 'crack').length, 12);
  for (const m of mounds(fx)) assert.ok(Math.abs(m.life - 0.55) < 1e-9, `mound life ${m.life}`);
});

test('broodBirth throws 5 clods per point and one trauma of 0.15', () => {
  const fx = createFx(3);
  fxEvents(fx, [{ type: 'broodBirth', points }], fakeWorld);
  assert.equal(earth(fx).length, 60);
  assert.equal(fx.trauma, 0.15);
});

test('broodBirth makes 2 soft dust clouds per point', () => {
  const fx = createFx(3);
  fxEvents(fx, [{ type: 'broodBirth', points }], fakeWorld);
  assert.equal(fx.particles.filter((p) => p.puff).length, 24);
});

test('reduced motion: broodBirth has no earth and no trauma', () => {
  const fx = createFx(3);
  fxEvents(fx, [{ type: 'broodBirth', points }], fakeWorld, { reducedMotion: true });
  assert.equal(earth(fx).length, 0);
  assert.equal(fx.trauma, 0);
});

// A context that keeps the last matrix set and records every setTransform.
function fakeCtx() {
  const c = {
    m: [1, 0, 0, 1, 0, 0],
    calls: [],
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; c.calls.push(c.m); },
    translate() {}, rotate() {}, save() {}, restore() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
    drawImage() {},
  };
  return c;
}

test('drawEnemy of a crawler 0.1 s after its birth ends on the identity matrix', () => {
  const ctx = fakeCtx();
  const cache = { get: () => ({ width: 40, height: 40 }), worldSize: () => ({ w: 40, h: 40 }) };
  const e = { type: 'crawler', x: 100, y: 100, facing: 1, phase: 0, scale: 1, windup: false, flash: 0, shotT: 0, hurtT: 0, elite: false, bornAt: 10 };
  drawEnemy(ctx, e, cache, 1, 1, (x) => x, (y) => y, 0.5, 800, 600, null, false, null, 10.1);
  assert.ok(ctx.calls.length > 0, 'the crawler was drawn');
  assert.deepEqual(ctx.m, [1, 0, 0, 1, 0, 0]);
});
