import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE_KEY, SHOP_MAX, defaultSave, loadSave, writeSave } from '../src/core/save.js';
import { DEFAULT_SETTINGS, saveSettings } from '../src/core/settings.js';

// In-memory stand-in for localStorage: strings only, no disk.
function fake(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    map,
  };
}

function throwing() {
  const fail = () => {
    throw new Error('storage unavailable');
  };
  return { getItem: fail, setItem: fail };
}

function withSave(obj) {
  return fake({ [SAVE_KEY]: JSON.stringify(obj) });
}

test('defaultSave is version 2 with empty progress', () => {
  assert.deepEqual(defaultSave(), {
    version: 2,
    settings: DEFAULT_SETTINGS,
    ichor: 0,
    shop: { vitality: 0, swiftness: 0, power: 0, magnetism: 0, recovery: 0, secondChance: 0 },
    records: { normal: { bestTime: 0, bestKills: 0, won: false }, bossRush: { bestFight: null } },
    seenHowTo: false,
  });
});

test('nothing saved gives the default save', () => {
  assert.deepEqual(loadSave(fake()), defaultSave());
});

test('version 1 save keeps settings and ichor and fills the rest with defaults', () => {
  const storage = withSave({ version: 1, settings: { master: 0.5, shake: false }, ichor: 40 });
  const loaded = loadSave(storage);
  assert.equal(loaded.version, 2);
  assert.equal(loaded.ichor, 40);
  assert.equal(loaded.settings.master, 0.5);
  assert.equal(loaded.settings.shake, false);
  assert.equal(loaded.settings.music, DEFAULT_SETTINGS.music);
  assert.deepEqual(loaded.shop, defaultSave().shop);
  assert.deepEqual(loaded.records, defaultSave().records);
  assert.equal(loaded.seenHowTo, false);
});

test('corrupt JSON gives the default save', () => {
  assert.deepEqual(loadSave(fake({ [SAVE_KEY]: '{oops' })), defaultSave());
});

test('a save that is not an object gives the default save', () => {
  assert.deepEqual(loadSave(fake({ [SAVE_KEY]: '[1,2]' })), defaultSave());
  assert.deepEqual(loadSave(fake({ [SAVE_KEY]: '5' })), defaultSave());
  assert.deepEqual(loadSave(fake({ [SAVE_KEY]: 'null' })), defaultSave());
});

test('shop levels are capped at the table maximum and unknown ids are dropped', () => {
  const loaded = loadSave(
    withSave({
      version: 2,
      shop: { vitality: 99, swiftness: -1, power: 'x', magnetism: 3, recovery: 2, secondChance: 2, cheat: 9 },
    }),
  );
  assert.deepEqual(loaded.shop, {
    vitality: SHOP_MAX.vitality,
    swiftness: 0,
    power: 0,
    magnetism: 3,
    recovery: 2,
    secondChance: 1,
  });
  assert.equal('cheat' in loaded.shop, false);
});

test('negative or non-number ichor becomes 0, and a fraction is rounded down', () => {
  assert.equal(loadSave(withSave({ ichor: -5 })).ichor, 0);
  assert.equal(loadSave(withSave({ ichor: 'lots' })).ichor, 0);
  assert.equal(loadSave(withSave({ ichor: 12.9 })).ichor, 12);
});

test('bad record values fall back per field', () => {
  const loaded = loadSave(
    withSave({
      version: 2,
      records: {
        normal: { bestTime: -3, bestKills: 'many', won: 'yes' },
        bossRush: { bestFight: 72.5 },
      },
    }),
  );
  assert.deepEqual(loaded.records, {
    normal: { bestTime: 0, bestKills: 0, won: false },
    bossRush: { bestFight: 72.5 },
  });
  const noFight = loadSave(withSave({ records: { bossRush: { bestFight: 'x' } } }));
  assert.equal(noFight.records.bossRush.bestFight, null);
});

test('reducedMotion is off by default, and a save without the key reads off', () => {
  assert.equal(DEFAULT_SETTINGS.reducedMotion, false);
  assert.equal(loadSave(withSave({ version: 2, settings: { master: 0.5 } })).settings.reducedMotion, false);
});

test('reducedMotion keeps a saved true, and a value that is not a boolean falls back to off', () => {
  assert.equal(loadSave(withSave({ settings: { reducedMotion: true } })).settings.reducedMotion, true);
  assert.equal(loadSave(withSave({ settings: { reducedMotion: 'yes' } })).settings.reducedMotion, false);
  assert.equal(loadSave(withSave({ settings: { reducedMotion: 1 } })).settings.reducedMotion, false);
});

test('a newer version keeps the fields it knows and its own version number', () => {
  const loaded = loadSave(withSave({ version: 9, ichor: 7, somethingNew: true }));
  assert.equal(loaded.version, 9);
  assert.equal(loaded.ichor, 7);
});

test('a newer save keeps its unknown top-level fields and version when this build writes it', () => {
  const loaded = loadSave(withSave({ version: 3, ichor: 10, achievements: { firstWin: true } }));
  const storage = fake();
  assert.equal(writeSave(storage, loaded), true);
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.deepEqual(stored.achievements, { firstWin: true });
  assert.equal(stored.version, 3);
  assert.equal(stored.ichor, 10);
});

test('unknown fields of a newer save survive a settings change too', () => {
  const storage = withSave({ version: 3, achievements: { firstWin: true } });
  assert.equal(saveSettings(storage, { ...DEFAULT_SETTINGS, master: 0.3 }), true);
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.deepEqual(stored.achievements, { firstWin: true });
  assert.equal(stored.version, 3);
  assert.equal(stored.settings.master, 0.3);
});

test('an unknown field named __proto__ in a newer save stays plain data', () => {
  const loaded = loadSave(withSave({ version: 3, ['__proto__']: { polluted: true } }));
  assert.equal(Object.getPrototypeOf(loaded), Object.prototype);
  assert.equal(loaded.polluted, undefined);
  assert.deepEqual(Object.getOwnPropertyDescriptor(loaded, '__proto__').value, { polluted: true });
});

test('a save from an older version drops unknown fields, as before', () => {
  const loaded = loadSave(withSave({ version: 2, achievements: { firstWin: true } }));
  assert.equal('achievements' in loaded, false);
  assert.equal(loaded.version, 2);
});

test('storage that throws: loadSave gives defaults and writeSave gives false', () => {
  assert.deepEqual(loadSave(throwing()), defaultSave());
  assert.equal(writeSave(throwing(), defaultSave()), false);
});

test('write then load gives back the same save', () => {
  const storage = fake();
  const save = defaultSave();
  save.ichor = 130;
  save.shop.vitality = 2;
  save.records.normal = { bestTime: 462.5, bestKills: 900, won: true };
  save.records.bossRush.bestFight = 71.2;
  save.seenHowTo = true;
  assert.equal(writeSave(storage, save), true);
  assert.deepEqual(loadSave(storage), save);
});

test('writeSave stores a clean save, not the bad values it was given', () => {
  const storage = fake();
  const bad = defaultSave();
  bad.ichor = -5;
  bad.shop.power = 50;
  assert.equal(writeSave(storage, bad), true);
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.equal(stored.version, 2);
  assert.equal(stored.ichor, 0);
  assert.equal(stored.shop.power, SHOP_MAX.power);
});
