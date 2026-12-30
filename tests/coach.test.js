import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { coachLine, createCoach, WALKED } from '../src/ui/hud.js';

const start = () => {
  const world = createWorld({ seed: 1 });
  return { world, coach: createCoach(world) };
};

test('a first run names the move control of the device until the hero walks', () => {
  const { world, coach } = start();
  assert.equal(coachLine(world, 'keyboard', coach), 'WASD / Arrows to move');
  assert.equal(coachLine(world, 'touch', coach), 'Drag to move');
  assert.equal(coachLine(world, 'gamepad', coach), 'Left stick to move');
  world.player.x += WALKED - 1;
  assert.equal(coachLine(world, 'keyboard', coach), 'WASD / Arrows to move');
});

test('once he has walked it speaks of crystals, even if he walks back', () => {
  const { world, coach } = start();
  world.player.x += WALKED;
  assert.equal(coachLine(world, 'keyboard', coach), 'Pick up crystals to level up');
  world.player.x -= WALKED;
  assert.equal(coachLine(world, 'keyboard', coach), 'Pick up crystals to level up');
});

test('the first crystal ends the lines, and a level-up does not bring them back', () => {
  const { world, coach } = start();
  world.player.x += WALKED;
  world.xp = 1;
  assert.equal(coachLine(world, 'keyboard', coach), null);
  world.xp = 0;
  world.level = 2;
  assert.equal(coachLine(world, 'keyboard', coach), null);
});

test('a run without a coach says nothing', () => {
  const { world } = start();
  assert.equal(coachLine(world, 'keyboard', null), null);
});
