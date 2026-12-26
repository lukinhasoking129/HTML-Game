import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverAlpha, trackWake } from '../src/render/atmosphere.js';
import { dustAt, forgetShafts, gustsIn, lightAt, lookForShafts, shaftAt, shaftLight, windAt } from '../src/render/lightshaft.js';
import { trackHpLag } from '../src/render/draw.js';

const p = { x: 0, y: 0 };

test('coverAlpha: only a big foe over the hero is let through', () => {
  const brute = (x, y) => ({ type: 'brute', scale: 1, x, y });
  assert.ok(coverAlpha(brute(0, 20), p) < 0.5);
  assert.equal(coverAlpha(brute(200, 0), p), 1);
  assert.equal(coverAlpha(brute(0, 200), p), 1);
  assert.equal(coverAlpha({ type: 'crawler', scale: 1, x: 0, y: 5 }, p), 1);
  assert.equal(coverAlpha({ type: 'matriarch', scale: 1, x: 0, y: 5, boss: true }, p), 1);
});

test('shaftAt: the same place always has the same shaft, and most of the world has one but not all', () => {
  let some = 0;
  for (let i = -10; i < 10; i++) {
    for (let j = -10; j < 10; j++) {
      const s = shaftAt(i, j);
      assert.deepEqual(shaftAt(i, j), s);
      if (s) some++;
    }
  }
  assert.ok(some > 220 && some < 320, `${some} of 400`);
});

test('dustAt: a speck sinks inside its shaft, and is out of sight where it starts over', () => {
  const s = { x: 500, y: 900, lean: 0.2, turn: 1 };
  let seen = 0;
  for (let n = 0; n < 22; n++) {
    let last = dustAt(s, 3, -2, n, 0);
    for (let t = 0.05; t < 60; t += 0.05) {
      const d = dustAt(s, 3, -2, n, t);
      const up = s.y - d.y; // over the foot of the shaft
      assert.ok(up >= 63 - 1e-9 && up <= 620 + 1e-9, `speck ${n} at height ${up}`);
      const half = 165 * (1 - 0.7 * (up - 63) / 557);
      assert.ok(Math.abs(d.x - (s.x + up * 0.2)) <= half + 0.02 * up + 1e-9, `speck ${n} is out of the light`);
      assert.ok(d.alpha >= 0 && d.alpha <= 0.72);
      if (d.y < last.y) assert.ok(d.alpha < 0.02 && last.alpha < 0.02, `speck ${n} jumps in sight`);
      else assert.ok(d.y - last.y < 2, 'it sinks slowly');
      if (d.alpha > 0.15) seen++;
      last = d;
    }
  }
  assert.ok(seen > 22 * 1200 * 0.35, `only ${seen} in sight`);
  assert.deepEqual(dustAt(s, 3, -2, 4, 7), dustAt(s, 3, -2, 4, 7));
});

const shaft = () => { for (let i = 1; ; i++) { const s = shaftAt(i, 1); if (s) return s; } };

test('shaftLight: only what stands in the oval on the floor is lit, not what is behind the shaft', () => {
  const s = shaft();
  const [cx, cy] = [s.x + 63 * s.lean, s.y - 63];
  assert.equal(shaftLight(s, cx, cy, 0), 1);
  assert.equal(shaftLight(s, cx, s.y + 20, 0), 0, 'in front of the pool');
  for (let up = 75; up < 560; up += 10) assert.equal(shaftLight(s, cx + up * s.lean, cy - up, 0), 0, `lit ${up} behind the pool`);
  let last = shaftLight(s, cx - 200, cy, 0);
  assert.equal(last, 0);
  for (let x = cx - 200; x <= cx; x += 3.5) { // a step of the hero
    const v = shaftLight(s, x, cy, 0);
    assert.ok(v >= last && v - last < 0.12, 'no jump');
    last = v;
  }
  for (let y = cy - 75; y <= cy; y += 3.5) assert.ok(shaftLight(s, cx, y + 3.5, 0) - shaftLight(s, cx, y, 0) < 0.25);
});

