import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy, updateEnemies } from '../src/game/enemies.js';
import { fireShot, updateShots } from '../src/game/shots.js';
import { ENEMIES } from '../src/data/enemies.js';

// Rebuilds the grid the way stepWorld does, so separation sees the spawned enemies.
const regrid = (world) => {
  world.grid.clear();
  for (const o of world.enemies.items) world.grid.insert(o);
};

test('spitter at 400 walks toward the hero', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 400, 0);
  regrid(world);
  updateEnemies(world, 1 / 60);
  assert.ok(e.vx < 0, `vx was ${e.vx}`);
  assert.ok(Math.abs(e.vy) < 1e-6, `vy was ${e.vy}`);
});

test('spitter at 100 walks away from the hero', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 100, 0);
  regrid(world);
  updateEnemies(world, 1 / 60);
  assert.ok(e.vx > 0, `vx was ${e.vx}`);
  assert.ok(Math.abs(e.vy) < 1e-6, `vy was ${e.vy}`);
});

test('spitter at 250 (keep distance) holds still', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 250, 0);
  regrid(world);
  updateEnemies(world, 1 / 60);
  assert.ok(Math.abs(e.vx) < 1e-6, `vx was ${e.vx}`);
  assert.ok(Math.abs(e.vy) < 1e-6, `vy was ${e.vy}`);
});

test('spitter with shotT 2.49 fires one shot at 180 u/s aimed at the hero', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 250, 0);
  e.shotT = 2.49;
  regrid(world);
  updateEnemies(world, 0.02);
  assert.equal(world.shots.count, 1);
  const s = world.shots.items[0];
  assert.ok(Math.abs(Math.hypot(s.vx, s.vy) - 180) < 1e-6, `speed ${Math.hypot(s.vx, s.vy)}`);
  // Direction from the shot to the hero must match its velocity direction.
  const hx = world.player.x - s.x;
  const hy = world.player.y - s.y;
  const len = Math.hypot(hx, hy);
  assert.ok(Math.abs(s.vx / 180 - hx / len) < 1e-6, `vx dir ${s.vx / 180} vs ${hx / len}`);
  assert.ok(Math.abs(s.vy / 180 - hy / len) < 1e-6, `vy dir ${s.vy / 180} vs ${hy / len}`);
  assert.equal(e.shotT, 0);
});

test('a shot that reaches the hero deals spitter damage (2 less with armor 2) and is released', () => {
  const world = createWorld();
  const dmg = ENEMIES.spitter.damage;
  world.heroStats.armor = 0;
  world.player.hp = 100;
  const e = spawnEnemy(world, 'spitter', 60, 0);
  fireShot(world, e);
  for (let i = 0; i < 120 && world.shots.count > 0; i++) updateShots(world, 1 / 60);
  assert.equal(world.shots.count, 0);
  assert.equal(world.player.hp, 100 - dmg);

  world.heroStats.armor = 2;
  world.player.hp = 100;
  fireShot(world, e);
  for (let i = 0; i < 120 && world.shots.count > 0; i++) updateShots(world, 1 / 60);
  assert.equal(world.shots.count, 0);
  assert.equal(world.player.hp, 100 - (dmg - 2));
});

test('a shot that misses is released after 4 s', () => {
  const world = createWorld();
  world.player.hp = 100;
  const e = spawnEnemy(world, 'spitter', 100, 0);
  const s = fireShot(world, e);
  s.vx = 0;
  s.vy = 180; // flies away from the hero along y
  for (let i = 0; i < 39; i++) updateShots(world, 0.1);
  assert.equal(world.shots.count, 1, 'still alive before 4 s');
  for (let i = 0; i < 2; i++) updateShots(world, 0.1);
  assert.equal(world.shots.count, 0, 'released after 4 s');
  assert.equal(world.player.hp, 100); // no hit taken
});

test('spitter exactly on the hero fires without NaN', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 0, 0);
  e.shotT = 2.49;
  regrid(world);
  updateEnemies(world, 0.02);
  assert.equal(world.shots.count, 1);
  const s = world.shots.items[0];
  for (const v of [s.x, s.y, s.vx, s.vy]) assert.ok(Number.isFinite(v), `non-finite ${v}`);
  assert.ok(Math.abs(s.vx - 180) < 1e-6 && Math.abs(s.vy) < 1e-6, 'aims along facing');
});

test('full shot pool: fireShot returns null and nothing breaks', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 250, 0);
  while (world.shots.spawn() !== null);
  assert.equal(fireShot(world, e), null);
  e.shotT = 2.49;
  regrid(world);
  assert.doesNotThrow(() => updateEnemies(world, 0.02));
  assert.doesNotThrow(() => updateShots(world, 1 / 60));
});

test('spitter stats match the data table', () => {
  assert.equal(ENEMIES.spitter.damage, 6);
  assert.equal(ENEMIES.spitter.move, 'keepAway');
  assert.equal(ENEMIES.spitter.shot.every, 2.5);
});

test('spitter out of range holds shotT at every - windup, windup false', () => {
  const world = createWorld();
  const { every, windup } = ENEMIES.spitter.shot;
  const e = spawnEnemy(world, 'spitter', 3000, 0);
  e.shotT = 0;
  regrid(world);
  updateEnemies(world, every); // one step long enough to reach `every`
  assert.equal(e.shotT, every - windup);
  assert.equal(e.windup, false);
  assert.equal(world.shots.count, 0);
});

test('firing a shot pushes a shot event at the spitter', () => {
  const world = createWorld();
  const e = spawnEnemy(world, 'spitter', 250, 0);
  fireShot(world, e);
  const ev = world.events.find((ev) => ev.type === 'shot');
  assert.ok(ev, 'no shot event');
  assert.equal(ev.x, e.x);
  assert.equal(ev.y, e.y);
});

test('spitter in range shows windup before it fires', () => {
  const world = createWorld();
  const { every, windup } = ENEMIES.spitter.shot;
  const e = spawnEnemy(world, 'spitter', 350, 0);
  e.shotT = every - windup;
  regrid(world);
  updateEnemies(world, 0.1);
  assert.equal(e.windup, true);
  assert.equal(world.shots.count, 0);
  updateEnemies(world, 0.2);
  assert.equal(world.shots.count, 1);
  assert.equal(e.windup, false);
});
