import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { applyDamage, updateContact } from '../src/game/combat.js';
import { updateDirector } from '../src/game/spawner.js';
import { splitXp } from '../src/game/pickups.js';
import { visibleRect } from '../src/core/camera.js';
import { ENEMIES, ELITE, hpScale } from '../src/data/enemies.js';
import { MAX_ALIVE, SPECIAL_WAVES } from '../src/data/waves.js';

const DT = 1 / 60;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

// Spawn callback in the shape stepWorld gives the director; keeps what it made.
function makeSpawn(world) {
  const made = [];
  const spawn = (type, x, y, opts) => {
    const e = spawnEnemy(world, type, x, y, opts);
    if (e) made.push(e);
    return e;
  };
  return { made, spawn };
}

const chests = (world) => world.items.items.filter((i) => i.kind === 'chest').length;

test('at 90 s one elite is born, with stats scaled from its type', () => {
  const world = createWorld({ seed: 3 });
  const { made, spawn } = makeSpawn(world);
  world.waveIndex = 1; // the 0:40 burst has already left
  world.time = 90;
  updateDirector(world, spawn);
  const elites = made.filter((e) => e.elite);
  assert.equal(elites.length, 1);
  const [e] = elites;
  const def = ENEMIES[e.type];
  assert.ok(near(e.hp, def.hp * hpScale(1.5) * ELITE.hp), `hp ${e.hp}`);
  assert.ok(near(e.radius, def.radius * ELITE.scale[e.type]), `radius ${e.radius}`);
  assert.equal(world.nextEliteAt, 180);
});

test('an elite crawler touching the hero deals its damage times ELITE.damage', () => {
  const world = createWorld({ seed: 1 });
  world.heroStats.armor = 0;
  const p = world.player;
  spawnEnemy(world, 'crawler', p.x, p.y, { elite: true });
  const before = p.hp;
  world.grid.clear();
  updateContact(world, DT);
  assert.ok(near(before - p.hp, ENEMIES.crawler.damage * ELITE.damage), `lost ${before - p.hp}`);
});

test('a dead elite drops its XP as crystals and one chest', () => {
  const world = createWorld({ seed: 7 });
  world.time = 90;
  const e = spawnEnemy(world, 'crawler', 500, 0, { elite: true });
  applyDamage(world, e, e.hp, 'clawSwipe');
  assert.deepEqual(world.gems.items.map((g) => g.value), splitXp(ENEMIES.crawler.xp * ELITE.xp));
  assert.equal(chests(world), 1);
  assert.equal(world.stats.kills, 1);
  assert.equal(world.events.find((ev) => ev.type === 'kill').elite, true);
});

test('a common kill drops no chest', () => {
  const world = createWorld({ seed: 7 });
  const e = spawnEnemy(world, 'crawler', 500, 0);
  applyDamage(world, e, e.hp, 'clawSwipe');
  assert.equal(chests(world), 0);
  assert.equal(world.events.find((ev) => ev.type === 'kill').elite, false);
});

test('an elite killed twice in one step gives one chest, one XP drop and one kill', () => {
  const world = createWorld({ seed: 7 });
  const e = spawnEnemy(world, 'crawler', 500, 0, { elite: true });
  applyDamage(world, e, e.hp, 'clawSwipe');
  applyDamage(world, e, e.hp, 'clawSwipe');
  assert.equal(chests(world), 1);
  assert.equal(world.gems.count, splitXp(ENEMIES.crawler.xp * ELITE.xp).length);
  assert.equal(world.stats.kills, 1);
});

test('jumping from 0 to 200 s in one step gives one elite and the next one at 270 s', () => {
  const world = createWorld({ seed: 2 });
  const { made, spawn } = makeSpawn(world);
  world.waveIndex = SPECIAL_WAVES.length; // only the timed elites here
  world.time = 200;
  updateDirector(world, spawn);
  assert.equal(made.filter((e) => e.elite).length, 1);
  assert.equal(world.nextEliteAt, 270);
});