test('lightAt: whatever shaft is in view lights a point, wherever the view is, and none does without the atmosphere', () => {
  for (let i = -6; i < 6; i++) {
    for (let j = -6; j < 6; j++) {
      const s = shaftAt(i, j);
      if (!s) continue;
      const x = s.x + 63 * s.lean;
      const y = s.y - 80;
      lookForShafts(x - 40, y - 40, x + 40, y + 40, 0); // a view of only a piece of it
      assert.ok(lightAt(x, y) > 0.8, `the shaft of ${i}, ${j} was missed`);
    }
  }
  forgetShafts();
  const s = shaft();
  assert.equal(lightAt(s.x + 63 * s.lean, s.y - 63), 0);
});

test('trackWake: the light follows him in and out, and the air settles after he stops', () => {
  const world = { player: { x: 5, y: 200, moving: false } };
  const w = {};
  trackWake(w, world, 0, 0);
  assert.deepEqual([w.power, w.light, w.x], [0, 0, 5]);
  Object.assign(world.player, { y: 100, moving: true });
  for (let i = 1; i <= 30; i++) trackWake(w, world, i / 60, 1);
  assert.ok(w.light > 0.9 && w.power > 0.9);
  Object.assign(world.player, { y: 200, moving: false });
  for (let i = 31; i <= 210; i++) trackWake(w, world, i / 60, 0);
  assert.ok(w.light < 0.01 && w.power < 0.02 && Math.abs(w.y - 200) < 1);
  trackWake(w, { player: { x: 1, y: 2, moving: true } }, 0, 0); // a new run
  assert.deepEqual([w.power, w.x, w.y], [0, 1, 2]);
});

test('windAt: it blows away from what moves, out of a ring too, never too far, and not at a distance', () => {
  const at = (x, y, ...gusts) => [...windAt(x, y, 0, gusts, [0, 0])];
  const foe = { x: 0, y: 0, r: 50, ring: 0, push: 30, floor: 0 };
  assert.deepEqual(at(60, 0, foe), [0, 0]);
  assert.ok(at(20, 0, foe)[0] > 10 && at(-20, 0, foe)[0] < -10);
  const nova = { x: 0, y: 0, r: 0, ring: 200, push: 60, floor: 0 };
  assert.deepEqual(at(20, 0, nova), [0, 0], 'the ring has gone past');
  assert.ok(at(200, 0, nova)[0] > 50);
  assert.ok(at(200, -200, nova)[0] < at(200, 0, nova)[0] / 2, 'it runs along the floor');
  assert.ok(Math.hypot(...at(5, 0, ...Array(20).fill(foe))) <= 70 + 1e-6);
  assert.ok(at(0, 0, foe).every(Number.isFinite));
});

test('gustsIn: what goes past behind a shaft does not stir its dust', () => {
  const s = shaft();
  const gust = (floor) => ({ x: s.x, y: floor - 20, r: 50, ring: 0, push: 30, floor });
  assert.equal(gustsIn(s, [gust(s.y - 63)]).length, 1);
  assert.equal(gustsIn(s, [gust(s.y - 300), gust(s.y + 60), { ...gust(s.y - 63), x: s.x - 900 }]).length, 0);
});

test('trackHpLag: the lost life waits, drains to the real one, and a new run starts full', () => {
  const s = { world: null, frac: 1, from: 0, last: -1, now: 1 };
  const world = { player: { hp: 100 }, heroStats: { maxHp: 100 } };
  assert.equal(trackHpLag(s, world, 0), 1);
  world.player.hp = 50;
  assert.equal(trackHpLag(s, world, 0.1), 1);
  assert.equal(trackHpLag(s, world, 0.2), 1);
  let v = 1;
  for (let t = 0.2; t < 2; t += 0.05) {
    const next = trackHpLag(s, world, t);
    assert.ok(next <= v && next >= 0.5);
    v = next;
  }
  assert.equal(v, 0.5);
  world.player.hp = 80;
  assert.equal(trackHpLag(s, world, 2.1), 0.8, 'a heal leaves no strip');
  const other = { player: { hp: 30 }, heroStats: { maxHp: 100 } };
  assert.equal(trackHpLag(s, other, 2.2), 0.3);
});
