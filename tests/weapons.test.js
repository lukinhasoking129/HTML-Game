import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, WEAPON_ORDER } from '../src/data/weapons.js';
import { inArc, segmentHitsCircle } from '../src/game/geom.js';

test('WEAPON_ORDER lists the eight weapons', () => {
  assert.deepEqual(WEAPON_ORDER, ['clawSwipe', 'gazeBeam', 'boneOrbit', 'tentacleLash', 'bloodNova', 'veinPools', 'boneHarpoon', 'broodEyes']);
});

test('Claw Swipe levels 1 to 5 match the sheet', () => {
  const lv = WEAPONS.clawSwipe.levels;
  assert.equal(lv.length, 6); // levels 1 to 5, then the evolution at level 6
  assert.deepEqual(lv[0], { cooldown: 1.0, damage: 15, range: 70, arcDeg: 120, knockback: 160, backSwing: false });
  assert.deepEqual(lv[1], { cooldown: 1.0, damage: 18, range: 70, arcDeg: 120, knockback: 160, backSwing: false });
  assert.deepEqual(lv[2], { cooldown: 1.0, damage: 18, range: 70, arcDeg: 120, knockback: 160, backSwing: true });
  assert.deepEqual(lv[3], { cooldown: 0.85, damage: 18, range: 70, arcDeg: 120, knockback: 160, backSwing: true });
  assert.deepEqual(lv[4], { cooldown: 0.85, damage: 22, range: 91, arcDeg: 120, knockback: 160, backSwing: true });
});

test('Gaze Beam levels 1 to 5 match the sheet', () => {
  const lv = WEAPONS.gazeBeam.levels;
  assert.equal(lv.length, 6); // levels 1 to 5, then the evolution at level 6
  assert.deepEqual(lv[0], { cooldown: 1.4, damage: 15, length: 300, width: 10, beams: 1 });
  assert.deepEqual(lv[1], { cooldown: 1.4, damage: 15, length: 300, width: 10, beams: 2 });
  assert.deepEqual(lv[2], { cooldown: 1.4, damage: 21, length: 300, width: 10, beams: 2 });
  assert.deepEqual(lv[3], { cooldown: 1.4, damage: 21, length: 300, width: 15, beams: 2 });
  assert.deepEqual(lv[4], { cooldown: 1.12, damage: 21, length: 300, width: 15, beams: 3 });
});

test('Bone Orbit levels 1 to 5 match the sheet', () => {
  const base = { radius: 80, degPerSec: 180, hitCooldown: 0.5, shardRadius: 10, knockback: 40 };
  const lv = WEAPONS.boneOrbit.levels;
  assert.equal(lv.length, 6); // levels 1 to 5, then the evolution at level 6
  assert.deepEqual(lv[0], { ...base, shards: 2, damage: 8, active: 3, off: 3 });
  assert.deepEqual(lv[1], { ...base, shards: 3, damage: 8, active: 3, off: 3 });
  assert.deepEqual(lv[2], { ...base, shards: 3, damage: 8, active: 4, off: 3 });
  assert.deepEqual(lv[3], { ...base, shards: 4, damage: 12, active: 4, off: 3 });
  assert.deepEqual(lv[4], { ...base, shards: 4, damage: 12, active: 4, off: 0 });
});

test('Tentacle Lash levels 1 to 5 match the sheet', () => {
  const base = { width: 30, knockback: 60 };
  const lv = WEAPONS.tentacleLash.levels;
  assert.equal(lv.length, 6); // levels 1 to 5, then the evolution at level 6
  assert.deepEqual(lv[0], { ...base, cooldown: 1.3, damage: 14, length: 160, vertical: false });
  assert.deepEqual(lv[1], { ...base, cooldown: 1.3, damage: 18, length: 160, vertical: false });
  assert.deepEqual(lv[2], { ...base, cooldown: 1.3, damage: 18, length: 224, vertical: false });
  assert.deepEqual(lv[3], { ...base, cooldown: 1.3, damage: 18, length: 224, vertical: true });
  assert.deepEqual(lv[4], { ...base, cooldown: 0.975, damage: 24, length: 224, vertical: true });
});

test('Blood Nova levels 1 to 5 match the sheet', () => {
  const base = { knockback: 320, growTime: 0.35 };
  const lv = WEAPONS.bloodNova.levels;
  assert.equal(lv.length, 6); // levels 1 to 5, then the evolution at level 6
  assert.deepEqual(lv[0], { ...base, cooldown: 3, damage: 20, radius: 140, rings: 1 });
  assert.deepEqual(lv[1], { ...base, cooldown: 3, damage: 20, radius: 168, rings: 1 });
  assert.deepEqual(lv[2], { ...base, cooldown: 3, damage: 30, radius: 168, rings: 1 });
  assert.deepEqual(lv[3], { ...base, cooldown: 2.4, damage: 30, radius: 168, rings: 1 });
  assert.deepEqual(lv[4], { ...base, cooldown: 2.4, damage: 30, radius: 168, rings: 2 });
});

test('Vein Pools levels 1 to 5 match the sheet', () => {
  const base = { cooldown: 2.5, tick: 0.5 };
  const lv = WEAPONS.veinPools.levels;
  assert.equal(lv.length, 6); // levels 1 to 5, then the evolution at level 6
  assert.deepEqual(lv[0], { ...base, damage: 6, radius: 45, duration: 3, pools: 1 });
  assert.deepEqual(lv[1], { ...base, damage: 6, radius: 45, duration: 3, pools: 2 });
  assert.deepEqual(lv[2], { ...base, damage: 6, radius: 58.5, duration: 3, pools: 2 });
  assert.deepEqual(lv[3], { ...base, damage: 6, radius: 58.5, duration: 4, pools: 2 });
  assert.deepEqual(lv[4], { ...base, damage: 10, radius: 58.5, duration: 4, pools: 3 });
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
