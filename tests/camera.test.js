import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeZoom, createCamera, followCamera, visibleRect } from '../src/core/camera.js';

test('computeZoom clamps to 0.75..1.5 based on the smaller side', () => {
  assert.equal(computeZoom(1920, 1080), 1);
  assert.equal(computeZoom(375, 812), 0.75);
  assert.equal(computeZoom(3840, 2160), 1.5);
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
