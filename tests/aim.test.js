import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { applyDamage } from '../src/game/combat.js';
import { fireClawSwipe } from '../src/game/weapons/clawSwipe.js';
import { fireGazeBeam } from '../src/game/weapons/gazeBeam.js';
import { WEAPONS } from '../src/data/weapons.js';

const MUL = { damageMul: 1, areaMul: 1 };

// Mirrors what stepWorld does before the combat systems run.
function refreshGrid(world) {
  world.grid.clear();
  for (const e of world.enemies.items) world.grid.insert(e);
}

test('claw hits a foe straight above the hero', () => {
  const world = createWorld({ seed: 1 });
  const e = spawnEnemy(world, 'crawler', 0, -40);
  refreshGrid(world);
  fireClawSwipe(world, WEAPONS.clawSwipe.levels[0], MUL);
  assert.ok(e.hp < e.maxHp, 'the aimed swing reached the crawler');
});

test('claw swings toward facing when nothing is in reach', () => {
  const world = createWorld({ seed: 1 });
  spawnEnemy(world, 'crawler', 300, 0);
  refreshGrid(world);
  fireClawSwipe(world, WEAPONS.clawSwipe.levels[0], MUL);
  assert.equal(world.effects.find((f) => f.kind === 'claw').angle, 0);

  const left = createWorld({ seed: 1 });
  left.player.facing = -1;
  fireClawSwipe(left, WEAPONS.clawSwipe.levels[0], MUL);
  assert.equal(left.effects.find((f) => f.kind === 'claw').angle, Math.PI);
});

test('back swing goes opposite to the aim', () => {
  const world = createWorld({ seed: 1 });
  const up = spawnEnemy(world, 'crawler', 0, -40);
  const down = spawnEnemy(world, 'crawler', 0, 40);
  refreshGrid(world);
  fireClawSwipe(world, WEAPONS.clawSwipe.levels[2], MUL);
  assert.ok(up.hp < up.maxHp, 'front side hit');
  assert.ok(down.hp < down.maxHp, 'back side hit');
  const claws = world.effects.filter((f) => f.kind === 'claw');
  assert.equal(claws.length, 2);
  assert.ok(Math.abs(Math.cos(claws[0].angle - claws[1].angle) + 1) < 1e-9, 'angles differ by pi');
});

test('claw ignores dead foes in the grid', () => {
  const world = createWorld({ seed: 1 });
  const dead = spawnEnemy(world, 'crawler', 20, 0); // nearest, but killed earlier this step
  const live = spawnEnemy(world, 'crawler', 0, -40);
  refreshGrid(world);
  applyDamage(world, dead, 50, 'clawSwipe');
  assert.equal(dead.hp, 0);
  fireClawSwipe(world, WEAPONS.clawSwipe.levels[0], MUL);
  assert.ok(live.hp < live.maxHp, 'the live foe was aimed at');
  assert.ok(Math.abs(world.effects.find((f) => f.kind === 'claw').angle + Math.PI / 2) < 1e-9, 'aimed up, not at the dead foe');
});

test('beam leaves from the drawn eye', () => {
  const left = createWorld({ seed: 1 });
  left.player.facing = -1;
  spawnEnemy(left, 'crawler', -100, 0);
  refreshGrid(left);
  fireGazeBeam(left, WEAPONS.gazeBeam.levels[0], MUL);
  assert.equal(left.effects.find((f) => f.kind === 'beam').x1, left.player.x + 7);

  const right = createWorld({ seed: 1 });
  spawnEnemy(right, 'crawler', 100, 0);
  refreshGrid(right);
  fireGazeBeam(right, WEAPONS.gazeBeam.levels[0], MUL);
  assert.equal(right.effects.find((f) => f.kind === 'beam').x1, right.player.x - 7);
});

test('claw and beam emit sound events', () => {
  const claw = createWorld({ seed: 1 });
  fireClawSwipe(claw, WEAPONS.clawSwipe.levels[0], MUL);
  assert.ok(claw.events.some((e) => e.type === 'claw'), 'claw swing emits a claw event');

  const beam = createWorld({ seed: 1 });
  spawnEnemy(beam, 'crawler', 100, 0);
  refreshGrid(beam);
  fireGazeBeam(beam, WEAPONS.gazeBeam.levels[0], MUL);
  assert.ok(beam.events.some((e) => e.type === 'beam'), 'beam with a target emits a beam event');
});
