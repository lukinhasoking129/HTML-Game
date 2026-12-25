import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { birthSpot, spawnBossAt, finishBirth } from '../src/game/boss.js';
import { BOSS } from '../src/data/boss.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { MAX_ALIVE } from '../src/data/waves.js';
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

// A world at her due time with every enemy slot taken by the horde, the last ones far beyond any natural spawn.
function crowded(seed) {
  const world = createWorld({ seed });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  runToDue(world);
  let farthest = null;
  for (let i = 0; world.enemies.count < MAX_ALIVE; i++) farthest = spawnEnemy(world, 'crawler', 5000 + i * 2, 0);
  return { world, farthest };
}

test('spawnBossAt with the enemy pool full: the farthest ordinary foe makes room and she is placed on the spot', () => {
  const { world, farthest } = crowded(16);
  const kills = world.kills;
  const e = spawnBossAt(world, 215, -40);
  assert.notEqual(e, null);
  assert.equal(world.boss, e);
  assert.deepEqual([e.x, e.y], [215, -40]);
  assert.equal(world.enemies.count, MAX_ALIVE);
  assert.equal(world.enemies.items.filter((o) => o === farthest && o.type === 'crawler').length, 0, 'the farthest one is gone');
  assert.equal(world.kills, kills, 'leaving to make room is not a kill');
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

test('finishBirth (end or Skip of the cutscene) places her on the spot, also in a full horde, and never replays the cutscene', () => {
  const world = createWorld({ seed: 17 });
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  runToDue(world);
  const spot = birthSpot(world);
  finishBirth(world, spot);
  assert.equal(world.boss.x, spot.x);
  assert.equal(world.boss.y, spot.y);

  const { world: full } = crowded(18);
  const there = birthSpot(full);
  finishBirth(full, there);
  assert.deepEqual([full.boss.x, full.boss.y], [there.x, there.y]);
  assert.equal(full.bossBirthPending, false, 'the cutscene must not start again');
  assert.equal(full.bossCutsceneShown, true);
});

test('birthSpot on a portrait screen is straight above the hero, so all of her is on screen', () => {
  const world = createWorld({ seed: 19, view: { w: 390, h: 844, zoom: 0.6, dpr: 3 } });
  world.player.x = 100;
  world.player.y = 700;
  assert.deepEqual(birthSpot(world), { x: 100, y: 700 - BOSS.birth.up });
});
