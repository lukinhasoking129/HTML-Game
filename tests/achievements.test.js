import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { spawnBoss } from '../src/game/boss.js';
import { applyDamage } from '../src/game/combat.js';
import { damagePlayer } from '../src/game/player.js';
import { rollCards, applyCard } from '../src/game/levelup.js';
import { setupBossRush } from '../src/game/bossrush.js';
import { bankRun } from '../src/game/results.js';
import { checkAchievements, achievementNotice } from '../src/game/achievements.js';
import { grantAchievement, isShopFull, today } from '../src/core/save.js';
import { ACHIEVEMENTS } from '../src/data/achievements.js';
import { WEAPONS } from '../src/data/weapons.js';
import { PASSIVES } from '../src/data/passives.js';

const FULL_SHOP = { vitality: 5, swiftness: 5, power: 5, magnetism: 3, recovery: 3, secondChance: 1 };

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

// The run summary checkAchievements reads. The default grants nothing.
function baseRun(over = {}) {
  return {
    won: false, mode: 'normal', hard: false, kills: 0, time: 0, passives: {}, evolved: [], shopEmpty: false, firstHurtAt: null,
    ...over,
  };
}

// Ids granted by one run against one save.
const granted = (save, over) => checkAchievements(save, baseRun(over));

// Passives at their max level: the first `n` ids of PASSIVES.
function maxedPassives(n) {
  return Object.fromEntries(Object.keys(PASSIVES).slice(0, n).map((id) => [id, PASSIVES[id].maxLevel]));
}

test('grantAchievement stamps today and pays the Ichor once', () => {
  const save = freshSave();
  assert.equal(grantAchievement(save, 'firstWin'), true);
  assert.equal(grantAchievement(save, 'firstWin'), false);
  assert.equal(save.achievements.firstWin, today());
  assert.equal(save.ichor, ACHIEVEMENTS.firstWin.ichor);
});

test('achievementNotice names the achievement and its Ichor from the table', () => {
  assert.equal(achievementNotice('fullShop'), 'Achievement: Nothing Left to Buy · +50 Ichor');
});

test('isShopFull is true only when every shop item is at its max', () => {
  assert.equal(isShopFull(FULL_SHOP), true);
  assert.equal(isShopFull({ ...FULL_SHOP, secondChance: 0 }), false);
});

// One test per achievement: a run that earns it and one that does not.

test('firstWin: a normal win earns it, a loss does not', () => {
  assert.ok(granted(freshSave(), { won: true, time: 480 }).includes('firstWin'));
  assert.ok(!granted(freshSave(), { won: false, time: 480 }).includes('firstWin'));
});

test('bossRushWin: a Boss Rush win earns it, a normal win does not', () => {
  assert.ok(granted(freshSave(), { won: true, mode: 'bossrush' }).includes('bossRushWin'));
  assert.ok(!granted(freshSave(), { won: true, mode: 'normal' }).includes('bossRushWin'));
});

test('firstEvolution: any evolved weapon earns it, none does not', () => {
  assert.ok(granted(freshSave(), { evolved: ['clawSwipe'] }).includes('firstEvolution'));
  assert.ok(!granted(freshSave(), { evolved: [] }).includes('firstEvolution'));
});

test('thousandKills: 1000 kills outside Boss Rush earns it, 999 or a Boss Rush run does not', () => {
  assert.ok(granted(freshSave(), { kills: 1000 }).includes('thousandKills'));
  assert.ok(!granted(freshSave(), { kills: 999 }).includes('thousandKills'));
  assert.ok(!granted(freshSave(), { kills: 1000, mode: 'bossrush' }).includes('thousandKills'));
});

test('fullShop: a full shop earns it, one level short does not', () => {
  const full = freshSave();
  full.shop = { ...FULL_SHOP };
  assert.ok(granted(full).includes('fullShop'));
  const short = freshSave();
  short.shop = { ...FULL_SHOP, power: 4 };
  assert.ok(!granted(short).includes('fullShop'));
});

test('hardWin: a Hard win earns it, a normal win does not', () => {
  assert.ok(granted(freshSave(), { won: true, hard: true, time: 480 }).includes('hardWin'));
  assert.ok(!granted(freshSave(), { won: true, hard: false, time: 480 }).includes('hardWin'));
});

