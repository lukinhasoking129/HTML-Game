import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { damagePlayer } from '../src/game/player.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { fireShot } from '../src/game/shots.js';
import { spawnBossAt } from '../src/game/boss.js';
import { DEATH, DEATH_STILL, RISE, RISE_STILL, deathScene, riseScene, riseTime, settleDeath, settleTime } from '../src/game/herodeath.js';
import { deathCause } from '../src/ui/labels.js';

const STILL = { x: 0, y: 0 };
const makeWorld = () => {
  const w = createWorld({ seed: 3, view: { w: 1280, h: 720, zoom: 1, dpr: 1 } });
  w.spawning = false;
  w.inventory.weapons = {};
  return w;
};
const dieFrom = (w, steps = 600) => {
  w.player.hp = 1;
  for (let i = 0; i < steps && w.state === 'playing'; i++) stepWorld(w, 1 / 60, STILL);
  assert.equal(w.state, 'dead');
};
// The Matriarch at the end of a warning on the hero's spot, about to land the blow.
const bossBlow = (stage) => {
  const w = makeWorld();
  spawnBossAt(w, 400, 0);
  Object.assign(w.boss.ai, { stage, x: 0, y: 0, t: 0.01, dur: 1.1, burrowsLeft: 0 });
  if (stage === 'burrowWarn') w.boss.buried = true;
  dieFrom(w);
  return w;
};

test('the hit that kills is kept with what dealt it, and a hit that does not kill is not', () => {
  const w = makeWorld();
  assert.equal(w.death, null);
  damagePlayer(w, 1, { by: 'contact', foe: {} });
  assert.equal(w.death, null);
  const foe = spawnEnemy(w, 'crawler', 5, 0);
  dieFrom(w);
  assert.equal(w.death.by, 'contact');
  assert.equal(w.death.foe, foe);
  assert.equal(deathCause(w.death), 'Torn apart by a Crawler');
});

test('a Second Chance is not a death', () => {
  const w = makeWorld();
  w.secondChance = true;
  damagePlayer(w, 9999, { by: 'contact', foe: {} });
  assert.equal(w.death, null);
});

test('each blow of the Matriarch names itself', () => {
  assert.equal(deathCause(bossBlow('burrowWarn').death), 'The Matriarch rose beneath you');
  assert.equal(deathCause(bossBlow('slamWarn').death), "Crushed by the Matriarch's sickle");
  for (const by of ['sweep', 'contact']) assert.match(deathCause({ by, foe: { boss: true } }), /Matriarch/);
});

test('a shot is kept as a copy, because the pool takes it back', () => {
  const w = makeWorld();
  fireShot(w, spawnEnemy(w, 'spitter', 120, 0));
  dieFrom(w);
  assert.equal(w.death.by, 'shot');
  assert.equal(w.shots.items.length, 0);
  assert.ok(Math.hypot(w.death.shot.x, w.death.shot.y) < 40);
  assert.equal(deathCause(w.death), "Melted by a Spitter's acid");
});

test('elites say so, and an unknown cause still gets a line', () => {
  assert.equal(deathCause({ by: 'contact', foe: { type: 'brute', elite: true } }), 'Crushed by an elite Brute');
  assert.equal(deathCause({ by: null }), 'The abyss took you');
  assert.equal(deathCause(null), 'The abyss took you');
});

test('the burrow finishes rising before the freeze, stays in its stage and hurts nobody', () => {
  const w = bossBlow('burrowWarn');
  const { ai } = w.boss;
  assert.equal(ai.stage, 'slamRing');
  const left = ai.t;
  let game = 0;
  for (let i = 1; i <= 60 * DEATH.freeze; i++) {
    const k = settleTime(w.death, i / 60, 1 / 60);
    settleDeath(w, k);
    game += k;
    if (i === 40) assert.ok(Math.abs(game - 0.3) < 1e-6); // she is out well before the freeze ends
  }
  assert.ok(Math.abs(game - 0.3) < 1e-6);
  assert.ok(Math.abs(left - ai.t - 0.3) < 1e-6);
  assert.equal(ai.stage, 'slamRing');
  assert.equal(w.player.hp, 0);
});

