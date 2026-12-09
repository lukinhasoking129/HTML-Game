import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SpatialGrid } from '../src/core/grid.js';

test('query finds an entity inside r + radius and skips one outside', () => {
  const g = new SpatialGrid();
  const near = { x: 12, y: 0, radius: 3 };
  g.insert(near);
  g.insert({ x: 20, y: 0, radius: 3 });
  assert.deepEqual(g.query(0, 0, 10), [near]);
});

test('nearest picks the closest entity', () => {
  const g = new SpatialGrid();
  const far = { x: 30, y: 0, radius: 1 };
  const close = { x: 8, y: 0, radius: 1 };
  g.insert(far);
  g.insert(close);
  assert.equal(g.nearest(0, 0, 50), close);
});

test('nearest with filter ignores rejected entities', () => {
  const g = new SpatialGrid();
  const close = { x: 8, y: 0, radius: 1, dead: true };
  const far = { x: 30, y: 0, radius: 1, dead: false };
  g.insert(close);
  g.insert(far);
  assert.equal(g.nearest(0, 0, 50, (e) => !e.dead), far);
});
