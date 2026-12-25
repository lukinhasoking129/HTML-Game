import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverAlpha } from '../src/render/atmosphere.js';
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
