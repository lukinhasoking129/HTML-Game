import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chestToastText, hudSlots, cardIconSrc } from '../src/ui/labels.js';
import { ITEMS } from '../src/data/items.js';

test('chestToastText for a weapon card shows the name and the new level', () => {
  const card = { kind: 'weaponUp', id: 'boneOrbit', name: 'Bone Orbit', from: 2, to: 3, text: '' };
  assert.deepEqual(chestToastText(card), ['CHEST · Bone Orbit LV 3', `+${ITEMS.chest.ichor} ICHOR`]);
});

test('chestToastText for a passive card shows the name and level', () => {
  const card = { kind: 'newPassive', id: 'thickHide', name: 'Thick Hide', from: 0, to: 1, text: '' };
  assert.deepEqual(chestToastText(card), ['CHEST · Thick Hide LV 1', `+${ITEMS.chest.ichor} ICHOR`]);
});

test('chestToastText for heal and ichor cards shows only the card name', () => {
  assert.deepEqual(chestToastText({ kind: 'heal', name: 'Heal', text: '' }), ['CHEST · Heal', `+${ITEMS.chest.ichor} ICHOR`]);
  assert.deepEqual(chestToastText({ kind: 'ichor', name: '+15 Ichor', text: '' }), ['CHEST · +15 Ichor', `+${ITEMS.chest.ichor} ICHOR`]);
});

test('hudSlots gives weapons first, then passives, in insertion order, with null for empty slots', () => {
  const slots = hudSlots({ weapons: { clawSwipe: 1, gazeBeam: 2 }, passives: { hunger: 3 } });
  assert.equal(slots.length, 8);
  assert.deepEqual(slots[0], { id: 'clawSwipe', level: 1, kind: 'weapon' });
  assert.deepEqual(slots[1], { id: 'gazeBeam', level: 2, kind: 'weapon' });
  assert.equal(slots[2], null);
  assert.equal(slots[3], null);
  assert.deepEqual(slots[4], { id: 'hunger', level: 3, kind: 'passive' });
  assert.deepEqual(slots.slice(5), [null, null, null]);
});

test('hudSlots keeps at most four weapons and four passives', () => {
  const weapons = { a: 1, b: 1, c: 1, d: 1, e: 1 };
  const passives = { p1: 1, p2: 1, p3: 1, p4: 1, p5: 1 };
  const slots = hudSlots({ weapons, passives });
  assert.equal(slots.length, 8);
  assert.deepEqual(slots.slice(0, 4).map((s) => s.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(slots.slice(4).map((s) => s.id), ['p1', 'p2', 'p3', 'p4']);
  assert.ok(slots.slice(0, 4).every((s) => s.kind === 'weapon'));
  assert.ok(slots.slice(4).every((s) => s.kind === 'passive'));
});

test('hudSlots skips zero-level entries', () => {
  const slots = hudSlots({ weapons: { clawSwipe: 0, gazeBeam: 1 }, passives: {} });
  assert.deepEqual(slots[0], { id: 'gazeBeam', level: 1, kind: 'weapon' });
  assert.equal(slots.filter((s) => s === null).length, 7);
});

test('hudSlots of an empty inventory is eight nulls', () => {
  assert.deepEqual(hudSlots({ weapons: {}, passives: {} }), [null, null, null, null, null, null, null, null]);
});

test('cardIconSrc uses the item icons for heal and ichor, and the id icon for the rest', () => {
  assert.equal(cardIconSrc({ kind: 'heal' }), 'assets/item-heal.svg');
  assert.equal(cardIconSrc({ kind: 'ichor' }), 'assets/item-ichor.svg');
  assert.equal(cardIconSrc({ kind: 'weaponUp', id: 'boneOrbit' }), 'assets/icons/boneOrbit.svg');
  assert.equal(cardIconSrc({ kind: 'newPassive', id: 'hunger' }), 'assets/icons/hunger.svg');
});

test('cardIconSrc of a boon card uses the icon the boon carries', () => {
  assert.equal(cardIconSrc({ kind: 'boon', id: 'smallHp', icon: 'assets/icons/thickHide.svg' }), 'assets/icons/thickHide.svg');
});