test('fourPassives: four maxed passives on a normal win earn it, three do not', () => {
  assert.ok(granted(freshSave(), { won: true, passives: maxedPassives(4) }).includes('fourPassives'));
  assert.ok(!granted(freshSave(), { won: true, passives: maxedPassives(3) }).includes('fourPassives'));
});

test('endless20: 20 minutes in endless earns it, 19:59 does not', () => {
  assert.ok(granted(freshSave(), { mode: 'endless', time: 1200 }).includes('endless20'));
  assert.ok(!granted(freshSave(), { mode: 'endless', time: 1199 }).includes('endless20'));
});

test('eliteSlayer: 50 elites in the counter earns it, 49 do not', () => {
  const save = freshSave();
  save.counters.eliteKills = 50;
  assert.ok(granted(save).includes('eliteSlayer'));
  save.counters.eliteKills = 49;
  assert.ok(!granted(save).includes('eliteSlayer'));
});

test('allEvolutions: all six weapons evolved earns it, five do not', () => {
  const ids = Object.keys(WEAPONS);
  const all = freshSave();
  all.counters.evolvedWeapons = ids;
  assert.ok(granted(all).includes('allEvolutions'));
  const five = freshSave();
  five.counters.evolvedWeapons = ids.slice(1);
  assert.ok(!granted(five).includes('allEvolutions'));
});

test('bareWin: a normal win with an empty shop earns it, with shop levels it does not', () => {
  assert.ok(granted(freshSave(), { won: true, shopEmpty: true }).includes('bareWin'));
  assert.ok(!granted(freshSave(), { won: true, shopEmpty: false }).includes('bareWin'));
});

test('untouched: 3 minutes without taking damage earns it, an early hit or a short run does not', () => {
  assert.ok(granted(freshSave(), { time: 180, firstHurtAt: null }).includes('untouched'));
  assert.ok(granted(freshSave(), { time: 200, firstHurtAt: 180 }).includes('untouched'));
  assert.ok(!granted(freshSave(), { time: 200, firstHurtAt: 179 }).includes('untouched'));
  assert.ok(!granted(freshSave(), { time: 179, firstHurtAt: null }).includes('untouched'));
  assert.ok(!granted(freshSave(), { time: 200, firstHurtAt: null, mode: 'bossrush' }).includes('untouched'));
});

test('each achievement is returned once and its Ichor is paid once', () => {
  const save = freshSave();
  const first = checkAchievements(save, baseRun({ won: true, time: 500, firstHurtAt: 100, shopEmpty: false }));
  assert.deepEqual(first, ['firstWin']);
  assert.equal(save.ichor, ACHIEVEMENTS.firstWin.ichor);
  const second = checkAchievements(save, baseRun({ won: true, time: 500, firstHurtAt: 100 }));
  assert.deepEqual(second, []);
  assert.equal(save.ichor, ACHIEVEMENTS.firstWin.ichor);
});

test('a Boss Rush win banks half the Ichor and grants Rush Breaker once', () => {
  const save = freshSave();
  const world = createWorld({ seed: 1 });
  world.mode = 'bossrush';
  world.ichor = 101;
  world.bossBornAt = 480;
  world.bossDiedAt = 530;
  world.time = 530;
  const out = bankRun(save, world);
  assert.deepEqual(out.newAchievements, ['bossRushWin']);
  assert.equal(save.ichor, 50 + ACHIEVEMENTS.bossRushWin.ichor);
});

test('a quit banks the counters but grants no achievement', () => {
  const save = freshSave();
  const world = createWorld({ seed: 1 });
  world.time = 400;
  world.stats.kills = 1000;
  world.stats.eliteKills = 3;
  world.stats.evolved = ['gazeBeam'];
  world.ichor = 70;
  const out = bankRun(save, world, { quit: true });
  assert.equal(save.counters.eliteKills, 3);
  assert.deepEqual(save.counters.evolvedWeapons, ['gazeBeam']);
  assert.deepEqual(out.newAchievements, []);
  assert.deepEqual(save.achievements, {});
  assert.equal(save.ichor, 70);
});

test('a finished run sums the counters, without repeating an evolved weapon', () => {
  const save = freshSave();
  save.counters.evolvedWeapons = ['clawSwipe'];
  const world = createWorld({ seed: 1 });
  world.stats.eliteKills = 2;
  world.stats.evolved = ['clawSwipe', 'gazeBeam'];
  bankRun(save, world);
  assert.equal(save.counters.eliteKills, 2);
  assert.deepEqual(save.counters.evolvedWeapons, ['clawSwipe', 'gazeBeam']);
});

