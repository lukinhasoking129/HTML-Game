import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heroPose } from '../src/render/pose.js';

const EPS = 1e-9;
const LEAN_MAX = (6 * Math.PI) / 180;

test('idle hero breathes around scale 1 and stays on the ground', () => {
  const p = heroPose(0.3, false);
  assert.ok(p.sy >= 0.97 - EPS && p.sy <= 1.03 + EPS, `sy=${p.sy}`);
  assert.equal(p.oy, 0);
});

test('moving hero bounces between 0 and -6 world units', () => {
  for (let i = 0; i <= 100; i++) {
    const p = heroPose(i * 0.013, true);
    assert.ok(p.oy >= -6 - EPS && p.oy <= EPS, `oy=${p.oy} at step ${i}`);
  }
});

test('landing squashes the hero: sy 0.92 and sx 1.06 at touchdown', () => {
  const p = heroPose(0, true);
  assert.ok(Math.abs(p.sy - 0.92) < EPS, `sy=${p.sy}`);
  assert.ok(Math.abs(p.sx - 1.06) < EPS, `sx=${p.sx}`);
  assert.ok(Math.abs(p.oy) < EPS);
});

test('rotation is at most 6 degrees (radians)', () => {
  for (let i = 0; i <= 100; i++) {
    const p = heroPose(i * 0.02, true);
    assert.ok(Math.abs(p.rot) <= LEAN_MAX + EPS, `rot=${p.rot}`);
  }
  assert.equal(heroPose(0.5, false).rot, 0);
});
