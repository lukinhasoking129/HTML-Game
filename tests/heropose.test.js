import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heroPuppetPose, tipPose, HERO_PERIOD, HERO_HURT_TIME, SWIPE_TIME, HERO_PARTS, HERO_FEET } from '../src/render/heropose.js';

const DEG = Math.PI / 180;
const info = JSON.parse(readFileSync(new URL('../assets/parts/hero.json', import.meta.url), 'utf8'));
const H = info.viewBox[3];
const STILL = { moving: false, swipeT: -1, hurtT: 0, reducedMotion: false };
const WALK = { ...STILL, moving: true };

// Every number in a pose, flattened: the body and each part, as [dx, dy, rot].
function numbers(pose) {
  return [pose.body, ...Object.values(pose.parts)].flatMap((q) => [q.dx, q.dy, q.rot]);
}

// The biggest absolute value of one kind (dx, dy or rot) across the body and every part.
function biggest(pose, kind) {
  return Math.max(...[pose.body, ...Object.values(pose.parts)].map((q) => Math.abs(q[kind])));
}

test('the part ids match hero.json, and the feet keep the side and step of hero.json', () => {
  const ids = info.parts.map((p) => p.id);
  assert.deepEqual([...HERO_PARTS].sort(), [...ids].sort());
  assert.deepEqual(Object.keys(heroPuppetPose(0).parts).sort(), [...ids].sort());
  for (const [n, f] of Object.entries(HERO_FEET)) {
    const p = info.parts.find((q) => q.id === n);
    assert.equal(p.side, f.side, `side of ${n}`);
    assert.ok(Math.abs(p.step - f.step) < 1e-3, `step of ${n}`);
  }
  assert.equal(info.root, 'cloak');
});

test('a pose with no state is the sprite as drawn, within 2 degrees at t=0', () => {
  const zero = heroPuppetPose(0, {});
  for (const q of [zero.body, ...Object.values(zero.parts)]) {
    assert.ok(Math.abs(q.dx) < 1e-6 && Math.abs(q.dy) < 1e-6, 'no displacement at rest');
    assert.ok(Math.abs(q.rot) < 2 * DEG, 'turn at rest is under 2 degrees');
  }
});

test('every pose repeats after HERO_PERIOD, for every state', () => {
  const states = [STILL, WALK, { ...WALK, swipeT: 0.1 }, { ...STILL, hurtT: 0.1 }, { ...WALK, reducedMotion: true }, { ...STILL, reducedMotion: true }];
  for (let i = 0; i < 300; i++) {
    const t = i * 0.0173;
    for (const st of states) {
      const a = numbers(heroPuppetPose(t, st));
      const b = numbers(heroPuppetPose(t + HERO_PERIOD, st));
      a.forEach((x, j) => assert.ok(Math.abs(x - b[j]) < 1e-9, `t=${t} value ${j}: ${x} vs ${b[j]}`));
    }
  }
});

test('reduced motion turns the hero less than half as much while walking and in the claw', () => {
  let maxWalk = 0;
  let maxReduced = 0;
  for (let i = 0; i < 300; i++) {
    const t = i * 0.0173;
    maxWalk = Math.max(maxWalk, biggest(heroPuppetPose(t, WALK), 'rot'));
    maxReduced = Math.max(maxReduced, biggest(heroPuppetPose(t, { ...WALK, reducedMotion: true }), 'rot'));
  }
  assert.ok(maxReduced < 0.5 * maxWalk, `reduced ${maxReduced} is not under half of ${maxWalk}`);

  const clawTurn = (st) => Math.max(...Array.from({ length: 51 }, (_, i) =>
    Math.abs(heroPuppetPose(0.3, { ...STILL, swipeT: (i * SWIPE_TIME) / 50, ...st }).parts.claw.rot)));
  assert.ok(clawTurn({ reducedMotion: true }) < 0.5 * clawTurn({}), 'reduced motion does not hold back the claw');
});

test('the claw swipe ends at SWIPE_TIME and goes back to rest, and does nothing outside its window', () => {
  const zero = heroPuppetPose(0, {});
  assert.deepEqual(heroPuppetPose(0, { swipeT: SWIPE_TIME }), zero);
  assert.deepEqual(heroPuppetPose(0.7, { swipeT: 5 }), heroPuppetPose(0.7, {}));
  assert.deepEqual(heroPuppetPose(0.7, { swipeT: -0.1 }), heroPuppetPose(0.7, {}));
});

