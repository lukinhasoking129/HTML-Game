import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { BOSS } from '../src/data/boss.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };
const B = BOSS.attacks.burrow;
const armorOf = (world) => world.heroStats.armor;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A fight with only her: no spawner, no weapons, invincible. She is placed on the first step.
function bossWorld(seed) {
  const world = createWorld({ seed });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.spawning = false;
  world.inventory.weapons = {};
  world.invincible = true;
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  assert.ok(world.boss, 'she is placed on the first step');
  return world;
}

// One step: `before` places the hero first. Returns the events of that step.
function step(world, move = NO_MOVE, before = null) {
  if (before) before(world);
  stepWorld(world, DT, move);
  const events = world.events.slice();
  world.events.length = 0;
  return events;
}

// Steps until she is in `stage` (checked after each step) and returns the events on the way.
function stepUntilStage(world, stage, before = null, maxSeconds = 30) {
  const seen = [];
  for (let i = 0; i < maxSeconds / DT; i++) {
    seen.push(...step(world, NO_MOVE, before));
    if (world.boss && world.boss.ai.stage === stage) return seen;
  }
  assert.fail(`no stage ${stage} within ${maxSeconds} s`);
}

// Keeps the hero `d` to the right of her, before every step, so a burrow is due and no hit lands.
const far = (d) => (w) => {
  w.player.x = w.boss.x + d;
  w.player.y = w.boss.y;
};

test('Burrow is due only when the hero is over 600 away: at 500 she never burrows', () => {
  const world = bossWorld(50);
  const burrows = [];
  for (let i = 0; i < Math.round(20 / DT); i++) {
    for (const ev of step(world, NO_MOVE, far(500))) if (ev.type === 'bossBurrow') burrows.push(ev);
  }
  assert.deepEqual(burrows, []);
});

test('Burrow waits for the 6 s clock, then replaces the attack at the end of a pause; the cycle goes on with the same attack', () => {
  const world = bossWorld(51);
  const seen = [];
  const burrowTimes = [];
  for (let i = 0; i < Math.round(20 / DT); i++) {
    for (const ev of step(world, NO_MOVE, far(1000))) {
      if (ev.type === 'bossAttack') seen.push(ev.attack);
      if (ev.type === 'bossBurrow') {
        seen.push('burrow');
        burrowTimes.push(world.time - world.bossBornAt);
      }
    }
  }
  // The burrow takes the place of the next attack and the index does not move: sweep and brood come back in order.
  // The second burrow comes 6 s after the first one started (8.85 s + 6 s).
  assert.deepEqual(seen.slice(0, 7), ['sweep', 'brood', 'slam', 'burrow', 'sweep', 'brood', 'burrow']);
  assert.ok(burrowTimes[0] >= 6, `first burrow ${burrowTimes[0]} s after she was born`);
  assert.ok(burrowTimes[1] - burrowTimes[0] >= 6, `burrows ${burrowTimes[1] - burrowTimes[0]} s apart`);
});

test('The disc comes up where the hero stands when she finished sinking, does not move him, and falls behind when he runs', () => {
  const world = bossWorld(52);
  stepUntilStage(world, 'burrowWarn', far(1000));
  const disc = world.effects.find((fx) => fx.type === 'slamWarn');
  assert.ok(disc, 'the disc is up');
  assert.equal(disc.r, B.r);
  assert.equal(disc.x, world.player.x);
  assert.equal(disc.y, world.player.y);

  const from = world.player.x;
  for (let i = 0; i < Math.round(1.3 / DT); i++) step(world, { x: 1, y: 0 });
  assert.ok(world.effects.includes(disc), 'the disc is still up');
  assert.ok(Math.abs(world.player.x - from - world.heroStats.speed * 1.3) < 5, 'he runs at his own speed');
  assert.ok(dist(disc, world.player) > 100, 'the hero ran away from the disc');
});

test('A hero standing on the centre takes the burrow damage once, when the warning ends; she emerges there', () => {
  const world = bossWorld(53);
  world.invincible = false;
  stepUntilStage(world, 'burrowWarn', far(1000));
  const disc = world.effects.find((fx) => fx.type === 'slamWarn');
  world.player.x = disc.x;
  world.player.y = disc.y;

  // Runs only through the warning and the step she comes up on (later contact hits are the normal rules).
  const hurt = [];
  let emerged = null;
  for (let i = 0; i < Math.round(2 / DT) && emerged === null; i++) {
    const before = world.boss.ai.stage;
    const events = step(world);
    const amounts = events.filter((ev) => ev.type === 'playerHurt').map((ev) => ev.amount);
    if (amounts.length) hurt.push({ before, after: world.boss.ai.stage, amounts });
    if (before === 'burrowWarn' && world.boss.ai.stage !== 'burrowWarn') {
      emerged = { x: world.boss.x, y: world.boss.y, buried: world.boss.buried };
    }
  }
  assert.deepEqual(hurt, [{ before: 'burrowWarn', after: 'slamRing', amounts: [Math.max(1, B.damage - armorOf(world))] }]);
  assert.deepEqual(emerged, { x: disc.x, y: disc.y, buried: false });
});

