import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noise1, noiseTile } from '../src/core/noise.js';

test('noise1 is the same every time, stays in -1..1 and has no jumps', () => {
  let before = noise1(0, 3);
  for (let t = 0; t < 50; t += 0.01) {
    const v = noise1(t, 3);
    assert.equal(v, noise1(t, 3));
    assert.ok(v >= -1 && v <= 1);
    assert.ok(Math.abs(v - before) < 0.05, `jump at ${t}`);
    before = v;
  }
  assert.notEqual(noise1(0.5, 1), noise1(0.5, 2));
});

test('noiseTile: values 0..1, varied, and its edges meet', () => {
  const n = 64;
  const tile = noiseTile(n, 4, 3, 7);
  assert.equal(tile.length, n * n);
  const min = Math.min(...tile);
  const max = Math.max(...tile);
  assert.ok(min >= 0 && max <= 1 && max - min > 0.3, `${min} to ${max}`);
  let inside = 0;
  let across = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 1; j < n; j++) inside = Math.max(inside, Math.abs(tile[i * n + j] - tile[i * n + j - 1]));
    across = Math.max(across, Math.abs(tile[i * n] - tile[i * n + n - 1]));
  }
  assert.ok(across <= inside * 1.5, `seam ${across}, inside ${inside}`);
});
