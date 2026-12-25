import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnBoss } from '../src/game/boss.js';
import { bankRun, doubleIchor, runProgress } from '../src/game/results.js';
import { BOSS } from '../src/data/boss.js';

// Same shape as a version 3 save (src/core/save.js), built by hand to keep the test self-contained.
function freshSave() {
  return {
    version: 3,
    settings: {},
    ichor: 0,
    shop: { vitality: 0, swiftness: 0, power: 0, magnetism: 0, recovery: 0, secondChance: 0 },
    records: {
      normal: { bestTime: 0, bestKills: 0, won: false },
      hard: { bestTime: 0, bestKills: 0, won: false },
      bossRush: { bestFight: null },
      endless: { bestTime: 0, bestBosses: 0 },
    },
    seenHowTo: false,
    achievements: {},
    counters: { eliteKills: 0, evolvedWeapons: [] },
    cosmetics: { color: null, accessory: null, effect: null },
  };
}

// A normal run that ended at `time` with `kills` and `ichor`.
function normalRun({ time = 100, kills = 10, ichor = 30 } = {}) {
  const world = createWorld({ seed: 1 });
  world.time = time;
  world.stats.kills = kills;
  world.ichor = ichor;
  return world;
}

// A Boss Rush run: the Matriarch is born at `born` and dies at `died` (undefined = still alive).
function bossRushRun({ born = 480, died, ichor = 101 } = {}) {
  const world = createWorld({ seed: 1 });
  world.mode = 'bossrush';
  world.time = died ?? born + 60;
  world.bossBornAt = born;
  if (died !== undefined) world.bossDiedAt = died;
  world.ichor = ichor;
  return world;
}

test('spawnBoss records when the Matriarch was placed (the Boss Rush fight starts there)', () => {
  const world = createWorld({ seed: 3 });
  world.time = 512.5;
  spawnBoss(world);
  assert.equal(world.bossBornAt, 512.5);
});

test('a normal death banks all the Ichor and sets the first records', () => {
  const save = freshSave();
  const world = normalRun({ time: 100, kills: 10, ichor: 30 });
  const out = bankRun(save, world);
  assert.equal(out.ichorGained, 30);
  assert.equal(save.ichor, 30);
  assert.equal(save.records.normal.bestTime, 100);
  assert.equal(save.records.normal.bestKills, 10);
  assert.equal(save.records.normal.won, false);
  assert.deepEqual(out.newRecords.sort(), ['bestKills', 'bestTime']);
});

test('a normal victory counts 8:00 as the time, sets won and says First victory', () => {
  const save = freshSave();
  const world = normalRun({ time: 500, kills: 900, ichor: 200 });
  world.bossDiedAt = 500;
  const out = bankRun(save, world);
  assert.equal(save.records.normal.bestTime, BOSS.at);
  assert.equal(save.records.normal.bestTime, 480);
  assert.equal(save.records.normal.won, true);
  assert.ok(out.newRecords.includes('won'));
});

test('a death after the Matriarch appears records 8:00 at most, and a later victory does not lose to it', () => {
  const save = freshSave();
  const died = normalRun({ time: 570, kills: 5, ichor: 0 });
  bankRun(save, died);
  assert.equal(save.records.normal.bestTime, 480);
  const won = normalRun({ time: 500, kills: 5, ichor: 0 });
  won.bossDiedAt = 500;
  const out = bankRun(save, won);
  assert.equal(save.records.normal.bestTime, 480);
  assert.ok(!out.newRecords.includes('bestTime'));
});

test('records only go up: a slower or lower run does not lower them or show a new record', () => {
  const save = freshSave();
  save.records.normal = { bestTime: 600, bestKills: 500, won: true };
  const out = bankRun(save, normalRun({ time: 300, kills: 20, ichor: 5 }));
  assert.equal(save.records.normal.bestTime, 600);
  assert.equal(save.records.normal.bestKills, 500);
  assert.equal(save.records.normal.won, true);
  assert.deepEqual(out.newRecords, []);
  assert.equal(out.ichorGained, 5);
});

test('a second victory does not show First victory again', () => {
  const save = freshSave();
  const first = normalRun({ time: 500, ichor: 0 });
  first.bossDiedAt = 500;
  bankRun(save, first);
  const second = normalRun({ time: 490, ichor: 0 });
  second.bossDiedAt = 490;
  const out = bankRun(save, second);
  assert.ok(!out.newRecords.includes('won'));
});

test('Boss Rush banks half the Ichor, rounded down, and no normal records', () => {
  const save = freshSave();
  const world = bossRushRun({ ichor: 101 });
  const out = bankRun(save, world);
  assert.equal(out.ichorGained, 50);
  assert.equal(save.ichor, 50);
  assert.deepEqual(save.records.normal, { bestTime: 0, bestKills: 0, won: false });
  assert.equal(save.records.bossRush.bestFight, null);
});

test('Boss Rush death (no kill) banks half the Ichor and no fight record', () => {
  const save = freshSave();
  const out = bankRun(save, bossRushRun({ ichor: 40 }));
  assert.equal(out.ichorGained, 20);
  assert.equal(save.records.bossRush.bestFight, null);
  assert.deepEqual(out.newRecords, []);
});

