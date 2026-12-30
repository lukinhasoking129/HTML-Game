import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { updateSpawner, updateDirector } from '../src/game/spawner.js';
import { spawnBoss } from '../src/game/boss.js';
import { bankRun } from '../src/game/results.js';
import { addXp } from '../src/game/levelup.js';
import { HARD } from '../src/data/waves.js';
import { defaultSave } from '../src/core/save.js';
import { BOSS } from '../src/data/boss.js';
import { runFull } from '../tools/sim.js';

const DT = 1 / 60;

// Counts the enemies the spawner places over `seconds`, with a stub spawn so the pool stays empty.
function countSpawns(hard, seconds) {
  const world = createWorld({ seed: 7, hard });
  let count = 0;
  const spawn = () => {
    count++;
    return {};
  };
  for (let i = 0; i < seconds / DT; i++) {
    world.time = i * DT;
    updateSpawner(world, DT, spawn);
  }
  return count;
}

// The times the director places an elite over `seconds`.
function eliteTimes(hard, seconds) {
  const world = createWorld({ seed: 7, hard });
  const times = [];
  const spawn = (type, x, y, opts) => {
    if (!opts?.elite) return null;
    times.push(world.time);
    return {};
  };
  for (let i = 0; i <= seconds / DT; i++) {
    world.time = i * DT;
    updateDirector(world, spawn);
  }
  return times;
}

test('hard spawns about 2.2x as many enemies as normal over the same time', () => {
  const normal = countSpawns(false, 300);
  const hard = countSpawns(true, 300);
  assert.ok(Math.abs(hard / normal - 2.2) < 0.02, `hard ${hard} vs normal ${normal}`);
});

test('hard: the first elite is at 45 s and the next at 90 s; normal has its early one at 40 s, then every 90 s', () => {
  const hard = eliteTimes(true, 100);
  assert.deepEqual(hard.slice(0, 2), [45, 90]);
  assert.deepEqual(eliteTimes(false, 100).map(Math.round), [40, 90]);
});

test('hard: each crystal is worth less XP, normal keeps its full value', () => {
  const hard = createWorld({ seed: 7, hard: true });
  const normal = createWorld({ seed: 7 });
  addXp(hard, 2);
  addXp(normal, 2);
  assert.equal(normal.xp, 2);
  assert.equal(hard.xp, 2 * HARD.xp);
});

test('hard Matriarch has the double sweep, a normal round does not', () => {
  const hardWorld = createWorld({ seed: 3, hard: true });
  spawnBoss(hardWorld);
  assert.equal(hardWorld.boss.ai.trick, 'doubleSweep');

  const normalWorld = createWorld({ seed: 3 });
  spawnBoss(normalWorld);
  assert.equal(normalWorld.boss.ai.trick, null);
});

test('a Hard win writes records.hard, grants firstWin and hardWin, and leaves records.normal untouched', () => {
  const world = createWorld({ seed: 5, hard: true });
  world.time = BOSS.at;
  world.bossDiedAt = BOSS.at;
  const save = defaultSave();
  const normalBefore = structuredClone(save.records.normal);

  const { newRecords, newAchievements } = bankRun(save, world);

  assert.equal(save.records.hard.won, true);
  assert.equal(save.records.hard.bestTime, BOSS.at);
  assert.ok(newRecords.includes('won'));
  assert.deepEqual(save.records.normal, normalBefore);
  assert.ok(save.achievements.firstWin, 'firstWin granted');
  assert.ok(save.achievements.hardWin, 'hardWin granted');
  assert.ok(newAchievements.includes('hardWin'));
});

test('runFull returns a result for a short limit', () => {
  const r = runFull({ seed: 1, bot: 'survivor', hard: true, limit: 30 });
  assert.equal(r.result, 'timeout');
  assert.equal(r.fight, null, 'the Matriarch is not born before 8:00');
  assert.ok(r.time >= 30 - 1e-6);
  assert.ok(r.hpLeft >= 0 && r.hpLeft <= 1);
  assert.ok(r.lowestHp >= 0 && r.lowestHp <= r.hpLeft + 1e-9, 'the lowest seen includes the last value');
  assert.ok(r.level >= 1);
});
