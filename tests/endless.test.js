import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { setupEndless, hordeScale } from '../src/game/endless.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { updateBoss } from '../src/game/boss.js';
import { applyDamage, updateContact } from '../src/game/combat.js';
import { bankRun } from '../src/game/results.js';
import { defaultSave } from '../src/core/save.js';
import { BOSS } from '../src/data/boss.js';
import { ENEMIES, hpScale, hitScale } from '../src/data/enemies.js';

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
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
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
    resume(world); // a big chest dropped under the hero opens the card screen, which blocks damage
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

// One step with the hero's hp full and no i-frames. Returns how many hits she took in that step.
function stepHealed(world) {
  const p = world.player;
  p.hp = world.heroStats.maxHp;
  p.invulnT = 0;
  world.events.length = 0;
  resume(world);
  stepWorld(world, DT, NO_MOVE);
  return world.events.filter((e) => e.type === 'playerHurt').length;
}

// Kills her and calls her again until round n; returns her.
function toRound(world, n) {
  firstBoss(world);
  for (let r = 2; r <= n; r++) {
    kill(world);
    callBoss(world);
  }
  return world.boss;
}

// The hero stays 150 units below her, far from the distance rule, and moves 400 units off during the warning of
// sink `awayAt` (0 or 1; -1 for none). Returns whether each sink's blow hit, the attacks started and the burrows.
function burrowRun(world, awayAt, seconds) {
  const b = world.boss;
  const p = world.player;
  world.invincible = false;
  world.heroStats.armor = 0;
  const sinks = [];
  const attacks = [];
  let bursts = 0;
  let warns = -1;
  let prev = null;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    const cur = b.ai.stage;
    if (cur === 'burrowWarn' && prev !== 'burrowWarn') warns++;
    const away = cur === 'burrowWarn' && warns === awayAt;
    p.x = b.x + (away ? 400 : 0);
    p.y = b.y + (away ? 0 : 150);
    const hurt = stepHealed(world);
    for (const e of world.events) {
      if (e.type === 'bossAttack') attacks.push(e.attack);
      if (e.type === 'bossBurrow') bursts++;
    }
    if (cur === 'burrowWarn' && b.ai.stage !== 'burrowWarn') sinks.push(hurt > 0);
    prev = cur;
  }
  return { sinks, attacks, bursts };
}

test('endless: round 1 has no trick, then doubleSweep, bruteBrood and doubleBurrow in turn', () => {
  const plain = createWorld({ seed: 30 });
  plain.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  firstBoss(plain);
  assert.equal(plain.boss.ai.trick, null, 'outside endless there is no trick');

  const world = endlessWorld(31);
  firstBoss(world);
  assert.equal(world.boss.ai.trick, null, 'round 1 has none');
  const tricks = ['doubleSweep', 'bruteBrood', 'doubleBurrow', 'doubleSweep'];
  tricks.forEach((trick, i) => {
    kill(world);
    callBoss(world);
    assert.equal(world.boss.ai.trick, trick, `round ${i + 2}`);
  });
});

test('endless round 1: one sweep, then the pause, as before', () => {
  const world = endlessWorld(33);
  firstBoss(world);
  const b = world.boss;
  const names = [b.ai.stage];
  for (let i = 0; i < Math.round(3.9 / DT); i++) {
    resume(world);
    stepWorld(world, DT, NO_MOVE);
    if (b.ai.stage !== names[names.length - 1]) names.push(b.ai.stage);
  }
  assert.deepEqual(names, ['pause', 'sweepWarn', 'sweep', 'pause']);
});

