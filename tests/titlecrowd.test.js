import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnTitleCrowd, updateTitleCrowd } from '../src/game/titlecrowd.js';

const dist = (e, p) => Math.hypot(e.x - p.x, e.y - p.y);

test('spawns 6 enemies by default, cycling crawler, flyer and spitter', () => {
  const world = createWorld({ seed: 7 });
  spawnTitleCrowd(world);
  assert.equal(world.enemies.items.length, 6);
  const types = world.enemies.items.map((e) => e.type);
  assert.deepEqual(types, ['crawler', 'flyer', 'spitter', 'crawler', 'flyer', 'spitter']);
});

test('each enemy starts between 250 and 450 units from the hero', () => {
  const world = createWorld({ seed: 7 });
  spawnTitleCrowd(world);
  for (const e of world.enemies.items) {
    const d = dist(e, world.player);
    assert.ok(d >= 250 && d <= 450, `distance ${d} out of range`);
  }
});

test('after 30 s of updateTitleCrowd nobody is closer than 200 to the hero', () => {
  const world = createWorld({ seed: 7 });
  spawnTitleCrowd(world);
  for (let i = 0; i < 30 * 60; i++) updateTitleCrowd(world, 1 / 60);
  for (const e of world.enemies.items) {
    const d = dist(e, world.player);
    assert.ok(d >= 200, `${e.type} got to ${d}`);
  }
});

test('facing follows the step direction: right when x grows, left when it shrinks', () => {
  const world = createWorld({ seed: 7 });
  spawnTitleCrowd(world);
  for (let i = 0; i < 120; i++) {
    const before = world.enemies.items.map((e) => e.x);
    updateTitleCrowd(world, 1 / 60);
    world.enemies.items.forEach((e, k) => {
      const step = e.x - before[k];
      if (step > 0) assert.equal(e.facing, 1);
      if (step < 0) assert.equal(e.facing, -1);
    });
  }
});
