import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { setupBossRush } from '../src/game/bossrush.js';
import { SHOP, SHOP_ORDER } from '../src/data/shop.js';
import { costOf, buy, refundAll, buyAndCheck } from '../src/game/shop.js';
import { computeStats } from '../src/data/passives.js';
import { damagePlayer, updatePlayer } from '../src/game/player.js';
import { HERO, SECOND_CHANCE } from '../src/data/balance.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const STILL = { x: 0, y: 0 };

test('the shop table has the six upgrades of section 5.14, in order', () => {
  assert.deepEqual(SHOP_ORDER, ['vitality', 'swiftness', 'power', 'magnetism', 'recovery', 'secondChance']);
  assert.deepEqual(SHOP_ORDER.map((id) => SHOP[id].maxLevel), [5, 5, 5, 3, 3, 1]);
  assert.deepEqual(SHOP_ORDER.map((id) => SHOP[id].cost), [50, 60, 80, 40, 70, 500]);
});

test('costOf is the price of reaching that level; Second Chance costs 500 once', () => {
  assert.equal(costOf('vitality', 1), 50);
  assert.equal(costOf('vitality', 3), 150);
  assert.equal(costOf('swiftness', 2), 120);
  assert.equal(costOf('secondChance', 1), 500);
});

test('buy takes the Ichor and raises the level', () => {
  const save = { ichor: 100, shop: { vitality: 0 } };
  assert.equal(buy(save, 'vitality'), true);
  assert.equal(save.shop.vitality, 1);
  assert.equal(save.ichor, 50);
});

test('buy refuses when the Ichor does not cover the next level, and changes nothing', () => {
  const save = { ichor: 99, shop: { vitality: 1 } };
  assert.equal(buy(save, 'vitality'), false); // level 2 costs 100
  assert.equal(save.shop.vitality, 1);
  assert.equal(save.ichor, 99);
});

test('buy refuses at the maximum level and for an unknown id', () => {
  const save = { ichor: 10000, shop: { secondChance: 1, power: 5 } };
  assert.equal(buy(save, 'secondChance'), false);
  assert.equal(buy(save, 'power'), false);
  assert.equal(buy(save, 'nope'), false);
  assert.equal(save.ichor, 10000);
  assert.equal(save.shop.secondChance, 1);
});

test('refundAll gives back everything spent and zeroes the levels', () => {
  const save = { ichor: 5, shop: { vitality: 2, swiftness: 0, power: 1, magnetism: 0, recovery: 0, secondChance: 0 } };
  assert.equal(refundAll(save), 230); // 50 + 100 + 80
  assert.equal(save.ichor, 235);
  assert.deepEqual(Object.values(save.shop), [0, 0, 0, 0, 0, 0]);
  assert.equal(refundAll(save), 0);
});

// Every item at its max except Second Chance, the last one to buy.
const ALMOST_FULL = { vitality: 5, swiftness: 5, power: 5, magnetism: 3, recovery: 3, secondChance: 0 };

test('buyAndCheck grants fullShop when the purchase fills the shop, and pays its Ichor', () => {
  const save = { ichor: 500, shop: { ...ALMOST_FULL }, achievements: {} };
  assert.equal(buyAndCheck(save, 'secondChance'), 'fullShop');
  assert.ok(save.achievements.fullShop);
  assert.equal(save.ichor, 50);
});

test('buyAndCheck grants nothing when the purchase does not fill the shop', () => {
  const save = { ichor: 500, shop: { ...ALMOST_FULL, vitality: 0 }, achievements: {} };
  assert.equal(buyAndCheck(save, 'vitality'), null); // a real purchase, but Second Chance is still missing
  assert.deepEqual(save.achievements, {});
  assert.equal(save.ichor, 450);
});

test('buyAndCheck grants nothing when the purchase is refused', () => {
  const save = { ichor: 499, shop: { ...ALMOST_FULL }, achievements: {} };
  assert.equal(buyAndCheck(save, 'secondChance'), null);
  assert.deepEqual(save.achievements, {});
  assert.equal(save.ichor, 499);
  assert.equal(save.shop.secondChance, 0);
});

