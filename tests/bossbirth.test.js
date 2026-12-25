import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { birthSpot, spawnBossAt, finishBirth } from '../src/game/boss.js';
import { BOSS } from '../src/data/boss.js';
import { runFull, runEndless } from '../tools/sim.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };

// Runs up to the Matriarch's due time, collecting every event fired on the way.
function runToDue(world) {
  const seen = [];
  for (let i = 0; i < 120; i++) {
    stepWorld(world, DT, NO_MOVE);
    for (const ev of world.events) seen.push(ev);
    world.events.length = 0;
  }
  return seen;
}

test('first time at 8:00 the Matriarch is not placed; a bossBirthDue event carries the birth spot, once', () => {
  const world = createWorld({ seed: 11 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  const seen = runToDue(world);

  assert.equal(world.bossSpawned, false, 'she is not placed yet');
  assert.equal(world.boss, null, 'no boss in the world yet');
  const due = seen.filter((ev) => ev.type === 'bossBirthDue');
  assert.equal(due.length, 1, 'exactly one bossBirthDue event');
  assert.equal(world.bossBirthPending, true, 'the birth is marked as pending');
  assert.equal(world.bossCutsceneShown, false, 'the cutscene has not been shown yet');
  const spot = birthSpot(world);
  assert.equal(due[0].x, spot.x);
  assert.equal(due[0].y, spot.y);
});

test('birthSpot is a fixed offset from the hero, on the side the hero faces', () => {
  const world = createWorld({ seed: 12 });
  world.player.x = 300;
  world.player.y = 500;
  world.player.facing = 1;
  assert.deepEqual(birthSpot(world), { x: 300 + BOSS.birth.dx, y: 500 + BOSS.birth.dy });
  world.player.facing = -1;
  assert.deepEqual(birthSpot(world), { x: 300 - BOSS.birth.dx, y: 500 + BOSS.birth.dy });
});

test('spawnBossAt places her at the given spot with the same stats as spawnBoss, and fires bossIntro', () => {
  const world = createWorld({ seed: 13 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  const seen = runToDue(world);
  const due = seen.find((ev) => ev.type === 'bossBirthDue');
  assert.ok(due, 'bossBirthDue fired');
  world.events.length = 0;

  const boss = spawnBossAt(world, due.x, due.y);
  assert.ok(boss, 'returns the boss');
  assert.equal(world.boss, boss);
  assert.equal(boss.x, due.x);
  assert.equal(boss.y, due.y);
  assert.equal(boss.type, 'matriarch');
  assert.equal(boss.boss, true);
  assert.equal(boss.buried, false);
  assert.equal(boss.hp, BOSS.hp);
  assert.equal(boss.maxHp, BOSS.hp);
  assert.equal(boss.ai.phase, 1);
  assert.equal(world.bossSpawned, true);
  assert.equal(world.bossCutsceneShown, true);
  assert.equal(world.bossBirthPending, false);
  assert.ok(world.events.some((ev) => ev.type === 'bossIntro'), 'bossIntro fired');
});

test('after spawnBossAt, stepping on never fires bossBirthDue again', () => {
  const world = createWorld({ seed: 14 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  const seen = runToDue(world);
  const due = seen.find((ev) => ev.type === 'bossBirthDue');
  spawnBossAt(world, due.x, due.y);
  world.events.length = 0;

  const later = runToDue(world);
  assert.equal(later.filter((ev) => ev.type === 'bossBirthDue').length, 0);
  assert.equal(world.enemies.items.filter((e) => e.type === 'matriarch').length, 1);
});

test('spawnBossAt with the enemy pool full returns null and leaves the flags alone', () => {
  const world = createWorld({ seed: 15 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  runToDue(world);
  world.bossBirthPending = true; // as left by the due event
  while (world.enemies.spawn() !== null);

  const boss = spawnBossAt(world, 100, 100);
  assert.equal(boss, null);
  assert.equal(world.boss, null);
  assert.equal(world.bossSpawned, false);
  assert.equal(world.bossCutsceneShown, false, 'the cutscene flag is not set on failure');
  assert.equal(world.bossBirthPending, true, 'the pending flag is not touched on failure');
});

test('once the cutscene has been shown, stepWorld places her through spawnBoss (Endless, round 2 on)', () => {
  const world = createWorld({ seed: 16 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  world.bossCutsceneShown = true;
  const seen = runToDue(world);
  assert.equal(seen.filter((ev) => ev.type === 'bossBirthDue').length, 0, 'no birth event');
  assert.ok(world.boss, 'she is placed directly');
  assert.equal(world.bossSpawned, true);
});

// The headless simulator has no cutscene: its runs must still meet the Matriarch. BOSS.at is moved so the runs are short.
test('headless runs (runFull, runEndless) place the Matriarch: no cutscene waits there', () => {
  const at = BOSS.at;
  BOSS.at = 1;
  try {
    const full = runFull({ seed: 1, bot: 'still', limit: 3 });
    assert.notEqual(full.fight, null, 'runFull met her');
    const endless = runEndless({ seed: 1, bot: 'still', minutes: 0.05 });
    assert.equal(endless.fights.length, 1, 'runEndless met her');
  } finally {
    BOSS.at = at;
  }
});

test('finishBirth (end or Skip of the cutscene) places her; with the pool full she is left to walk in later, never replaying the cutscene', () => {
  const world = createWorld({ seed: 17 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  runToDue(world);
  const spot = birthSpot(world);
  finishBirth(world, spot);
  assert.equal(world.boss.x, spot.x);
  assert.equal(world.boss.y, spot.y);

  const full = createWorld({ seed: 18 });
  full.invincible = true;
  full.time = BOSS.at - 0.5;
  runToDue(full);
  while (full.enemies.spawn() !== null);
  finishBirth(full, { x: 0, y: 0 });
  assert.equal(full.boss, null);
  assert.equal(full.bossBirthPending, false, 'the cutscene must not start again');
  assert.equal(full.bossCutsceneShown, true);
});

test('birthSpot on a portrait screen is straight above the hero, so all of her is on screen', () => {
  const world = createWorld({ seed: 19, view: { w: 390, h: 844, zoom: 0.6, dpr: 3 } });
  world.player.x = 100;
  world.player.y = 700;
  assert.deepEqual(birthSpot(world), { x: 100, y: 700 - BOSS.birth.up });
});
