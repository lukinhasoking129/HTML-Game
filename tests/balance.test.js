import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSim } from '../tools/sim.js';

// Sanity only: no level band yet, the tuning comes later.
test('circle bot, seed 1: 8 min finishes under 30 s with non-decreasing levels and a first level-up', () => {
  const t0 = performance.now();
  const r = runSim({ seed: 1, bot: 'circle', dt: 1 / 30 });
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 30000, `took ${elapsed.toFixed(0)} ms`);
  assert.equal(r.levelAt.length, 8);
  for (let i = 1; i < r.levelAt.length; i++) {
    assert.ok(r.levelAt[i] >= r.levelAt[i - 1], `level dropped at minute ${i + 1}`);
  }
  assert.notEqual(r.firstLevelUp, null);
});

// Band from the balance targets: the circle bot (invincible) reaches level 20-30 at 8 min.
// First level-up bound is 35 s: the measured 30.1 s at dt 1/30 rounded up to the next 5 s.
test('circle bot, seed 1: level 20-30 at 8 min and first level-up by 35 s', () => {
  const r = runSim({ seed: 1, bot: 'circle', dt: 1 / 30 });
  const level = r.levelAt[7];
  assert.ok(level >= 20 && level <= 30, `level ${level} at 8 min`);
  assert.ok(r.firstLevelUp !== null && r.firstLevelUp <= 35, `first level-up at ${r.firstLevelUp} s`);
});

test('kite bot, seed 2: two runs with the same seed give deep-equal results', () => {
  const a = runSim({ seed: 2, bot: 'kite', minutes: 2, dt: 1 / 30 });
  const b = runSim({ seed: 2, bot: 'kite', minutes: 2, dt: 1 / 30 });
  assert.deepEqual(a, b);
});
