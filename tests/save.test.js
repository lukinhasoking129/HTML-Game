import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE_KEY, SHOP_MAX, defaultSave, loadSave, today, writeSave } from '../src/core/save.js';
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

const FULL_SHOP = { vitality: 5, swiftness: 5, power: 5, magnetism: 3, recovery: 3, secondChance: 1 };
const WON = { normal: { bestTime: 480, bestKills: 3, won: true } };

test('today is the local date as YYYY-MM-DD', () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  assert.equal(today(), `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
});

test('defaultSave is version 3 with empty progress', () => {
  assert.deepEqual(defaultSave(), {
    version: 3,
    settings: DEFAULT_SETTINGS,
    ichor: 0,
    shop: { vitality: 0, swiftness: 0, power: 0, magnetism: 0, recovery: 0, secondChance: 0 },
    records: {
      normal: { bestTime: 0, bestKills: 0, won: false },
      hard: { bestTime: 0, bestKills: 0, won: false },
      bossRush: { bestFight: null },
      endless: { bestTime: 0, bestBosses: 0 },
    },
    seenHowTo: false,
    achievements: {},
    counters: { eliteKills: 0, evolvedWeapons: [] },
    cosmetics: { color: null, accessory: null, effect: null },
    startWeapon: null,
    noAdsPurchased: false,
    ads: { runsFinished: 0, runsSinceAd: 0 },
  });
});

test('defaultSave gives new objects each call', () => {
  const a = defaultSave();
  const b = defaultSave();
  a.achievements.firstWin = '2026-12-16';
  a.counters.evolvedWeapons.push('clawSwipe');
  a.cosmetics.color = 'red';
  a.records.hard.won = true;
  assert.deepEqual(b.achievements, {});
  assert.deepEqual(b.counters.evolvedWeapons, []);
  assert.equal(b.cosmetics.color, null);
  assert.equal(b.records.hard.won, false);
});

test('nothing saved gives the default save', () => {
  assert.deepEqual(loadSave(fake()), defaultSave());
});

test('version 1 save keeps settings and ichor and fills the rest with defaults', () => {
  const storage = withSave({ version: 1, settings: { master: 0.5, shake: false }, ichor: 40 });
  const loaded = loadSave(storage);
  assert.equal(loaded.version, 3);
  assert.equal(loaded.ichor, 40);
  assert.equal(loaded.settings.master, 0.5);
  assert.equal(loaded.settings.shake, false);
  assert.equal(loaded.settings.music, DEFAULT_SETTINGS.music);
  assert.deepEqual(loaded.shop, defaultSave().shop);
  assert.deepEqual(loaded.records, defaultSave().records);
  assert.equal(loaded.seenHowTo, false);
  assert.deepEqual(loaded.achievements, {});
});

test('a version 1 save with a win gets First Win', () => {
  const loaded = loadSave(withSave({ version: 1, ichor: 0, records: WON }));
  assert.deepEqual(loaded.achievements, { firstWin: today() });
  assert.equal(loaded.ichor, 100);
});

test('a save without a numeric version is read as old, so it gets the grants too', () => {
  assert.equal(loadSave(withSave({ ichor: 0, records: WON })).ichor, 100);
  assert.equal(loadSave(withSave({ version: 'x', ichor: 0, records: WON })).ichor, 100);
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
    hard: { bestTime: 0, bestKills: 0, won: false },
    bossRush: { bestFight: 72.5 },
    endless: { bestTime: 0, bestBosses: 0 },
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
  const loaded = loadSave(withSave({ version: 4, ichor: 10, futureThing: { level: 2 } }));
  const storage = fake();
  assert.equal(writeSave(storage, loaded), true);
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.deepEqual(stored.futureThing, { level: 2 });
  assert.equal(stored.version, 4);
  assert.equal(stored.ichor, 10);
});

test('unknown fields of a newer save survive a settings change too', () => {
  const storage = withSave({ version: 4, futureThing: { level: 2 } });
  assert.equal(saveSettings(storage, { ...DEFAULT_SETTINGS, master: 0.3 }), true);
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.deepEqual(stored.futureThing, { level: 2 });
  assert.equal(stored.version, 4);
  assert.equal(stored.settings.master, 0.3);
});

test('an unknown field named __proto__ in a newer save stays plain data', () => {
  const loaded = loadSave(withSave({ version: 4, ['__proto__']: { polluted: true } }));
  assert.equal(Object.getPrototypeOf(loaded), Object.prototype);
  assert.equal(loaded.polluted, undefined);
  assert.deepEqual(Object.getOwnPropertyDescriptor(loaded, '__proto__').value, { polluted: true });
});

test('a save from an older version drops unknown fields, as before', () => {
  const loaded = loadSave(withSave({ version: 2, mystery: true }));
  assert.equal('mystery' in loaded, false);
  assert.equal(loaded.version, 3);
});

test('a version 2 save keeps everything and gets First Win for a win', () => {
  const loaded = loadSave(withSave({ version: 2, ichor: 30, settings: { master: 0.5 }, records: WON }));
  assert.equal(loaded.ichor, 130);
  assert.equal(loaded.settings.master, 0.5);
  assert.equal(loaded.records.normal.won, true);
  assert.deepEqual(loaded.achievements, { firstWin: today() });
});

test('a version 2 save with a full shop gets Full Shop', () => {
  const loaded = loadSave(withSave({ version: 2, ichor: 0, shop: FULL_SHOP }));
  assert.deepEqual(loaded.achievements, { fullShop: today() });
  assert.equal(loaded.ichor, 50);
  assert.deepEqual(loaded.shop, FULL_SHOP);
});

test('a shop over the table maximum counts as full once it is cut to the maximum', () => {
  const loaded = loadSave(withSave({ version: 2, shop: { ...FULL_SHOP, vitality: 99, power: 50 } }));
  assert.deepEqual(loaded.achievements, { fullShop: today() });
});

test('a version 2 save with a win and a full shop gets both, 150 ichor in all', () => {
  const loaded = loadSave(withSave({ version: 2, ichor: 0, records: WON, shop: FULL_SHOP }));
  assert.deepEqual(loaded.achievements, { firstWin: today(), fullShop: today() });
  assert.equal(loaded.ichor, 150);
});

test('a version 2 save with a nearly full shop gets nothing', () => {
  const loaded = loadSave(withSave({ version: 2, ichor: 0, shop: { ...FULL_SHOP, secondChance: 0 } }));
  assert.deepEqual(loaded.achievements, {});
  assert.equal(loaded.ichor, 0);
});

test('loading, writing and loading again does not pay the grant twice', () => {
  const storage = withSave({ version: 2, ichor: 0, records: WON, shop: FULL_SHOP });
  const first = loadSave(storage);
  assert.equal(first.ichor, 150);
  assert.equal(writeSave(storage, first), true);
  const second = loadSave(storage);
  assert.equal(second.ichor, 150);
  assert.deepEqual(second.achievements, { firstWin: today(), fullShop: today() });
});

test('a version 3 save with a win and no First Win gets nothing on read', () => {
  const loaded = loadSave(withSave({ version: 3, ichor: 5, records: WON }));
  assert.deepEqual(loaded.achievements, {});
  assert.equal(loaded.ichor, 5);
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

test('a filled version 3 save survives write then load, every new field included', () => {
  const storage = fake();
  const save = defaultSave();
  save.ichor = 250;
  save.achievements = { firstWin: '2026-12-01', fullShop: '2026-12-16' };
  save.counters = { eliteKills: 12, evolvedWeapons: ['clawSwipe', 'gazeBeam'] };
  save.cosmetics = { color: 'red', accessory: 'horns', effect: null };
  save.records.hard = { bestTime: 300.5, bestKills: 80, won: true };
  save.records.endless = { bestTime: 900, bestBosses: 4 };
  assert.equal(writeSave(storage, save), true);
  assert.deepEqual(loadSave(storage), save);
});

test('bad values in the new fields fall back to their defaults', () => {
  const loaded = loadSave(
    withSave({
      version: 3,
      achievements: { firstWin: 5, fullShop: '2026/12/16', nope: '2026-12-16' },
      counters: { eliteKills: -3, evolvedWeapons: ['clawSwipe', 'clawSwipe', 'ghost', 5] },
      cosmetics: { color: 5, accessory: '', effect: {} },
      records: { hard: { bestTime: -1, bestKills: 'x', won: 'yes' }, endless: { bestTime: 'x', bestBosses: 2.7 } },
    }),
  );
  assert.deepEqual(loaded.achievements, {});
  assert.deepEqual(loaded.counters, { eliteKills: 0, evolvedWeapons: ['clawSwipe'] });
  assert.deepEqual(loaded.cosmetics, { color: null, accessory: null, effect: null });
  assert.deepEqual(loaded.records.hard, defaultSave().records.hard);
  assert.deepEqual(loaded.records.endless, { bestTime: 0, bestBosses: 2 });
});

test('containers of the new fields that are not objects fall back to their defaults', () => {
  const loaded = loadSave(withSave({ version: 3, achievements: 'x', counters: 'x', cosmetics: 'x' }));
  assert.deepEqual(loaded.achievements, {});
  assert.deepEqual(loaded.counters, { eliteKills: 0, evolvedWeapons: [] });
  assert.deepEqual(loaded.cosmetics, { color: null, accessory: null, effect: null });
});

test('writeSave stores a clean save, not the bad values it was given', () => {
  const storage = fake();
  const bad = defaultSave();
  bad.ichor = -5;
  bad.shop.power = 50;
  assert.equal(writeSave(storage, bad), true);
  const stored = JSON.parse(storage.map.get(SAVE_KEY));
  assert.equal(stored.version, 3);
  assert.equal(stored.ichor, 0);
  assert.equal(stored.shop.power, SHOP_MAX.power);
});

test('a version 2 save gets the Boss Rush and 1,000 kills achievements its records prove', () => {
  const records = { normal: { bestKills: 1000 }, bossRush: { bestFight: 80 } };
  const loaded = loadSave(withSave({ version: 2, ichor: 0, records }));
  assert.deepEqual(loaded.achievements, { bossRushWin: today(), thousandKills: today() });
  assert.equal(loaded.ichor, 175);
  assert.deepEqual(loadSave(withSave({ version: 2, records: { normal: { bestKills: 999 } } })).achievements, {});
});

test('noAdsPurchased and the ad counters survive write then load', () => {
  const storage = fake();
  const save = defaultSave();
  save.noAdsPurchased = true;
  save.ads = { runsFinished: 7, runsSinceAd: 2 };
  assert.equal(writeSave(storage, save), true);
  const loaded = loadSave(storage);
  assert.equal(loaded.noAdsPurchased, true);
  assert.deepEqual(loaded.ads, { runsFinished: 7, runsSinceAd: 2 });
});

test('only a real true turns noAdsPurchased on, and the ad counters become whole numbers of 0 or more', () => {
  const loaded = loadSave(withSave({ version: 3, noAdsPurchased: 'yes', ads: { runsFinished: -1, runsSinceAd: 2.7 } }));
  assert.equal(loaded.noAdsPurchased, false);
  assert.deepEqual(loaded.ads, { runsFinished: 0, runsSinceAd: 2 });
  const nulls = loadSave(withSave({ version: 3, noAdsPurchased: null, ads: { runsFinished: null, runsSinceAd: 'yes' } }));
  assert.equal(nulls.noAdsPurchased, false);
  assert.deepEqual(nulls.ads, { runsFinished: 0, runsSinceAd: 0 });
  assert.equal(loadSave(withSave({ version: 3, noAdsPurchased: 1 })).noAdsPurchased, false);
});

test('an ads field that is not an object falls back to the default counters', () => {
  assert.deepEqual(loadSave(withSave({ version: 3, ads: 'x' })).ads, { runsFinished: 0, runsSinceAd: 0 });
  assert.deepEqual(loadSave(withSave({ version: 3, ads: [1, 2] })).ads, { runsFinished: 0, runsSinceAd: 0 });
});

test('saving settings keeps noAdsPurchased and the ad counters', () => {
  const storage = withSave({ version: 3, noAdsPurchased: true, ads: { runsFinished: 4, runsSinceAd: 1 } });
  assert.equal(saveSettings(storage, { ...DEFAULT_SETTINGS, master: 0.4 }), true);
  const loaded = loadSave(storage);
  assert.equal(loaded.noAdsPurchased, true);
  assert.deepEqual(loaded.ads, { runsFinished: 4, runsSinceAd: 1 });
  assert.equal(loaded.settings.master, 0.4);
});
