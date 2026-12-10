import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimeFx, hitstop, slowmo, tickTime, isSlow } from '../src/fx/timefx.js';
import { createWorld, stepWorld } from '../src/game/world.js';
import { damagePlayer } from '../src/game/player.js';

const DT = 1 / 60;

test('hitstop eases back: first frame 0, rising every frame, full speed after 0.12 s', () => {
  const tf = createTimeFx();
  for (let i = 0; i < 10; i++) hitstop(tf);
  const first = tickTime(tf, DT);
  assert.equal(first, 0);
  let prev = first;
  for (let i = 0; i < 6; i++) {
    const k = tickTime(tf, DT);
    assert.ok(k > prev && k < 1, `frame ${i + 2}: ${k}`);
    prev = k;
  }
  let t = 7 * DT; // real time already ticked
  while (t < 0.12) {
    tickTime(tf, DT);
    t += DT;
  }
  assert.equal(tickTime(tf, DT), 1);
});

test('hitstop loses about as much game time as the old 0.04 s freeze', () => {
  const tf = createTimeFx();
  hitstop(tf);
  let lost = 0;
  for (let i = 0; i < 12; i++) lost += (1 - tickTime(tf, DT)) * DT;
  assert.ok(lost >= 0.035 && lost <= 0.05, `lost ${lost}`);
});

test('hitstop cooldown: ignored inside 0.32 s, works after', () => {
  const tf = createTimeFx();
  let t = 0;
  const frame = () => {
    const k = tickTime(tf, DT);
    t += DT;
    return k;
  };
  const advanceTo = (until) => {
    while (t < until - 1e-9) frame();
  };
  hitstop(tf); // t = 0: accepted
  advanceTo(0.2);
  hitstop(tf); // t = 0.2: inside the 0.32 s cooldown, ignored
  assert.ok(frame() > 0); // an accepted call would freeze this frame (scale 0)
  advanceTo(0.33);
  hitstop(tf); // t = 0.33: cooldown over, accepted
  assert.equal(frame(), 0);
});

test('slowmo eases down to 0.25 over 0.3 s, then full speed', () => {
  const tf = createTimeFx();
  slowmo(tf);
  let prev = 1;
  for (let i = 0; i < 18; i++) {
    const k = tickTime(tf, DT);
    if (i === 0) assert.ok(k > 0.9 && k < 1, `first frame ${k}`);
    assert.ok(k <= prev, `frame ${i + 1}: ${k} > ${prev}`);
    prev = k;
  }
  assert.ok(Math.abs(prev - 0.25) < 1e-9, `last frame ${prev}`);
  assert.equal(isSlow(tf), false);
  assert.equal(tickTime(tf, DT), 1);
});

test('both active: the lower scale wins', () => {
  const tf = createTimeFx();
  hitstop(tf);
  slowmo(tf);
  assert.equal(tickTime(tf, DT), 0);
  // expected 2nd frame, from the same formulas as timefx.js
  const smoothstep = (u) => u * u * (3 - 2 * u);
  const hitCurve = 1 - (1 - DT / 0.12) ** 2; // hit-stop (ease-out): 1 frame into its 0.12 s
  const slowCurve = 1 - 0.75 * smoothstep((2 * DT) / 0.3); // slow-mo: 2 frames into its 0.3 s
  const expected = Math.min(hitCurve, slowCurve);
  assert.ok(Math.abs(tickTime(tf, DT) - expected) < 1e-9);
});

test('long real dt ends slowmo', () => {
  const tf = createTimeFx();
  slowmo(tf);
  const a = tickTime(tf, 0.25);
  const b = tickTime(tf, 0.1);
  assert.ok(a >= 0.25 && a <= 1, `a ${a}`);
  assert.ok(b >= 0.25 && b <= 1, `b ${b}`);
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
