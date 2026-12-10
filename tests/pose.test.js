import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heroPose, enemyPose } from '../src/render/pose.js';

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

const TYPES = ['crawler', 'flyer', 'brute', 'spitter'];
const DEG = Math.PI / 180;

test('enemyPose stays in bounds', () => {
  for (const type of TYPES) {
    for (let i = 0; i < 200; i++) {
      const p = enemyPose(type, i * 0.037, 1.3);
      assert.ok(Math.abs(p.rot) <= 5 * DEG + EPS, `${type} rot=${p.rot}`);
      assert.ok(p.sx >= 0.85 - EPS && p.sx <= 1.15 + EPS, `${type} sx=${p.sx}`);
      assert.ok(p.sy >= 0.85 - EPS && p.sy <= 1.15 + EPS, `${type} sy=${p.sy}`);
      assert.ok(Math.abs(p.ox) <= 2 + EPS, `${type} ox=${p.ox}`);
      assert.ok(Math.abs(p.oy) <= 2 + EPS, `${type} oy=${p.oy}`);
    }
  }
});

test('phase desyncs enemies of the same type', () => {
  for (const type of TYPES) {
    const a = enemyPose(type, 0.42, 0);
    const b = enemyPose(type, 0.42, 1);
    const same = a.sx === b.sx && a.sy === b.sy && a.rot === b.rot && a.ox === b.ox && a.oy === b.oy;
    assert.ok(!same, `${type} gives the same pose for phases 0 and 1`);
  }
});

test('flyer flaps at 6 Hz', () => {
  for (let i = 0; i < 50; i++) {
    const t = i * 0.021;
    const a = enemyPose('flyer', t, 0.7).sy;
    const b = enemyPose('flyer', t + 1 / 6, 0.7).sy;
    assert.ok(Math.abs(a - b) < EPS, `sy(${t})=${a} vs ${b}`);
  }
});

test('unknown type returns identity', () => {
  assert.deepEqual(enemyPose('boss', 1.5, 0.3), { sx: 1, sy: 1, rot: 0, ox: 0, oy: 0 });
});
