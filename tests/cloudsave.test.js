import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSave, loadSave } from '../src/core/save.js';
import { isFresh, pack, progressOf, summaryOf, unpack, withProgress } from '../src/cloud/progress.js';
import { LINK_KEY, createCloudSave } from '../src/cloud/cloudsave.js';

const saveWith = (ichor, more = {}) => ({ ...defaultSave(), ichor, ...more });
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

// An account in memory, as several devices would share it.
function fakeAccount() {
  const a = {
    texts: new Map(), who: 'ana', offline: false, asked: [], stored: 0,
    fail() { if (a.offline) throw new Error('offline'); },
    async player({ ask }) { a.asked.push(ask); a.fail(); return a.who; },
    async load(player) { a.fail(); return a.texts.get(player) ?? null; },
    async store(player, text) { a.fail(); a.stored += 1; a.texts.set(player, text); },
    async remove(player) { a.fail(); a.texts.delete(player); },
    ichor: (player = 'ana') => (a.texts.has(player) ? unpack(a.texts.get(player)).progress.ichor : null),
  };
  return a;
}

let ids = 0;
function device(account, save = defaultSave()) {
  const items = new Map();
  const d = { save, items, states: [] };
  const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) };
  d.open = () => {
    d.cloud = createCloudSave({
      account, storage: () => storage, read: () => structuredClone(d.save), write: (s) => { d.save = s; },
      onChange: (s) => d.states.push(s), newId: () => `copy-${++ids}`,
    });
    return d;
  };
  return d.open();
}

// ---------- What travels ----------

test('progress: the options, the purchase and the ad counts stay on the device', () => {
  const save = saveWith(5, { noAdsPurchased: true, ads: { runsFinished: 9, runsSinceAd: 2 } });
  assert.deepEqual(Object.keys(progressOf(save)), ['version', 'ichor', 'shop', 'records', 'achievements', 'counters', 'cosmetics']);
  const text = pack({ id: 'x', savedAt: 1, progress: progressOf(save) });
  for (const word of ['noAds', 'runsFinished', 'master', 'settings']) assert.ok(!text.includes(word), word);
});

test('progress: restoring keeps this device its options, purchase and ad counts', () => {
  const here = saveWith(1, { noAdsPurchased: true, ads: { runsFinished: 9, runsSinceAd: 2 }, seenHowTo: true });
  here.settings.master = 0.1;
  const out = withProgress(here, progressOf(saveWith(700)));
  assert.equal(out.ichor, 700);
  assert.equal(out.settings.master, 0.1);
  assert.equal(out.noAdsPurchased, true);
  assert.equal(out.ads.runsFinished, 9);
});

test('progress: fresh means nothing earned, whatever he wears', () => {
  assert.equal(isFresh(progressOf(defaultSave())), true);
  assert.equal(isFresh(progressOf({ ...defaultSave(), cosmetics: { color: 'x', accessory: null, effect: null } })), true);
  assert.equal(isFresh(progressOf(saveWith(1))), false);
});

test('progress: the summary adds the shop levels and takes the longest time', () => {
  const save = saveWith(30);
  save.shop.power = 3;
  save.shop.vitality = 2;
  save.records.hard.bestTime = 400;
  save.records.normal.bestTime = 200;
  save.achievements.firstWin = '2026-12-25';
  assert.deepEqual(summaryOf(progressOf(save)), { ichor: 30, upgrades: 5, achievements: 1, bestTime: 400 });
});

test('unpack: text that is not a save of this game gives null, and bad fields fall back', () => {
  for (const text of ['', '{', 'null', '[]', '{"id":"a"}', '{"game":"other","id":"a","progress":{}}', '{"game":"abyss-gazer","id":"a","progress":null}', '{"game":"abyss-gazer","id":"a"}']) {
    assert.equal(unpack(text), null, text);
  }
  const odd = unpack('{"game":"abyss-gazer","format":1,"id":"a","savedAt":"x","progress":{"version":3,"ichor":-4,"shop":{"power":99}}}');
  assert.equal(odd.progress.ichor, 0);
  assert.equal(odd.progress.shop.power, 5);
  assert.equal(odd.savedAt, null);
  assert.equal(odd.newer, false);
});

