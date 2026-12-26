// The player's Play Games account in the Android app, as cloudsave.js expects it. The site never loads this file.
import { drawCover } from './cover.js';

const SLOT = 'progress';
const ANSWER_MS = 60 * 1000;
const SIGN_IN_MS = 5 * 60 * 1000; // the player may take a while in the sign-in

// Rejects when the plugin takes too long; an answer after that is ignored.
function within(ms, call) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no answer')), ms);
    new Promise((done) => done(call())).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

// Null when the plugin is missing. PlayGames: @idleflowgames/capacitor-play-games.
export function createPlayGamesAccount({ PlayGames = globalThis.Capacitor?.Plugins?.PlayGames, cover = drawCover } = {}) {
  if (!PlayGames) return null;
  let ready = null;

  function start() {
    ready ??= within(ANSWER_MS, () => PlayGames.initialize()).catch((err) => {
      ready = null; // asked again next time
      throw err;
    });
    return ready;
  }

  // The list comes from the server, never from an old copy on the phone; without internet it rejects.
  async function find(player) {
    const { snapshots } = await within(ANSWER_MS, () => PlayGames.listSnapshots({ expectedPlayerId: player }));
    return snapshots.find((s) => s.name === SLOT) ?? null;
  }

  return {
    async player({ ask }) {
      await start();
      const result = await within(ask ? SIGN_IN_MS : ANSWER_MS, () => PlayGames.signIn({ silent: !ask }));
      if (!result.signedIn) return null;
      if (!result.player?.playerId) throw new Error('signed in without a player');
      return result.player.playerId;
    },

    async load(player) {
      const listed = await find(player);
      if (!listed) return null;
      const { snapshot } = await within(ANSWER_MS, () => PlayGames.loadSnapshot({ name: SLOT, expectedPlayerId: player }));
      // The phone's own copy can be behind the server's.
      if (!snapshot || snapshot.modifiedAt < listed.modifiedAt) throw new Error('not the latest copy');
      return snapshot.data;
    },

    async store(player, data, description) {
      const coverImageBase64 = await cover().catch(() => null);
      await within(ANSWER_MS, () => PlayGames.saveSnapshot({
        name: SLOT, data, description, expectedPlayerId: player, ...(coverImageBase64 && { coverImageBase64 }),
      }));
    },

    async remove(player) {
      await within(ANSWER_MS, () => PlayGames.deleteSnapshot({ name: SLOT, expectedPlayerId: player }));
    },
  };
}
