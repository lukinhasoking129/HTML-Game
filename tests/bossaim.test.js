import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { BOSS } from '../src/data/boss.js';
import { HERO } from '../src/data/balance.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };
const A = BOSS.attacks;
const SHARES = [1, 0.6, 0.3]; // of her hp: phases 1, 2 and 3

function bossWorld(seed, share = 1) {
  const world = createWorld({ seed });
  world.bossCutsceneShown = true;
  world.spawning = false;
  world.inventory.weapons = {};
  world.invincible = true;
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  world.boss.hp = BOSS.hp * share;
  return world;
}

function step(world, move = NO_MOVE) {
  stepWorld(world, DT, move);
  for (const e of world.enemies.items.slice()) if (!e.boss) world.enemies.release(e); // her brood stays out of these tests
  return world.events.splice(0);
}

// Steps until the warning of `stage` is up, with the hero kept `gap` to her right.
function untilWarn(world, stage, gap = 300) {
  for (let i = 0; i < 40 / DT; i++) {
    world.player.x = world.boss.x + gap;
    world.player.y = world.boss.y;
    step(world);
    if (world.boss.ai.stage === stage) return world.effects.find((fx) => fx.type === (stage === 'sweepWarn' ? 'sweepWarn' : 'slamWarn'));
  }
  return assert.fail(`no ${stage}`);
}

const CASES = [['slamWarn', 300, A.slam], ['burrowWarn', 1000, A.burrow]];

test('a disc goes after the hero, slower than he runs, and stops for good when it locks', () => {
  for (const [stage, gap, spec] of CASES) {
    for (const share of SHARES) {
      const world = bossWorld(61, share);
      const warn = untilWarn(world, stage, gap);
      const x0 = warn.x;
      let locks = 0;
      let lockedX = null;
      while (world.boss.ai.stage === stage) {
        const before = warn.x;
        const events = step(world, { x: 1, y: 0 });
        if (world.boss.ai.stage !== stage) break;
        assert.ok(warn.x - before <= spec.followSpeed * DT + 1e-9, `${stage}: never faster than its speed`);
        if (lockedX !== null) assert.equal(warn.x, lockedX, `${stage}: locked`);
        if (events.some((ev) => ev.type === 'bossLock')) {
          locks++;
          lockedX = warn.x;
          assert.ok(Math.abs(world.boss.ai.t - spec.lock) < 2 * DT, `${stage}, hp ${share}: ${world.boss.ai.t} s from lock to blow`);
        }
      }
      assert.equal(locks, 1, `${stage}: one lock`);
      assert.ok(lockedX > x0 + 30, `${stage}: it followed`);
      assert.ok(spec.followSpeed < HERO.speed);
    }
  }
});

test('a disc never leaves a hero who stands still', () => {
  const world = bossWorld(62);
  const warn = untilWarn(world, 'slamWarn');
  for (let i = 0; i < 20; i++) step(world);
  assert.ok(Math.hypot(warn.x - world.player.x, warn.y - world.player.y) < 1e-6);
});

test('the blow lands where the disc locked', () => {
  for (const [stage, gap] of CASES) {
    const world = bossWorld(63);
    const warn = untilWarn(world, stage, gap);
    let events = [];
    while (world.boss.ai.stage === stage) events = step(world, { x: 0, y: 1 });
    const blow = events.find((ev) => ev.type === (stage === 'slamWarn' ? 'bossSlam' : 'bossEmerge'));
    assert.deepEqual([blow.x, blow.y], [warn.x, warn.y]);
  }
});

test('a hero at base speed who only starts to run 0.2 s after the warning shows gets away, in every phase', () => {
  for (const [stage, gap] of CASES) {
    for (const share of SHARES) {
      const world = bossWorld(64, share);
      untilWarn(world, stage, gap);
      world.invincible = false;
      const hurt = [];
      for (let i = 0; world.boss.ai.stage === stage; i++) hurt.push(...step(world, i < 12 ? NO_MOVE : { x: 1, y: 0 }).filter((ev) => ev.type === 'playerHurt'));
      assert.deepEqual(hurt, [], `${stage}, hp ${share}`);
    }
  }
});

