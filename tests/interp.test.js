import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshotPrev, lerpIn, lerpOut } from '../src/render/interp.js';

// Hand-built world with only the parts interp.js reads.
function makeWorld() {
  return {
    player: { x: 0, y: 0 },
    enemies: { items: [] },
    gems: { items: [] },
    items: { items: [] },
    shots: { items: [] },
    orbit: { shards: [] },
    harpoons: [],
    brood: [],
  };
}

test('lerpIn draws halfway at alpha 0.5 and lerpOut restores exact values', () => {
  const w = makeWorld();
  const cam = { x: 0, y: 0 };
  const enemy = { x: 0, y: 0 };
  w.enemies.items.push(enemy);
  snapshotPrev(w, cam);
  w.player.x = 10; w.player.y = 4;
  enemy.x = 6; enemy.y = -2;
  cam.x = 3; cam.y = 1;

  lerpIn(w, cam, 0.5);
  assert.deepEqual([w.player.x, w.player.y], [5, 2]);
  assert.deepEqual([enemy.x, enemy.y], [3, -1]);
  assert.deepEqual([cam.x, cam.y], [1.5, 0.5]);

  lerpOut(w, cam);
  assert.deepEqual([w.player.x, w.player.y], [10, 4]);
  assert.deepEqual([enemy.x, enemy.y], [6, -2]);
  assert.deepEqual([cam.x, cam.y], [3, 1]);
});

test('an object spawned after the snapshot is drawn where it is', () => {
  const w = makeWorld();
  const cam = { x: 0, y: 0 };
  snapshotPrev(w, cam);
  const gem = { x: 50, y: 50 }; // created after the snapshot: no stamp for this step
  w.gems.items.push(gem);

  lerpIn(w, cam, 0);
  assert.deepEqual([gem.x, gem.y], [50, 50]);
  lerpOut(w, cam);
  assert.deepEqual([gem.x, gem.y], [50, 50]);
});

test('a jump over 64 units is not interpolated', () => {
  const w = makeWorld();
  const cam = { x: 0, y: 0 };
  snapshotPrev(w, cam);
  w.player.x = 100;

  lerpIn(w, cam, 0.5);
  assert.equal(w.player.x, 100);
  lerpOut(w, cam);
  assert.equal(w.player.x, 100);
});

test('alpha is clamped to 0..1', () => {
  const w = makeWorld();
  const cam = { x: 0, y: 0 };
  snapshotPrev(w, cam);
  w.player.x = 10;

  lerpIn(w, cam, 1.7);
  assert.equal(w.player.x, 10);
  lerpOut(w, cam);

  lerpIn(w, cam, -1);
  assert.equal(w.player.x, 0);
  lerpOut(w, cam);
  assert.equal(w.player.x, 10);
});

test('orbit shards move with the hero', () => {
  const w = makeWorld();
  const cam = { x: 0, y: 0 };
  snapshotPrev(w, cam);
  w.player.x = 10; // hero moved from (0,0) to (10,0) this step
  const shard = { x: 40, y: 0 }; // shards are recreated each step, so they have no stamp
  w.orbit.shards.push(shard);

  lerpIn(w, cam, 0.5);
  assert.deepEqual([w.player.x, shard.x], [5, 35]);
  lerpOut(w, cam);
  assert.deepEqual([w.player.x, shard.x], [10, 40]);
});

test('two snapshots in a row with no movement change nothing', () => {
  const w = makeWorld();
  const cam = { x: 7, y: 8 };
  const enemy = { x: 3, y: 4 };
  w.enemies.items.push(enemy);
  snapshotPrev(w, cam);
  snapshotPrev(w, cam);

  lerpIn(w, cam, 0.3);
  assert.deepEqual([enemy.x, enemy.y], [3, 4]);
  assert.deepEqual([cam.x, cam.y], [7, 8]);
  lerpOut(w, cam);
  assert.deepEqual([enemy.x, enemy.y], [3, 4]);
});
