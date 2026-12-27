import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { applyDamage } from '../src/game/combat.js';
import { damagePlayer } from '../src/game/player.js';
import { visibleRect } from '../src/core/camera.js';
import { BOSS } from '../src/data/boss.js';
import { ENEMIES, ELITE } from '../src/data/enemies.js';
import { SPAWNABLE, SPAWN_MARGIN, SPECIAL_WAVES } from '../src/data/waves.js';
import { jumpToBoss } from '../src/ui/debug.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };

function run(world, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepWorld(world, DT, NO_MOVE);
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('The Matriarch comes once at 8:00, above the hero and out of view, with exact hp; bossIntro fires', () => {
  const world = createWorld({ seed: 3 });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.invincible = true;
  world.time = BOSS.at - 0.5;
  let intros = 0;
  let bossAtIntro = null; // where she stood when the intro fired
  for (let i = 0; i < 120; i++) {
    stepWorld(world, DT, NO_MOVE);
    for (const ev of world.events) {
      if (ev.type === 'bossIntro') {
        intros++;
        bossAtIntro ??= { x: world.boss.x, y: world.boss.y };
      }
    }
    world.events.length = 0;
  }
  assert.equal(intros, 1);
  assert.ok(world.boss, 'boss exists');
  assert.equal(world.boss.type, 'matriarch');
  assert.equal(world.boss.boss, true);
  assert.equal(world.boss.hp, BOSS.hp);
  assert.equal(world.boss.maxHp, BOSS.hp);
  assert.equal(world.bossSpawned, true);

  // It was placed above the view: the top edge of the view plus the spawn margin.
  const rect = visibleRect({ x: world.player.x, y: world.player.y }, world.view.w, world.view.h, world.view.zoom);
  assert.ok(bossAtIntro.y < rect.y0, `boss y ${bossAtIntro.y} is above the view top ${rect.y0}`);
  assert.ok(bossAtIntro.y <= rect.y0 - SPAWN_MARGIN + 1, 'boss sits at least the spawn margin above the view');
  // The intro is read after her first step, which already walks her BOSS.speed * DT toward the hero.
  assert.ok(bossAtIntro.y + BOSS.height / 2 <= rect.y0 - SPAWN_MARGIN + BOSS.speed * DT + 1, 'the whole sprite is above the view, not just its top');

  // No second Matriarch later on.
  run(world, 10);
  assert.equal(world.enemies.items.filter((e) => e.type === 'matriarch').length, 1);
});

test('After 8:00 the normal spawner and the elites stop; the boss is the only new enemy', () => {
  const world = createWorld({ seed: 4 });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.invincible = true;
  world.time = 470;
  world.inventory.weapons = {}; // no kills, so no level-up card pausing the clock
  let prev = new Set(world.enemies.items);
  const before = { elite: 0 };
  const after = { elite: 0 };
  const types = {};
  const crawlerBatches = []; // crawlers born in one step: her brood calls 12 at once
  for (let i = 0; i < 30 / DT; i++) {
    const bucket = world.time < BOSS.at ? before : after;
    if (world.time >= BOSS.at) world.nextEliteAt = 0; // an elite would be due now
    stepWorld(world, DT, NO_MOVE);
    let newCrawlers = 0;
    for (const e of world.enemies.items) {
      if (prev.has(e)) continue;
      bucket[e.type] = (bucket[e.type] ?? 0) + 1;
      if (e.elite) bucket.elite++;
      types[e.type] = true;
      if (e.type === 'crawler') newCrawlers++;
    }
    if (newCrawlers > 0 && bucket === after) crawlerBatches.push(newCrawlers);
    world.events.length = 0;
    prev = new Set(world.enemies.items);
  }
  // Before 8:00 the normal spawns and an elite happen...
  assert.ok(before.elite >= 1, 'an elite spawns before 8:00');
  assert.ok(SPAWNABLE.some((t) => (before[t] ?? 0) > 0), 'normal spawns happen before 8:00');
  // ...after 8:00 only the Matriarch appears.
  assert.equal(after.elite, 0);
  for (const t of SPAWNABLE) if (t !== 'crawler') assert.equal(after[t] ?? 0, 0, `no ${t} after 8:00`);
  // The only crawlers after 8:00 are the ones her brood calls: two or more batches, each exactly 12.
  assert.ok(crawlerBatches.length >= 2, `brood batches seen: ${crawlerBatches.length}`);
  assert.ok(crawlerBatches.every((n) => n === 12), `crawler batches ${crawlerBatches}`);
  assert.equal((before.matriarch ?? 0) + (after.matriarch ?? 0), 1, 'the Matriarch spawns exactly once');
});

test('The Matriarch walks toward the hero and is never moved back, even when far away', () => {
  const world = createWorld({ seed: 5 });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.invincible = true;
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  const boss = world.boss;
  assert.ok(boss);

  const d0 = dist(boss, world.player);
  run(world, 1);
  const d1 = dist(boss, world.player);
  assert.ok(Math.abs((d0 - d1) - BOSS.speed) < 1, `closed ${d0 - d1}, expected about ${BOSS.speed}`);

  // The hero runs far off: the boss must keep its place and only walk on, not jump near the hero.
  world.player.x += 5000;
  const x0 = boss.x;
  const y0 = boss.y;
  run(world, 1);
  assert.ok(Math.hypot(boss.x - x0, boss.y - y0) < BOSS.speed + 1, 'moved by its speed only');
  assert.ok(dist(boss, world.player) > 4900, 'still far away');
});

test('Killing the Matriarch: no drops, the rest dies with no gems, bossDeath, playing 1.5 s, then won', () => {
  const world = createWorld({ seed: 6 });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.waveIndex = SPECIAL_WAVES.length; // jumping the clock would otherwise fire every scripted wave at once
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  const boss = world.boss;
  assert.ok(boss);
  const p = world.player;
  spawnEnemy(world, 'crawler', p.x + 200, p.y);
  spawnEnemy(world, 'brute', p.x - 200, p.y);
  spawnEnemy(world, 'flyer', p.x, p.y + 200, { elite: true });
  assert.equal(world.enemies.count, 4);
  const gems0 = world.gems.count;
  const items0 = world.items.count;
  const kills0 = world.stats.kills;
  world.events.length = 0;

  applyDamage(world, boss, BOSS.hp, 'test');

  assert.equal(world.boss, null);
  assert.equal(world.enemies.count, 0, 'every other enemy died with it');
  assert.equal(world.gems.count, gems0, 'no gems dropped');
  assert.equal(world.items.count, items0, 'no chest or item dropped');
  assert.equal(world.stats.kills, kills0, 'the rest do not count as kills');
  const death = world.events.find((ev) => ev.type === 'bossDeath');
  assert.ok(death, 'bossDeath event');
  assert.equal(death.x, boss.x);
  assert.equal(death.y, boss.y);
  assert.equal(world.victoryT, BOSS.victoryDelay);
  assert.equal(world.state, 'playing');

  // The hero takes no damage during the victory delay.
  const hp0 = p.hp;
  assert.equal(damagePlayer(world, 50), 0);
  assert.equal(p.hp, hp0);

  run(world, 1.4);
  assert.equal(world.state, 'playing', 'still playing at 1.4 s');
  assert.ok(world.victoryT > 0);
  run(world, 0.2);
  assert.equal(world.state, 'won');
});

test('matriarch is not in SPAWNABLE and its entry uses the boss stats', () => {
  assert.equal(SPAWNABLE.includes('matriarch'), false);
  assert.equal(ENEMIES.matriarch.move, 'boss');
  assert.equal(ENEMIES.matriarch.damage, BOSS.damage);
  assert.equal(ENEMIES.matriarch.xp, 0);
});

// ---- attacks ----
const A = BOSS.attacks;
const armorOf = (world) => world.heroStats.armor;
const isAttack = (name) => (ev) => ev.type === 'bossAttack' && ev.attack === name;

// A fight with only her: no spawner, no weapons (so no kills or level-ups). She is placed on the first step.
function bossWorld(seed) {
  const world = createWorld({ seed });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.spawning = false;
  world.inventory.weapons = {};
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  assert.ok(world.boss, 'she is placed on the first step');
  return world;
}

// Steps until an event matching pred fires and returns it. Other events of that step are dropped.
function runUntil(world, pred, maxSeconds = 30) {
  for (let i = 0; i < maxSeconds / DT; i++) {
    stepWorld(world, DT, NO_MOVE);
    const ev = world.events.find(pred);
    world.events.length = 0;
    if (ev) return ev;
  }
  assert.fail(`no matching event within ${maxSeconds} s`);
}

// Steps for `seconds` and returns the attack names that started, in order.
function attacksFor(world, seconds) {
  const names = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    stepWorld(world, DT, NO_MOVE);
    for (const ev of world.events) if (ev.type === 'bossAttack') names.push(ev.attack);
    world.events.length = 0;
  }
  return names;
}

