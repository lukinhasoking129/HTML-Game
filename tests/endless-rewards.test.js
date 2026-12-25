import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { setupEndless } from '../src/game/endless.js';
import { applyDamage } from '../src/game/combat.js';
import { spawnItem, rollDrops, updateItems } from '../src/game/items.js';
import { levelCards, grantCard, applyCard } from '../src/game/levelup.js';
import { createCues, cuesFor } from '../src/audio/cues.js';
import { BOSS } from '../src/data/boss.js';
import { HERO } from '../src/data/balance.js';
import { PASSIVES, computeStats } from '../src/data/passives.js';
import { WEAPON_ORDER, EVOLVED_LEVEL } from '../src/data/weapons.js';

const DT = 1 / 60;
const NO_MOVE = { x: 0, y: 0 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const ids = (cards) => cards.map((c) => c.id ?? c.kind);
const boon = (id) => ({ kind: 'boon', id, big: id.startsWith('big') });

function endlessWorld(seed) {
  const world = createWorld({ seed });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  setupEndless(world);
  world.invincible = true;
  return world;
}

// Everything maxed: the four weapon slots at the evolved level, the four passive slots at max level.
// With the slots full and nothing left to upgrade, the only cards left are the heal and ichor fallbacks.
function maxed(world) {
  for (const id of WEAPON_ORDER.slice(0, HERO.weaponSlots)) world.inventory.weapons[id] = EVOLVED_LEVEL;
  for (const id of Object.keys(PASSIVES).slice(0, HERO.passiveSlots)) world.inventory.passives[id] = PASSIVES[id].maxLevel;
  return world;
}

// Jumps the clock to 8:00 and steps once, so she spawns.
function firstBoss(world) {
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
}

// Kills her where she stands.
function kill(world) {
  applyDamage(world, world.boss, 1e9, 'clawSwipe');
}

const bigChests = (world) => world.items.items.filter((i) => i.kind === 'bigChest');

test('endless, everything maxed: the level-up offers the three small boons and the heal card, no ichor', () => {
  const cards = levelCards(maxed(endlessWorld(40)));
  assert.deepEqual(ids(cards), ['smallDamage', 'smallHp', 'smallSpeed', 'heal']);
  assert.deepEqual(cards[0], { kind: 'boon', id: 'smallDamage', name: 'Whetted Bone', text: '+3% damage.', icon: 'assets/icons/sharpBone.svg', big: false });
});

test('normal, everything maxed: the same inventory gives the usual heal and ichor cards', () => {
  const world = maxed(createWorld({ seed: 41 }));
  assert.deepEqual(levelCards(world).map((c) => c.kind), ['heal', 'ichor']);
});

test('endless, something left to upgrade: three normal cards and no small boons', () => {
  const cards = levelCards(endlessWorld(42)); // clawSwipe at level 1 can still be upgraded
  assert.equal(cards.length, 3);
  assert.ok(cards.every((c) => c.kind !== 'boon'), 'no boon while upgrades are on offer');
});

test('small boons stack in heroStats and survive a later passive pick', () => {
  const [damage] = levelCards(maxed(endlessWorld(43)));
  const world = endlessWorld(43);
  grantCard(world, damage);
  grantCard(world, damage);
  close(world.heroStats.damageMul, 1 + 2 * 0.03);

  grantCard(world, { kind: 'newPassive', id: 'sharpBone', from: 0, to: 1 });
  close(world.heroStats.damageMul, 1 + 0.1 + 2 * 0.03);
  assert.deepEqual(world.heroStats, computeStats(HERO, world.inventory.passives, world.shop, world.boons));
});

test('small Thick Blood: +5 max HP and +5 HP now, and a full hero stays at the new max', () => {
  const world = endlessWorld(44);
  world.player.hp = 10;
  grantCard(world, boon('smallHp'));
  assert.equal(world.heroStats.maxHp, HERO.maxHp + 5);
  assert.equal(world.player.hp, 15);

  world.player.hp = world.heroStats.maxHp;
  grantCard(world, boon('smallHp'));
  assert.equal(world.heroStats.maxHp, HERO.maxHp + 10);
  assert.equal(world.player.hp, world.heroStats.maxHp);
});

test('applyCard ignores a big card with no chest pending, and a level-up card with none pending', () => {
  const world = endlessWorld(47);
  applyCard(world, boon('bigHp'));
  applyCard(world, boon('smallHp'));
  assert.equal(world.boons.bigHp, undefined);
  assert.equal(world.boons.smallHp, undefined);
  assert.equal(world.pendingBossChests, 0);
  assert.equal(world.pendingLevelUps, 0);
});

test('a chest and a level-up queue: chest cards first, the level-up waits, playing only after both', () => {
  const world = maxed(endlessWorld(46));
  world.pendingLevelUps = 1;
  world.pendingBossChests = 1;
  world.state = 'levelup';
  assert.deepEqual(ids(levelCards(world)), ['bigDamage', 'bigHp', 'bigArea']);

  applyCard(world, boon('bigDamage'));
  assert.equal(world.pendingBossChests, 0);
  assert.equal(world.pendingLevelUps, 1);
  assert.equal(world.state, 'levelup', 'the level-up is still waiting');
  assert.deepEqual(ids(levelCards(world)), ['smallDamage', 'smallHp', 'smallSpeed', 'heal']);

  applyCard(world, levelCards(world)[0]);
  assert.equal(world.pendingLevelUps, 0);
  assert.equal(world.state, 'playing');
});

test('endless: her death leaves one big chest where she stood', () => {
  const world = endlessWorld(48);
  firstBoss(world);
  const { x, y } = world.boss;
  kill(world);
  const chests = bigChests(world);
  assert.equal(chests.length, 1);
  assert.equal(chests[0].x, x);
  assert.equal(chests[0].y, y);
});

test('endless: with the item pool full, her chest still drops and the oldest item makes room', () => {
  const world = endlessWorld(49);
  firstBoss(world);
  while (spawnItem(world, 'heal', 0, 0));
  kill(world);
  assert.equal(bigChests(world).length, 1);
  // The released item's slot is reused for the chest, so the heal count shows the one released.
  assert.equal(world.items.items.filter((i) => i.kind === 'heal').length, 199, 'exactly one heal was released');
  assert.equal(world.items.count, 200, 'the pool stays full');
});

test('endless: a full pool never gives up an uncollected big chest for the new one', () => {
  const world = endlessWorld(54);
  firstBoss(world);
  spawnItem(world, 'bigChest', 900, 900); // oldest item in the pool
  while (spawnItem(world, 'heal', 0, 0));
  kill(world);
  assert.equal(bigChests(world).length, 2);
});

test('normal mode: her death leaves no chest', () => {
  const world = createWorld({ seed: 50 });
  world.bossCutsceneShown = true; // the Matriarch has been born before in this run: skip the birth cutscene
  world.time = BOSS.at;
  stepWorld(world, DT, NO_MOVE);
  kill(world);
  assert.equal(bigChests(world).length, 0);
});

test('rollDrops never drops the big chest', () => {
  const world = createWorld({ seed: 53 });
  for (let i = 0; i < 20000; i++) {
    rollDrops(world, 0, 0);
    for (const it of world.items.items) assert.notEqual(it.kind, 'bigChest');
    for (const it of world.items.items.slice()) world.items.release(it);
  }
});

test('collecting the big chest: no ichor, no chest event, one pending chest, and the level-up opens', () => {
  const world = endlessWorld(51);
  world.ichor = 5;
  spawnItem(world, 'bigChest', world.player.x, world.player.y);
  updateItems(world, DT);
  assert.equal(world.pendingBossChests, 1);
  assert.equal(world.state, 'levelup');
  assert.equal(world.ichor, 5);
  assert.deepEqual(world.events.filter((e) => e.type === 'chest'), []);
  assert.deepEqual(world.events.filter((e) => e.type === 'item'), [{ type: 'item', kind: 'bigChest' }]);
  assert.equal(world.items.count, 0);
});

test('collecting the big chest never overrides a dead or won state', () => {
  for (const state of ['dead', 'won']) {
    const world = endlessWorld(52);
    world.state = state;
    spawnItem(world, 'bigChest', world.player.x, world.player.y);
    updateItems(world, DT);
    assert.equal(world.state, state);
    assert.equal(world.pendingBossChests, 1);
  }
});

test('big Abyssal Wrath, Dark Heart and Wide Gaze change damage, max HP and area', () => {
  const world = endlessWorld(45);
  grantCard(world, boon('bigDamage'));
  close(world.heroStats.damageMul, 1.15);

  world.player.hp = 1;
  grantCard(world, boon('bigHp'));
  assert.equal(world.heroStats.maxHp, HERO.maxHp + 30);
  assert.equal(world.player.hp, world.heroStats.maxHp, 'full heal');

  grantCard(world, boon('bigArea'));
  close(world.heroStats.areaMul, 1.1);
});

test('the big chest pickup plays the chest sound, other items keep the pickup sound', () => {
  const soundOf = (ev) => cuesFor(createCues(), [ev], 0, () => 0.5).map((q) => q.id);
  assert.deepEqual(soundOf({ type: 'item', kind: 'bigChest' }), ['chest']);
  assert.deepEqual(soundOf({ type: 'item', kind: 'heal' }), ['pickup']);
});
