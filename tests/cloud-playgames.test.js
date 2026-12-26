import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayGamesAccount } from '../src/cloud/playgames.js';
import { createSimulatedAccount } from '../src/cloud/simulated.js';
import { unpack } from '../src/cloud/progress.js';

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const cover = async () => 'data:image/png;base64,AAAA';

function fakePlugin(over = {}) {
  const calls = [];
  const say = (name, fn) => async (options) => { calls.push([name, options]); return fn(options); };
  return {
    calls,
    names: () => calls.map(([name]) => name),
    initialize: say('initialize', () => {}),
    signIn: say('signIn', () => ({ signedIn: true, player: { playerId: 'p1', displayName: 'Ana' } })),
    listSnapshots: say('listSnapshots', () => ({ snapshots: [{ name: 'other', modifiedAt: 1 }, { name: 'progress', modifiedAt: 10 }] })),
    loadSnapshot: say('loadSnapshot', () => ({ snapshot: { name: 'progress', modifiedAt: 10, data: 'the text' } })),
    saveSnapshot: say('saveSnapshot', () => {}),
    deleteSnapshot: say('deleteSnapshot', () => {}),
    ...over,
  };
}

test('without the plugin there is no account', () => {
  assert.equal(createPlayGamesAccount({ PlayGames: undefined }), null);
});

test('player: starts the service once, and only asks with a sign-in when told to', async () => {
  const PlayGames = fakePlugin();
  const account = createPlayGamesAccount({ PlayGames, cover });
  assert.equal(await account.player({ ask: false }), 'p1');
  await account.player({ ask: true });
  assert.deepEqual(PlayGames.names(), ['initialize', 'signIn', 'signIn']);
  assert.deepEqual(PlayGames.calls.filter(([n]) => n === 'signIn').map(([, o]) => o.silent), [true, false]);
});

test('player: signed out gives null; signed in without a profile is a failure', async () => {
  const out = createPlayGamesAccount({ PlayGames: fakePlugin({ signIn: async () => ({ signedIn: false, reason: 'cancelled' }) }), cover });
  assert.equal(await out.player({ ask: true }), null);
  const odd = createPlayGamesAccount({ PlayGames: fakePlugin({ signIn: async () => ({ signedIn: true }) }), cover });
  await assert.rejects(odd.player({ ask: false }));
});

test('player: a start that failed is tried again', async () => {
  let tries = 0;
  const account = createPlayGamesAccount({ PlayGames: fakePlugin({ initialize: async () => { if (++tries === 1) throw new Error('x'); } }), cover });
  await assert.rejects(account.player({ ask: false }));
  assert.equal(await account.player({ ask: false }), 'p1');
});

test('load: gives the text, always for that player', async () => {
  const PlayGames = fakePlugin();
  assert.equal(await createPlayGamesAccount({ PlayGames, cover }).load('p1'), 'the text');
  assert.ok(PlayGames.calls.every(([, o]) => o.expectedPlayerId === 'p1'));
});

test('load: no save gives null; no internet, an older copy or a missing one is a failure, never "no save"', async () => {
  const load = (over) => createPlayGamesAccount({ PlayGames: fakePlugin(over), cover }).load('p1');
  assert.equal(await load({ listSnapshots: async () => ({ snapshots: [] }) }), null);
  await assert.rejects(load({ listSnapshots: async () => { throw new Error('offline'); } }));
  await assert.rejects(load({ loadSnapshot: async () => ({ snapshot: { modifiedAt: 9, data: 'old' } }) }));
  await assert.rejects(load({ loadSnapshot: async () => ({ snapshot: null }) }));
});

test('store and remove: the same slot and the same player; a missing cover does not stop the save', async () => {
  const PlayGames = fakePlugin();
  const account = createPlayGamesAccount({ PlayGames, cover });
  await account.store('p1', 'text', 'Ichor 5');
  await createPlayGamesAccount({ PlayGames, cover: async () => { throw new Error('no canvas'); } }).store('p1', 'text', 'Ichor 5');
  await account.remove('p1');
  const [first, second, last] = PlayGames.calls.map(([, o]) => o);
  assert.deepEqual(first, { name: 'progress', data: 'text', description: 'Ichor 5', expectedPlayerId: 'p1', coverImageBase64: 'data:image/png;base64,AAAA' });
  assert.equal('coverImageBase64' in second, false);
  assert.deepEqual(last, { name: 'progress', expectedPlayerId: 'p1' });
});

test('a call that never answers fails after a minute; the sign-in gets five', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const never = () => new Promise(() => {});
  const account = createPlayGamesAccount({ PlayGames: fakePlugin({ signIn: never, saveSnapshot: never }), cover });
  let stored = null;
  account.store('p1', 't', 'd').then(() => { stored = 'ok'; }, () => { stored = 'failed'; });
  let asked = null;
  account.player({ ask: true }).then(() => { asked = 'ok'; }, () => { asked = 'failed'; });
  await flush();
  t.mock.timers.tick(60000);
  await flush();
  assert.equal(stored, 'failed');
  assert.equal(asked, null);
  t.mock.timers.tick(240000);
  await flush();
  assert.equal(asked, 'failed');
});

test('stand-in: starts with a save from another device, and a deleted one stays deleted', async () => {
  const items = new Map();
  const account = createSimulatedAccount({ getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) });
  assert.equal(unpack(await account.load()).progress.ichor, 640);
  await account.store('test-player', 'mine');
  assert.equal(await account.load(), 'mine');
  await account.remove();
  assert.equal(await account.load(), null);
});