// Steps for `seconds` and returns the damage of every playerHurt event in that time.
function hurtFor(world, seconds) {
  const amounts = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    stepWorld(world, DT, NO_MOVE);
    for (const ev of world.events) if (ev.type === 'playerHurt') amounts.push(ev.amount);
    world.events.length = 0;
  }
  return amounts;
}

// Puts the hero `dist` from (cx, cy), on the far side from her, so that she does not touch the hero.
function heroAwayFrom(world, cx, cy, dist) {
  const b = world.boss;
  const d = Math.hypot(cx - b.x, cy - b.y);
  world.player.x = cx + (dist * (cx - b.x)) / d;
  world.player.y = cy + (dist * (cy - b.y)) / d;
}

test('Phase 1 cycle is sweep, brood, slam and it restarts after slam', () => {
  const world = bossWorld(21);
  world.invincible = true;
  assert.deepEqual(attacksFor(world, 25).slice(0, 6), ['sweep', 'brood', 'slam', 'sweep', 'brood', 'slam']);
});

test('Phases start at 66 % and 33 % of her hp, and bossPhase fires once per change', () => {
  const world = bossWorld(22);
  world.invincible = true;
  const phases = [];
  const collect = (seconds) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      stepWorld(world, DT, NO_MOVE);
      for (const ev of world.events) if (ev.type === 'bossPhase') phases.push(ev.phase);
      world.events.length = 0;
    }
  };
  world.boss.hp = BOSS.hp * 0.67;
  collect(3);
  assert.deepEqual(phases, [], 'still phase 1 above 66 %');
  world.boss.hp = BOSS.hp * 0.65;
  collect(3);
  assert.deepEqual(phases, [2]);
  world.boss.hp = BOSS.hp * 0.4;
  collect(3);
  assert.deepEqual(phases, [2], 'still phase 2 above 33 %');
  world.boss.hp = BOSS.hp * 0.32;
  collect(3);
  assert.deepEqual(phases, [2, 3]);
  collect(20);
  assert.deepEqual(phases, [2, 3], 'no repeats');
});

