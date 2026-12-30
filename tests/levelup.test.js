import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { addXp, rollCards, applyCard, weaponDiff } from '../src/game/levelup.js';
import { computeStats } from '../src/data/passives.js';
import { HERO, xpToNext } from '../src/data/balance.js';
import { WEAPONS } from '../src/data/weapons.js';

test('weaponDiff boneOrbit 4 to 5 says "Always active"', () => {
  const lv = WEAPONS.boneOrbit.levels;
  assert.ok(weaponDiff(lv[3], lv[4]).includes('Always active'), weaponDiff(lv[3], lv[4]));
});

test('weaponDiff bloodNova 4 to 5 says "Second ring"', () => {
  const lv = WEAPONS.bloodNova.levels;
  assert.ok(weaponDiff(lv[3], lv[4]).includes('Second ring'), weaponDiff(lv[3], lv[4]));
});

test('weaponDiff tentacleLash 3 to 4 says "Adds two side lashes"', () => {
  const lv = WEAPONS.tentacleLash.levels;
  assert.ok(weaponDiff(lv[2], lv[3]).includes('Adds two side lashes'), weaponDiff(lv[2], lv[3]));
});

test('weaponDiff veinPools 2 to 3 says "Radius 45 → 58.5"', () => {
  const lv = WEAPONS.veinPools.levels;
  assert.ok(weaponDiff(lv[1], lv[2]).includes('Radius 45 → 58.5'), weaponDiff(lv[1], lv[2]));
});

test('applyCard with no pending level-up changes nothing', () => {
  const world = createWorld({ seed: 1 });
  applyCard(world, { kind: 'weaponUp', id: 'clawSwipe', from: 1, to: 2 });
  assert.equal(world.pendingLevelUps, 0);
  assert.equal(world.inventory.weapons.clawSwipe, 1);
  assert.equal(world.state, 'playing');
});

test('addXp(xpToNext(1) - 1) at level 1 gives no level', () => {
  const world = createWorld({ seed: 1 });
  assert.equal(addXp(world, xpToNext(1) - 1), 0);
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

test('with all weapons and passives at level 5, an evolution comes first, then only heal and ichor', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 5, gazeBeam: 5, boneOrbit: 5, tentacleLash: 5 };
  world.inventory.passives = { thickHide: 5, quickTendrils: 5, abyssalPull: 5, sharpBone: 5, manyEyes: 5, hunger: 5 };
  const cards = rollCards(world);
  assert.deepEqual(cards.map((c) => c.kind), ['evolution', 'heal', 'ichor']);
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

test('weaponUp of clawSwipe from level 1 to 2 says "Range 70 → 85"', () => {
  let found = 0;
  for (let seed = 1; seed <= 200; seed++) {
    for (const c of rollCards(createWorld({ seed }))) {
      if (c.kind === 'weaponUp' && c.id === 'clawSwipe') {
        found++;
        assert.equal(c.from, 1);
        assert.equal(c.to, 2);
        assert.equal(c.text, 'Range 70 → 85');
      }
    }
  }
  assert.ok(found > 0, 'no clawSwipe weaponUp card seen in 200 seeds');
});

test('weaponDiff clawSwipe 2 to 3 says "Damage 15 → 18"', () => {
  const lv = WEAPONS.clawSwipe.levels;
  assert.ok(weaponDiff(lv[1], lv[2]).includes('Damage 15 → 18'), weaponDiff(lv[1], lv[2]));
});

test('Sharp Bone and Weak Spots are not offered before 1:30, and are from then on', () => {
  const offered = (time) => {
    const seen = new Set();
    for (let seed = 1; seed <= 200; seed++) {
      const world = createWorld({ seed });
      world.time = time;
      for (const c of rollCards(world)) seen.add(c.id);
    }
    return ['sharpBone', 'weakSpots'].filter((id) => seen.has(id));
  };
  assert.deepEqual(offered(0), []);
  assert.deepEqual(offered(89.9), []);
  assert.deepEqual(offered(90), ['sharpBone', 'weakSpots']);
});
