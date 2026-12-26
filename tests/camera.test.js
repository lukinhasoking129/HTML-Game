import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeZoom, createCamera, followCamera, gemGrowth, visibleRect } from '../src/core/camera.js';

test('computeZoom: 1 at Full HD, clamped to 0.6..1.5', () => {
  assert.equal(computeZoom(1920, 1080), 1);
  assert.equal(computeZoom(375, 812), 0.6); // a phone is below the floor
  assert.equal(computeZoom(812, 375), 0.6); // the same phone in landscape
  assert.equal(computeZoom(3840, 2160), 1.5);
});

test('gemGrowth: gems are drawn larger, most of all on a phone', () => {
  assert.equal(gemGrowth(1), 1.25);
  assert.equal(gemGrowth(1.5), 1.25);
  assert.ok(gemGrowth(0.6) > 1.7 && gemGrowth(0.6) < 1.8);
});

test('computeZoom at a 16:9 size between the clamps matches the old height / 1080', () => {
  // 1600x900 is not clamped: the old formula gave 900 / 1080 here, and the new one must too.
  assert.ok(Math.abs(computeZoom(1600, 900) - 900 / 1080) < 1e-9);
});

test('visibleRect is centred on the camera and halves with zoom 2', () => {
  assert.deepEqual(visibleRect({ x: 0, y: 0 }, 1920, 1080, 1), { x0: -960, y0: -540, x1: 960, y1: 540 });
  assert.deepEqual(visibleRect({ x: 0, y: 0 }, 1920, 1080, 2), { x0: -480, y0: -270, x1: 480, y1: 270 });
});

test('followCamera moves toward the target by 1 - exp(-k*dt)', () => {
  const cam = createCamera();
  followCamera(cam, 100, 0, 0.1, 10);
  assert.ok(Math.abs(cam.x - 100 * (1 - Math.exp(-1))) < 1e-9);
  assert.equal(cam.y, 0);
});
