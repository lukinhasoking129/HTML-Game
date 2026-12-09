import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../src/data/weapons.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { updateWeapons } from '../src/game/weapons/index.js';
import { fireBloodNova, updateNovas } from '../src/game/weapons/bloodNova.js';
import { fireVeinPools, updatePools } from '../src/game/weapons/veinPools.js';

const mods = { damageMul: 1, areaMul: 1 };
const DT = 1 / 60;

// A crawler with a huge hp, so a hit never kills it and the damage taken is 1e6 - hp.
function place(world, x, y) {
  const e = spawnEnemy(world, 'crawler', x, y);
  e.hp = 1e6;
  e.maxHp = 1e6;
  return e;
}

function rebuildGrid(world) {
  world.grid.clear();
  for (const e of world.enemies.items) world.grid.insert(e);
}

test('Blood Nova level 1: a foe 100 away takes 20 once in 0.5 s, a foe 200 away takes nothing, pushed right', () => {
  const world = createWorld();
  const near = place(world, 100, 0);
  const far = place(world, 200, 0);
  rebuildGrid(world);
  assert.equal(fireBloodNova(world, WEAPONS.bloodNova.levels[0], mods), true);
  for (let i = 0; i < 30; i++) updateNovas(world, DT);
  assert.equal(1e6 - near.hp, 20);
  assert.equal(far.hp, 1e6);
  assert.ok(near.kx > 0);

  for (let i = 0; i < 10; i++) updateNovas(world, DT);
  assert.equal(world.novas.length, 0);
});

test('Blood Nova level 5: a foe 100 away takes 2 hits (60), the second at least 0.3 s after the first', () => {
  const world = createWorld();
  const e = place(world, 100, 0);
  rebuildGrid(world);
  fireBloodNova(world, WEAPONS.bloodNova.levels[4], mods);
  const hitTimes = [];
  let last = e.hp;
  let now = 0;
  for (let i = 0; i < 90; i++) {
    now += DT;
    updateNovas(world, DT);
    if (e.hp < last) {
      hitTimes.push(now);
      last = e.hp;
    }
  }
  assert.equal(1e6 - e.hp, 60);
  assert.equal(hitTimes.length, 2);
  assert.ok(hitTimes[1] - hitTimes[0] >= 0.3 - 1e-9);
});

test('Vein Pools level 1: a still foe in the pool takes 6 ticks of 6 in 3 s, and the pool is gone', () => {
  const world = createWorld();
  const e = place(world, 100, 0);
  rebuildGrid(world);
  assert.equal(fireVeinPools(world, WEAPONS.veinPools.levels[0], mods), true);
  assert.equal(world.pools.count, 1);
  for (let i = 0; i < 180; i++) updatePools(world, DT);
  assert.equal(1e6 - e.hp, 36);
  assert.equal(world.pools.count, 0);
});

test('Vein Pools with no foe on screen: no pool is made, and a foe off screen gets none', () => {
  const world = createWorld();
  assert.equal(fireVeinPools(world, WEAPONS.veinPools.levels[0], mods), false);
  assert.equal(world.pools.count, 0);

  place(world, 2000, 0); // beyond the 1920-wide view
  assert.equal(fireVeinPools(world, WEAPONS.veinPools.levels[0], mods), false);
  assert.equal(world.pools.count, 0);
});

test('Vein Pools level 2 with one foe on screen: one pool, never two on the same foe', () => {
  const world = createWorld();
  const e = place(world, 100, 0);
  place(world, 2000, 0);
  assert.equal(fireVeinPools(world, WEAPONS.veinPools.levels[1], mods), true);
  assert.equal(world.pools.count, 1);
  assert.equal(world.pools.items[0].x, e.x);
  assert.equal(world.pools.items[0].y, e.y);
});

test('Vein Pools with no foe on screen: updateWeapons keeps the timer parked at the cooldown', () => {
  const world = createWorld();
  world.inventory.weapons = { veinPools: 1 };
  const cooldown = WEAPONS.veinPools.levels[0].cooldown;
  updateWeapons(world, 2 * cooldown);
  assert.equal(world.weaponTimers.veinPools, cooldown);
  updateWeapons(world, 1);
  assert.equal(world.weaponTimers.veinPools, cooldown);
});

test('Blood Nova level 5: a foe standing on the hero takes 2 hits (60), the second at least 0.3 s after the first', () => {
  const world = createWorld();
  const e = place(world, 0, 0);
  rebuildGrid(world);
  fireBloodNova(world, WEAPONS.bloodNova.levels[4], mods);
  const hitTimes = [];
  let last = e.hp;
  let now = 0;
  for (let i = 0; i < 90; i++) {
    now += DT;
    updateNovas(world, DT);
    if (e.hp < last) {
      hitTimes.push(now);
      last = e.hp;
    }
  }
  assert.equal(1e6 - e.hp, 60);
  assert.equal(hitTimes.length, 2);
  assert.ok(hitTimes[1] - hitTimes[0] >= 0.3 - 1e-9);
});

test('Vein Pools level 2 with three foes on screen: two pools, at two different foes', () => {
  const world = createWorld();
  place(world, 100, 0);
  place(world, 0, 100);
  place(world, -100, 0);
  assert.equal(fireVeinPools(world, WEAPONS.veinPools.levels[1], mods), true);
  assert.equal(world.pools.count, 2);
  const [a, b] = world.pools.items;
  assert.ok(a.x !== b.x || a.y !== b.y);
});
