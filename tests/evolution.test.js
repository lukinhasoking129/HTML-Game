import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createWorld } from '../src/game/world.js';
import { rollCards, applyCard, grantCard, evolutionsReady } from '../src/game/levelup.js';
import { spawnItem, updateItems } from '../src/game/items.js';
import { updateWeapons } from '../src/game/weapons/index.js';
import { WEAPONS } from '../src/data/weapons.js';
import { PASSIVES } from '../src/data/passives.js';
import { ITEMS } from '../src/data/items.js';
import { weaponName, weaponIconSrc, cardIconSrc, chestToastText } from '../src/ui/labels.js';

const SEEDS = 200;
const DT = 1 / 60;

const EXPECTED_LEVEL6 = {
  clawSwipe: { cooldown: 0.75, damage: 30, range: 100, arcDeg: 360, knockback: 160, backSwing: false },
  gazeBeam: { cooldown: 1.0, damage: 26, length: 420, width: 18, beams: 5 },
  boneOrbit: {
    shards: 6, radius: 80, degPerSec: 180, damage: 16, hitCooldown: 0.5, shardRadius: 10,
    knockback: 40, active: 4, off: 0, blockShots: true,
  },
  tentacleLash: { cooldown: 0.8, damage: 28, length: 224, width: 30, knockback: 60, vertical: true, diagonals: true },
  bloodNova: {
    cooldown: 2.2, damage: 40, radius: 168, knockback: 320, rings: 2, growTime: 0.35, healPerHit: 1, healCap: 10,
  },
  veinPools: { cooldown: 2.5, damage: 14, radius: 70, duration: 4, tick: 0.5, pools: 4, pull: 60 },
};

const EXPECTED_EVOLUTION = {
  clawSwipe: { id: 'rendingTalons', name: 'Rending Talons', passive: 'sharpBone' },
  gazeBeam: { id: 'thousandGaze', name: 'Thousand Gaze', passive: 'manyEyes' },
  boneOrbit: { id: 'ossuaryWard', name: 'Ossuary Ward', passive: 'thickHide' },
  tentacleLash: { id: 'writhingMass', name: 'Writhing Mass', passive: 'quickTendrils' },
  bloodNova: { id: 'crimsonTide', name: 'Crimson Tide', passive: 'hunger' },
  veinPools: { id: 'abyssalMaw', name: 'Abyssal Maw', passive: 'abyssalPull' },
};

// Hands of three cards drawn for each seed, after `setup` has changed the world's inventory.
function handsFor(setup) {
  const hands = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const world = createWorld({ seed });
    setup(world);
    hands.push(rollCards(world, 3));
  }
  return hands;
}

function setInventory(weapons, passives) {
  return (world) => {
    world.inventory.weapons = { ...weapons };
    world.inventory.passives = { ...passives };
  };
}

test('level 6 has the exact stats for each weapon', () => {
  for (const id of Object.keys(EXPECTED_LEVEL6)) {
    assert.equal(WEAPONS[id].levels.length, 6, `${id} has 6 levels`);
    assert.deepEqual(WEAPONS[id].levels[5], EXPECTED_LEVEL6[id], id);
  }
});

test('each weapon has its evolution with the exact id, name and partner passive, and each passive is used once', () => {
  const passives = [];
  for (const id of Object.keys(EXPECTED_EVOLUTION)) {
    const evo = WEAPONS[id].evolution;
    assert.equal(evo.id, EXPECTED_EVOLUTION[id].id, id);
    assert.equal(evo.name, EXPECTED_EVOLUTION[id].name, id);
    assert.equal(evo.passive, EXPECTED_EVOLUTION[id].passive, id);
    assert.ok(PASSIVES[evo.passive], `${id} partner passive exists`);
    assert.equal(typeof evo.blurb, 'string', `${id} has a blurb`);
    passives.push(evo.passive);
  }
  assert.equal(new Set(passives).size, 6);
});

test('evolutionsReady needs level 5 and the partner passive', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 5, gazeBeam: 4 };
  world.inventory.passives = { sharpBone: 1, manyEyes: 1 };
  assert.deepEqual(evolutionsReady(world), ['clawSwipe']);
  world.inventory.passives = {};
  assert.deepEqual(evolutionsReady(world), []);
});

test('a level 5 weapon without its partner passive gets no evolution card', () => {
  const hands = handsFor(setInventory({ clawSwipe: 5 }, {}));
  for (const hand of hands) {
    assert.equal(hand.length, 3);
    assert.ok(hand.every((c) => c.kind !== 'evolution'));
  }
});

