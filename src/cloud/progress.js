// The part of the save that goes to the player's account: what was earned and what is worn. The sound and screen options, the
// purchase and the ad counts belong to the device or to the store, so they never leave it.
import { SAVE_VERSION, defaultSave, loadSave } from '../core/save.js';

const FORMAT = 1;
const GAME = 'abyss-gazer';
const KEYS = ['version', 'ichor', 'shop', 'records', 'achievements', 'counters', 'cosmetics'];
const EARNED = ['ichor', 'shop', 'records', 'achievements', 'counters'];

const pick = (from, keys) => Object.fromEntries(keys.map((key) => [key, from[key]]));

// Any value turned into a valid save, by the same rules as the one on the device.
const clean = (raw) => loadSave({ getItem: () => JSON.stringify(raw) });

export function progressOf(save) {
  return pick(clean(save), KEYS);
}

export function sameProgress(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Nothing earned yet, so nothing would be lost. What is worn does not count.
export function isFresh(progress) {
  return sameProgress(pick(progress, EARNED), pick(defaultSave(), EARNED));
}

// The save with its progress replaced; the rest stays as it is on this device.
export function withProgress(save, progress) {
  return { ...save, ...pick(progress, KEYS) };
}

// What the choice between two saves shows.
export function summaryOf(progress) {
  const { normal, hard, endless } = progress.records;
  return {
    ichor: progress.ichor,
    upgrades: Object.values(progress.shop).reduce((sum, level) => sum + level, 0),
    achievements: Object.keys(progress.achievements).length,
    bestTime: Math.max(normal.bestTime, hard.bestTime, endless.bestTime),
  };
}

// id names this copy, so a device can tell the copy it last saw from another device's.
export function pack({ id, savedAt, progress }) {
  return JSON.stringify({ game: GAME, format: FORMAT, id, savedAt, progress });
}

// { id, savedAt, progress, newer }, or null when the text is not a save of this game. newer: a later version of the game wrote it.
export function unpack(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (raw?.game !== GAME || typeof raw.id !== 'string' || raw.progress === null || typeof raw.progress !== 'object') return null;
  const newer = !(raw.format <= FORMAT) || raw.progress.version > SAVE_VERSION;
  return { id: raw.id, savedAt: Number.isFinite(raw.savedAt) ? raw.savedAt : null, progress: progressOf(raw.progress), newer };
}
