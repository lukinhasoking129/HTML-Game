// A stand-in for the player's account, for ?cloud=test: it lives in this browser and starts with a save from "another device",
// so the choice shows on the first visit. The real one (playgames.js) has the same functions.
import { defaultSave } from '../core/save.js';
import { pack, progressOf } from './progress.js';

const TEXT_KEY = 'abyss-gazer-test-cloud';

function sample() {
  const save = defaultSave();
  save.ichor = 640;
  save.shop.vitality = 3;
  save.shop.power = 2;
  save.records.normal = { bestTime: 512, bestKills: 930, won: true };
  save.achievements.firstWin = '2026-12-20';
  return pack({ id: 'sample', savedAt: new Date(2026, 11, 20, 21, 30).getTime(), progress: progressOf(save) });
}

export function createSimulatedAccount(storage = window.localStorage) {
  return {
    player: async () => 'test-player',
    // An empty text is a deleted save; no text at all is the first visit.
    load: async () => (storage.getItem(TEXT_KEY) ?? sample()) || null,
    store: async (player, text) => storage.setItem(TEXT_KEY, text),
    remove: async () => storage.setItem(TEXT_KEY, ''),
  };
}
