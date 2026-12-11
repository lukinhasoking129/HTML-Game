// Player options live in the single save (save.js). These wrappers keep the old names for existing callers.
import { SAVE_KEY, DEFAULT_SETTINGS, loadSave, writeSave } from './save.js';

export { DEFAULT_SETTINGS };
export const SETTINGS_KEY = SAVE_KEY;

// Never throws: any bad field or storage error falls back to the default for that field.
export function loadSettings(storage) {
  return loadSave(storage).settings;
}

// Returns false if the storage throws. The rest of the save (ichor, shop, records) is kept.
export function saveSettings(storage, settings) {
  return writeSave(storage, { ...loadSave(storage), settings });
}