test('Phase 2 and phase 3 use their own cycles', () => {
  const two = bossWorld(23);
  two.invincible = true;
  two.boss.hp = BOSS.hp * 0.65;
  assert.deepEqual(attacksFor(two, 30).slice(0, 6), ['sweep', 'brood', 'slam', 'slam', 'sweep', 'brood']);

  const three = bossWorld(24);
  three.invincible = true;
  three.boss.hp = BOSS.hp * 0.3;
  // In phase 3 each sweep comes back once (BOSS.tricks), so it is announced twice.
  assert.deepEqual(attacksFor(three, 30).slice(0, 7), ['sweep', 'sweep', 'brood', 'slam', 'slam', 'sweep', 'sweep']);
});

test('Phase 2 divides the times by 1.25, all but the lock: warning 1.18 s, and sweep to brood takes 3.1 s instead of 3.7 s', () => {
  const world = bossWorld(25);
  world.invincible = true;
  world.boss.hp = BOSS.hp * 0.65;
  runUntil(world, isAttack('sweep'));
  const warn = world.effects.find((fx) => fx.type === 'sweepWarn');
  assert.ok(Math.abs(warn.life - 1.18) < 1e-9, `warning lasts ${warn.life}`);
  const tSweep = world.time;
  runUntil(world, isAttack('brood'));
  // warning 0.6 / 1.25 + 0.7, then sweep 0.96 and pause 0.96
  assert.ok(Math.abs(world.time - tSweep - 3.1) < 3 * DT, `gap ${world.time - tSweep}`);
});

test('Sweep hits a hero standing in the beam once, for its damage less armour', () => {
  const world = bossWorld(26);
  runUntil(world, isAttack('sweep'));
  const warn = world.effects.find((fx) => fx.type === 'sweepWarn');
  // The warning starts on the hero; he stands on that line, 250 out, so it has nothing to follow.
  world.player.x = warn.x + 250 * Math.cos(warn.angle);
  world.player.y = warn.y + 250 * Math.sin(warn.angle);
  assert.deepEqual(hurtFor(world, 2.6), [Math.max(1, A.sweep.damage - armorOf(world))]);
});

