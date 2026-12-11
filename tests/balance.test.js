import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSim } from '../tools/sim.js';
import { SHOP_MAX } from '../src/core/save.js';

// Median of 3 seeds: one seed alone swings too much (seed 1 reaches level 18 at 8 min, seed 2 level 25).
const median3 = (xs) => [...xs].sort((a, b) => a - b)[1];

// Circle bot (invincible) at the game's real step, dt 1/60: 8 min finishes under 30 s, levels never drop,
// median level at 8 min is 20-30 and median first level-up is by 35 s.
test('circle bot, seeds 1-3 at dt 1/60: 8 min, non-decreasing levels, level band and first level-up', () => {
  const t0 = performance.now();
  const runs = [1, 2, 3].map((seed) => runSim({ seed, bot: 'circle', dt: 1 / 60 }));
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 30000, `took ${elapsed.toFixed(0)} ms`);
  for (const r of runs) {
    assert.equal(r.levelAt.length, 8);
    for (let i = 1; i < r.levelAt.length; i++) {
      assert.ok(r.levelAt[i] >= r.levelAt[i - 1], `level dropped at minute ${i + 1}`);
    }
    assert.notEqual(r.firstLevelUp, null);
  }
  const level = median3(runs.map((r) => r.levelAt[7]));
  assert.ok(level >= 20 && level <= 30, `median level ${level} at 8 min`);
  const firstUp = median3(runs.map((r) => r.firstLevelUp));
  assert.ok(firstUp <= 35, `median first level-up at ${firstUp} s`);
});

// The shop option must reach the world: a maxed shop raises the hero's max HP over a run with no shop.
test('runSim: shop option reaches the world (maxed shop raises heroMaxHp)', () => {
  const none = runSim({ seed: 1, bot: 'still', minutes: 1, dt: 1 / 30 });
  const maxed = runSim({ seed: 1, bot: 'still', minutes: 1, dt: 1 / 30, shop: SHOP_MAX });
  assert.ok(maxed.heroMaxHp > none.heroMaxHp, `max ${maxed.heroMaxHp} vs none ${none.heroMaxHp}`);
});

test('kite bot, seed 2: two runs with the same seed give deep-equal results', () => {
  const a = runSim({ seed: 2, bot: 'kite', minutes: 2, dt: 1 / 30 });
  const b = runSim({ seed: 2, bot: 'kite', minutes: 2, dt: 1 / 30 });
  assert.deepEqual(a, b);
});
