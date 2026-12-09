import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';

const seq = (seed) => {
  const r = createRng(seed);
  return Array.from({ length: 5 }, () => r.next());
};

test('same seed gives the same sequence, different seeds differ', () => {
  assert.deepEqual(seq(42), seq(42));
  assert.notDeepEqual(seq(1), seq(2));
});

test('int(1,3) only yields 1, 2 or 3, and all three appear', () => {
  const r = createRng(7);
  const seen = new Set();
  for (let i = 0; i < 1000; i++) seen.add(r.int(1, 3));
  assert.deepEqual([...seen].sort(), [1, 2, 3]);
});

test('weighted ignores zero-weight entries', () => {
  const r = createRng(9);
  for (let i = 0; i < 100; i++) {
    assert.equal(r.weighted([['a', 0], ['b', 1]]), 'b');
  }
});
