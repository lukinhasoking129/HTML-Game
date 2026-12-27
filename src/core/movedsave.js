// The game moved to the studio's address, and a browser keeps each address's storage apart.
// The page left at the old address sends the player here with the save in the link, after #save=.
import { SAVE_KEY, loadSave, writeSave } from './save.js';

const MARK = '#save=';
const LONGEST = 200_000; // far above a real save

function textOf(hash) {
  const base64 = hash.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/');
  return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
}

// Keeps the save that came in the link, unless this address already has one. Returns whether it did.
// Never throws: a broken link or a blocked storage leaves everything as it was.
export function takeMovedSave(hash, storage) {
  if (!hash.startsWith(MARK) || hash.length > LONGEST) return false;
  try {
    if (storage.getItem(SAVE_KEY) !== null) return false;
    const text = textOf(hash);
    const raw = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
    return writeSave(storage, loadSave({ getItem: () => text }));
  } catch {
    return false;
  }
}
