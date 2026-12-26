import { ACHIEVEMENTS } from '../data/achievements.js';
import { WEAPONS } from '../data/weapons.js';

// The single save: options, progress and records, all under one localStorage key.
export const SAVE_KEY = 'abyss-gazer-save';
export const SAVE_VERSION = 3;

export const DEFAULT_SETTINGS = Object.freeze({
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  muted: false,
  shake: true,
  reducedMotion: false,
  damageNumbers: true,
  atmosphere: true, // mist, shadows and light on the arena floor; off is lighter on a weak computer
  showFps: false,
});

// Maximum level per shop item. Kept here so a save can't go above the table.
export const SHOP_MAX = Object.freeze({
  vitality: 5,
  swiftness: 5,
  power: 5,
  magnetism: 3,
  recovery: 3,
  secondChance: 1,
});

const VOLUME_KEYS = ['master', 'music', 'sfx'];
const BOOLEAN_KEYS = ['muted', 'shake', 'reducedMotion', 'damageNumbers', 'atmosphere', 'showFps'];

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    settings: { ...DEFAULT_SETTINGS },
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
    startWeapon: null, // the last starting weapon picked; null is the claw
    noAdsPurchased: false,
    ads: { runsFinished: 0, runsSinceAd: 0 },
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isVolume = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// A non-negative finite number, or the fallback for anything else.
function num(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

// Local calendar date. toISOString is UTC, so it can name the next day late in the evening.
export function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function cleanSettings(saved) {
  const out = { ...DEFAULT_SETTINGS };
  if (!isObject(saved)) return out;
  for (const key of VOLUME_KEYS) if (isVolume(saved[key])) out[key] = saved[key];
  for (const key of BOOLEAN_KEYS) if (typeof saved[key] === 'boolean') out[key] = saved[key];
  return out;
}

function cleanAchievements(saved) {
  const out = {};
  if (!isObject(saved)) return out;
  for (const id of Object.keys(ACHIEVEMENTS)) {
    if (typeof saved[id] === 'string' && DATE_RE.test(saved[id])) out[id] = saved[id];
  }
  return out;
}

function cleanCounters(saved) {
  const out = { eliteKills: 0, evolvedWeapons: [] };
  if (!isObject(saved)) return out;
  out.eliteKills = Math.floor(num(saved.eliteKills));
  if (Array.isArray(saved.evolvedWeapons)) {
    out.evolvedWeapons = [...new Set(saved.evolvedWeapons.filter((id) => Object.hasOwn(WEAPONS, id)))];
  }
  return out;
}

function cleanCosmetics(saved) {
  const out = { color: null, accessory: null, effect: null };
  if (!isObject(saved)) return out;
  for (const key of Object.keys(out)) {
    if (typeof saved[key] === 'string' && saved[key] !== '') out[key] = saved[key];
  }
  return out;
}

// Run counts for the ad rules. Each is a whole number of 0 or more.
function cleanAds(saved) {
  const out = { runsFinished: 0, runsSinceAd: 0 };
  if (!isObject(saved)) return out;
  out.runsFinished = Math.floor(num(saved.runsFinished));
  out.runsSinceAd = Math.floor(num(saved.runsSinceAd));
  return out;
}

// The bests of one mode: a normal run and a Hard run have the same fields.
function cleanRun(run) {
  return { bestTime: num(run.bestTime), bestKills: Math.floor(num(run.bestKills)), won: run.won === true };
}

const KNOWN_KEYS = new Set([
  'version', 'settings', 'ichor', 'shop', 'records', 'seenHowTo', 'achievements', 'counters', 'cosmetics',
  'startWeapon', 'noAdsPurchased', 'ads',
]);

// Turns any parsed value into a valid save: bad fields fall back to their default, unknown fields are dropped.
// Older versions are read the same way, so a v1 save keeps its settings and ichor.
// A newer version keeps its own version number and its unknown top-level fields, so writing it back loses nothing.
function cleanSave(raw) {
  const out = defaultSave();
  if (!isObject(raw)) return out;
  if (Number.isFinite(raw.version) && raw.version > SAVE_VERSION) {
    out.version = raw.version;
    for (const key of Object.keys(raw)) {
      // defineProperty, not assignment, so a key named __proto__ stays plain data.
      if (!KNOWN_KEYS.has(key)) Object.defineProperty(out, key, { value: raw[key], enumerable: true, writable: true, configurable: true });
    }
  }
  out.settings = cleanSettings(raw.settings);
  out.ichor = Math.floor(num(raw.ichor));
  if (isObject(raw.shop)) {
    for (const id of Object.keys(SHOP_MAX)) {
      out.shop[id] = Math.min(SHOP_MAX[id], Math.floor(num(raw.shop[id])));
    }
  }
  if (isObject(raw.records)) {
    for (const mode of ['normal', 'hard']) {
      if (isObject(raw.records[mode])) out.records[mode] = cleanRun(raw.records[mode]);
    }
    const bossRush = raw.records.bossRush;
    if (isObject(bossRush)) out.records.bossRush.bestFight = num(bossRush.bestFight, null);
    const endless = raw.records.endless;
    if (isObject(endless)) {
      out.records.endless = { bestTime: num(endless.bestTime), bestBosses: Math.floor(num(endless.bestBosses)) };
    }
  }
  out.seenHowTo = raw.seenHowTo === true;
  out.achievements = cleanAchievements(raw.achievements);
  out.counters = cleanCounters(raw.counters);
  out.cosmetics = cleanCosmetics(raw.cosmetics);
  if (typeof raw.startWeapon === 'string' && Object.hasOwn(WEAPONS, raw.startWeapon)) out.startWeapon = raw.startWeapon;
  out.noAdsPurchased = raw.noAdsPurchased === true;
  out.ads = cleanAds(raw.ads);
  return out;
}

// Stamps an achievement with today's date and pays its Ichor. False when it was already earned.
export function grantAchievement(save, id) {
  if (save.achievements[id]) return false;
  save.achievements[id] = today();
  save.ichor += ACHIEVEMENTS[id].ichor;
  return true;
}

export function isShopFull(shop) {
  return Object.keys(SHOP_MAX).every((id) => shop[id] >= SHOP_MAX[id]);
}

// Saves older than version 3 get the achievements they already earned, paid once each. Only on read.
function grantOlderAchievements(save) {
  if (save.records.normal.won) grantAchievement(save, 'firstWin');
  if (isShopFull(save.shop)) grantAchievement(save, 'fullShop');
  if (save.records.bossRush.bestFight !== null) grantAchievement(save, 'bossRushWin'); // only a win records a fight
  if (save.records.normal.bestKills >= 1000) grantAchievement(save, 'thousandKills');
  return save;
}

// Returns the parsed value, or null when the text is missing or corrupt.
function parse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Never throws: corrupt text, bad fields or a storage error fall back to the defaults.
export function loadSave(storage) {
  try {
    const raw = parse(storage.getItem(SAVE_KEY));
    const save = cleanSave(raw);
    const older = isObject(raw) && !(Number.isFinite(raw.version) && raw.version >= 3);
    return older ? grantOlderAchievements(save) : save;
  } catch {
    return defaultSave();
  }
}

// Returns false if the storage throws (e.g. private mode). The game keeps running without saving.
export function writeSave(storage, save) {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(cleanSave(save)));
    return true;
  } catch {
    return false;
  }
}
