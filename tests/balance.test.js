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

test('kite bot, seed 2: two runs with the same seed give deep-equal results', () => {
  const a = runSim({ seed: 2, bot: 'kite', minutes: 2, dt: 1 / 30 });
  const b = runSim({ seed: 2, bot: 'kite', minutes: 2, dt: 1 / 30 });
  assert.deepEqual(a, b);
});