test('Sweep does not reach a hero more than 700 away', () => {
  const world = bossWorld(31);
  runUntil(world, isAttack('sweep'));
  const warn = world.effects.find((fx) => fx.type === 'sweepWarn');
  world.player.x = warn.x + 800 * Math.cos(warn.angle);
  world.player.y = warn.y + 800 * Math.sin(warn.angle);
  assert.deepEqual(hurtFor(world, 2.6), []);
});

// Phase 1 at the first slam (sweep and brood come before it). Her brood is cleared and she stands 300 behind the hero,
// out of reach, so only the slam can touch the hero in the test.
function slamWorld(seed, hpShare) {
  const world = bossWorld(seed);
  world.invincible = true;
  world.boss.hp = BOSS.hp * hpShare;
  runUntil(world, isAttack('slam'));
  for (const e of world.enemies.items.slice()) world.enemies.release(e);
  world.boss.x = world.player.x - 300;
  world.boss.y = world.player.y;
  world.invincible = false;
  return world;
}

test('Slam: a hero who stands on the centre takes its damage once, when the warning ends', () => {
  const world = slamWorld(27, 1);
  assert.deepEqual(hurtFor(world, 1.5), [Math.max(1, A.slam.damage - armorOf(world))]);
});

test('Slam: a hero who runs straight away at 150 from the first frame of the warning is never hit, in phases 1, 2 and 3', () => {
  for (const [seed, share] of [[41, 1], [42, 0.65], [43, 0.3]]) {
    const world = slamWorld(seed, share);
    assert.ok(world.effects.some((fx) => fx.type === 'slamWarn'), `phase at hp share ${share}: warning on`);
    const hurt = [];
    for (let i = 0; i < Math.round(2 / DT); i++) {
      stepWorld(world, DT, { x: 1, y: 0 });
      for (const ev of world.events) if (ev.type === 'playerHurt') hurt.push(ev.amount);
      world.events.length = 0;
    }
    assert.deepEqual(hurt, [], `hp share ${share}`);
  }
});

test('Slam: the ring after the warning does no damage, even for a hero who walks into its centre', () => {
  const world = slamWorld(44, 1);
  const warn = world.effects.find((fx) => fx.type === 'slamWarn');
  world.player.x = warn.x + 400; // outside the disc when the warning ends, though it goes after him
  world.player.y = warn.y;
  const hurt = [];
  const collect = () => {
    for (const ev of world.events) if (ev.type === 'playerHurt') hurt.push(ev.amount);
    world.events.length = 0;
  };
  for (let i = 0; i < Math.round(warn.life / DT) + 2; i++) { stepWorld(world, DT, NO_MOVE); collect(); }
  assert.ok(world.effects.some((fx) => fx.type === 'slamRing'), 'the ring is growing now');
  world.player.x = warn.x;
  world.player.y = warn.y;
  for (let i = 0; i < Math.round(0.3 / DT); i++) { stepWorld(world, DT, NO_MOVE); collect(); }
  assert.deepEqual(hurt, []);
});

test('Sweep warning carries the side it turns to (dir) and the real beam width', () => {
  const world = bossWorld(45);
  runUntil(world, isAttack('sweep'));
  const warn = world.effects.find((fx) => fx.type === 'sweepWarn');
  assert.ok(warn.dir === 1 || warn.dir === -1, `dir ${warn.dir}`);
  assert.equal(warn.width, A.sweep.width);
});

test('Sweep: a hero 45 degrees to the side it turns to is hit; one 45 degrees to the other side is not', () => {
  const hurtAt = (side) => {
    const world = bossWorld(46); // same seed, so the same dir both times
    runUntil(world, isAttack('sweep'));
    const warn = world.effects.find((fx) => fx.type === 'sweepWarn');
    runUntil(world, (ev) => ev.type === 'bossLock'); // before that the line goes after him
    const a = warn.angle + side * warn.dir * (Math.PI / 4);
    world.player.x = warn.x + 250 * Math.cos(a);
    world.player.y = warn.y + 250 * Math.sin(a);
    return hurtFor(world, 2.6);
  };
  assert.deepEqual(hurtAt(1), [Math.max(1, A.sweep.damage - armorOf(bossWorld(46)))]);
  assert.deepEqual(hurtAt(-1), []);
});

