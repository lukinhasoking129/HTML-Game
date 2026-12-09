import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance } from '../src/core/loop.js';

test('one 60 Hz frame gives one step', () => {
  assert.equal(advance(0, 1 / 60).steps, 1);
});

test('a huge frame (hidden tab) is capped at 5 steps and drops the accumulator', () => {
  assert.deepEqual(advance(0, 10), { steps: 5, acc: 0 });
});

test('leftover time stays in the accumulator', () => {
  const r = advance(0.01, 0.01);
  assert.equal(r.steps, 1);
  assert.ok(Math.abs(r.acc - 0.00333) < 0.0001);
});