test('unpack: a save from a later version of the game is marked as newer', () => {
  const p = progressOf(saveWith(1));
  assert.equal(unpack(JSON.stringify({ game: 'abyss-gazer', format: 1, id: 'a', progress: { ...p, version: 4 } })).newer, true);
  assert.equal(unpack(JSON.stringify({ game: 'abyss-gazer', format: 2, id: 'a', progress: p })).newer, true);
});

// ---------- Without a choice ----------

test('no account service: nothing is asked and nothing is stored', async () => {
  const d = device(null, saveWith(5));
  assert.equal(await d.cloud.check(), 'none');
  d.cloud.changed();
  assert.equal(await d.cloud.remove(), true);
  assert.equal(d.items.size, 0);
});

test('an empty account: progress goes up on its own, a fresh save does not', async () => {
  const a = fakeAccount();
  assert.equal(await device(a).cloud.check(), 'synced');
  assert.equal(a.stored, 0);
  assert.equal(await device(a, saveWith(50)).cloud.check(), 'synced');
  assert.equal(a.ichor(), 50);
});

test('opening the game never shows a sign-in; without a player nothing is sent', async () => {
  const a = fakeAccount();
  a.who = null;
  const d = device(a, saveWith(50));
  assert.equal(await d.cloud.check(), 'signedOut');
  assert.deepEqual(a.asked, [false]);
  assert.equal(a.stored, 0);
  a.who = 'ana';
  assert.equal(await d.cloud.check({ ask: true }), 'synced');
  assert.deepEqual(a.asked, [false, true]);
  assert.equal(a.ichor(), 50);
});

test('the save this device sent is updated without asking, also after a restart', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  await d.cloud.check();
  d.save.ichor = 80;
  assert.equal(await d.open().cloud.check(), 'synced');
  assert.equal(a.ichor(), 80);
  assert.equal(await d.cloud.check(), 'synced');
  assert.equal(a.stored, 2, 'nothing new, nothing sent');
});

test('the same progress on both sides needs no choice', async () => {
  const a = fakeAccount();
  await device(a, saveWith(50)).cloud.check();
  const other = device(a, saveWith(50));
  assert.equal(await other.cloud.check(), 'synced');
  other.save.ichor = 60;
  assert.equal(await other.cloud.check(), 'synced');
  assert.equal(a.ichor(), 60);
});

// ---------- The choice ----------

async function twoDevices(first = 500, second = 20) {
  const a = fakeAccount();
  const old = device(a, saveWith(first));
  await old.cloud.check();
  const now = device(a, second === null ? defaultSave() : saveWith(second));
  await now.cloud.check();
  return { a, old, now };
}

test('a save this device has not seen is asked about, and nothing moves meanwhile', async () => {
  const { a, now } = await twoDevices();
  assert.equal(now.cloud.state, 'choice');
  assert.equal(now.cloud.choiceDue(), true);
  const { device: here, cloud } = now.cloud.choice();
  assert.equal(here.ichor, 20);
  assert.equal(cloud.ichor, 500);
  assert.equal(typeof cloud.savedAt, 'number');
  await now.cloud.check();
  assert.equal(a.ichor(), 500);
  assert.equal(now.save.ichor, 20);
});

test('a new phone, with nothing earned yet, is asked too', async () => {
  const { now } = await twoDevices(500, null);
  assert.equal(now.cloud.state, 'choice');
  assert.equal(now.cloud.choice().device.fresh, true);
});

