import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, WEAPON_ORDER } from '../src/data/weapons.js';
import { inArc, segmentHitsCircle } from '../src/game/geom.js';

test('WEAPON_ORDER lists the two phase-1 weapons', () => {
  assert.deepEqual(WEAPON_ORDER, ['clawSwipe', 'gazeBeam']);
});

test('Claw Swipe levels 1 to 5 match the sheet', () => {
  const lv = WEAPONS.clawSwipe.levels;
  assert.equal(lv.length, 5);
  assert.deepEqual(lv[0], { cooldown: 1.0, damage: 12, range: 70, arcDeg: 120, knockback: 160, backSwing: false });
  assert.deepEqual(lv[1], { cooldown: 1.0, damage: 16, range: 70, arcDeg: 120, knockback: 160, backSwing: false });
  assert.deepEqual(lv[2], { cooldown: 1.0, damage: 16, range: 70, arcDeg: 120, knockback: 160, backSwing: true });
  assert.deepEqual(lv[3], { cooldown: 0.85, damage: 16, range: 70, arcDeg: 120, knockback: 160, backSwing: true });
  assert.deepEqual(lv[4], { cooldown: 0.85, damage: 22, range: 91, arcDeg: 120, knockback: 160, backSwing: true });
});

test('Gaze Beam levels 1 to 5 match the sheet', () => {
  const lv = WEAPONS.gazeBeam.levels;
  assert.equal(lv.length, 5);
  assert.deepEqual(lv[0], { cooldown: 1.4, damage: 15, length: 300, width: 10, beams: 1 });
  assert.deepEqual(lv[1], { cooldown: 1.4, damage: 15, length: 300, width: 10, beams: 2 });
  assert.deepEqual(lv[2], { cooldown: 1.4, damage: 21, length: 300, width: 10, beams: 2 });
  assert.deepEqual(lv[3], { cooldown: 1.4, damage: 21, length: 300, width: 15, beams: 2 });
  assert.deepEqual(lv[4], { cooldown: 1.12, damage: 21, length: 300, width: 15, beams: 3 });
});

test('weapons carry a name and a blurb', () => {
  for (const id of WEAPON_ORDER) {
    assert.equal(WEAPONS[id].id, id);
    assert.ok(WEAPONS[id].name.length > 0);
    assert.ok(WEAPONS[id].blurb.length > 0);
  }
});

test('inArc with direction (1,0) and 120 degrees', () => {
  const arc = (120 * Math.PI) / 180;
  assert.equal(inArc(0, 0, 1, 0, arc, 70, 50, 0, 0), true);
  assert.equal(inArc(0, 0, 1, 0, arc, 70, 30, 40, 0), true);
  assert.equal(inArc(0, 0, 1, 0, arc, 70, -50, 0, 0), false);
  assert.equal(inArc(0, 0, 1, 0, arc, 70, 100, 0, 0), false);
});

test('segmentHitsCircle: circle 6 away from a segment with half-width 5 and radius 2 hits, at 8 misses', () => {
  assert.equal(segmentHitsCircle(0, 0, 100, 0, 5, 50, 6, 2), true);
  assert.equal(segmentHitsCircle(0, 0, 100, 0, 5, 50, 8, 2), false);
});