test('a level 5 weapon with its partner passive always gets the evolution card first', () => {
  const hands = handsFor(setInventory({ clawSwipe: 5 }, { sharpBone: 1 }));
  for (const hand of hands) {
    assert.equal(hand.length, 3);
    const evo = hand[0];
    assert.equal(evo.kind, 'evolution');
    assert.equal(evo.id, 'clawSwipe');
    assert.equal(evo.from, 5);
    assert.equal(evo.to, 6);
    assert.equal(evo.name, 'Rending Talons');
    assert.equal(evo.text, WEAPONS.clawSwipe.evolution.blurb);
  }
});

test('a weapon at level 6 is never upgraded again or evolved again', () => {
  const hands = handsFor(setInventory({ clawSwipe: 6 }, { sharpBone: 1 }));
  for (const hand of hands) {
    for (const c of hand) {
      assert.notEqual(c.kind, 'evolution');
      assert.ok(!(c.kind === 'weaponUp' && c.id === 'clawSwipe'), 'no weaponUp for a level 6 weapon');
    }
  }
});

test('weapon upgrades stop at level 5', () => {
  const hands = handsFor(setInventory({ clawSwipe: 4, gazeBeam: 5 }, {}));
  let upgrades = 0;
  for (const hand of hands) {
    for (const c of hand) {
      if (c.kind !== 'weaponUp') continue;
      upgrades++;
      assert.ok(c.to <= 5, `${c.id} upgrades to ${c.to}`);
    }
  }
  assert.ok(upgrades > 0, 'clawSwipe 4 to 5 is still offered');
});

test('two evolutions ready: one evolution card, and the other two cards never repeat a weapon', () => {
  const hands = handsFor(setInventory({ clawSwipe: 5, gazeBeam: 5 }, { sharpBone: 1, manyEyes: 1 }));
  const chosen = new Set();
  for (const hand of hands) {
    assert.equal(hand.length, 3);
    assert.equal(hand.filter((c) => c.kind === 'evolution').length, 1);
    assert.equal(hand[0].kind, 'evolution');
    chosen.add(hand[0].id);
    const ids = hand.map((c) => c.id).filter((id) => id !== undefined);
    assert.equal(new Set(ids).size, ids.length, `repeated id in ${ids.join(', ')}`);
  }
  assert.deepEqual([...chosen].sort(), ['clawSwipe', 'gazeBeam']);
});

test('a chest with an evolution ready grants the evolution and still 25 Ichor', () => {
  const world = createWorld({ seed: 3 });
  world.inventory.weapons = { clawSwipe: 5 };
  world.inventory.passives = { sharpBone: 1 };
  const chest = spawnItem(world, 'chest', world.player.x, world.player.y);
  updateItems(world, DT);
  assert.equal(world.inventory.weapons.clawSwipe, 6);
  assert.equal(world.ichor, ITEMS.chest.ichor);
  assert.equal(world.events.find((e) => e.type === 'chest').card.kind, 'evolution');
  assert.ok(!world.items.items.includes(chest), 'chest was collected');
});

test('a chest without an evolution ready grants a normal card and the same Ichor', () => {
  const world = createWorld({ seed: 3 });
  world.inventory.weapons = { clawSwipe: 5 };
  world.inventory.passives = {};
  spawnItem(world, 'chest', world.player.x, world.player.y);
  updateItems(world, DT);
  assert.notEqual(world.events.find((e) => e.type === 'chest').card.kind, 'evolution');
  assert.equal(world.ichor, ITEMS.chest.ichor);
});

test('a weapon card says which passive it evolves with', () => {
  const hands = handsFor(setInventory({ clawSwipe: 1 }, {}));
  let found = 0;
  for (const hand of hands) {
    for (const c of hand) {
      if (c.kind !== 'newWeapon' && c.kind !== 'weaponUp') continue;
      const evo = WEAPONS[c.id].evolution;
      assert.equal(c.hint, `Evolves with ${PASSIVES[evo.passive].name}`, c.id);
      found++;
    }
  }
  assert.ok(found > 0, 'weapon cards were drawn');
});

// Sharp Bone is only offered once the run is far enough along.
const late = (weapons) => (world) => {
  setInventory(weapons, {})(world);
  world.time = PASSIVES.sharpBone.from;
};

