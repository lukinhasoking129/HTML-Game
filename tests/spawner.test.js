import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { spawnRate, xpWorth, pickEnemyType, MAX_ALIVE, SPAWN_MARGIN, RUSH } from '../src/data/waves.js';
import { xpToNext } from '../src/data/balance.js';
import { spawnPoint, updateSpawner } from '../src/game/spawner.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('spawnRate: thin until 8:00, never falling, and full from then on; Hard is full from the start', () => {
  assert.ok(near(spawnRate(0), 1.3));
  assert.ok(near(spawnRate(5), 3.3));
  assert.ok(near(spawnRate(0, true), 1.5) && near(spawnRate(5, true), 4.5));
  for (let m = 0; m < 30; m += 0.25) {
    assert.ok(spawnRate(m + 0.25) > spawnRate(m), `minute ${m}`);
    assert.ok(m < 8 ? spawnRate(m) < spawnRate(m, true) : near(spawnRate(m), spawnRate(m, true)), `minute ${m}`);
  }
});

test('xpWorth: a crystal is worth more while the horde is thin, and its plain value from 8:00 on', () => {
  for (let m = 0; m < 8; m += 0.5) assert.ok(xpWorth(m) > 1 && xpWorth(m) < 2, `minute ${m}: ${xpWorth(m)}`);
  for (const m of [8, 12, 30]) assert.ok(near(xpWorth(m), 1));
});

test('xpToNext: 3 at level 1 and 18 at level 3', () => {
  assert.equal(xpToNext(1), 3);
  assert.equal(xpToNext(3), 18);
});

test('pickEnemyType at minute 0.5 only gives crawler', () => {
  const rng = createRng(11);
  for (let i = 0; i < 2000; i++) {
    assert.equal(pickEnemyType(0.5, rng), 'crawler');
  }
});

test('pickEnemyType at minute 2.5 gives crawler 55, flyer 25, spitter 20 (+-5 points each)', () => {
  const rng = createRng(12);
  const counts = { crawler: 0, flyer: 0, spitter: 0, other: 0 };
  const n = 20000;
  for (let i = 0; i < n; i++) {
    const t = pickEnemyType(2.5, rng);
    if (t in counts) counts[t]++;
    else counts.other++;
  }
  assert.equal(counts.other, 0);
  assert.ok(Math.abs((counts.crawler / n) * 100 - 55) < 5);
  assert.ok(Math.abs((counts.flyer / n) * 100 - 25) < 5);
  assert.ok(Math.abs((counts.spitter / n) * 100 - 20) < 5);
});

test('spawnPoint: 1000 points are outside rect and at most SPAWN_MARGIN+1 from its border', () => {
  const rect = { x0: -100, y0: -50, x1: 100, y1: 50 };
  const rng = createRng(13);
  for (let i = 0; i < 1000; i++) {
    const { x, y } = spawnPoint(rect, rng);
    const inside = x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1;
    assert.equal(inside, false, `point (${x}, ${y}) is inside rect`);
    const dx = Math.max(rect.x0 - x, 0, x - rect.x1);
    const dy = Math.max(rect.y0 - y, 0, y - rect.y1);
    const dist = Math.max(dx, dy);
    assert.ok(dist <= SPAWN_MARGIN + 1, `point (${x}, ${y}) is ${dist} away from rect`);
  }
});

const makeWorld = (extra = {}) => ({
  time: 0,
  rng: createRng(21),
  view: { w: 800, h: 600, zoom: 1 },
  player: { x: 0, y: 0 },
  enemies: { count: 0 },
  spawnAcc: 0,
  ...extra,
});

test('updateSpawner: about 13 spawns in 10 s at minute 0', () => {
  const world = makeWorld();
  let spawned = 0;
  const spy = (type, x, y) => {
    spawned++;
    world.enemies.count++;
    return { type, x, y };
  };
  const dt = 1 / 60;
  for (let i = 0; i < 600; i++) updateSpawner(world, dt, spy);
  assert.ok(Math.abs(spawned - 13) <= 1, `spawned ${spawned}`);
});

test('updateSpawner: never goes above MAX_ALIVE', () => {
  const world = makeWorld({ time: 60 * 30 });
  world.enemies.count = MAX_ALIVE - 5;
  let max = world.enemies.count;
  const spy = () => {
    world.enemies.count++;
    max = Math.max(max, world.enemies.count);
    return {};
  };
  for (let i = 0; i < 3000; i++) updateSpawner(world, 1 / 60, spy);
  assert.ok(max <= MAX_ALIVE, `max alive ${max}`);
});

test('updateSpawner: 60 s at minute 2.5 spawns spitters too', () => {
  const world = makeWorld({ time: 150 });
  const types = [];
  const spy = (type) => {
    types.push(type);
    world.enemies.count++;
    return {};
  };
  for (let i = 0; i < 3600; i++) {
    updateSpawner(world, 1 / 60, spy);
    world.time += 1 / 60;
  }
  assert.ok(types.length > 100, `spawned ${types.length}`);
  assert.equal(types.includes('spitter'), true);
});

test('updateSpawner: Boss Rush brings only its share of the usual horde', () => {
  const count = (mode) => {
    const world = makeWorld({ time: 450, mode, nextBossAt: 480 });
    let n = 0;
    for (let i = 0; i < 1200; i++) updateSpawner(world, 1 / 60, () => (n++, {}));
    return n;
  };
  assert.ok(RUSH.spawn > 0 && RUSH.spawn < 1);
  assert.ok(Math.abs(count('bossrush') - count('normal') * RUSH.spawn) <= 1, `${count('bossrush')} of ${count('normal')}`);
});
