// The Endless bomb: where it falls, what it kills, what it does to the Matriarch, and its blast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { setupEndless } from '../src/game/endless.js';
import { setupBossRush } from '../src/game/bossrush.js';
import { spawnBoss } from '../src/game/boss.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { rollDrops, spawnItem, updateItems } from '../src/game/items.js';
import { createFx, fxEvents, updateFx, BLAST_LIFE } from '../src/fx/fxworld.js';
import { ITEMS } from '../src/data/items.js';

const DT = 1 / 60;
const HALF_W = 1920 / 2;
const bombs = (world) => world.items.items.filter((i) => i.kind === 'bomb').length;

function endless(seed = 1) {
  const world = createWorld({ seed });
  setupEndless(world);
  world.spawning = false;
  return world;
}

function useBomb(world) {
  spawnItem(world, 'bomb', world.player.x, world.player.y);
  updateItems(world, DT);
}

// Rolls n kills at one moment, emptying the pool as it goes; returns how many bombs fell.
function roll(world, n) {
  let fell = 0;
  for (let i = 0; i < n; i++) {
    rollDrops(world, 0, 0);
    fell += bombs(world);
    for (const it of [...world.items.items]) world.items.release(it);
  }
  return fell;
}

test('bomb: never falls in a normal, Hard or Boss Rush run', () => {
  const rush = createWorld({ seed: 2 });
  setupBossRush(rush);
  for (const world of [createWorld({ seed: 1 }), createWorld({ seed: 1, hard: true }), rush]) {
    world.time = 5000;
    assert.equal(roll(world, 20000), 0);
  }
});

test('bomb: in Endless, none in the first minute and then one per gap at most', () => {
  const world = endless();
  assert.equal(roll(world, 5000), 0, 'too early');
  world.time = ITEMS.bomb.gap;
  assert.equal(roll(world, 5000), 1);
  world.time += ITEMS.bomb.gap - 0.1;
  assert.equal(roll(world, 5000), 0, 'inside the gap');
  world.time += 0.1;
  assert.equal(roll(world, 5000), 1);
});

test('bomb: kills every foe on screen, elites too, and leaves the ones outside', () => {
  const world = endless();
  for (const [x, y] of [[100, 0], [-900, 500], [HALF_W + 5, 0]]) spawnEnemy(world, 'brute', x, y); // the last one shows its side
  spawnEnemy(world, 'crawler', 300, 300, { elite: true });
  const far = spawnEnemy(world, 'crawler', HALF_W + 200, 0);
  useBomb(world);
  assert.deepEqual(world.enemies.items, [far]);
  assert.equal(world.stats.kills, 4);
  assert.equal(world.stats.eliteKills, 1);
  assert.ok(world.gems.count > 0, 'the dead still drop their crystals');
  assert.deepEqual(world.stats.damageByWeapon, {}, 'it is not a weapon');
  assert.equal(world.events.filter((e) => e.type === 'bomb').length, 1);
});

test('bomb: the Matriarch loses 15% of her max hp', () => {
  const world = endless();
  const boss = spawnBoss(world);
  boss.x = 200;
  boss.y = 0;
  useBomb(world);
  assert.equal(world.boss, boss);
  assert.ok(Math.abs(boss.hp - boss.maxHp * 0.85) < 1e-6);
  assert.ok(Math.abs(world.events.find((e) => e.type === 'bomb').bossHit.amount - boss.maxHp * 0.15) < 1e-6);
});

test('bomb: never kills the Matriarch, however little she has left', () => {
  const world = endless();
  const boss = spawnBoss(world);
  boss.x = 200;
  boss.y = 0;
  boss.hp = 5;
  for (let i = 0; i < 3; i++) useBomb(world);
  assert.equal(world.boss, boss);
  assert.equal(boss.hp, 1);
  assert.equal(world.bossKills, 0);
});

test('bomb: nothing happens to the Matriarch off screen or under the ground', () => {
  const world = endless();
  const boss = spawnBoss(world);
  boss.x = 5000;
  useBomb(world);
  assert.equal(boss.hp, boss.maxHp);
  boss.x = 200;
  boss.y = 0;
  boss.buried = true;
  useBomb(world);
  assert.equal(boss.hp, boss.maxHp);
});

test('bomb: a crowded screen with a full item pool goes through a whole step', () => {
  const world = endless();
  world.time = 100;
  for (let i = 0; i < 300; i++) spawnEnemy(world, 'crawler', 200 + (i % 20) * 20, -200 + Math.floor(i / 20) * 20);
  spawnItem(world, 'bomb', 0, 0);
  while (spawnItem(world, 'heal', 900, 500));
  stepWorld(world, DT, { x: 0, y: 0 });
  assert.equal(world.enemies.count, 0);
  assert.equal(bombs(world), 0);
});

test('bomb: its blast starts at the hero, shows the hit on the Matriarch and ends', () => {
  const fx = createFx();
  const world = endless();
  fxEvents(fx, [{ type: 'bomb', x: 3, y: 4, bossHit: { x: 200, y: 0, amount: 294 } }], world);
  assert.deepEqual(fx.blasts.map((b) => [b.x, b.y, b.still]), [[3, 4, false]]);
  assert.deepEqual(fx.numbers.map((n) => [n.x, n.amount, n.big]), [[200, 294, true]]);
  assert.ok(fx.trauma > 0);
  updateFx(fx, BLAST_LIFE + 0.01, 0);
  assert.equal(fx.blasts.length, 0);
});

test('bomb: with reduced motion the screen does not shake', () => {
  const fx = createFx();
  fxEvents(fx, [{ type: 'bomb', x: 0, y: 0, bossHit: null }], endless(), { reducedMotion: true });
  assert.equal(fx.trauma, 0);
  assert.equal(fx.blasts[0].still, true);
});