test('a hero who stands still through the warning is hit once', () => {
  const world = bossWorld(65);
  untilWarn(world, 'slamWarn');
  world.invincible = false;
  const hurt = [];
  while (world.boss.ai.stage === 'slamWarn') hurt.push(...step(world).filter((ev) => ev.type === 'playerHurt'));
  assert.equal(hurt.length, 1);
});

test('the gaze turns after the hero, locks, and is fired where it locked', () => {
  for (const share of SHARES) {
    const world = bossWorld(66, share);
    const warn = untilWarn(world, 'sweepWarn', 250);
    const from = warn.angle;
    let locked = null;
    while (world.boss.ai.stage === 'sweepWarn') {
      const before = warn.angle;
      const events = step(world, { x: 0, y: 1 });
      if (world.boss.ai.stage !== 'sweepWarn') break;
      assert.ok(Math.abs(warn.angle - before) <= A.sweep.followTurn * DT + 1e-9);
      if (locked !== null) assert.equal(warn.angle, locked);
      if (events.some((ev) => ev.type === 'bossLock')) {
        locked = warn.angle;
        assert.ok(Math.abs(world.boss.ai.t - A.sweep.lock) < 2 * DT);
      }
    }
    assert.ok(locked > from + 0.1, 'it followed him down');
    assert.equal(world.effects.find((fx) => fx.type === 'sweep').angle0, locked);
  }
});

test('the gaze follows by the short way round, across the seam of the angle', () => {
  const world = bossWorld(67);
  const warn = untilWarn(world, 'sweepWarn', -250);
  world.player.y = world.boss.y - 40;
  step(world);
  const before = warn.angle;
  world.player.y = world.boss.y + 40;
  for (let i = 0; i < 6; i++) step(world);
  assert.ok(Math.abs(warn.angle - before) < 0.5, `turned ${warn.angle - before}`);
});

test('the second pass of a double sweep does not follow: it turns back from where the first one stopped', () => {
  const world = bossWorld(68, SHARES[2]); // a normal fight has the double sweep in phase 3
  untilWarn(world, 'sweepWarn', 250);
  while (world.boss.ai.stage !== 'sweep') step(world);
  while (world.boss.ai.stage === 'sweep') step(world);
  assert.equal(world.boss.ai.stage, 'sweepWarn');
  const warn = world.effects.find((fx) => fx.type === 'sweepWarn');
  const angle = warn.angle;
  const locks = [];
  while (world.boss.ai.stage === 'sweepWarn') {
    locks.push(...step(world, { x: 0, y: 1 }).filter((ev) => ev.type === 'bossLock'));
    assert.equal(warn.angle, angle);
  }
  assert.deepEqual(locks, []);
});

test('a hero who runs to the side the gaze turns to, and turns back 0.2 s after the lock, is not hit, in every phase', () => {
  for (const share of SHARES) {
    for (const seed of [70, 71, 72, 73]) { // both turning sides
      const world = bossWorld(seed, share);
      const warn = untilWarn(world, 'sweepWarn', 250);
      world.invincible = false;
      const wrong = warn.dir; // she is on his left, so a turn of +1 comes from above and goes down
      let since = null;
      const hurt = [];
      while (['sweepWarn', 'sweep'].includes(world.boss.ai.stage)) {
        const events = step(world, { x: 0, y: since !== null && since >= 12 ? -wrong : wrong });
        if (since !== null) since++;
        if (events.some((ev) => ev.type === 'bossLock')) since = 0;
        hurt.push(...events.filter((ev) => ev.type === 'playerHurt'));
      }
      assert.deepEqual(hurt, [], `seed ${seed}, hp ${share}`);
    }
  }
});
