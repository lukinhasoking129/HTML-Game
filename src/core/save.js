// The single save: options, progress and records, all under one localStorage key.
export const SAVE_KEY = 'abyss-gazer-save';
export const SAVE_VERSION = 2;

export const DEFAULT_SETTINGS = Object.freeze({
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  muted: false,
  shake: true,
  reducedMotion: false,
  damageNumbers: true,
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
const BOOLEAN_KEYS = ['muted', 'shake', 'reducedMotion', 'damageNumbers', 'showFps'];

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    ichor: 0,
    shop: { vitality: 0, swiftness: 0, power: 0, magnetism: 0, recovery: 0, secondChance: 0 },
    records: { normal: { bestTime: 0, bestKills: 0, won: false }, bossRush: { bestFight: null } },
    seenHowTo: false,
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isVolume = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

// A non-negative finite number, or the fallback for anything else.
function num(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

function cleanSettings(saved) {
  const out = { ...DEFAULT_SETTINGS };
  if (!isObject(saved)) return out;
  for (const key of VOLUME_KEYS) if (isVolume(saved[key])) out[key] = saved[key];
  for (const key of BOOLEAN_KEYS) if (typeof saved[key] === 'boolean') out[key] = saved[key];
  return out;
}

const KNOWN_KEYS = new Set(['version', 'settings', 'ichor', 'shop', 'records', 'seenHowTo']);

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
    const normal = raw.records.normal;
    if (isObject(normal)) {
      out.records.normal = {
        bestTime: num(normal.bestTime),
        bestKills: Math.floor(num(normal.bestKills)),
        won: normal.won === true,
      };
    }
    const bossRush = raw.records.bossRush;
    if (isObject(bossRush)) out.records.bossRush.bestFight = num(bossRush.bestFight, null);
  }
  out.seenHowTo = raw.seenHowTo === true;
  return out;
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
    return cleanSave(parse(storage.getItem(SAVE_KEY)));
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