test('Brood crawlers are born with a contact cooldown: none hits the hero on the step it spawns', () => {
  const world = bossWorld(40);
  world.invincible = true;
  runUntil(world, isAttack('brood'));
  world.invincible = false;
  world.player.x = world.boss.x + BOSS.radius + A.brood.gap; // right on the first crawler's spot
  world.player.y = world.boss.y;
  const before = new Set(world.enemies.items);
  let onSpawn = null;
  for (let i = 0; i < 120 && onSpawn === null; i++) {
    stepWorld(world, DT, NO_MOVE);
    if (world.enemies.items.some((e) => e.type === 'crawler' && !before.has(e))) {
      onSpawn = world.events.filter((ev) => ev.type === 'playerHurt');
    }
    world.events.length = 0;
  }
  assert.deepEqual(onSpawn, []);
});

test('Brood calls 12 crawlers, evenly spaced, 115 from her centre, after the prep', () => {
  const world = bossWorld(29);
  world.invincible = true;
  runUntil(world, isAttack('brood'));
  const before = new Set(world.enemies.items);
  let fresh = [];
  let steps = 0;
  while (fresh.length === 0 && steps < 120) {
    stepWorld(world, DT, NO_MOVE);
    world.events.length = 0;
    steps++;
    fresh = world.enemies.items.filter((e) => e.type === 'crawler' && !before.has(e));
  }
  assert.equal(fresh.length, 12);
  assert.ok(Math.abs(steps * DT - A.brood.prep) < 2 * DT, `spawned after ${steps * DT} s`);
  const b = world.boss;
  for (const c of fresh) assert.ok(Math.abs(dist(c, b) - (BOSS.radius + 50)) < 1e-6, `at ${dist(c, b)}`);
  const angles = fresh.map((c) => Math.atan2(c.y - b.y, c.x - b.x)).sort((x, y) => x - y);
  const gaps = angles.slice(1).map((a, i) => a - angles[i]);
  gaps.push(angles[0] + 2 * Math.PI - angles[11]);
  for (const g of gaps) assert.ok(Math.abs(g - (2 * Math.PI) / 12) < 1e-6, `gap ${g}`);
});

test('She stands still from the warning to the end of an attack, and walks in the pause', () => {
  const world = bossWorld(30);
  world.invincible = true;
  const ev = runUntil(world, isAttack('sweep'));
  for (let i = 0; i < Math.round(2.0 / DT); i++) {
    stepWorld(world, DT, NO_MOVE);
    assert.equal(world.boss.x, ev.x, 'x does not change during the sweep');
    assert.equal(world.boss.y, ev.y, 'y does not change during the sweep');
  }
  let walked = 0;
  for (let i = 0; i < Math.round(1.0 / DT); i++) {
    const x = world.boss.x;
    const y = world.boss.y;
    stepWorld(world, DT, NO_MOVE);
    walked += Math.hypot(world.boss.x - x, world.boss.y - y);
  }
  assert.ok(walked > 20, `walked ${walked} in the pause`);
});

test('Killing the Matriarch clears her attack effects and records bossDiedAt', () => {
  const world = bossWorld(47);
  world.invincible = true;
  runUntil(world, isAttack('sweep'));
  assert.ok(world.effects.some((fx) => fx.type === 'sweepWarn'), 'a sweep is running');
  applyDamage(world, world.boss, BOSS.hp, 'test');
  const left = world.effects.filter((fx) => ['sweepWarn', 'sweep', 'slamWarn', 'slamRing'].includes(fx.type));
  assert.deepEqual(left, []);
  assert.equal(world.bossDiedAt, world.time);
});

test('Hero and Matriarch die in the same step: the hero wins, she is left with 1 hp and no bossDeath', () => {
  const world = bossWorld(48);
  world.state = 'dead';
  applyDamage(world, world.boss, BOSS.hp, 'test');
  assert.equal(world.boss.hp, 1);
  assert.ok(world.boss, 'she is still alive');
  assert.equal(world.victoryT, 0);
  assert.equal(world.events.some((ev) => ev.type === 'bossDeath'), false);
});

test('The debug Boss button starts the clock like the Boss Rush start: earlier waves and the elite are skipped', () => {
  const world = createWorld({ seed: 49 });
  world.time = 60;
  jumpToBoss(world);
  assert.equal(world.time, BOSS.at - 1);
  assert.equal(world.waveIndex, SPECIAL_WAVES.length, 'no scripted wave left before 8:00');
  assert.equal(world.nextEliteAt, (Math.floor((BOSS.at - 1) / ELITE.every) + 1) * ELITE.every);
});
