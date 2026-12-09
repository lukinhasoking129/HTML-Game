import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { addXp, rollCards, applyCard } from '../src/game/levelup.js';
import { computeStats } from '../src/data/passives.js';
import { HERO } from '../src/data/balance.js';

test('applyCard with no pending level-up changes nothing', () => {
  const world = createWorld({ seed: 1 });
  applyCard(world, { kind: 'weaponUp', id: 'clawSwipe', from: 1, to: 2 });
  assert.equal(world.pendingLevelUps, 0);
  assert.equal(world.inventory.weapons.clawSwipe, 1);
  assert.equal(world.state, 'playing');
});

test('addXp(4) at level 1 gives no level', () => {
  const world = createWorld({ seed: 1 });
  assert.equal(addXp(world, 4), 0);
  assert.equal(world.level, 1);
  assert.equal(world.state, 'playing');
});

test('addXp(5) at level 1 gives one level and state levelup', () => {
  const world = createWorld({ seed: 1 });
  assert.equal(addXp(world, 5), 1);
  assert.equal(world.level, 2);
  assert.equal(world.pendingLevelUps, 1);
  assert.equal(world.state, 'levelup');
});

test('addXp(5+13+21) gives three levels at once', () => {
  const world = createWorld({ seed: 1 });
  assert.equal(addXp(world, 5 + 13 + 21), 3);
  assert.equal(world.level, 4);
  assert.equal(world.pendingLevelUps, 3);
});

test('three applyCard calls clear the queue and return to playing', () => {
  const world = createWorld({ seed: 1 });
  addXp(world, 5 + 13 + 21);
  for (let i = 0; i < 3; i++) applyCard(world, rollCards(world)[0]);
  assert.equal(world.pendingLevelUps, 0);
  assert.equal(world.state, 'playing');
});

test('rollCards over 200 seeds always gives 3 distinct cards', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const cards = rollCards(createWorld({ seed }));
    assert.equal(cards.length, 3, `seed ${seed}`);
    const keys = cards.map((c) => `${c.kind}:${c.id ?? ''}`);
    assert.equal(new Set(keys).size, 3, `seed ${seed} repeated a card`);
  }
});

test('with 4 passives owned, no newPassive is offered', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const world = createWorld({ seed });
    world.inventory.passives = { thickHide: 1, quickTendrils: 1, abyssalPull: 1, sharpBone: 1 };
    const kinds = rollCards(world, 3).map((c) => c.kind);
    assert.ok(!kinds.includes('newPassive'), `seed ${seed}`);
  }
});

test('with all weapons and passives at level 5, only heal and ichor are offered', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 5, gazeBeam: 5 };
  world.inventory.passives = { thickHide: 5, quickTendrils: 5, abyssalPull: 5, sharpBone: 5, manyEyes: 5, hunger: 5 };
  const cards = rollCards(world);
  assert.deepEqual(cards.map((c) => c.kind), ['heal', 'ichor']);
});

test('computeStats: quickTendrils 2 gives speed 174, thickHide 3 gives armor 3', () => {
  assert.ok(Math.abs(computeStats(HERO, { quickTendrils: 2 }).speed - 174) < 1e-9);
  assert.equal(computeStats(HERO, { thickHide: 3 }).armor, 3);
});

test('computeStats with no passives keeps the old hero stats', () => {
  const s = computeStats(HERO, {});
  assert.equal(s.speed, 150);
  assert.equal(s.pickupRadius, 60);
  assert.equal(s.armor, 0);
  assert.equal(s.regen, 0);
  assert.equal(s.damageMul, 1);
  assert.equal(s.areaMul, 1);
});

test('a new world never offers newWeapon for clawSwipe (already owned)', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const cards = rollCards(createWorld({ seed }));
    assert.ok(!cards.some((c) => c.kind === 'newWeapon' && c.id === 'clawSwipe'), `seed ${seed}`);
  }
});

test('weaponUp of clawSwipe from level 1 to 2 says "Damage 12 → 16"', () => {
  let found = 0;
  for (let seed = 1; seed <= 200; seed++) {
    for (const c of rollCards(createWorld({ seed }))) {
      if (c.kind === 'weaponUp' && c.id === 'clawSwipe') {
        found++;
        assert.equal(c.from, 1);
        assert.equal(c.to, 2);
        assert.ok(c.text.includes('Damage 12 → 16'), c.text);
      }
    }
  }
  assert.ok(found > 0, 'no clawSwipe weaponUp card seen in 200 seeds');
});
