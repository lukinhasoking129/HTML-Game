import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { damagePlayer, reviveByAd } from '../src/game/player.js';
import { SECOND_CHANCE, AD_REVIVE } from '../src/data/balance.js';
import { applyCard, levelCards } from '../src/game/levelup.js';

const DT = 1 / 60;
const STILL = { x: 0, y: 0 };
function deadWorld({ shop = {}, place = () => {} } = {}) {
  const w = createWorld({ seed: 3, shop });
  Object.assign(w, { spawning: false, nextBossAt: 1e9 });
  w.inventory.weapons = {};
  place(w);
  damagePlayer(w, 9999, { by: 'contact' });
  return w;
}
const run = (w, seconds, each = () => {}) => { for (let i = 0; i < Math.round(seconds / DT); i++) { stepWorld(w, DT, STILL); each(w); } };
const distOf = (w, e) => Math.hypot(e.x - w.player.x, e.y - w.player.y);
const foeAt = (w, type, dx, dy = 0) => spawnEnemy(w, type, w.player.x + dx, w.player.y + dy);

test('an ad brings the dead hero back at half life, unhurt for a while, with the death forgotten', () => {
  const w = deadWorld();
  assert.equal(w.state, 'dead');
  assert.equal(reviveByAd(w), true);
  assert.equal(w.state, 'playing');
  assert.equal(w.player.hp, w.heroStats.maxHp / 2);
  assert.equal(w.death, null); // a later victory must not show what killed him
  assert.ok(w.events.some((e) => e.type === 'revive'));
  assert.equal(damagePlayer(w, 10), 0);
  run(w, SECOND_CHANCE.invuln + 0.05);
  assert.ok(damagePlayer(w, 10) > 0);
});

test('it works once per run, and only on a dead hero', () => {
  const alive = createWorld({ seed: 1 });
  assert.equal(reviveByAd(alive), false);
  assert.equal(alive.adRevived, false);
  const w = deadWorld();
  reviveByAd(w);
  run(w, SECOND_CHANCE.invuln + 0.05);
  damagePlayer(w, 9999);
  assert.equal(w.state, 'dead');
  assert.equal(reviveByAd(w), false);
  assert.equal(w.state, 'dead');
});

test('the Second Chance of the shop goes first, and the ad is still there after it', () => {
  const w = deadWorld({ shop: { secondChance: 1 } });
  assert.equal(w.state, 'playing');
  assert.equal(w.adRevived, false);
  run(w, SECOND_CHANCE.invuln + 0.05);
  damagePlayer(w, 9999);
  assert.equal(w.state, 'dead');
  assert.equal(reviveByAd(w), true);
});

test('near foes are pushed out and kept away for 2 seconds, unhurt', () => {
  assert.equal(AD_REVIVE.clear, 2);
  const foes = [];
  const w = deadWorld({ place: (x) => { for (let i = 0; i < 12; i++) foes.push(foeAt(x, i % 3 ? 'crawler' : 'flyer', Math.cos(i) * 60, Math.sin(i) * 60)); } });
  reviveByAd(w);
  let closest = Infinity;
  run(w, SECOND_CHANCE.pushAt + 0.3);
  run(w, AD_REVIVE.clear - 0.3, () => { closest = Math.min(closest, ...foes.map((e) => distOf(w, e))); });
  assert.ok(closest > 90, `a foe came to ${closest.toFixed(0)}`);
  assert.equal(w.events.filter((e) => e.type === 'revivePush').length, 1, 'one thud, not one per push');
  assert.equal(w.stats.kills, 0);
  assert.ok(foes.every((e) => e.hp === e.maxHp));
});

test('the pushes stop after that, and the foes come back', () => {
  let foe;
  const w = deadWorld({ place: (x) => { foe = foeAt(x, 'crawler', 60); } });
  reviveByAd(w);
  run(w, 6);
  assert.equal(w.player.pushT, 0);
  assert.ok(distOf(w, foe) < 90);
});

test('a level gained in the very step he died still opens its cards after the revive', () => {
  const w = deadWorld();
  w.pendingLevelUps = 1;
  reviveByAd(w);
  assert.equal(w.state, 'levelup');
  applyCard(w, levelCards(w)[0]);
  assert.equal(w.state, 'playing');
  const chest = deadWorld();
  chest.pendingBossChests = 1;
  reviveByAd(chest);
  assert.equal(chest.state, 'levelup');
});
