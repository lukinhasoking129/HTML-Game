import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { levelCards } from '../src/game/levelup.js';
import { pickCard, runEndless } from '../tools/sim.js';

const VIEW = { w: 1920, h: 1080, zoom: 1, dpr: 1 };
const boon = (id, big) => ({ kind: 'boon', id, big });
const heal = { kind: 'heal', name: 'Heal', text: 'Restore 30 HP.' };

function worldWith(hpFraction) {
  const world = createWorld({ seed: 1, view: VIEW, shop: {} });
  world.player.hp = world.heroStats.maxHp * hpFraction;
  return world;
}

test('pickCard: Matriarch chest takes the big boon the run has fewer of, bigDamage on a tie', () => {
  const world = worldWith(1);
  world.pendingBossChests = 1;
  const cards = levelCards(world);
  assert.equal(pickCard(world, cards).id, 'bigDamage'); // nothing taken yet: tie
  world.boons = { bigDamage: 2 };
  assert.equal(pickCard(world, cards).id, 'bigArea');
  world.boons = { bigDamage: 1, bigArea: 3 };
  assert.equal(pickCard(world, cards).id, 'bigDamage');
});

test('pickCard: below half HP the chest gives bigHp, and endless small cards give the heal card', () => {
  const low = worldWith(0.4);
  low.pendingBossChests = 1;
  assert.equal(pickCard(low, levelCards(low)).id, 'bigHp');

  const smalls = ['smallDamage', 'smallHp', 'smallSpeed'].map((id) => boon(id, false));
  assert.equal(pickCard(low, [...smalls, heal]).kind, 'heal');
});

test('pickCard: small boons pick the one the run has fewest of, ties in the order given', () => {
  const world = worldWith(1);
  world.boons = { smallDamage: 2, smallHp: 1, smallSpeed: 1 };
  const smalls = ['smallDamage', 'smallHp', 'smallSpeed'].map((id) => boon(id, false));
  assert.equal(pickCard(world, [...smalls, heal]).id, 'smallHp');
});

test('pickCard: ordinary cards follow CARD_ORDER', () => {
  const world = worldWith(1);
  const cards = [{ kind: 'ichor' }, heal, { kind: 'weaponUp', id: 'clawSwipe' }];
  assert.equal(pickCard(world, cards).kind, 'weaponUp');
});

test('runEndless: a short invincible run returns the result shape', () => {
  const r = runEndless({ seed: 1, bot: 'dodger', minutes: 0.3 });
  assert.equal(r.reached, true);
  assert.equal(r.diedAt, null);
  assert.ok(r.time >= 18 - 1e-9);
  assert.equal(r.bossKills, 0);
  assert.deepEqual(r.fights, []);
  assert.equal(typeof r.level, 'number');
  assert.equal(typeof r.kills, 'number');
  assert.equal(typeof r.boons, 'object');
});