test('the claw swipe draws the arm back first, then sweeps it forward, and starts and ends at rest', () => {
  const serie = Array.from({ length: 26 }, (_, i) => heroPuppetPose(0, { swipeT: i * 0.01 }).parts.arm.rot);
  const iMin = serie.indexOf(Math.min(...serie));
  const iMax = serie.indexOf(Math.max(...serie));
  assert.ok(serie[iMin] < -20 * DEG && serie[iMax] > 12 * DEG && iMin < iMax, 'draws back, then sweeps forward');
  assert.ok(Math.abs(serie[25]) < 1e-9 && Math.abs(serie[0]) < 1e-9, 'starts and ends at rest');
});

test('a hit pushes the body back, and no hit leaves the body alone', () => {
  assert.ok(heroPuppetPose(0.3, { hurtT: 0.12 }).body.dx < 0, 'the hit pushes back');
  assert.deepEqual(heroPuppetPose(0.3, { hurtT: 0 }).body, { dx: 0, dy: 0, rot: 0 }, 'no hit, no body change');
  assert.ok(Math.abs(heroPuppetPose(0.3, { hurtT: HERO_HURT_TIME }).body.dx + 3.2) < 1e-9, 'full recoil is 3.2 units');
});

test('the three feet take alternate steps: never all three in the air, and each one lifts', () => {
  let minOnGround = 3;
  const lifted = Object.fromEntries(Object.keys(HERO_FEET).map((n) => [n, 0]));
  for (let i = 0; i < 500; i++) {
    const p = heroPuppetPose(i * 0.004, WALK);
    let inAir = 0;
    for (const n of Object.keys(HERO_FEET)) {
      if (p.parts[n].dy < -0.5) { inAir++; lifted[n]++; }
    }
    minOnGround = Math.min(minOnGround, 3 - inAir);
  }
  assert.ok(minOnGround >= 1, 'all three feet were in the air at once');
  assert.ok(Object.values(lifted).every((v) => v > 0), 'a foot never lifted');
});

test('walking has no bounce: the body rises less than 1% of the height', () => {
  let maxRise = 0;
  for (let i = 0; i < 300; i++) {
    const p = heroPuppetPose(i * 0.0173, WALK);
    maxRise = Math.max(maxRise, -Math.min(p.parts.cloak.dy, 0), -Math.min(p.parts.head.dy, 0));
  }
  assert.ok(maxRise < 0.01 * H, `the body rises ${maxRise}`);
});

test('standing still moves the hero only a little', () => {
  for (let i = 0; i < 300; i++) {
    const p = heroPuppetPose(i * 0.0173, STILL);
    assert.ok(biggest(p, 'rot') <= 4.5 * DEG, 'turn at rest is over 4.5 degrees');
    assert.ok(biggest(p, 'dy') <= 0.015 * H && biggest(p, 'dx') <= 0.015 * H, 'displacement at rest is too big');
  }
});

test('the head stays in place: it moves a few points at most and turns under 20 degrees', () => {
  for (let i = 0; i < 200; i++) {
    const c = heroPuppetPose(i * 0.0173, { moving: true, swipeT: (i % 20) * 0.0125, hurtT: (i % 9) * 0.016 }).parts.head;
    assert.ok(Math.hypot(c.dx, c.dy) < 0.03 * H && Math.abs(c.rot) < 20 * DEG, 'the head moved too far');
  }
});

// A tentacle tip of the left foot, as hero.json lists it.
const TIP = { parent: 'foot_l', side: -1, delay: 0.12, pivot: [8.93, 71.59] };

test('a tip standing still only sways, without moving across', () => {
  const p = tipPose(0.3, { moving: false }, TIP);
  assert.equal(p.dx, 0);
  assert.equal(p.dy, 0);
  assert.notEqual(p.rot, 0);
});

test('a tip with a different delay takes a different pose, walking or not', () => {
  assert.notDeepEqual(tipPose(0.3, WALK, TIP), tipPose(0.3, WALK, { ...TIP, delay: 0.18 }));
  assert.notDeepEqual(tipPose(0.3, STILL, TIP), tipPose(0.3, STILL, { ...TIP, delay: 0.18 }));
});

test('reduced motion makes a walking tip swing less', () => {
  const full = tipPose(0.1, WALK, TIP);
  const calm = tipPose(0.1, { ...WALK, reducedMotion: true }, TIP);
  assert.ok(Math.abs(calm.rot) > 0 && Math.abs(calm.rot) < Math.abs(full.rot), 'reduced motion does not hold the tip back');
});
