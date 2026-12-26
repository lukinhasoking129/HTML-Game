import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRetry } from '../src/core/retry.js';

test('retry waits 5 s, 10 s, 20 s and never more than 5 minutes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = createRetry();
  for (const ms of [5000, 10000, 20000, 40000, 80000, 160000, 300000, 300000]) {
    let ran = 0;
    retry.later(() => { ran += 1; });
    t.mock.timers.tick(ms - 1);
    assert.equal(ran, 0, `early at ${ms}`);
    t.mock.timers.tick(1);
    assert.equal(ran, 1, `late at ${ms}`);
  }
});

test('retry keeps one try waiting at a time', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = createRetry();
  const ran = [];
  retry.later(() => ran.push('first'));
  retry.later(() => ran.push('second'));
  t.mock.timers.tick(60000);
  assert.deepEqual(ran, ['first']);
});

test('retry reset drops the waiting try and starts again from 5 s', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = createRetry();
  let ran = 0;
  retry.later(() => { ran += 1; });
  t.mock.timers.tick(5000);
  retry.later(() => { ran += 1; });
  retry.reset();
  t.mock.timers.tick(60000);
  assert.equal(ran, 1);
  retry.later(() => { ran += 1; });
  t.mock.timers.tick(5000);
  assert.equal(ran, 2);
});