test('the world notes an elite killed by the hero, and a plain kill does not count', () => {
  const world = createWorld({ seed: 1 });
  const elite = spawnEnemy(world, 'crawler', 40, 0, { elite: true });
  applyDamage(world, elite, 99999, 'clawSwipe');
  assert.equal(world.stats.eliteKills, 1);
  const plain = spawnEnemy(world, 'crawler', 40, 0);
  applyDamage(world, plain, 99999, 'clawSwipe');
  assert.equal(world.stats.eliteKills, 1);
});

test('the Matriarch taking the rest of the swarm does not count those elites', () => {
  const world = createWorld({ seed: 1 });
  spawnEnemy(world, 'crawler', 300, 0, { elite: true });
  spawnBoss(world);
  applyDamage(world, world.boss, 99999, 'clawSwipe');
  assert.equal(world.stats.eliteKills, 0);
});

test('an evolution picked from a level-up card is noted in stats.evolved', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 5 };
  world.inventory.passives = { [WEAPONS.clawSwipe.evolution.passive]: 1 };
  world.pendingLevelUps = 1;
  world.state = 'levelup';
  const evo = rollCards(world).find((c) => c.kind === 'evolution');
  applyCard(world, evo);
  assert.equal(world.inventory.weapons.clawSwipe, 6);
  assert.deepEqual(world.stats.evolved, ['clawSwipe']);
});

test('the Boss Rush starting build is not noted as an evolution', () => {
  const world = createWorld({ seed: 1 });
  setupBossRush(world);
  assert.deepEqual(world.stats.evolved, []);
});

test('firstHurtAt is the time of the first hit that takes hp; invincible hits do not count', () => {
  const world = createWorld({ seed: 1 });
  assert.equal(world.stats.firstHurtAt, null);
  world.invincible = true;
  damagePlayer(world, 5);
  assert.equal(world.stats.firstHurtAt, null);
  world.invincible = false;
  world.time = 42;
  const before = world.player.hp;
  damagePlayer(world, 5);
  assert.ok(world.player.hp < before);
  assert.equal(world.stats.firstHurtAt, 42);
  world.time = 60;
  damagePlayer(world, 5);
  assert.equal(world.stats.firstHurtAt, 42);
});

test('progress: eliteSlayer counts elite kills up to 50, never past it', () => {
  const save = freshSave();
  assert.deepEqual(ACHIEVEMENTS.eliteSlayer.progress(save), [0, 50]);
  save.counters.eliteKills = 23;
  assert.deepEqual(ACHIEVEMENTS.eliteSlayer.progress(save), [23, 50]);
  save.counters.eliteKills = 80;
  assert.deepEqual(ACHIEVEMENTS.eliteSlayer.progress(save), [50, 50]);
});

test('progress: allEvolutions counts the evolved weapons out of all of them', () => {
  const save = freshSave();
  const ids = Object.keys(WEAPONS);
  assert.deepEqual(ACHIEVEMENTS.allEvolutions.progress(save), [0, ids.length]);
  save.counters.evolvedWeapons = ids.slice(0, 2);
  assert.deepEqual(ACHIEVEMENTS.allEvolutions.progress(save), [2, ids.length]);
  save.counters.evolvedWeapons = [...ids, 'ghost'];
  assert.deepEqual(ACHIEVEMENTS.allEvolutions.progress(save), [ids.length, ids.length]);
});

test('the table has twelve entries with a goal and Ichor; only the two run-count ones have progress', () => {
  const entries = Object.entries(ACHIEVEMENTS);
  assert.equal(entries.length, 12);
  for (const [, a] of entries) {
    assert.equal(typeof a.goal, 'string');
    assert.equal(typeof a.ichor, 'number');
  }
  assert.deepEqual(entries.filter(([, a]) => a.progress).map(([id]) => id), ['eliteSlayer', 'allEvolutions']);
});

// Live grants: the six achievements that can be earned in the middle of a run (liveGrants), and the gate that says when to look (liveDue).
import { liveGrants, liveDue } from '../src/game/achievements.js';