test('Phase 3: a hero running at 150 from the first frame of the warning is never hit, emergence included', () => {
  const world = bossWorld(54);
  world.boss.hp = BOSS.hp * 0.3; // phase 3: the disc follows for a shorter time
  stepUntilStage(world, 'burrowWarn', far(1000));
  const hurt = [];
  for (let i = 0; i < Math.round(1.6 / DT); i++) {
    for (const ev of step(world, { x: 1, y: 0 })) if (ev.type === 'playerHurt') hurt.push(ev.amount);
  }
  assert.deepEqual(hurt, []);
});

test('A buried Matriarch is out of the collision grid and gives no contact damage while sinking', () => {
  const world = bossWorld(55);
  world.invincible = false;
  stepUntilStage(world, 'burrowSink', far(1000));
  const b = world.boss;
  assert.equal(b.buried, true);
  const hurt = [];
  const onTop = (w) => {
    w.player.x = w.boss.x;
    w.player.y = w.boss.y;
  };
  for (let i = 0; i < 20; i++) {
    for (const ev of step(world, NO_MOVE, onTop)) if (ev.type === 'playerHurt') hurt.push(ev.amount);
    assert.equal(world.boss.ai.stage, 'burrowSink');
    assert.ok(!world.grid.query(b.x, b.y, 300).includes(b), 'not in the grid while sinking');
  }
  assert.deepEqual(hurt, []);
});

test('A buried Matriarch takes no weapon damage, not even on the step she buries herself', () => {
  const world = bossWorld(57);
  world.inventory.weapons = { clawSwipe: 5 };
  // Hero far away until the pause is about to end with a burrow due: the next step is the bury step.
  const isDue = () => world.boss.ai.stage === 'pause' && world.boss.ai.burrowDue && world.boss.ai.t <= DT;
  for (let i = 0; i < Math.round(30 / DT) && !isDue(); i++) step(world, NO_MOVE, far(1000));
  assert.ok(isDue(), 'a burrow is due at the end of a pause');

  // Hero 40 from her, inside the claw's reach, with the claw's timer already up: it fires on the bury step.
  const b = world.boss;
  world.player.x = b.x + 40;
  world.player.y = b.y;
  world.weaponTimers.clawSwipe = 10;
  let buriedSteps = 0;
  for (let i = 0; i < Math.round(2 / DT); i++) {
    const hpBefore = b.hp;
    step(world);
    if (b.buried) {
      buriedSteps++;
      assert.equal(b.hp, hpBefore, `hp fell on buried step ${i} (stage ${b.ai.stage})`);
    }
  }
  assert.ok(buriedSteps > 0, 'she buried herself');
});

test('Speed is 90 and she walks 90 units a second in a pause', () => {
  assert.equal(BOSS.speed, 90);
  const world = bossWorld(56);
  let walked = 0;
  for (let i = 0; i < 60; i++) {
    const x = world.boss.x;
    const y = world.boss.y;
    step(world, NO_MOVE, far(1000));
    walked += Math.hypot(world.boss.x - x, world.boss.y - y);
  }
  assert.ok(Math.abs(walked - 90) < 1e-6, `walked ${walked} in 1 s`);
});

test('the disc event comes when the disc appears, one sink after the burrow starts', () => {
  const world = bossWorld(58);
  const times = {};
  for (let i = 0; i < Math.round(30 / DT) && !times.disc; i++) {
    for (const ev of step(world, NO_MOVE, far(1000))) {
      if (ev.type === 'bossBurrow' || ev.type === 'bossDisc') times[ev.type] = world.time;
    }
  }
  assert.ok(times.bossBurrow !== undefined && times.bossDisc !== undefined, 'both events came');
  assert.ok(Math.abs(times.bossDisc - times.bossBurrow - B.sink) < 2 * DT, `disc ${times.bossDisc - times.bossBurrow} s after the burrow`);
});
