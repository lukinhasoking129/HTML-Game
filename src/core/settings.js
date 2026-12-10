// Player options, kept in the same localStorage save as the rest of the progress.
export const SETTINGS_KEY = 'abyss-gazer-save';

export const DEFAULT_SETTINGS = Object.freeze({
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  muted: false,
  shake: true,
  damageNumbers: true,
  showFps: false,
});

const VOLUME_KEYS = ['master', 'music', 'sfx'];
const BOOLEAN_KEYS = ['muted', 'shake', 'damageNumbers', 'showFps'];

function isVolume(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

// Returns the parsed save object, or null when the text is missing, corrupt or not an object.
function parseSave(raw) {
  try {
    const data = JSON.parse(raw);
    return data !== null && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

// Never throws: any bad field or storage error falls back to the default for that field.
export function loadSettings(storage) {
  const out = { ...DEFAULT_SETTINGS };
  let saved;
  try {
    saved = parseSave(storage.getItem(SETTINGS_KEY))?.settings;
  } catch {
    return out;
  }
  if (saved === null || typeof saved !== 'object') return out;
  for (const key of VOLUME_KEYS) if (isVolume(saved[key])) out[key] = saved[key];
  for (const key of BOOLEAN_KEYS) if (typeof saved[key] === 'boolean') out[key] = saved[key];
  return out;
}

// Returns false if the storage throws. Other save keys (e.g. ichor) are kept.
export function saveSettings(storage, settings) {
  try {
    const save = parseSave(storage.getItem(SETTINGS_KEY)) ?? {};
    storage.setItem(SETTINGS_KEY, JSON.stringify({ ...save, version: 1, settings }));
    return true;
  } catch {
    return false;
  }
}
