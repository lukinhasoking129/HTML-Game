import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { spawnBoss } from '../src/game/boss.js';
import { damagePlayer } from '../src/game/player.js';
import { SECOND_CHANCE } from '../src/data/balance.js';
import { REVIVE } from '../src/render/rewardfx.js';
import { cuesFor, createCues } from '../src/audio/cues.js';
import { createFx, fxEvents } from '../src/fx/fxworld.js';

const DT = 1 / 60;
const STILL = { x: 0, y: 0 };
function revived(place = () => {}) {
  const w = createWorld({ seed: 3, shop: { secondChance: 1 } });
  Object.assign(w, { spawning: false, nextBossAt: 1e9 });
  w.inventory.weapons = {};
  place(w);
  damagePlayer(w, 9999);
  return w;
}
const run = (w, seconds) => { for (let i = 0; i < Math.round(seconds / DT); i++) stepWorld(w, DT, STILL); };
const distOf = (w, e) => Math.hypot(e.x - w.player.x, e.y - w.player.y);
const foeAt = (w, type, dx, dy = 0) => spawnEnemy(w, type, w.player.x + dx, w.player.y + dy);

test('the foes round the hero are pushed out when the arms fling open, not before', () => {
  let foes;
  const w = revived((x) => { foes = [30, -45, 80].map((dx, i) => foeAt(x, 'crawler', dx, i * 8)); });
  run(w, SECOND_CHANCE.pushAt - 0.05);
  assert.ok(foes.every((e) => distOf(w, e) < 90), 'they come closer while the arms are shut');
  assert.ok(!w.events.some((e) => e.type === 'revivePush'));
  run(w, 0.45);
  assert.equal(w.events.filter((e) => e.type === 'revivePush').length, 1);
  for (const e of foes) assert.ok(distOf(w, e) > 110, `a foe is at ${distOf(w, e).toFixed(0)}`);
});

test('the push happens once, hurts nobody and leaves far foes alone', () => {
  let near;
  let far;
  const w = revived((x) => { near = foeAt(x, 'crawler', 40); far = foeAt(x, 'crawler', 400); });
  run(w, 2);
  assert.equal(w.events.filter((e) => e.type === 'revivePush').length, 1);
  assert.equal(near.hp, near.maxHp);
  assert.equal(w.stats.kills, 0);
  assert.ok(distOf(w, far) < 400, 'it only walked in');
});

test('a brute is pushed less than a crawler, and the Matriarch is not pushed', () => {
  let brute;
  let crawler;
  const w = revived((x) => { brute = foeAt(x, 'brute', 60); crawler = foeAt(x, 'crawler', -60); });
  run(w, SECOND_CHANCE.pushAt + 0.5);
  assert.ok(distOf(w, brute) > 75 && distOf(w, brute) < distOf(w, crawler), `${distOf(w, brute)} and ${distOf(w, crawler)}`);
  const b = revived((x) => { spawnBoss(x); x.boss.x = x.player.x + 100; x.boss.y = x.player.y; });
  run(b, SECOND_CHANCE.pushAt + 0.1);
  assert.deepEqual([b.boss.kx, b.boss.ky], [0, 0]);
});

test('a foe right on top of the hero is pushed too', () => {
  let e;
  const w = revived((x) => { e = foeAt(x, 'crawler', 0); });
  run(w, SECOND_CHANCE.pushAt + 0.4);
  assert.ok(distOf(w, e) > 100 && Number.isFinite(e.x));
});

test('no push without a Second Chance, and the hero takes no hit while it lasts', () => {
  const calm = createWorld({ seed: 3 });
  Object.assign(calm, { spawning: false });
  run(calm, 1);
  assert.ok(!calm.events.some((e) => e.type === 'revivePush'));
  const w = revived((x) => foeAt(x, 'crawler', 20));
  run(w, SECOND_CHANCE.invuln - 0.1);
  assert.ok(w.player.hp >= w.heroStats.maxHp / 2);
  assert.equal(damagePlayer(w, 5), 0);
  run(w, 0.2);
  assert.ok(damagePlayer(w, 5) > 0);
});

test('the push comes with the drawing, a thud and a shake (no shake with reduced motion)', () => {
  assert.equal(REVIVE.beat, SECOND_CHANCE.pushAt);
  const event = { type: 'revivePush', x: 0, y: 0 };
  assert.deepEqual(cuesFor(createCues(), [event], 1).map((c) => c.id), ['slam']);
  const trauma = (reducedMotion) => { const fx = createFx(1); fxEvents(fx, [event], { player: { x: 0, y: 0 } }, { reducedMotion }); return fx.trauma; };
  assert.ok(trauma(false) > 0);
  assert.equal(trauma(true), 0);
});