test('restoring brings the account save here, and later progress goes up without asking', async () => {
  const { a, now } = await twoDevices();
  assert.equal(await now.cloud.choose('cloud'), true);
  assert.equal(now.save.ichor, 500);
  assert.equal(now.cloud.state, 'synced');
  assert.equal(now.cloud.choice(), null);
  assert.equal(a.stored, 1);
  now.save.ichor = 510;
  assert.equal(await now.open().cloud.check(), 'synced');
  assert.equal(a.ichor(), 510);
});

test('keeping this device sends it to the account, and the other device is asked next time', async () => {
  const { a, old, now } = await twoDevices();
  assert.equal(await now.cloud.choose('device'), true);
  assert.equal(now.save.ichor, 20);
  assert.equal(a.ichor(), 20);
  assert.equal(await old.cloud.check(), 'choice');
  assert.equal(old.save.ichor, 500);
});

test('keeping this device without internet changes nothing and can be tried again', async () => {
  const { a, now } = await twoDevices();
  a.offline = true;
  assert.equal(await now.cloud.choose('device'), false);
  assert.equal(now.cloud.choiceDue(), true);
  a.offline = false;
  assert.equal(a.ichor(), 500);
  assert.equal(await now.cloud.choose('device'), true);
  assert.equal(a.ichor(), 20);
});

test('another device saved after the question was shown: that save is not replaced', async () => {
  const { a, old, now } = await twoDevices();
  old.save.ichor = 900;
  await old.cloud.check();
  assert.equal(await now.cloud.choose('device'), false);
  assert.equal(a.ichor(), 900);
  assert.equal(now.cloud.choice().cloud.ichor, 900);
});

test('deciding later: not asked again until the game reopens, and nothing is sent', async () => {
  const { a, now } = await twoDevices();
  now.cloud.postpone();
  assert.equal(now.cloud.choiceDue(), false);
  assert.notEqual(now.cloud.choice(), null);
  await now.cloud.check();
  assert.equal(now.cloud.choiceDue(), false);
  await now.open().cloud.check();
  assert.equal(now.cloud.choiceDue(), true);
  assert.equal(a.ichor(), 500);
});

test('another player on this device: the first one keeps their save', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  await d.cloud.check();
  a.texts.set('bia', pack({ id: 'b1', savedAt: 1, progress: progressOf(saveWith(7)) }));
  a.who = 'bia';
  assert.equal(await d.cloud.check(), 'choice');
  assert.equal(a.ichor('ana'), 50);
  assert.equal(a.ichor('bia'), 7);
});

test('another player with an empty account: it is not taken for a deletion', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  await d.cloud.check();
  a.who = 'bia';
  assert.equal(await d.cloud.check(), 'synced');
  assert.equal(a.ichor('bia'), 50);
  assert.equal(a.ichor('ana'), 50);
});

// ---------- Saves it must not touch ----------

test('a save from a later version, or one it cannot read, is neither restored nor replaced', async () => {
  for (const [text, state] of [
    [JSON.stringify({ game: 'abyss-gazer', format: 1, id: 'z', progress: { ...progressOf(saveWith(9)), version: 99 } }), 'newer'],
    ['not a save', 'unreadable'],
  ]) {
    const a = fakeAccount();
    a.texts.set('ana', text);
    const d = device(a, saveWith(50));
    assert.equal(await d.cloud.check(), state);
    assert.equal(d.cloud.choice(), null);
    assert.equal(await d.cloud.choose('device'), false);
    assert.equal(a.texts.get('ana'), text);
    assert.equal(d.save.ichor, 50);
  }
});

test('a send whose answer was lost is recognised as its own', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  const store = a.store;
  a.store = async (...args) => { await store(...args); throw new Error('no answer'); };
  assert.equal(await d.cloud.check(), 'failed');
  a.store = store;
  d.save.ichor = 60;
  assert.equal(await d.open().cloud.check(), 'synced');
  assert.equal(a.ichor(), 60);
});

