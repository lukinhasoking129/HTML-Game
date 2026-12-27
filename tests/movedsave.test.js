// The save that comes in the link from the game's old address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takeMovedSave } from '../src/core/movedsave.js';
import { SAVE_KEY, defaultSave, loadSave } from '../src/core/save.js';

const fake = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), map };
};
const link = (text) => `#save=${Buffer.from(text, 'utf8').toString('base64url')}`;
const played = () => {
  const save = defaultSave();
  save.settings.music = 0.25;
  return save;
};

test('moved save: comes in when this address has none', () => {
  const storage = fake();
  assert.equal(takeMovedSave(link(JSON.stringify(played())), storage), true);
  assert.deepEqual(loadSave(storage), played());
});

test('moved save: never replaces a save that is already here', () => {
  const here = JSON.stringify(defaultSave());
  const storage = fake({ [SAVE_KEY]: here });
  assert.equal(takeMovedSave(link(JSON.stringify(played())), storage), false);
  assert.equal(storage.map.get(SAVE_KEY), here);
});

test('moved save: bad values are cleaned like any other save', () => {
  const storage = fake();
  assert.equal(takeMovedSave(link('{"version":3,"settings":{"music":99},"extra":"\u00e9"}'), storage), true);
  const kept = JSON.parse(storage.map.get(SAVE_KEY));
  assert.ok(kept.settings.music <= 1);
  assert.equal('extra' in kept, false);
});

test('moved save: a broken link writes nothing and never throws', () => {
  for (const hash of ['', '#other', '#save=', '#save=%%%', link('not json'), link('null'), link('[1]'), `#save=${'A'.repeat(300_000)}`]) {
    const storage = fake();
    assert.equal(takeMovedSave(hash, storage), false, hash.slice(0, 20));
    assert.equal(storage.map.size, 0);
  }
});

test('moved save: a blocked storage never throws', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(takeMovedSave(link(JSON.stringify(played())), blocked), false);
});
