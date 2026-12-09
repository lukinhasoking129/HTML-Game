import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { createPlayer, updatePlayer, damagePlayer } from '../src/game/player.js';
import { HERO } from '../src/data/balance.js';

test('hero moving (1,0) for 1 s walks 150 units (+-1)', () => {
  const world = createWorld();
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) updatePlayer(world, dt, { x: 1, y: 0 });
  assert.ok(Math.abs(world.player.x - 150) <= 1, `x was ${world.player.x}`);
});

test('facing follows move.x and keeps its value when move.x is 0', () => {
  const world = createWorld();
  updatePlayer(world, 1 / 60, { x: -1, y: 0 });
  assert.equal(world.player.facing, -1);
  updatePlayer(world, 1 / 60, { x: 0, y: 1 });
  assert.equal(world.player.facing, -1);
});

test('damagePlayer: 5 with armor 0 takes 5, with armor 10 takes 1', () => {
  const world = createWorld();
  const hp0 = world.player.hp;
  damagePlayer(world, 5);
  assert.equal(hp0 - world.player.hp, 5);

  const armored = createWorld();
  armored.heroStats.armor = 10;
  const hpA = armored.player.hp;
  damagePlayer(armored, 5);
  assert.equal(hpA - armored.player.hp, 1);
});

test('hp at 0 sets state to dead and stepWorld stops advancing time', () => {
  const world = createWorld();
  damagePlayer(world, world.player.hp);
  assert.equal(world.state, 'dead');
  const t0 = world.time;
  stepWorld(world, 1 / 60, { x: 0, y: 0 });
  assert.equal(world.time, t0);
});

test('createPlayer starts at full hp and regen raises hp up to maxHp', () => {
  const p = createPlayer({ ...HERO, damageMul: 1, areaMul: 1 });
  assert.equal(p.hp, HERO.maxHp);
  const world = createWorld();
  world.player.hp = 50;
  world.heroStats.regen = 10;
  updatePlayer(world, 1, { x: 0, y: 0 });
  assert.equal(world.player.hp, 60);
  world.player.hp = HERO.maxHp - 1;
  updatePlayer(world, 1, { x: 0, y: 0 });
  assert.equal(world.player.hp, HERO.maxHp);
});

test('invincible: damagePlayer deals nothing and the hero stays alive', () => {
  const world = createWorld();
  world.invincible = true;
  const hp0 = world.player.hp;
  assert.equal(damagePlayer(world, 500), 0);
  assert.equal(world.player.hp, hp0);
  assert.equal(world.state, 'playing');
});

test('spawning off: 10 s of steps spawn no enemies (control: on spawns some)', () => {
  const on = createWorld({ seed: 7 });
  const off = createWorld({ seed: 7 });
  off.spawning = false;
  for (let i = 0; i < 600; i++) {
    stepWorld(on, 1 / 60, { x: 0, y: 0 });
    stepWorld(off, 1 / 60, { x: 0, y: 0 });
  }
  assert.ok(on.enemies.count > 0, 'control world should have spawned');
  assert.equal(off.enemies.count, 0);
});
