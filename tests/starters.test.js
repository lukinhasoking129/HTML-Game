import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openEvolved, openStarters, starterOf } from '../src/data/starters.js';
import { WEAPONS, WEAPON_ORDER } from '../src/data/weapons.js';
import { SAVE_KEY, defaultSave, loadSave } from '../src/core/save.js';
import { createWorld, stepWorld } from '../src/game/world.js';

const VIEW = { w: 1920, h: 1080, zoom: 1, dpr: 1 };

test('a new save starts with the claw or the beam, and the claw is the one picked', () => {
  assert.deepEqual(openStarters(defaultSave()), ['clawSwipe', 'gazeBeam']);
  assert.equal(starterOf(defaultSave()), 'clawSwipe');
});

test('evolving a weapon once opens it; the open ones are not announced again', () => {
  const save = defaultSave();
  assert.deepEqual(openEvolved(save, ['bloodNova', 'clawSwipe']), ['bloodNova']);
  assert.deepEqual(openEvolved(save, ['bloodNova']), []);
  assert.deepEqual(save.counters.evolvedWeapons, ['bloodNova', 'clawSwipe']);
  assert.ok(openStarters(save).includes('bloodNova'));
});

test('a picked weapon that is not open, or does not exist, falls back to the claw', () => {
  assert.equal(starterOf({ ...defaultSave(), startWeapon: 'veinPools' }), 'clawSwipe');
  assert.equal(starterOf({ ...defaultSave(), startWeapon: 'gazeBeam' }), 'gazeBeam');
  const read = (startWeapon) => loadSave({ getItem: () => JSON.stringify({ ...defaultSave(), startWeapon }), setItem() {} }).startWeapon;
  assert.equal(read('gazeBeam'), 'gazeBeam');
  assert.equal(read('ghost'), null);
  assert.equal(read(7), null);
  assert.ok(SAVE_KEY);
});

test('a run starts with only the weapon picked, and each one hits a foe in the first seconds', () => {
  for (const id of WEAPON_ORDER) {
    const world = createWorld({ seed: 5, view: VIEW, weapon: id });
    assert.deepEqual(world.inventory.weapons, { [id]: 1 }, id);
    world.invincible = true;
    for (let i = 0; i < 60 * 20 && !(world.stats.damageByWeapon[id] > 0); i++) stepWorld(world, 1 / 60, { x: 0, y: 0 }, { ignoreLevelUp: true });
    assert.ok(world.stats.damageByWeapon[id] > 0, `${WEAPONS[id].name} never hit`);
  }
});
