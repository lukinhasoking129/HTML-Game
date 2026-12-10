import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimeFx, hitstop, slowmo, tickTime, isSlow } from '../src/fx/timefx.js';
import { createWorld, stepWorld } from '../src/game/world.js';
import { damagePlayer } from '../src/game/player.js';

const DT = 1 / 60;

test('hitstop does not stack: 3 frames frozen, the 4th runs at full speed', () => {
  const tf = createTimeFx();
  for (let i = 0; i < 10; i++) hitstop(tf);
  assert.equal(tickTime(tf, DT), 0);
  assert.equal(tickTime(tf, DT), 0);
  assert.equal(tickTime(tf, DT), 0);
  assert.equal(tickTime(tf, DT), 1);
});

test('hitstop has a 0.2 s cooldown: calls inside it are ignored, after it they work again', () => {
  const tf = createTimeFx();
  hitstop(tf);
  for (let i = 0; i < 6; i++) tickTime(tf, DT); // 0.1 s
  hitstop(tf); // inside the cooldown: ignored
  assert.equal(tickTime(tf, DT), 1); // 7th frame: no freeze left, so the ignored call did nothing
  for (let i = 0; i < 8; i++) tickTime(tf, DT); // 0.25 s since the first call
  hitstop(tf); // cooldown over: works again
  assert.equal(tickTime(tf, DT), 0);
});

test('slowmo lasts 0.3 s at 0.25x: 18 frames of 1/60, then full speed', () => {
  const tf = createTimeFx();
  slowmo(tf);
  for (let i = 0; i < 18; i++) assert.equal(tickTime(tf, DT), 0.25, `frame ${i + 1}`);
  assert.equal(tickTime(tf, DT), 1);
});

test('freeze wins over slow: 0 first, then 0.25', () => {
  const tf = createTimeFx();
  hitstop(tf);
  slowmo(tf);
  assert.equal(tickTime(tf, DT), 0);
  assert.equal(tickTime(tf, DT), 0);
  assert.equal(tickTime(tf, DT), 0);
  assert.equal(tickTime(tf, DT), 0.25);
});

test('long real dt ends slowmo', () => {
  const tf = createTimeFx();
  slowmo(tf);
  assert.equal(tickTime(tf, 0.25), 0.25);
  assert.equal(tickTime(tf, 0.1), 0.25);
  assert.equal(isSlow(tf), false);
  assert.equal(tickTime(tf, DT), 1);
});

test('stepWorld runs during levelup only when asked, never when dead', () => {
  const world = createWorld({ seed: 3 });
  world.state = 'levelup';
  stepWorld(world, DT, { x: 0, y: 0 });
  assert.equal(world.time, 0);
  stepWorld(world, DT, { x: 0, y: 0 }, { ignoreLevelUp: true });
  assert.equal(world.time, DT);

  world.state = 'dead';
  stepWorld(world, DT, { x: 0, y: 0 }, { ignoreLevelUp: true });
  assert.equal(world.time, DT);
});

test('no damage outside playing: in levelup damagePlayer returns 0 and hp stays', () => {
  const world = createWorld({ seed: 3 });
  world.state = 'levelup';
  const hp0 = world.player.hp;
  assert.equal(damagePlayer(world, 50), 0);
  assert.equal(world.player.hp, hp0);
  assert.equal(world.state, 'levelup');
});