test('Boss Rush victory sets bestFight to the fight time, and a faster one replaces it', () => {
  const save = freshSave();
  const out1 = bankRun(save, bossRushRun({ born: 480, died: 530 }));
  assert.equal(save.records.bossRush.bestFight, 50);
  assert.ok(out1.newRecords.includes('bestFight'));

  const out2 = bankRun(save, bossRushRun({ born: 480, died: 560 }));
  assert.equal(save.records.bossRush.bestFight, 50);
  assert.ok(!out2.newRecords.includes('bestFight'));

  const out3 = bankRun(save, bossRushRun({ born: 480, died: 520 }));
  assert.equal(save.records.bossRush.bestFight, 40);
  assert.ok(out3.newRecords.includes('bestFight'));
});

test('Quit from the pause banks the Ichor but no record, even with a big run', () => {
  const save = freshSave();
  const world = normalRun({ time: 400, kills: 999, ichor: 70 });
  const out = bankRun(save, world, { quit: true });
  assert.equal(out.ichorGained, 70);
  assert.equal(save.ichor, 70);
  assert.equal(save.records.normal.bestTime, 0);
  assert.equal(save.records.normal.bestKills, 0);
  assert.deepEqual(out.newRecords, []);
});

test('a quit Boss Rush run still banks half the Ichor and no fight record', () => {
  const save = freshSave();
  const out = bankRun(save, bossRushRun({ ichor: 9 }), { quit: true });
  assert.equal(out.ichorGained, 4);
  assert.equal(save.records.bossRush.bestFight, null);
});

test('the run banks once: a second call (Retry, or Quit after death) gives nothing', () => {
  const save = freshSave();
  const world = normalRun({ time: 100, kills: 10, ichor: 30 });
  bankRun(save, world);
  assert.equal(world.banked, true);
  const again = bankRun(save, world);
  assert.deepEqual(again, { ichorGained: 0, newRecords: [], newAchievements: [] });
  assert.equal(save.ichor, 30);
  assert.equal(save.records.normal.bestKills, 10);
});

test('a quit followed by the death screen does not bank twice', () => {
  const save = freshSave();
  const world = normalRun({ time: 100, kills: 10, ichor: 30 });
  bankRun(save, world, { quit: true });
  const out = bankRun(save, world);
  assert.deepEqual(out, { ichorGained: 0, newRecords: [], newAchievements: [] });
  assert.equal(save.ichor, 30);
  assert.equal(save.records.normal.bestTime, 0);
});

// Live grants (src/game/achievements.js liveGrants) are paid during the run and listed at the end, without a second payment.
import { liveGrants } from '../src/game/achievements.js';

test('an achievement granted during the run is listed at the end and paid only once', () => {
  const save = freshSave();
  const world = normalRun({ time: 100, kills: 1000, ichor: 30 });
  world.stats.evolved.push('clawSwipe');
  liveGrants(save, world); // firstEvolution (50) and thousandKills (75), paid during the run
  assert.equal(save.ichor, 125);
  const out = bankRun(save, world);
  assert.deepEqual(out.newAchievements, ['firstEvolution', 'thousandKills']);
  assert.equal(save.ichor, 155); // 125 from the run's grants plus the 30 banked, nothing paid again
});

test('a quit keeps the live achievements in the save but reports none as a result', () => {
  const save = freshSave();
  const world = normalRun({ time: 100, kills: 1000, ichor: 0 });
  liveGrants(save, world);
  const out = bankRun(save, world, { quit: true });
  assert.deepEqual(out.newAchievements, []);
  assert.equal(save.achievements.thousandKills !== undefined, true);
  assert.equal(save.ichor, 75);
});

test('runProgress: time to her, the best before this run, or the life she had left', () => {
  const w = { mode: 'normal', time: 402, boss: null, nextBossAt: null };
  assert.deepEqual(runProgress(w, 455), { kind: 'time', time: 402, goal: BOSS.at, best: 455 });
  assert.equal(runProgress(w, 0).best, null); // first run
  assert.equal(runProgress(w, BOSS.at + 30).best, null); // he has already reached her
  assert.equal(runProgress({ ...w, mode: 'endless', time: 960, nextBossAt: 1080 }).goal, 1080);
  assert.deepEqual(runProgress({ ...w, boss: { hp: 23, maxHp: 100 } }), { kind: 'boss', left: 0.23 });
  assert.deepEqual(runProgress({ ...w, mode: 'bossrush' }), { kind: 'boss', left: 1 });
});

test('doubleIchor pays the Ichor of the run a second time, once, and not the achievements', () => {
  const save = freshSave();
  const world = normalRun();
  world.ichor = 37;
  assert.equal(doubleIchor(save, world), 0); // not banked yet
  const { ichorGained } = bankRun(save, world);
  const after = save.ichor;
  assert.equal(doubleIchor(save, world), ichorGained);
  assert.equal(save.ichor, after + ichorGained);
  assert.equal(doubleIchor(save, world), 0);
  assert.equal(save.ichor, after + ichorGained);
});

test('doubleIchor in Boss Rush doubles the half that was banked', () => {
  const save = freshSave();
  const world = normalRun();
  world.mode = 'bossrush';
  world.ichor = 41;
  bankRun(save, world);
  assert.equal(doubleIchor(save, world), 20);
});
