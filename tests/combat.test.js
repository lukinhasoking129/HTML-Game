import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { updateWeapons } from '../src/game/weapons/index.js';
import { applyDamage, updateContact } from '../src/game/combat.js';
import { HURT_TIME } from '../src/render/puppetpose.js';
import { fireGazeBeam } from '../src/game/weapons/gazeBeam.js';
import { WEAPONS } from '../src/data/weapons.js';
import { ENEMIES, ELITE } from '../src/data/enemies.js';
import { HERO } from '../src/data/balance.js';

const DT = 1 / 60;

// Mirrors what stepWorld does before the combat systems run.
function refreshGrid(world) {
  world.grid.clear();
  for (const e of world.enemies.items) world.grid.insert(e);
}

function runWeapons(world, steps) {
  for (let i = 0; i < steps; i++) {
    refreshGrid(world);
    updateWeapons(world, DT);
  }
}

test('Claw N1: crawler at (40,0) dies on the first swing, at 1.0 s', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 1 };
  spawnEnemy(world, 'crawler', 40, 0);
  runWeapons(world, 59);
  assert.equal(world.stats.kills, 0);
  runWeapons(world, 4);
  assert.equal(world.stats.kills, 1);
  assert.equal(world.stats.damageByWeapon.clawSwipe, 10);
  assert.equal(world.enemies.count, 0);
});

test('Claw N1: crawler behind the hero at (-40,0) is aimed at and dies', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 1 };
  spawnEnemy(world, 'crawler', -40, 0);
  runWeapons(world, 63);
  assert.equal(world.stats.kills, 1); // the claw aims at the nearest foe, behind included
});

test('Claw N3 with back swing: crawler at (-40,0) dies', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 3 };
  spawnEnemy(world, 'crawler', -40, 0);
  runWeapons(world, 63);
  assert.equal(world.stats.kills, 1);
});

test('brute pushed with 160 takes 20% of the push (brute resists 0.8)', () => {
  const world = createWorld({ seed: 1 });
  const b = spawnEnemy(world, 'brute', 100, 0);
  applyDamage(world, b, 1, 'clawSwipe', 160, 0);
  assert.ok(Math.abs(b.kx - 32) < 1e-9, `kx was ${b.kx}`);
});

test('applyDamage on a dead enemy does nothing', () => {
  const world = createWorld({ seed: 1 });
  const e = spawnEnemy(world, 'crawler', 100, 0);
  applyDamage(world, e, 50, 'clawSwipe');
  applyDamage(world, e, 50, 'clawSwipe');
  assert.equal(world.stats.kills, 1);
  assert.equal(world.stats.damageByWeapon.clawSwipe, 10);
});

test('contact: crawler touching for 0.9 s hits twice (2 x damage), not every frame', () => {
  const world = createWorld({ seed: 1 });
  spawnEnemy(world, 'crawler', 0, 0);
  for (let i = 0; i < 54; i++) updateContact(world, DT);
  assert.equal(world.player.hp, HERO.maxHp - 2 * ENEMIES.crawler.damage);
});

test('Gaze Beam N1: two enemies in a line both take damage', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { gazeBeam: 1 };
  spawnEnemy(world, 'crawler', 100, 0);
  spawnEnemy(world, 'crawler', 200, 0);
  runWeapons(world, 83);
  assert.equal(world.stats.kills, 0);
  runWeapons(world, 4);
  assert.equal(world.stats.kills, 2);
  assert.equal(world.stats.damageByWeapon.gazeBeam, 20);
});

test('Gaze Beam with no target does not fire and its timer stays at the cooldown', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { gazeBeam: 1 };
  runWeapons(world, 200);
  assert.equal(world.effects.length, 0);
  assert.equal(world.weaponTimers.gazeBeam, 1.4);
});

test('beam ignores enemies killed earlier in the same step', () => {
  const world = createWorld({ seed: 1 });
  const dead = spawnEnemy(world, 'crawler', 100, 0);
  const live = spawnEnemy(world, 'crawler', 0, 100);
  refreshGrid(world);
  // Killed by the claw earlier this step: released from the pool but still in the grid.
  applyDamage(world, dead, 50, 'clawSwipe');
  assert.equal(dead.hp, 0);
  fireGazeBeam(world, WEAPONS.gazeBeam.levels[0], { damageMul: 1, areaMul: 1 });
  const fx = world.effects.find((f) => f.kind === 'beam');
  assert.ok(fx, 'beam fired');
  // The beam starts at the drawn eye (-7, -8) and must point at the live enemy at (0, 100).
  const aimed = Math.atan2(100 - fx.y1, 0 - fx.x1);
  const got = Math.atan2(fx.y2 - fx.y1, fx.x2 - fx.x1);
  assert.ok(Math.abs(got - aimed) < 1e-9, `beam angle ${got}, expected ${aimed}: not at the live enemy`);
  assert.equal(live.hp, 0);
  assert.equal(world.stats.damageByWeapon.gazeBeam, 10);
});

test('a hit marks the enemy as hit for HURT_TIME, and the kill event carries its facing and scale', () => {
  const world = createWorld({ seed: 1 });
  const e = spawnEnemy(world, 'crawler', 40, 0, { elite: true });
  e.facing = -1;
  applyDamage(world, e, 1, 'clawSwipe');
  assert.equal(e.hurtT, HURT_TIME);
  applyDamage(world, e, 1e9, 'clawSwipe');
  const kill = world.events.find((ev) => ev.type === 'kill');
  assert.equal(kill.facing, -1);
  assert.equal(kill.scale, ELITE.scale[kill.enemyType]);
});
