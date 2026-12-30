import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { setupBossRush } from '../src/game/bossrush.js';
import { setupEndless, bossDamageScale, bossTrick } from '../src/game/endless.js';
import { spawnBoss } from '../src/game/boss.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { rollDrops } from '../src/game/items.js';
import { ENEMIES, ELITE, hitScale } from '../src/data/enemies.js';
import { HARD } from '../src/data/waves.js';
import { ITEMS } from '../src/data/items.js';
import { BOSS } from '../src/data/boss.js';

const STILL = { x: 0, y: 0 };

function worldOf(mode, opts = {}) {
  const w = createWorld({ seed: 5, hard: mode === 'hard', ...opts });
  if (mode === 'bossrush') setupBossRush(w);
  if (mode === 'endless') setupEndless(w);
  return w;
}

test('foes hit harder as the run goes on, up to 8:00, and harder still on Hard', () => {
  assert.equal(hitScale(0), 1, 'the first minute is as gentle as ever');
  for (let m = 1; m <= 8; m++) assert.ok(hitScale(m) >= hitScale(m - 1), `minute ${m}`);
  assert.ok(hitScale(8) > 1.5);
  assert.equal(hitScale(12), hitScale(8), 'Endless grows by its own rate after 8:00');
  for (let m = 0; m <= 8; m++) assert.ok(hitScale(m, true) > hitScale(m), `Hard at minute ${m}`);
});

test('a foe carries the damage of the minute it was born in; the Matriarch keeps hers', () => {
  const w = worldOf('normal');
  w.time = 6 * 60;
  assert.equal(spawnEnemy(w, 'brute', 500, 0).damage, ENEMIES.brute.damage * hitScale(6));
  assert.equal(spawnEnemy(w, 'spitter', 500, 0, { elite: true }).damage, ENEMIES.spitter.damage * ELITE.damage * hitScale(6));
  assert.equal(spawnEnemy(w, 'matriarch', 500, 0).damage, BOSS.damage);
});

test('the Matriarch hits harder on Hard and in Boss Rush than in a normal run', () => {
  assert.equal(bossDamageScale(worldOf('normal')), 1);
  assert.equal(bossDamageScale(worldOf('endless')), 1, 'round 1');
  assert.equal(bossDamageScale(worldOf('hard')), BOSS.hit.hard);
  assert.equal(bossDamageScale(worldOf('bossrush')), BOSS.hit.bossrush);
  assert.ok(BOSS.hit.hard > 1 && BOSS.hit.bossrush > 1);
});

test('outside Endless her trick goes with her phase', () => {
  for (const mode of ['normal', 'hard', 'bossrush']) {
    const w = worldOf(mode);
    assert.deepEqual([1, 2, 3].map((phase) => bossTrick(w, phase)), BOSS.tricks[mode], mode);
  }
  assert.equal(bossTrick(worldOf('normal'), 1), null, 'a normal fight opens without tricks');
  assert.equal(bossTrick(worldOf('endless'), 3), null, 'Endless keeps one trick for the whole round');
});

test('she takes the trick of her new phase with her next attack, never in the middle of one', () => {
  const w = worldOf('hard');
  w.bossCutsceneShown = true;
  w.invincible = true;
  w.spawning = false;
  w.inventory.weapons = {};
  spawnBoss(w);
  const { ai } = w.boss;
  const seen = [ai.trick];
  let last = ai.stage;
  let before = ai.trick;
  for (let i = 0; i < 60 * 90; i++) {
    if (i === 60 * 20) w.boss.hp = w.boss.maxHp * 0.5;
    if (i === 60 * 50) w.boss.hp = w.boss.maxHp * 0.2;
    stepWorld(w, 1 / 60, STILL);
    w.events.length = 0;
    if (ai.trick !== before) {
      assert.equal(last, 'pause', 'the change comes at the end of a pause');
      seen.push(ai.trick);
      before = ai.trick;
    }
    last = ai.stage;
  }
  assert.deepEqual(seen, BOSS.tricks.hard.filter((t, i, all) => i === 0 || t !== all[i - 1]));
});

test('Hard: the bigger horde does not drop more hearts than a normal one', () => {
  const chances = (hard) => {
    const w = createWorld({ seed: 1, hard });
    const seen = [];
    w.rng = { chance: (c) => { seen.push(c); return false; } };
    rollDrops(w, 0, 0);
    return seen[0];
  };
  assert.equal(chances(false), ITEMS.heal.chance);
  assert.equal(chances(true), ITEMS.heal.chance * HARD.heal);
  assert.ok(HARD.heal * HARD.spawn <= 1.25);
});

test('foes hit harder minute by minute, and the Matriarch takes some bringing down', () => {
  assert.deepEqual([0, 2, 4, 6, 8].map((m) => hitScale(m)), [1, 1.5, 2.1, 2.5, 2.8]);
  assert.deepEqual([0, 2, 4, 6, 8].map((m) => hitScale(m, true)), [1.2, 1.8, 2.5, 3, 3.4]);
  assert.equal(BOSS.hp, 4080);
});