test('firstEvolution is granted as soon as a weapon evolves, paid once and kept on the world', () => {
  const save = freshSave();
  const world = createWorld({ seed: 1 });
  world.stats.evolved.push('clawSwipe');
  assert.deepEqual(liveGrants(save, world), ['firstEvolution']);
  assert.equal(save.achievements.firstEvolution, today());
  assert.equal(save.ichor, ACHIEVEMENTS.firstEvolution.ichor);
  assert.deepEqual(world.liveAchievements, ['firstEvolution']);
  assert.deepEqual(liveGrants(save, world), []);
  assert.equal(save.ichor, ACHIEVEMENTS.firstEvolution.ichor);
});

test('eliteSlayer adds this run elites to the save count, and writes nothing to the counters', () => {
  const save = freshSave();
  save.counters.eliteKills = 40;
  const world = createWorld({ seed: 1 });
  world.stats.eliteKills = 10;
  assert.ok(liveGrants(save, world).includes('eliteSlayer'));
  assert.equal(save.counters.eliteKills, 40);
});

test('eliteSlayer is not granted at 49 elites in total', () => {
  const save = freshSave();
  save.counters.eliteKills = 40;
  const world = createWorld({ seed: 1 });
  world.stats.eliteKills = 9;
  assert.ok(!liveGrants(save, world).includes('eliteSlayer'));
});

test('allEvolutions counts the save evolved list plus the weapon evolved in this run', () => {
  const save = freshSave();
  const ids = Object.keys(WEAPONS);
  save.counters.evolvedWeapons = ids.slice(0, -1);
  const world = createWorld({ seed: 1 });
  world.stats.evolved.push(ids[ids.length - 1]);
  assert.ok(liveGrants(save, world).includes('allEvolutions'));
  assert.deepEqual(save.counters.evolvedWeapons, ids.slice(0, -1));
});

test('thousandKills at 1000 kills in a normal run, never in Boss Rush', () => {
  const save = freshSave();
  const world = createWorld({ seed: 1 });
  world.stats.kills = 1000;
  assert.ok(liveGrants(save, world).includes('thousandKills'));
  const rush = createWorld({ seed: 1 });
  rush.mode = 'bossrush';
  rush.stats.kills = 1000;
  assert.ok(!liveGrants(freshSave(), rush).includes('thousandKills'));
});

test('untouched at 3:00 with no hit taken, not when hurt before 3:00, never in Boss Rush', () => {
  const world = createWorld({ seed: 1 });
  world.time = 180;
  assert.ok(liveGrants(freshSave(), world).includes('untouched'));

  const early = createWorld({ seed: 1 });
  early.time = 200;
  early.stats.firstHurtAt = 100;
  assert.ok(!liveGrants(freshSave(), early).includes('untouched'));

  const late = createWorld({ seed: 1 });
  late.time = 179.9;
  assert.ok(!liveGrants(freshSave(), late).includes('untouched'));

  const rush = createWorld({ seed: 1 });
  rush.mode = 'bossrush';
  rush.time = 200;
  assert.ok(!liveGrants(freshSave(), rush).includes('untouched'));
});

test('endless20 at 20:00 in Endless only', () => {
  const endless = createWorld({ seed: 1 });
  endless.mode = 'endless';
  endless.time = 1200;
  assert.ok(liveGrants(freshSave(), endless).includes('endless20'));
  const normal = createWorld({ seed: 1 });
  normal.time = 1200;
  assert.ok(!liveGrants(freshSave(), normal).includes('endless20'));
});

test('invincible or stress runs grant nothing live', () => {
  const world = createWorld({ seed: 1 });
  world.stats.kills = 1000;
  world.stats.evolved.push('clawSwipe');
  world.invincible = true;
  assert.deepEqual(liveGrants(freshSave(), world), []);
  world.invincible = false;
  assert.deepEqual(liveGrants(freshSave(), world, { stress: true }), []);
});

test('liveDue is true once per change: a kill milestone, an evolution, an elite, or 3:00 and 20:00', () => {
  const world = createWorld({ seed: 1 });
  assert.equal(liveDue(world), false);
  world.stats.kills = 1000;
  assert.equal(liveDue(world), true);
  assert.equal(liveDue(world), false);
  world.stats.evolved.push('clawSwipe');
  assert.equal(liveDue(world), true);
  assert.equal(liveDue(world), false);
  world.stats.eliteKills = 1;
  assert.equal(liveDue(world), true);
  assert.equal(liveDue(world), false);
  world.time = 180;
  assert.equal(liveDue(world), true);
  assert.equal(liveDue(world), false);
  world.time = 1200;
  assert.equal(liveDue(world), true);
  assert.equal(liveDue(world), false);
});