// Runs the director alone up to `until` seconds and lists what each scripted burst made, without the timed elites.
function waveLog(hard, until = 480) {
  const world = createWorld({ seed: 5, hard });
  world.nextEliteAt = Infinity;
  const log = [];
  for (let s = 0; s <= until; s++) {
    const { made, spawn } = makeSpawn(world);
    world.time = s;
    updateDirector(world, spawn);
    for (const e of made) {
      const last = log[log.length - 1];
      if (last && last[0] === s && last[1] === e.type && last[3] === Boolean(e.elite)) last[2]++;
      else log.push([s, e.type, 1, Boolean(e.elite)]);
    }
  }
  return { world, log };
}

test('the scripted waves come in small bursts: the same totals, spread out, plus one elite at 0:40', () => {
  const { world, log } = waveLog(false);
  assert.deepEqual(log, [
    [40, 'crawler', 1, true],
    [120, 'crawler', 6, false], [125, 'crawler', 6, false], [130, 'crawler', 6, false],
    [240, 'flyer', 6, false], [244, 'flyer', 6, false], [248, 'flyer', 6, false], [252, 'flyer', 6, false],
    [360, 'brute', 2, false], [366, 'brute', 2, false], [372, 'brute', 2, false],
    [450, 'crawler', 5, false], [454, 'crawler', 5, false], [458, 'flyer', 7, false], [462, 'crawler', 5, false],
    [465, 'flyer', 7, false], [468, 'brute', 3, false], [472, 'flyer', 6, false],
  ]);
  assert.equal(world.waveIndex, SPECIAL_WAVES.length);
});

test('Hard keeps its own totals, also in bursts, and has no elite at 0:40', () => {
  const { log } = waveLog(true);
  assert.equal(log.some(([, , , elite]) => elite), false);
  const at = (from, to) => log.filter(([s]) => s >= from && s < to).map(([s, , n]) => [s, n]);
  assert.deepEqual(at(120, 240), [[120, 10], [125, 10], [130, 10]]);
  assert.deepEqual(at(240, 360), [[240, 10], [244, 10], [248, 10], [252, 10]]);
  assert.equal(log.reduce((sum, [, , n]) => sum + n, 0), 30 + 40 + 6 + 38);
});

test('a ring burst is all outside the view and equally far from the hero', () => {
  const world = createWorld({ seed: 4 });
  world.player.x = 300;
  world.player.y = -200;
  world.nextEliteAt = Infinity;
  const p = world.player;
  world.waveIndex = SPECIAL_WAVES.findIndex((w) => w.at === 120);
  const { made, spawn } = makeSpawn(world);
  world.time = 120;
  updateDirector(world, spawn);
  assert.equal(made.length, 6);
  const rect = visibleRect({ x: p.x, y: p.y }, world.view.w, world.view.h, world.view.zoom);
  const d0 = Math.hypot(made[0].x - p.x, made[0].y - p.y);
  for (const e of made) {
    const inside = e.x >= rect.x0 && e.x <= rect.x1 && e.y >= rect.y0 && e.y <= rect.y1;
    assert.equal(inside, false, `(${e.x}, ${e.y}) is inside the view`);
    assert.ok(Math.abs(Math.hypot(e.x - p.x, e.y - p.y) - d0) < 1e-6);
  }
});

test('with 440 alive, the 2:00 bursts stop at the limit and nothing breaks', () => {
  const world = createWorld({ seed: 6 });
  for (let i = 0; i < 440; i++) spawnEnemy(world, 'crawler', 0, 0);
  world.nextEliteAt = Infinity; // keeps the elite out of this count
  world.waveIndex = SPECIAL_WAVES.findIndex((w) => w.at === 120);
  const { made, spawn } = makeSpawn(world);
  world.time = 130;
  assert.doesNotThrow(() => updateDirector(world, spawn));
  assert.equal(made.length, 10);
  assert.equal(world.enemies.count, 450);
});

test('a full enemy pool keeps nextEliteAt until a slot frees, then the elite is born', () => {
  const world = createWorld({ seed: 8 });
  for (let i = 0; i < MAX_ALIVE; i++) spawnEnemy(world, 'crawler', 0, 0);
  const { made, spawn } = makeSpawn(world);
  world.waveIndex = 1; // the 0:40 burst has already left
  world.time = 90;
  updateDirector(world, spawn);
  assert.equal(made.length, 0);
  assert.equal(world.nextEliteAt, 90);
  world.enemies.release(world.enemies.items[0]);
  updateDirector(world, spawn);
  assert.equal(made.filter((e) => e.elite).length, 1);
  assert.equal(world.nextEliteAt, 180);
});
