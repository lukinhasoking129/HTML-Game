import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/core/pool.js';

test('spawn returns null once capacity is reached', () => {
  const pool = createPool(() => ({}), 2);
  assert.notEqual(pool.spawn(), null);
  assert.notEqual(pool.spawn(), null);
  assert.equal(pool.spawn(), null);
});

test('release makes the same object spawnable again', () => {
  const pool = createPool(() => ({}), 2);
  const a = pool.spawn();
  pool.spawn();
  pool.release(a);
  assert.equal(pool.spawn(), a);
});

test('count follows spawn and release', () => {
  const pool = createPool(() => ({}), 2);
  assert.equal(pool.count, 0);
  const a = pool.spawn();
  pool.spawn();
  assert.equal(pool.count, 2);
  pool.release(a);
  assert.equal(pool.count, 1);
  assert.equal(pool.items.length, 1);
});
