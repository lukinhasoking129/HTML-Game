import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { setupEndless } from '../src/game/endless.js';
import { updateBoss } from '../src/game/boss.js';
import { applyDamage, updateContact } from '../src/game/combat.js';
import { bankRun } from '../src/game/results.js';
import { defaultSave } from '../src/core/save.js';
import { BOSS } from '../src/data/boss.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };
const { every: EVERY, delay: DELAY, hpPerRound, damagePerRound } = BOSS.endless;
const A = BOSS.attacks;

// The level-up card screen is UI; here the hero just leaves it, so the fight can carry on.
function resume(world) {
  if (world.state === 'levelup') {
    world.state = 'playing';
    world.pendingLevelUps = 0;
  }
}

function run(world, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    resume(world);
    stepWorld(world, DT, NO_MOVE);
  }
}

function endlessWorld(seed) {
  const world = createWorld({ seed });
  setupEndless(world);
  world.invincible = true;
  return world;
}

const bossCount = (world) => world.enemies.items.filter((e) => e.boss).length;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

// Kills her where she stands.
function kill(world) {
  applyDamage(world, world.boss, 1e9, 'clawSwipe');
}

// Jumps the clock to her due time and steps once, so she spawns.
function callBoss(world) {
  world.time = world.nextBossAt;
  resume(world);
  stepWorld(world, DT, NO_MOVE);
}

// The first fight: the clock reaches 8:00.
function firstBoss(world) {
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
}

test('createWorld keeps the normal mode, and setupEndless switches it', () => {
  const normal = createWorld({ seed: 1 });
  assert.equal(normal.mode, 'normal');
  assert.equal(normal.nextBossAt, BOSS.at);
  assert.equal(normal.bossKills, 0);
  assert.equal(normal.ichorAt8, null);

  const world = createWorld({ seed: 1 });
  setupEndless(world);
  assert.equal(world.mode, 'endless');
  assert.equal(world.nextBossAt, BOSS.at);
  assert.equal(world.bossKills, 0);
  assert.equal(world.ichorAt8, null);
});

test('endless: she is due at 8:00, then every 5 minutes, and never two at once', () => {
  const world = endlessWorld(5);
  firstBoss(world);
  assert.equal(bossCount(world), 1);
  run(world, 10);
  assert.equal(bossCount(world), 1, 'no second Matriarch while she lives');

  kill(world);
  assert.equal(world.boss, null);
  assert.equal(world.nextBossAt, BOSS.at + EVERY, 'next due at 13:00');
  world.time = BOSS.at + EVERY - 1;
  run(world, 0.5);
  assert.equal(world.boss, null, 'not before 13:00');

  callBoss(world);
  assert.ok(world.boss, 'back at 13:00');
  assert.equal(bossCount(world), 1);
});

test('endless: a fight that runs past the next slot brings her back `delay` seconds after the death', () => {
  const world = endlessWorld(6);
  firstBoss(world);
  world.time = BOSS.at + EVERY + 20; // 13:20, past the 13:00 slot
  kill(world);
  assert.equal(world.nextBossAt, world.time + DELAY);

  callBoss(world);
  assert.ok(world.boss, 'she comes back after the delay');
});

test('endless: after a late spawn the grid goes on from the next slot', () => {
  const world = endlessWorld(7);
  firstBoss(world);
  world.time = BOSS.at + EVERY + 20;
  kill(world);
  callBoss(world); // spawned at 13:25
  world.time = 1000;
  kill(world);
  assert.equal(world.nextBossAt, BOSS.at + 2 * EVERY, 'the next slot after 13:25 is 18:00');
});

test('endless: her death is never a victory', () => {
  const world = endlessWorld(8);
  firstBoss(world);
  kill(world);
  run(world, 3);
  assert.equal(world.state, 'playing');
  assert.equal(world.victoryT, 0);

  const save = defaultSave();
  const result = bankRun(save, world);
  assert.equal(save.records.normal.won, false);
  assert.ok(!result.newRecords.includes('won'));
});

test('endless: the horde and the elites stop while she is due or alive, and resume after her death', () => {
  const world = endlessWorld(9);
  firstBoss(world);
  const dueNow = world.time;
  world.nextEliteAt = dueNow;
  const acc = world.spawnAcc;
  run(world, 2);
  assert.equal(world.spawnAcc, acc, 'no horde while she is alive');
  assert.equal(world.nextEliteAt, dueNow, 'no elite while she is alive');

  kill(world);
  world.nextEliteAt = world.time;
  const after = world.time;
  const acc2 = world.spawnAcc;
  run(world, 1);
  assert.notEqual(world.spawnAcc, acc2, 'the horde is back after her death');
  assert.ok(world.nextEliteAt > after, 'the elite schedule moved on');
});