test('a passive card says which weapon it evolves, only when that weapon is owned', () => {
  const owned = handsFor(late({ clawSwipe: 2 }));
  let withHint = 0;
  for (const hand of owned) {
    for (const c of hand) {
      if (c.kind !== 'newPassive' || c.id !== 'sharpBone') continue;
      assert.equal(c.hint, 'Evolves Claw Swipe');
      withHint++;
    }
  }
  assert.ok(withHint > 0, 'sharpBone was drawn with Claw Swipe owned');

  const notOwned = handsFor(late({ gazeBeam: 2 }));
  let withoutHint = 0;
  for (const hand of notOwned) {
    for (const c of hand) {
      if (c.kind !== 'newPassive' || c.id !== 'sharpBone') continue;
      assert.equal(c.hint, undefined);
      withoutHint++;
    }
  }
  assert.ok(withoutHint > 0, 'sharpBone was drawn without Claw Swipe');
});

test('grantCard and applyCard on an evolution card set level 6 and close the level-up', () => {
  const world = createWorld({ seed: 5 });
  world.inventory.weapons = { clawSwipe: 5 };
  world.inventory.passives = { sharpBone: 1 };
  world.pendingLevelUps = 1;
  world.state = 'levelup';
  const card = rollCards(world, 3)[0];
  applyCard(world, card);
  assert.equal(world.inventory.weapons.clawSwipe, 6);
  assert.equal(world.pendingLevelUps, 0);
  assert.equal(world.state, 'playing');
  assert.ok(rollCards(world, 3).every((c) => c.id !== 'clawSwipe'), 'an evolved weapon is not offered again');
});

test('grantCard alone sets level 6 without touching the level-up queue', () => {
  const world = createWorld({ seed: 5 });
  world.inventory.weapons = { veinPools: 5 };
  world.inventory.passives = { abyssalPull: 1 };
  world.pendingLevelUps = 1;
  grantCard(world, { kind: 'evolution', id: 'veinPools', from: 5, to: 6, name: 'Abyssal Maw', text: '' });
  assert.equal(world.inventory.weapons.veinPools, 6);
  assert.equal(world.pendingLevelUps, 1);
});

test('updateWeapons fires a level 6 weapon on its level 6 cooldown', () => {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { clawSwipe: 6 };
  updateWeapons(world, 1);
  // With no foe the swipe still fires and keeps the rest of the timer: 1 s minus the 0.75 s level 6 cooldown.
  assert.ok(Math.abs(world.weaponTimers.clawSwipe - 0.25) < 1e-9, `timer ${world.weaponTimers.clawSwipe}`);
});

test('weaponName and weaponIconSrc switch to the evolved name and icon at level 6', () => {
  assert.equal(weaponName('clawSwipe', 5), 'Claw Swipe');
  assert.equal(weaponName('clawSwipe', 6), 'Rending Talons');
  assert.equal(weaponIconSrc('clawSwipe', 5), 'assets/icons/clawSwipe.svg');
  assert.equal(weaponIconSrc('clawSwipe', 6), 'assets/icons/rendingTalons.svg');
});

test('every weapon names its evolved icon file after the evolution id', () => {
  for (const id of Object.keys(EXPECTED_EVOLUTION)) {
    const src = weaponIconSrc(id, 6);
    assert.equal(src, `assets/icons/${EXPECTED_EVOLUTION[id].id}.svg`, id);
    assert.ok(fs.existsSync(new URL(`../${src}`, import.meta.url)), `${src} is on disk`);
  }
});

test('cardIconSrc gives an evolution card the evolved icon', () => {
  assert.equal(cardIconSrc({ kind: 'evolution', id: 'gazeBeam', from: 5, to: 6 }), 'assets/icons/thousandGaze.svg');
});

test('chestToastText names the evolved weapon at level 6', () => {
  const card = { kind: 'evolution', id: 'clawSwipe', from: 5, to: 6, name: 'Rending Talons', text: '' };
  assert.deepEqual(chestToastText(card), ['CHEST · Rending Talons LV 6', `+${ITEMS.chest.ichor} ICHOR`]);
});

test('a passive card gives no hint once its weapon has evolved', () => {
  let seen = 0;
  for (const hand of handsFor(setInventory({ clawSwipe: 6 }, { sharpBone: 1 }))) {
    for (const c of hand) {
      if (c.id !== 'sharpBone') continue;
      assert.equal(c.hint, undefined);
      seen++;
    }
  }
  assert.ok(seen > 0, 'sharpBone was drawn with Rending Talons owned');
});
