import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_ORDER, WEAPONS } from '../src/data/weapons.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { tickBoneOrbit } from '../src/game/weapons/boneOrbit.js';
import { fireTentacleLash } from '../src/game/weapons/tentacleLash.js';

const mods = { damageMul: 1, areaMul: 1 };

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

test('WEAPON_ORDER lists the six weapons, in order', () => {
  assert.deepEqual(WEAPON_ORDER, ['clawSwipe', 'gazeBeam', 'boneOrbit', 'tentacleLash', 'bloodNova', 'veinPools']);
});

test('Bone Orbit level 1: two shards 80 from the hero, 180 apart', () => {
  const world = createWorld();
  const lv = WEAPONS.boneOrbit.levels[0];
  tickBoneOrbit(world, lv, mods, 0);
  const [a, b] = world.orbit.shards;
  assert.ok(Math.abs(Math.hypot(a.x, a.y) - 80) < 1e-6);
  assert.ok(Math.abs(Math.hypot(b.x, b.y) - 80) < 1e-6);
  assert.ok(Math.abs(a.x + b.x) < 1e-6 && Math.abs(a.y + b.y) < 1e-6);
});

test('Bone Orbit level 1: a foe on a shard takes 8, not again within 0.5 s, and again after 0.5 s', () => {
  const world = createWorld();
  const lv = WEAPONS.boneOrbit.levels[0];
  const e = place(world, 0, 0);

  tickBoneOrbit(world, lv, mods, 0);
  e.x = world.orbit.shards[0].x;
  e.y = world.orbit.shards[0].y;
  rebuildGrid(world);
  tickBoneOrbit(world, lv, mods, 0);
  assert.equal(1e6 - e.hp, 8);

  // 0.1 s later: the shards have moved, so put the foe back on the first shard before each check.
  const hpAfterFirst = e.hp;
  world.time += 0.1;
  tickBoneOrbit(world, lv, mods, 0.1);
  e.x = world.orbit.shards[0].x;
  e.y = world.orbit.shards[0].y;
  rebuildGrid(world);
  tickBoneOrbit(world, lv, mods, 0.1);
  assert.equal(e.hp, hpAfterFirst);

  // 0.5 s after the first hit: the cooldown is over.
  world.time += 0.4;
  tickBoneOrbit(world, lv, mods, 0.4);
  e.x = world.orbit.shards[0].x;
  e.y = world.orbit.shards[0].y;
  rebuildGrid(world);
  tickBoneOrbit(world, lv, mods, 0);
  assert.equal(1e6 - e.hp, 16);
});

test('Bone Orbit level 1: off after 3 s active, back on after the 3 s off', () => {
  const world = createWorld();
  const lv = WEAPONS.boneOrbit.levels[0];
  tickBoneOrbit(world, lv, mods, 3.05);
  assert.equal(world.orbit.active, false);
  assert.equal(world.orbit.shards.length, 0);
  tickBoneOrbit(world, lv, mods, 3);
  assert.equal(world.orbit.active, true);
});

test('Bone Orbit level 5 stays active for 20 s straight', () => {
  const world = createWorld();
  const lv = WEAPONS.boneOrbit.levels[4];
  for (let t = 0; t < 20; t += 0.5) {
    tickBoneOrbit(world, lv, mods, 0.5);
    assert.equal(world.orbit.active, true);
    assert.equal(world.orbit.shards.length, 4);
  }
});

test('Tentacle Lash level 1: foes 100 left and right take 14, a foe 100 above takes nothing', () => {
  const world = createWorld();
  const lv = WEAPONS.tentacleLash.levels[0];
  const right = place(world, 100, 0);
  const left = place(world, -100, 0);
  const above = place(world, 0, 100);
  rebuildGrid(world);
  assert.equal(fireTentacleLash(world, lv, mods), true);
  assert.equal(1e6 - right.hp, 14);
  assert.equal(1e6 - left.hp, 14);
  assert.equal(above.hp, 1e6);
});

test('Tentacle Lash reach: a foe 200 away is out of reach at level 1 and hit at level 3', () => {
  const world = createWorld();
  const far = place(world, 200, 0);
  rebuildGrid(world);
  fireTentacleLash(world, WEAPONS.tentacleLash.levels[0], mods);
  assert.equal(far.hp, 1e6);

  fireTentacleLash(world, WEAPONS.tentacleLash.levels[2], mods);
  assert.equal(1e6 - far.hp, 18);
});

test('Tentacle Lash level 4: a foe above is hit, a foe on the hero takes one hit only', () => {
  const world = createWorld();
  const lv = WEAPONS.tentacleLash.levels[3];
  const above = place(world, 0, 100);
  const onHero = place(world, 0, 0);
  rebuildGrid(world);
  fireTentacleLash(world, lv, mods);
  assert.equal(1e6 - above.hp, 18);
  assert.equal(1e6 - onHero.hp, 18);
});
