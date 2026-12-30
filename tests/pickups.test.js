import { HARD, RUSH, xpWorth } from '../src/data/waves.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { mergeOldGems, splitXp, updateGems } from '../src/game/pickups.js';
import { xpToNext } from '../src/data/balance.js';

const DT = 1 / 60;

function addGem(world, x, y, value = 1) {
  const g = world.gems.spawn();
  g.x = x;
  g.y = y;
  g.value = value;
  g.radius = 6;
  g.speed = 0;
  g.pulled = false;
  return g;
}

test('splitXp breaks XP into 20, 5 and 1 chunks, greedy', () => {
  assert.deepEqual(splitXp(10), [5, 5]);
  assert.deepEqual(splitXp(27), [20, 5, 1, 1]);
  assert.deepEqual(splitXp(1), [1]);
});

test('on Hard a crystal keeps its plain value, times the Hard share', () => {
  const world = createWorld({ seed: 1, hard: true });
  addGem(world, 5, 0);
  updateGems(world, DT);
  assert.equal(world.xp, HARD.xp);
});

test('gem at 50 is pulled inside the 60 radius and reaches the hero in under 1 s', () => {
  const world = createWorld({ seed: 1 });
  addGem(world, 50, 0);
  let steps = 0;
  while (world.gems.count > 0 && steps < 60) {
    updateGems(world, DT);
    steps++;
  }
  assert.equal(world.gems.count, 0, 'gem was not collected within 1 s');
  assert.equal(world.xp, xpWorth(0));
  assert.ok(world.events.some((e) => e.type === 'gem' && e.value === 1));
});

test('gem at 50 is collected while the hero walks away at 150 u/s, in under 1 s', () => {
  const world = createWorld({ seed: 1 });
  addGem(world, 50, 0);
  let steps = 0;
  while (world.gems.count > 0 && steps < 60) {
    world.player.y += 150 * DT; // hero moves (0,1) at 150 u/s
    updateGems(world, DT);
    steps++;
  }
  assert.equal(world.gems.count, 0, 'gem was not collected within 1 s');
});

test('gem at 200 is left alone', () => {
  const world = createWorld({ seed: 1 });
  const g = addGem(world, 200, 0);
  for (let i = 0; i < 60; i++) updateGems(world, DT);
  assert.equal(g.x, 200);
  assert.equal(g.pulled, false);
  assert.equal(world.gems.count, 1);
});

test('several gems collected in one step are all collected (reverse iteration)', () => {
  const world = createWorld({ seed: 1 });
  addGem(world, 5, 0);
  addGem(world, 0, 5);
  addGem(world, -5, 0);
  updateGems(world, DT);
  assert.equal(world.gems.count, 0);
  assert.equal(world.xp + xpToNext(1) * (world.level - 1), 3 * xpWorth(0)); // all 3 crystals counted, even if they levelled up
});

test('above 300 gems the oldest calm ones merge into one, down to 250; flying gems stay intact', () => {
  const world = createWorld({ seed: 1 });
  const gems = [];
  for (let i = 0; i < 301; i++) {
    const g = addGem(world, 100 + i, 0);
    g.born = i;
    gems.push(g);
  }
  // the two oldest are flying: they must not be merged
  gems[0].pulled = true;
  gems[1].pulled = true;
  const flying = [gems[0], gems[1]].map((g) => ({ g, x: g.x, y: g.y }));

  mergeOldGems(world);

  assert.ok(world.gems.count <= 300, `count ${world.gems.count}`);
  assert.equal(world.gems.count, 250);
  assert.equal(world.gems.items.reduce((sum, g) => sum + g.value, 0), 301);
  for (const { g, x, y } of flying) {
    assert.ok(world.gems.items.includes(g), 'flying gem was released');
    assert.equal(g.pulled, true);
    assert.equal(g.value, 1);
    assert.equal(g.x, x);
    assert.equal(g.y, y);
  }
});

test('in Boss Rush a crystal makes up for the foes that do not come', () => {
  const xpFrom = (mode) => {
    const world = createWorld({ seed: 1 });
    world.mode = mode;
    world.time = 450;
    world.level = 20;
    addGem(world, 5, 0, 5);
    updateGems(world, DT);
    return world.xp;
  };
  const usual = xpFrom('normal');
  assert.ok(Math.abs(xpFrom('bossrush') - usual / RUSH.spawn) < 1e-9, `${xpFrom('bossrush')} against ${usual}`);
});
