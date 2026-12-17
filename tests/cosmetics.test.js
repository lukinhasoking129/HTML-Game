import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { COLORS, ACCESSORIES, EFFECTS, equippedColor, equippedAccessory, equippedEffect, recolor } from '../src/data/cosmetics.js';
import { ACHIEVEMENTS } from '../src/data/achievements.js';

const HEX = /#[0-9a-f]{6}\b/gi;
const heroFiles = [
  'assets/hero.svg',
  'assets/hero-blink.svg',
  ...readdirSync(new URL('../assets/parts/hero', import.meta.url), { recursive: true })
    .filter((f) => f.endsWith('.svg'))
    .map((f) => 'assets/parts/hero/' + f.replaceAll('\\', '/')),
];
const heroText = Object.fromEntries(heroFiles.map((f) => [f, readFileSync(new URL('../' + f, import.meta.url), 'utf8')]));
const tokens = (text) => text.match(HEX) ?? [];
const stripColours = (text) => text.replace(HEX, '#');

for (const [id, color] of Object.entries(COLORS)) {
  test(`${id}: recolour changes only the listed colours and keeps the rest of each hero SVG`, () => {
    for (const file of heroFiles) {
      const before = heroText[file];
      const after = recolor(before, color.swap);
      const orig = tokens(before);
      const out = tokens(after);
      assert.equal(out.length, orig.length, file);
      orig.forEach((hex, i) => {
        const key = hex.toLowerCase();
        const expected = Object.hasOwn(color.swap, key) ? color.swap[key] : key;
        assert.equal(out[i].toLowerCase(), expected, `${file}, colour ${i}`);
      });
      assert.equal(stripColours(after), stripColours(before), file);
    }
  });

  test(`${id}: no original colour of the table is left in the hero SVGs`, () => {
    for (const file of heroFiles) {
      const out = tokens(recolor(heroText[file], color.swap)).map((t) => t.toLowerCase());
      for (const key of Object.keys(color.swap)) assert.ok(!out.includes(key), `${file} still has ${key}`);
    }
  });

  test(`${id}: every colour of the table appears in some hero SVG`, () => {
    const all = heroFiles.map((f) => heroText[f].toLowerCase()).join('\n');
    for (const key of Object.keys(color.swap)) assert.ok(all.includes(key), `${key} is not in the hero SVGs`);
  });
}

test('each colour unlocks through an existing achievement that names it', () => {
  for (const [id, color] of Object.entries(COLORS)) {
    assert.ok(Object.hasOwn(ACHIEVEMENTS, color.unlock), `${id} unlock ${color.unlock}`);
    assert.equal(ACHIEVEMENTS[color.unlock].unlocks, `${color.name} color`, id);
  }
});

test('recolor matches colours in any letter case and does not chain swaps', () => {
  const swap = { '#aaaaaa': '#bbbbbb', '#bbbbbb': '#cccccc' };
  assert.equal(recolor('#AAAAAA #bbbbbb', swap), '#bbbbbb #cccccc');
  assert.equal(recolor('<svg fill="#AbCdEf"/>', null), '<svg fill="#AbCdEf"/>');
});

const EARNED = Object.fromEntries(Object.keys(ACHIEVEMENTS).map((id) => [id, '2026-01-01']));

test('equippedColor gives nothing when no colour is chosen', () => {
  assert.equal(equippedColor({ cosmetics: { color: null }, achievements: EARNED }), null);
});

test('equippedColor rejects ids that are not colours, including inherited property names', () => {
  for (const id of ['nope', 'toString', '__proto__', 'constructor']) {
    assert.equal(equippedColor({ cosmetics: { color: id }, achievements: EARNED }), null, id);
  }
});

test('equippedColor withholds a colour whose achievement is not earned', () => {
  assert.equal(equippedColor({ cosmetics: { color: 'wine' }, achievements: {} }), null);
});

test('equippedColor gives an earned colour and leaves the save unchanged', () => {
  const save = { cosmetics: { color: 'wine', accessory: null, effect: null }, achievements: { thousandKills: '2026-01-01' } };
  const copy = structuredClone(save);
  assert.equal(equippedColor(save), 'wine');
  assert.deepEqual(save, copy);
});

test('each accessory unlocks through an existing achievement that names it', () => {
  for (const [id, accessory] of Object.entries(ACCESSORIES)) {
    assert.ok(Object.hasOwn(ACHIEVEMENTS, accessory.unlock), `${id} unlock ${accessory.unlock}`);
    assert.equal(ACHIEVEMENTS[accessory.unlock].unlocks, accessory.name, id);
  }
});

test('equippedAccessory gives nothing when no accessory is chosen, or the save has no cosmetics', () => {
  assert.equal(equippedAccessory({ cosmetics: { accessory: null }, achievements: EARNED }), null);
  assert.equal(equippedAccessory({ achievements: EARNED }), null);
});

test('equippedAccessory rejects ids that are not accessories, including colours and inherited names', () => {
  for (const id of ['nope', 'wine', 'toString', '__proto__', 'constructor']) {
    assert.equal(equippedAccessory({ cosmetics: { accessory: id }, achievements: EARNED }), null, id);
  }
});

test('equippedAccessory withholds an accessory whose achievement is not earned', () => {
  assert.equal(equippedAccessory({ cosmetics: { accessory: 'horns' }, achievements: {} }), null);
  assert.equal(equippedAccessory({ cosmetics: { accessory: 'boneCrown' }, achievements: { endless20: '2026-01-01' } }), null);
});

test('equippedAccessory gives an earned accessory and leaves the save unchanged', () => {
  const save = { cosmetics: { color: null, accessory: 'boneCrown', effect: null }, achievements: { fourPassives: '2026-01-01' } };
  const copy = structuredClone(save);
  assert.equal(equippedAccessory(save), 'boneCrown');
  assert.deepEqual(save, copy);
});

test('each effect unlocks through an existing achievement', () => {
  assert.deepEqual(Object.keys(EFFECTS), ['wineClaw', 'inkTrail', 'boneBurst']);
  for (const [id, effect] of Object.entries(EFFECTS)) {
    assert.ok(Object.hasOwn(ACHIEVEMENTS, effect.unlock), `${id} unlock ${effect.unlock}`);
  }
});

test('equippedEffect gives nothing when no effect is chosen, or the save has no cosmetics', () => {
  assert.equal(equippedEffect({ cosmetics: { effect: null }, achievements: EARNED }), null);
  assert.equal(equippedEffect({ achievements: EARNED }), null);
});

test('equippedEffect rejects ids that are not effects, including colours, accessories and inherited names', () => {
  for (const id of ['nope', 'wine', 'horns', 'toString', '__proto__', 'constructor']) {
    assert.equal(equippedEffect({ cosmetics: { effect: id }, achievements: EARNED }), null, id);
  }
});

test('equippedEffect withholds an effect whose achievement is not earned', () => {
  assert.equal(equippedEffect({ cosmetics: { effect: 'boneBurst' }, achievements: {} }), null);
  assert.equal(equippedEffect({ cosmetics: { effect: 'wineClaw' }, achievements: { bareWin: '2026-01-01' } }), null);
});

test('equippedEffect gives an earned effect and leaves the save unchanged', () => {
  const save = { cosmetics: { color: null, accessory: null, effect: 'boneBurst' }, achievements: { bareWin: '2026-01-01' } };
  const copy = structuredClone(save);
  assert.equal(equippedEffect(save), 'boneBurst');
  assert.deepEqual(save, copy);
});