test('a first send that never arrived is sent again, not taken for a deletion', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  const store = a.store;
  a.store = async () => { throw new Error('offline'); };
  assert.equal(await d.cloud.check(), 'failed');
  a.store = store;
  assert.equal(await d.open().cloud.check(), 'synced');
  assert.equal(a.ichor(), 50);
});

// ---------- When it is sent ----------

test('changes wait 10 s and go together; the next ones wait 3 minutes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let now = 1e6;
  t.mock.method(performance, 'now', () => now);
  const tick = async (ms) => { now += ms; t.mock.timers.tick(ms); await flush(); };
  const a = fakeAccount();
  const d = device(a);
  await d.cloud.check();
  d.save.ichor = 5;
  d.cloud.changed();
  await tick(9000);
  d.save.ichor = 6;
  d.cloud.changed();
  assert.equal(a.stored, 0);
  await tick(1000);
  assert.equal(a.ichor(), 6);
  d.save.ichor = 7;
  d.cloud.changed();
  await tick(179000);
  assert.equal(a.ichor(), 6);
  await tick(1000);
  assert.equal(a.ichor(), 7);
});

test('leaving the app sends what was waiting, and only then', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = fakeAccount();
  const d = device(a);
  await d.cloud.check();
  const asked = a.asked.length;
  d.cloud.flush();
  await flush();
  assert.equal(a.asked.length, asked);
  d.save.ichor = 5;
  d.cloud.changed();
  d.cloud.flush();
  await flush();
  assert.equal(a.ichor(), 5);
});

test('a failure is tried again on its own', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const a = fakeAccount();
  a.offline = true;
  const d = device(a, saveWith(50));
  assert.equal(await d.cloud.check(), 'failed');
  a.offline = false;
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(d.cloud.state, 'synced');
  assert.equal(a.ichor(), 50);
});

// ---------- Deleting ----------

test('deleting removes the account copy, keeps the device save and stays off after a restart', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  await d.cloud.check();
  assert.equal(await d.cloud.remove(), true);
  assert.equal(a.ichor(), null);
  assert.equal(d.save.ichor, 50);
  assert.equal(await d.open().cloud.check(), 'off');
  assert.equal(a.ichor(), null);
  assert.equal(await d.cloud.check({ ask: true }), 'synced');
  assert.equal(a.ichor(), 50);
});

test('deleting without internet or without a player says so and deletes nothing', async () => {
  const a = fakeAccount();
  const d = device(a, saveWith(50));
  await d.cloud.check();
  a.offline = true;
  assert.equal(await d.cloud.remove(), false);
  a.offline = false;
  a.who = null;
  assert.equal(await d.cloud.remove(), false);
  assert.equal(a.ichor(), 50);
  assert.notEqual(d.cloud.state, 'off');
});

test('an unreadable save can be deleted', async () => {
  const a = fakeAccount();
  a.texts.set('ana', 'not a save');
  const d = device(a, saveWith(50));
  await d.cloud.check();
  assert.equal(await d.cloud.remove(), true);
  assert.equal(a.texts.size, 0);
});

test('deleted on one device: the others turn it off instead of sending it back', async () => {
  const { a, old, now } = await twoDevices();
  await now.cloud.choose('cloud');
  await old.cloud.remove();
  assert.equal(await now.cloud.check(), 'off');
  assert.equal(a.ichor(), null);
});

test('blocked or broken storage does not stop the game', async () => {
  const a = fakeAccount();
  const cloud = createCloudSave({ account: a, storage: () => { throw new Error('blocked'); }, read: () => saveWith(50), write() {} });
  assert.equal(await cloud.check(), 'synced');
  const d = device(a, saveWith(50));
  d.items.set(LINK_KEY, '{broken');
  assert.equal(await d.open().cloud.check(), 'synced');
  assert.equal(loadSave({ getItem: () => JSON.stringify(d.save) }).ichor, 50);
});
