import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnItem, rollDrops, updateItems } from '../src/game/items.js';
import { HERO } from '../src/data/balance.js';

const DT = 1 / 60;

function addGem(world, x, y, value = 1) {
  const g = world.gems.spawn();
  g.x = x;
  g.y = y;
  g.value = value;
  g.radius = 6;
  g.speed = 0;
  g.pulled = false;
  return g;
}

function totalLevels(world) {
  return [...Object.values(world.inventory.weapons), ...Object.values(world.inventory.passives)].reduce(
    (sum, lv) => sum + lv,
    0,
  );
}

test('rollDrops over 100 000 kills: heal about 1%, magnet about 0.3%, ichor about 2%', () => {
  const world = createWorld({ seed: 1 });
  const counts = { heal: 0, magnet: 0, ichor: 0 };
  for (let i = 0; i < 100000; i++) {
    rollDrops(world, 0, 0);
    for (const it of [...world.items.items]) {
      counts[it.kind]++;
      world.items.release(it);
    }
  }
  const pct = (n) => n / 1000; // percent of 100 000 draws
  assert.ok(Math.abs(pct(counts.heal) - 1) <= 0.2, `heal ${pct(counts.heal)}%`);
  assert.ok(Math.abs(pct(counts.magnet) - 0.3) <= 0.1, `magnet ${pct(counts.magnet)}%`);
  assert.ok(Math.abs(pct(counts.ichor) - 2) <= 0.3, `ichor ${pct(counts.ichor)}%`);
});

test('heal collected 10 hp short of max leaves the hero at max', () => {
  const world = createWorld({ seed: 1 });
  world.player.hp = HERO.maxHp - 10;
  spawnItem(world, 'heal', 0, 0);
  updateItems(world, DT);
  assert.equal(world.player.hp, HERO.maxHp);
  assert.equal(world.items.count, 0);
});

test('magnet collected pulls every gem', () => {
  const world = createWorld({ seed: 1 });
  const gems = [addGem(world, 500, 0), addGem(world, -400, 300), addGem(world, 0, -600)];
  spawnItem(world, 'magnet', 0, 0);
  updateItems(world, DT);
  assert.ok(gems.every((g) => g.pulled === true));
});

test('ichor collected adds 1 to world.ichor', () => {
  const world = createWorld({ seed: 1 });
  spawnItem(world, 'ichor', 0, 0);
  updateItems(world, DT);
  assert.equal(world.ichor, 1);
});

test('chest collected gives 25 ichor and exactly one more level in the inventory', () => {
  const world = createWorld({ seed: 1 });
  const before = totalLevels(world);
  spawnItem(world, 'chest', 0, 0);
  updateItems(world, DT);
  assert.equal(world.ichor, 25);
  assert.equal(totalLevels(world), before + 1);
});

test('chest keeps the level-up queue and state as they were', () => {
  const world = createWorld({ seed: 1 });
  world.state = 'levelup';
  world.pendingLevelUps = 1;
  spawnItem(world, 'chest', 0, 0);
  updateItems(world, DT);
  assert.equal(world.pendingLevelUps, 1);
  assert.equal(world.state, 'levelup');
});

test('chest with everything at level 5 gives heal or ichor, never above level 5', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 5, gazeBeam: 5, boneOrbit: 5, tentacleLash: 5 };
  world.inventory.passives = { thickHide: 5, quickTendrils: 5, abyssalPull: 5, sharpBone: 5, manyEyes: 5, hunger: 5 };
  spawnItem(world, 'chest', 0, 0);
  updateItems(world, DT);
  const chest = world.events.find((e) => e.type === 'chest');
  assert.ok(['heal', 'ichor'].includes(chest.card.kind), chest.card.kind);
  assert.ok(Object.values(world.inventory.weapons).every((lv) => lv <= 5));
  assert.ok(Object.values(world.inventory.passives).every((lv) => lv <= 5));
});

test('spawnItem returns null without error when the item pool is full', () => {
  const world = createWorld({ seed: 1 });
  for (let i = 0; i < 200; i++) assert.ok(spawnItem(world, 'heal', 0, 0));
  assert.equal(spawnItem(world, 'heal', 0, 0), null);
});
