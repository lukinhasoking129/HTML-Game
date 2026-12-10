import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { applyDamage } from '../src/game/combat.js';
import { damagePlayer } from '../src/game/player.js';
import { visibleRect } from '../src/core/camera.js';
import { BOSS } from '../src/data/boss.js';
import { ENEMIES } from '../src/data/enemies.js';
import { SPAWNABLE, SPAWN_MARGIN, SPECIAL_WAVES } from '../src/data/waves.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };

function run(world, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepWorld(world, DT, NO_MOVE);
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('The Matriarch comes once at 8:00, above the hero and out of view, with exact hp; bossIntro fires', () => {
  const world = createWorld({ seed: 3 });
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

  // No second Matriarch later on.
  run(world, 10);
  assert.equal(world.enemies.items.filter((e) => e.type === 'matriarch').length, 1);
});

test('After 8:00 the normal spawner and the elites stop; the boss is the only new enemy', () => {
  const world = createWorld({ seed: 4 });
  world.invincible = true;
  world.time = 470;
  world.inventory.weapons = {}; // no kills, so no level-up card pausing the clock
  let prev = new Set(world.enemies.items);
  const before = { elite: 0 };
  const after = { elite: 0 };
  const types = {};
  for (let i = 0; i < 30 / DT; i++) {
    const bucket = world.time < BOSS.at ? before : after;
    if (world.time >= BOSS.at) world.nextEliteAt = 0; // an elite would be due now
    stepWorld(world, DT, NO_MOVE);
    for (const e of world.enemies.items) {
      if (prev.has(e)) continue;
      bucket[e.type] = (bucket[e.type] ?? 0) + 1;
      if (e.elite) bucket.elite++;
      types[e.type] = true;
    }
    prev = new Set(world.enemies.items);
  }
  // Before 8:00 the normal spawns and an elite happen...
  assert.ok(before.elite >= 1, 'an elite spawns before 8:00');
  assert.ok(SPAWNABLE.some((t) => (before[t] ?? 0) > 0), 'normal spawns happen before 8:00');
  // ...after 8:00 only the Matriarch appears.
  assert.equal(after.elite, 0);
  for (const t of SPAWNABLE) assert.equal(after[t] ?? 0, 0, `no ${t} after 8:00`);
  assert.equal((before.matriarch ?? 0) + (after.matriarch ?? 0), 1, 'the Matriarch spawns exactly once');
});

test('The Matriarch walks toward the hero and is never moved back, even when far away', () => {
  const world = createWorld({ seed: 5 });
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
