import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { applyDamage } from '../src/game/combat.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { createTimeFx, slowmo, tickTime, isSlow } from '../src/fx/timefx.js';
import { BOSS } from '../src/data/boss.js';
import { SPECIAL_WAVES } from '../src/data/waves.js';

// Same numbers as the game: fixed 1/60 step, and the run loop in src/main.js (slowmo once after the death,
// then tickTime and stepWorld each step; the victory screen comes when the world is won or the ramp ends).
const STEP = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };

test('from the final blow to the victory screen takes 1.4 to 1.6 s of real time, with no jolt', () => {
  const world = createWorld({ seed: 6 });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.waveIndex = SPECIAL_WAVES.length;
  world.time = BOSS.at;
  stepWorld(world, STEP, NO_MOVE);
  const boss = world.boss;
  const p = world.player;
  spawnEnemy(world, 'crawler', p.x + 200, p.y);
  applyDamage(world, boss, BOSS.hp, 'test'); // the final blow: victoryT = 1.5 game s
  assert.equal(world.victoryT, BOSS.victoryDelay);

  const tf = createTimeFx();
  slowmo(tf, 1.5); // the update step right after the death, as in main.js
  let steps = 0;
  let gameTime = 0;
  let prev = 1;
  let jolt = null;
  while (!(world.state === 'won' || !isSlow(tf)) && steps < 1000) {
    const k = tickTime(tf, STEP);
    if (k > prev + 1e-12) jolt = `step ${steps}: ${prev} -> ${k}`;
    prev = k;
    if (k > 0) stepWorld(world, STEP * k, NO_MOVE);
    gameTime += STEP * k;
    steps++;
  }
  // main.js shows the screen now: the game is won or the ramp is over.
  const real = steps * STEP;
  assert.equal(jolt, null, 'time scale never rises during the slow-mo');
  assert.ok(world.state === 'won' || !isSlow(tf));
  assert.ok(real >= 1.4 && real <= 1.6, `real time ${real.toFixed(3)} s (game time ${gameTime.toFixed(3)} s)`);
});