test('buyAndCheck pays fullShop only once, even after Refund all and a second full shop', () => {
  const save = { ichor: 500, shop: { ...ALMOST_FULL }, achievements: {} };
  assert.equal(buyAndCheck(save, 'secondChance'), 'fullShop');
  refundAll(save);
  save.shop = { ...ALMOST_FULL };
  const before = save.ichor;
  assert.equal(buyAndCheck(save, 'secondChance'), null);
  assert.equal(save.ichor, before - 500);
});

test('shop levels add to the hero stats, with the passives', () => {
  const s = computeStats(HERO, {}, { vitality: 2, swiftness: 1, power: 2, magnetism: 1, recovery: 3 });
  assert.equal(s.maxHp, HERO.maxHp + 20);
  close(s.speed, HERO.speed * 1.05);
  close(s.damageMul, 1.1);
  close(s.pickupRadius, HERO.pickupRadius * 1.1);
  close(s.regen, 0.6);
  const mixed = computeStats(HERO, { sharpBone: 1 }, { power: 1 });
  close(mixed.damageMul, 1.15);
});

test('computeStats without a shop is unchanged', () => {
  assert.deepEqual(computeStats(HERO, { hunger: 2 }), computeStats(HERO, { hunger: 2 }, {}));
});

test('createWorld with a shop starts the hero with the bonus life', () => {
  const w = createWorld({ seed: 1, shop: { vitality: 2 } });
  assert.equal(w.heroStats.maxHp, HERO.maxHp + 20);
  assert.equal(w.player.hp, HERO.maxHp + 20);
  assert.equal(w.secondChance, false);
  assert.equal(createWorld({ seed: 1, shop: { secondChance: 1 } }).secondChance, true);
});

test('Boss Rush uses the shop too', () => {
  const w = createWorld({ seed: 2, shop: { vitality: 1, swiftness: 2 } });
  setupBossRush(w);
  assert.deepEqual(w.heroStats, computeStats(HERO, w.inventory.passives, { vitality: 1, swiftness: 2 }));
});

test('Second Chance revives once at half life, with 3 s of invulnerability', () => {
  const w = createWorld({ seed: 3, shop: { secondChance: 1 } });
  assert.equal(damagePlayer(w, 200), 200);
  assert.equal(w.state, 'playing');
  assert.equal(w.player.hp, HERO.maxHp / 2);
  assert.equal(w.secondChance, false);
  assert.equal(w.player.invulnT, SECOND_CHANCE.invuln);
  assert.equal(SECOND_CHANCE.invuln, 3);
  assert.ok(w.events.some((ev) => ev.type === 'revive'), 'revive event');
});

test('the second death after Second Chance is a real death', () => {
  const w = createWorld({ seed: 3, shop: { secondChance: 1 } });
  damagePlayer(w, 200);
  updatePlayer(w, 3.1, STILL); // the invulnerability runs out
  assert.equal(damagePlayer(w, 200), 200);
  assert.equal(w.state, 'dead');
  assert.equal(w.player.hp, 0);
});

test('without Second Chance the first lethal hit kills', () => {
  const w = createWorld({ seed: 3 });
  damagePlayer(w, 200);
  assert.equal(w.state, 'dead');
});

test('invulnerability blocks damage and does not spend Second Chance', () => {
  const w = createWorld({ seed: 4, shop: { secondChance: 1 } });
  w.player.invulnT = 1;
  assert.equal(damagePlayer(w, 500), 0);
  assert.equal(w.player.hp, HERO.maxHp);
  assert.equal(w.secondChance, true);
  updatePlayer(w, 1.5, STILL);
  assert.equal(w.player.invulnT, 0);
});

test('invincible or during the victory delay, a lethal hit does not spend Second Chance', () => {
  const debug = createWorld({ seed: 5, shop: { secondChance: 1 } });
  debug.invincible = true;
  assert.equal(damagePlayer(debug, 500), 0);
  assert.equal(debug.secondChance, true);

  const won = createWorld({ seed: 5, shop: { secondChance: 1 } });
  won.victoryT = 1;
  assert.equal(damagePlayer(won, 500), 0);
  assert.equal(won.secondChance, true);
  assert.equal(won.state, 'playing');
});