test('other deaths freeze at once, without a white flash stuck on a foe', () => {
  const w = makeWorld();
  const foe = spawnEnemy(w, 'crawler', 5, 0);
  dieFrom(w);
  foe.flash = 0.05;
  const x = foe.x;
  const k = settleTime(w.death, 1 / 60, 1 / 60);
  assert.equal(k, 0);
  settleDeath(w, k);
  assert.equal(foe.flash, 0);
  assert.equal(foe.x, x);
});

test('scene: about a second of frozen picture, then he sinks, the ink covers all and the eye shuts before the end', () => {
  for (const t of [0.5, 1, 1.59]) {
    const s = deathScene(t);
    assert.deepEqual([s.veil, s.arms, s.sink, s.swallow, s.black, s.done], [1, 0, 0, 0, false, false]);
  }
  assert.equal(deathScene(DEATH.shut).arms, 1);
  assert.equal(deathScene(DEATH.shut).sink, 0);
  assert.equal(deathScene(DEATH.sunk).sink, 1);
  assert.ok(deathScene(DEATH.black).black);
  assert.ok(deathScene(3).eye > 0);
  assert.equal(deathScene(DEATH.eyeEnd).eye, null);
  assert.ok(!deathScene(DEATH.end - 0.01).done);
  assert.ok(deathScene(DEATH.end).done);
  const after = deathScene(Infinity); // behind the game over
  assert.ok(after.black && after.done && after.eye === null);
});

test('reduced motion: the picture holds still and only darkens', () => {
  for (let t = 0; t < 3; t += 0.05) {
    const s = deathScene(t, true);
    assert.deepEqual([s.push, s.arms, s.sink, s.swallow, s.eye], [0, 0, 0, 0, null]);
  }
  assert.equal(deathScene(DEATH.freeze, true).dark, 0);
  assert.ok(deathScene(DEATH_STILL.end, true).done);
  assert.ok(deathScene(Infinity, true).black);
});

test('the start of a run: the eye in the dark, the ink drains, he comes up, his arms open, and the picture ends as the run draws it', () => {
  assert.ok(riseScene(0).black);
  assert.equal(riseScene(0).eye, null);
  const eye = riseScene((RISE.eye + RISE.eyeEnd) / 2);
  assert.ok(eye.black && eye.eye > 0 && eye.eye < 1);
  const ink = riseScene(RISE.ink + 0.05);
  assert.ok(!ink.black && ink.swallow > 0.5 && ink.sink === 1);
  const up = riseScene(RISE.out);
  assert.equal(up.swallow, 0);
  assert.equal(up.sink, 0);
  assert.equal(up.fling, 0);
  const end = riseScene(RISE.end);
  assert.ok(end.done && !riseScene(RISE.end - 0.05).done);
  assert.deepEqual([end.veil, end.pull, end.pool, end.fling, end.swallow, end.sink], [0, 1, 0, 1, 0, 0]);
});

test('a Retry starts past the eye and takes less than a second', () => {
  const lasts = (retry) => { let t = 0; while (!riseScene(riseTime(t, retry)).done) t += 1 / 60; return t; };
  assert.ok(lasts(false) > 2 && lasts(false) < 3);
  assert.ok(lasts(true) < 1);
  for (let t = 0; t < 1; t += 1 / 60) assert.equal(riseScene(riseTime(t, true)).eye === null || riseTime(t, true) >= RISE.ink, true);
});

test('with reduced motion the start is only the dark lifting', () => {
  const s = riseScene(RISE_STILL / 2, true);
  assert.ok(s.dark > 0 && s.dark < 1);
  assert.deepEqual([s.eye, s.black, s.swallow, s.sink, s.fling].map(Boolean), [false, false, false, false, false]);
  assert.ok(riseScene(RISE_STILL, true).done);
});