// The damage of her hits, one kind at a time, with the hero at her spot and full hp.
function hits(world) {
  const b = world.boss;
  const p = world.player;
  world.invincible = false; // endlessWorld turns it on; the hits must land to be measured
  world.heroStats.armor = 0;
  const heal = () => {
    p.hp = world.heroStats.maxHp;
    p.invulnT = 0;
    world.events.length = 0;
  };
  const amount = () => world.events.find((e) => e.type === 'playerHurt').amount;
  const out = {};

  heal();
  b.x = p.x;
  b.y = p.y;
  b.contactCd = 0;
  updateContact(world, DT);
  out.contact = amount();

  heal();
  b.ai.stage = 'sweep';
  b.ai.dur = A.sweep.time;
  b.ai.t = A.sweep.time;
  b.ai.hit = false;
  b.ai.x = p.x - 10;
  b.ai.y = p.y;
  b.ai.angle = 0;
  b.ai.dir = 1;
  updateBoss(world, DT);
  out.sweep = amount();

  heal();
  b.ai.stage = 'slamWarn';
  b.ai.t = 0;
  b.ai.x = p.x;
  b.ai.y = p.y;
  updateBoss(world, DT);
  out.slam = amount();

  heal();
  b.ai.stage = 'burrowWarn';
  b.ai.t = 0;
  b.ai.x = p.x;
  b.ai.y = p.y;
  updateBoss(world, DT);
  out.burrow = amount();

  return out;
}

test('endless: each round she has more hp and every hit of hers hits harder', () => {
  const world = endlessWorld(10);
  firstBoss(world);
  assert.equal(world.boss.hp, BOSS.hp, 'round 1 has the base hp');
  const base = hits(world);
  for (const kind of Object.keys(base)) assert.ok(base[kind] > 0, `${kind} hits the hero`);

  for (const round of [2, 3]) {
    kill(world);
    callBoss(world);
    const b = world.boss;
    const hpMult = 1 + hpPerRound * (round - 1);
    close(b.hp, BOSS.hp * hpMult);
    close(b.maxHp, BOSS.hp * hpMult);

    const dmgMult = 1 + damagePerRound * (round - 1);
    const now = hits(world);
    for (const kind of Object.keys(base)) close(now[kind], base[kind] * dmgMult);
  }
});

test('endless: the Ichor banks the 8:00 amount plus half of what came after', () => {
  const world = endlessWorld(11);
  world.ichor = 40;
  world.time = BOSS.at - DT / 2;
  stepWorld(world, DT, NO_MOVE);
  assert.equal(world.ichorAt8, 40);

  run(world, 5);
  assert.equal(world.ichorAt8, 40, 'recorded once');
  world.ichor = 100;
  assert.equal(bankRun(defaultSave(), world).ichorGained, 70);
});

test('endless: a run that never reached 8:00 banks all its Ichor', () => {
  const world = endlessWorld(12);
  world.time = 100;
  run(world, 1);
  world.ichor = 30;
  assert.equal(world.ichorAt8, null);
  assert.equal(bankRun(defaultSave(), world).ichorGained, 30);
});

test('endless: records go to save.records.endless and only go up', () => {
  const save = defaultSave();
  const world = endlessWorld(13);
  world.time = 900;
  world.bossKills = 2;
  const first = bankRun(save, world);
  assert.deepEqual(save.records.endless, { bestTime: 900, bestBosses: 2 });
  assert.deepEqual([...first.newRecords].sort(), ['bestBosses', 'bestTime']);

  const worse = endlessWorld(14);
  worse.time = 300;
  worse.bossKills = 1;
  const second = bankRun(save, worse);
  assert.deepEqual(save.records.endless, { bestTime: 900, bestBosses: 2 });
  assert.deepEqual(second.newRecords, []);
  assert.deepEqual(save.records.normal, defaultSave().records.normal);
});

test('the normal run keeps its records and ignores the endless ones', () => {
  const world = createWorld({ seed: 15 });
  world.time = 300;
  world.stats.kills = 10;
  const save = defaultSave();
  const result = bankRun(save, world);
  assert.deepEqual(result.newRecords, ['bestTime', 'bestKills']);
  assert.deepEqual(save.records.endless, defaultSave().records.endless);
});