test('endless doubleSweep: a second pass turns back from where the first stopped, one hit per pass', () => {
  const world = endlessWorld(32);
  const b = toRound(world, 2);
  const p = world.player;
  world.invincible = false;
  world.heroStats.armor = 0;

  const runs = [];
  const beams = [];
  let a0 = 0;
  let dir = 0;
  let placed = false;
  let hurts = 0;
  for (let i = 0; i < Math.round(8 / DT); i++) {
    if (!placed && b.ai.stage === 'sweep') {
      // The hero stands halfway along the first pass, so both passes cross it.
      placed = true;
      a0 = b.ai.angle;
      dir = b.ai.dir;
      const mid = a0 + (dir * A.sweep.turn) / 2;
      p.x = b.ai.x + 300 * Math.cos(mid);
      p.y = b.ai.y + 300 * Math.sin(mid);
    }
    const onSweep = b.ai.stage === 'sweep';
    const hit = stepHealed(world);
    if (onSweep) hurts += hit;
    for (const fx of world.effects) if (fx.type === 'sweep' && !beams.includes(fx)) beams.push(fx);
    const s = b.ai.stage;
    if (runs.length === 0 || runs[runs.length - 1].stage !== s) runs.push({ stage: s, steps: 0 });
    runs[runs.length - 1].steps++;
  }

  assert.deepEqual(runs.slice(0, 6).map((r) => r.stage), ['pause', 'sweepWarn', 'sweep', 'sweepWarn', 'sweep', 'pause']);
  assert.ok(Math.abs(runs[3].steps * DT - BOSS.endless.sweepAgainWarn) <= 2 * DT, 'the second warning is the short one');
  assert.equal(beams.length, 2, 'two passes');
  close(beams[0].angle0, a0);
  assert.equal(beams[0].dir, dir);
  close(beams[1].angle0, a0 + dir * A.sweep.turn);
  assert.equal(beams[1].dir, -dir, 'the second pass turns the other way');
  assert.equal(hurts, 2, 'the hero is hit once per pass');
});

test('endless doubleSweep: the second pass also announces a sweep, so its warning sounds', () => {
  const world = endlessWorld(36);
  toRound(world, 2);
  const sweeps = [];
  for (let i = 0; i < Math.round(8 / DT); i++) {
    world.events.length = 0;
    resume(world);
    stepWorld(world, DT, NO_MOVE);
    for (const e of world.events) if (e.type === 'bossAttack' && e.attack === 'sweep') sweeps.push(i);
  }
  assert.equal(sweeps.length, 2, 'one bossAttack per pass');
});

test('endless bruteBrood: four brutes on the ring, no crawlers, and a brute fits without touching her', () => {
  const world = endlessWorld(34);
  const b = toRound(world, 3);
  const ring = BOSS.radius + A.brood.gap;
  assert.ok(ring - ENEMIES.brute.radius > BOSS.radius, 'a brute fits on the ring without touching her');

  let before = null;
  let at = null;
  let born = null;
  for (let i = 0; i < Math.round(12 / DT) && !born; i++) {
    const wasPrep = b.ai.stage === 'broodPrep';
    if (wasPrep) {
      before = new Set(world.enemies.items);
      at = { x: b.x, y: b.y };
    }
    stepHealed(world);
    if (wasPrep && b.ai.stage !== 'broodPrep') {
      // Horde spawns are far off the ring, so the ring is what appears here.
      born = world.enemies.items.filter(
        (e) => !before.has(e) && Math.abs(Math.hypot(e.x - at.x, e.y - at.y) - ring) < 2,
      );
    }
  }
  assert.ok(born, 'the brood came out');
  assert.equal(born.length, BOSS.endless.broodBrutes);
  for (const e of born) {
    assert.equal(e.type, 'brute');
    assert.ok(e.contactCd > 0 && e.contactCd <= A.brood.birthCd, 'no contact hit when born');
  }
});

test('endless doubleBurrow: the last slot of a cycle is two burrows, and the hero inside each disc takes the blow', () => {
  const world = endlessWorld(35);
  toRound(world, 4);
  const { sinks, attacks, bursts } = burrowRun(world, -1, 12);
  assert.deepEqual(sinks, [true, true]);
  assert.deepEqual(attacks, ['sweep', 'brood'], 'the slam slot is taken by the burrows');
  assert.equal(bursts, 2);
});

