// Keeps the progress in the player's account too. One rule: a save in the account that this device has not seen, and that differs
// from its own, is never replaced and never restored without asking. Until the player answers, nothing is sent.
// account (playgames.js or simulated.js): player({ ask }) gives the player's id or null, and only ask: true may show a sign-in;
// load(player) gives the saved text or null; store(player, text, description); remove(player). Each rejects when it fails.
import { createRetry } from '../core/retry.js';
import { isFresh, pack, progressOf, sameProgress, summaryOf, unpack, withProgress } from './progress.js';

export const LINK_KEY = 'abyss-gazer-cloud'; // what this device knows of the account's save; apart from the save itself
const SETTLE_MS = 10 * 1000; // changes that come together go together
const BETWEEN_MS = 3 * 60 * 1000; // the service asks for minutes between saves, not one at every change

const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// storage() gives localStorage, and may throw. read() and write(save) are the game's own save.
// state: 'none' (no account service), 'waiting' (not asked yet), 'signedOut', 'synced', 'choice', 'newer' (a later version of the
// game wrote it), 'unreadable', 'failed' (tried again later) or 'off' (the player turned it off).
export function createCloudSave({ account = null, storage, read, write, onChange = () => {}, newId = makeId }) {
  const retry = createRetry();
  let state = account ? 'waiting' : 'none';
  let link = loadLink();
  let pending = null; // { player, remote }: the save in the account that waits for the player's choice
  let postponed = false;
  let timer = null;
  let sentAt = -Infinity;
  let queue = Promise.resolve();

  // { off, player, id, sending }: id is the copy both sides agreed on; sending is one whose arrival was not confirmed.
  function loadLink() {
    try {
      const saved = JSON.parse(storage().getItem(LINK_KEY));
      return saved && typeof saved === 'object' ? saved : {};
    } catch {
      return {};
    }
  }

  function keepLink(next) {
    link = next;
    try {
      storage().setItem(LINK_KEY, JSON.stringify(link));
    } catch {
      // Storage blocked: known for this session only.
    }
  }

  function become(next) {
    if (next !== 'choice') pending = null;
    if (next === 'failed') retry.later(check);
    else retry.reset();
    const changed = next !== state;
    state = next;
    if (changed) onChange(state);
    return state;
  }

  // One thing at a time, in order.
  function inTurn(job) {
    const done = queue.then(job);
    queue = done.catch(() => {});
    return done;
  }

  async function send(player) {
    const progress = progressOf(read());
    const id = newId();
    const { ichor, achievements } = summaryOf(progress);
    keepLink({ player, id: link.player === player ? link.id : undefined, sending: id });
    await account.store(player, pack({ id, savedAt: Date.now(), progress }), `Ichor ${ichor}, achievements ${achievements}`);
    keepLink({ player, id });
    sentAt = performance.now();
    return become('synced');
  }

  // Compares both sides and does what needs no answer from the player.
  async function settle(player) {
    const text = await account.load(player);
    const known = link.player === player ? link : {};
    const here = progressOf(read());
    if (text === null) {
      if (known.id) { // it was deleted from another device or from the account: do not bring it back
        keepLink({ off: true });
        return become('off');
      }
      return isFresh(here) ? become('synced') : send(player);
    }
    const remote = unpack(text);
    if (!remote) return become('unreadable');
    if (remote.newer) return become('newer');
    if (sameProgress(remote.progress, here)) {
      keepLink({ player, id: remote.id });
      return become('synced');
    }
    if (remote.id === known.id || remote.id === known.sending) return send(player);
    pending = { player, remote };
    return become('choice');
  }

  // ask: the player pressed the button, so a sign-in may show, and the account's save is on again.
  function check({ ask = false } = {}) {
    if (!account) return Promise.resolve(state);
    clearTimeout(timer);
    timer = null;
    return inTurn(async () => {
      if (link.off && !ask) return become('off');
      if (ask) postponed = false;
      try {
        const player = await account.player({ ask });
        if (player === null) return become('signedOut');
        if (link.off) keepLink({});
        return await settle(player);
      } catch {
        return become('failed');
      }
    });
  }

  return {
    get state() {
      return state;
    },
    // Both sides of the choice, or null when there is none to make.
    choice() {
      if (!pending) return null;
      const here = progressOf(read());
      return {
        device: { ...summaryOf(here), fresh: isFresh(here) },
        cloud: { ...summaryOf(pending.remote.progress), fresh: isFresh(pending.remote.progress), savedAt: pending.remote.savedAt },
      };
    },
    choiceDue: () => pending !== null && !postponed,
    // Not now: it is asked again the next time the game opens, or from the Save data screen.
    postpone() {
      postponed = true;
    },
    check,

    // 'cloud' restores the account's save here; 'device' sends this one there. False when it did not happen.
    choose(side) {
      return inTurn(async () => {
        if (!pending) return false;
        const { player, remote } = pending;
        if (side === 'cloud') {
          write(withProgress(read(), remote.progress));
          keepLink({ player, id: remote.id });
          become('synced');
          return true;
        }
        try {
          const now = await account.load(player);
          if (now !== null && unpack(now)?.id !== remote.id) { // another device saved meanwhile: ask about that one
            await settle(player);
            return state === 'synced';
          }
          await send(player);
          return true;
        } catch {
          return false; // still to be chosen
        }
      });
    },

    // The progress changed: it goes to the account in a while.
    changed() {
      if (!account || link.off || timer !== null || (state !== 'synced' && state !== 'failed')) return;
      timer = setTimeout(check, Math.max(SETTLE_MS, sentAt + BETWEEN_MS - performance.now()));
    },
    // The app is leaving the screen: what was waiting goes now.
    flush() {
      if (timer !== null) check();
    },

    // Deletes the account's copy and turns this off, so it does not come back. False when it could not be deleted.
    remove() {
      if (!account) return Promise.resolve(true);
      return inTurn(async () => {
        try {
          const player = await account.player({ ask: false });
          if (player === null) return false;
          if ((await account.load(player)) !== null) await account.remove(player);
        } catch {
          return false;
        }
        clearTimeout(timer);
        timer = null;
        keepLink({ off: true });
        become('off');
        return true;
      });
    },
  };
}
