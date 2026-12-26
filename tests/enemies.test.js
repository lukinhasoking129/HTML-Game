import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy, updateEnemies } from '../src/game/enemies.js';
import { MAX_ALIVE } from '../src/data/waves.js';

test('crawler at (100,0) gets closer to the hero within 0.5 s', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'crawler', 100, 0);
  const d0 = Math.hypot(e.x - world.player.x, e.y - world.player.y);
  for (let i = 0; i < 30; i++) {
    updateEnemies(world, 0.5 / 30);
    world.grid.clear();
    for (const o of world.enemies.items) world.grid.insert(o);
  }
  const d1 = Math.hypot(e.x - world.player.x, e.y - world.player.y);
  assert.ok(d1 < d0, `distance went from ${d0} to ${d1}`);
});

test('crawler exactly on the hero does not produce NaN', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'crawler', 0, 0);
  updateEnemies(world, 1 / 60);
  assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
  assert.ok(Number.isFinite(e.vx) && Number.isFinite(e.vy));
});

test('flyer wobbles: x and y change in a non-collinear way', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'flyer', 300, 0);
  const pts = [];
  for (let i = 0; i < 60; i++) {
    updateEnemies(world, 1 / 60);
    pts.push([e.x, e.y]);
  }
  // Cross product of the first and last displacement from start: non-zero means it bent off the straight line.
  const [x0, y0] = pts[0];
  const [xn, yn] = pts[pts.length - 1];
  const [xm, ym] = pts[Math.floor(pts.length / 2)];
  const cross = (xm - x0) * (yn - y0) - (ym - y0) * (xn - x0);
  assert.ok(Math.abs(cross) > 1e-6, 'flyer path is collinear');
});

test('enemy at (5000,0) with 1920x1080 view comes back within 1.5 x diagonal', () => {
  const world = createWorld({ view: { w: 1920, h: 1080, zoom: 1 } });
  const e = spawnEnemy(world, 'crawler', 5000, 0);
  updateEnemies(world, 1 / 60);
  const diag = Math.hypot(1920, 1080);
  const dist = Math.hypot(e.x - world.player.x, e.y - world.player.y);
  assert.ok(dist < 1.5 * diag, `distance ${dist} >= ${1.5 * diag}`);
});

test('450 spawns fill the pool and the 451st returns null', () => {
  const world = createWorld();
  for (let i = 0; i < MAX_ALIVE; i++) assert.ok(spawnEnemy(world, 'crawler', 0, 0));
  assert.equal(world.enemies.count, 450);
  assert.equal(spawnEnemy(world, 'crawler', 0, 0), null);
});

test('crawler hp at minute 5 is 10 x 1.45, and 10 x 1.6 on Hard; from minute 8 on both are the same', () => {
  const hpAt = (minute, hard) => {
    const world = createWorld({ hard });
    world.time = minute * 60;
    const e = spawnEnemy(world, 'crawler', 0, 0);
    assert.equal(e.maxHp, e.hp);
    return e.hp;
  };
  assert.ok(Math.abs(hpAt(5, false) - 14.5) < 1e-9);
  assert.ok(Math.abs(hpAt(5, true) - 16) < 1e-9);
  for (const minute of [8, 20]) assert.ok(Math.abs(hpAt(minute, false) - hpAt(minute, true)) < 1e-9);
});

test('a pooled object reused by spawnEnemy is not buried', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'crawler', 0, 0);
  e.buried = true;
  world.enemies.release(e);
  const again = spawnEnemy(world, 'crawler', 0, 0);
  assert.equal(again, e, 'the pool hands back the same object');
  assert.equal(again.buried, false);
});

test('hurtT starts at 0 on spawn and counts down to 0', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'crawler', 300, 0);
  assert.equal(e.hurtT, 0);
  e.hurtT = 0.15;
  updateEnemies(world, 0.1);
  assert.ok(Math.abs(e.hurtT - 0.05) < 1e-12, `hurtT ${e.hurtT}`);
  updateEnemies(world, 0.1);
  assert.equal(e.hurtT, 0);
});
