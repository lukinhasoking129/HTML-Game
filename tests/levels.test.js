import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, WEAPON_ORDER, MAX_LEVEL, EVOLVED_LEVEL } from '../src/data/weapons.js';
import { EVOLVED_LEVEL as LABELS_EVOLVED_LEVEL, weaponName } from '../src/ui/labels.js';
import { createWorld } from '../src/game/world.js';
import { rollCards } from '../src/game/levelup.js';

test('the max level and the evolution level are defined once, in the weapon table', () => {
  assert.equal(MAX_LEVEL, 5);
  assert.equal(EVOLVED_LEVEL, MAX_LEVEL + 1);
  for (const id of WEAPON_ORDER) assert.equal(WEAPONS[id].levels.length, EVOLVED_LEVEL);
});

test('labels use the same evolution level', () => {
  assert.equal(LABELS_EVOLVED_LEVEL, EVOLVED_LEVEL);
  assert.equal(weaponName('clawSwipe', EVOLVED_LEVEL - 1), WEAPONS.clawSwipe.name);
  assert.equal(weaponName('clawSwipe', EVOLVED_LEVEL), WEAPONS.clawSwipe.evolution.name);
});

test('level-up offers the evolution from the max level to the evolution level', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: MAX_LEVEL };
  world.inventory.passives = { sharpBone: 1 };
  const evo = rollCards(world).find((c) => c.kind === 'evolution');
  assert.equal(evo.from, MAX_LEVEL);
  assert.equal(evo.to, EVOLVED_LEVEL);
});