test('endless doubleBurrow: each sink hits only a hero inside its own disc', () => {
  for (const [awayAt, expected] of [[0, [false, true]], [1, [true, false]]]) {
    const world = endlessWorld(36 + awayAt);
    toRound(world, 4);
    assert.deepEqual(burrowRun(world, awayAt, 12).sinks, expected, `hero away during sink ${awayAt + 1}`);
  }
});

test('endless doubleBurrow: once per cycle, with the hero close (no distance rule needed)', () => {
  const world = endlessWorld(38);
  toRound(world, 4);
  const { attacks, bursts } = burrowRun(world, -1, 23);
  assert.deepEqual(attacks, ['sweep', 'brood', 'sweep', 'brood']);
  assert.equal(bursts, 4, 'two double burrows in 23 s');
});

test('endless round 1: the distance rule still starts a burrow after 6 s', () => {
  const world = endlessWorld(39);
  firstBoss(world);
  const b = world.boss;
  const p = world.player;
  let bursts = 0;
  for (let i = 0; i < Math.round(12 / DT); i++) {
    p.x = b.x;
    p.y = b.y + 700; // 700 away: past the 600 range, at every pause
    world.events.length = 0;
    resume(world);
    stepWorld(world, DT, NO_MOVE);
    bursts += world.events.filter((e) => e.type === 'bossBurrow').length;
  }
  assert.equal(bursts, 1);
});

// Sets BOSS.endless.horde rates for the call and restores them after, even when the test fails.
function withHorde(rates, fn) {
  const saved = { ...BOSS.endless.horde };
  Object.assign(BOSS.endless.horde, rates);
  try {
    fn();
  } finally {
    Object.assign(BOSS.endless.horde, saved);
  }
}

test('hordeScale: 1 in normal mode and before 8:00, then grows per minute in endless', () => {
  withHorde({ hpPerMinute: 0.5 }, () => {
    const at = (seconds, mode) => {
      const world = createWorld({ seed: 16 });
      world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
      world.time = seconds;
      if (mode) world.mode = mode;
      return hordeScale(world, 'hpPerMinute');
    };
    assert.equal(at(1080), 1, 'normal mode');
    assert.equal(at(400, 'endless'), 1, 'before 8:00');
    assert.equal(at(BOSS.at, 'endless'), 1, 'at 8:00');
    close(at(BOSS.at + 60, 'endless'), 1.5);
    close(at(BOSS.at + 120, 'endless'), 2);

    const fight = endlessWorld(16);
    firstBoss(fight);
    fight.time = BOSS.at + 120;
    assert.equal(hordeScale(fight, 'hpPerMinute'), 1, 'while she lives');
  });
});

test('spawnEnemy: at 18:00 in endless a crawler gets the horde hp and damage, normal mode does not, the Matriarch never does', () => {
  withHorde({ hpPerMinute: 0.1, damagePerMinute: 0.05 }, () => {
    const spawnAt18 = (mode, type) => {
      const world = createWorld({ seed: 17 });
      world.time = 18 * 60;
      if (mode) world.mode = mode;
      return spawnEnemy(world, type, 0, 0);
    };
    const minutesPast8 = 10;
    const crawler = ENEMIES.crawler;

    const normal = spawnAt18(undefined, 'crawler');
    close(normal.hp, crawler.hp * hpScale(18));
    close(normal.damage, crawler.damage * hitScale(18));

    const endless = spawnAt18('endless', 'crawler');
    close(endless.hp, crawler.hp * hpScale(18) * (1 + 0.1 * minutesPast8));
    close(endless.damage, crawler.damage * hitScale(18) * (1 + 0.05 * minutesPast8));

    const matriarch = spawnAt18('endless', 'matriarch');
    close(matriarch.hp, ENEMIES.matriarch.hp * hpScale(18));
    close(matriarch.damage, ENEMIES.matriarch.damage);
  });
});
