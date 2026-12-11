import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_KEY, DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/core/settings.js';

// In-memory stand-in for localStorage: strings only, no disk.
function fake(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    map,
  };
}

function throwing() {
  const fail = () => {
    throw new Error('storage unavailable');
  };
  return { getItem: fail, setItem: fail };
}

test('defaults when nothing is saved', () => {
  assert.deepEqual(loadSettings(fake()), DEFAULT_SETTINGS);
});

test('round trip', () => {
  const storage = fake();
  const settings = { ...DEFAULT_SETTINGS, music: 0.2, shake: false };
  assert.equal(saveSettings(storage, settings), true);
  assert.deepEqual(loadSettings(storage), settings);
});

test('corrupt JSON gives defaults', () => {
  const storage = fake({ [SETTINGS_KEY]: '{oops' });
  assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS);
});

test('bad values fall back per field', () => {
  const storage = fake({
    [SETTINGS_KEY]: JSON.stringify({
      version: 1,
      settings: { master: 7, music: 'x', sfx: 0.3, shake: 'yes', muted: true },
    }),
  });
  const loaded = loadSettings(storage);
  assert.equal(loaded.master, 0.8);
  assert.equal(loaded.music, 0.6);
  assert.equal(loaded.shake, true);
  assert.equal(loaded.sfx, 0.3);
  assert.equal(loaded.muted, true);
});

test('throwing storage', () => {
  assert.deepEqual(loadSettings(throwing()), DEFAULT_SETTINGS);
  assert.equal(saveSettings(throwing(), { ...DEFAULT_SETTINGS }), false);
});

test('keeps other save keys', () => {
  const storage = fake({ [SETTINGS_KEY]: JSON.stringify({ version: 1, ichor: 40 }) });
  assert.equal(saveSettings(storage, { ...DEFAULT_SETTINGS, master: 0.5 }), true);
  const saved = JSON.parse(storage.map.get(SETTINGS_KEY));
  assert.equal(saved.ichor, 40);
  assert.equal(saved.version, 2);
  assert.equal(saved.settings.master, 0.5);
});

test('loadSettings returns a new object, not DEFAULT_SETTINGS itself', () => {
  const loaded = loadSettings(fake());
  assert.notEqual(loaded, DEFAULT_SETTINGS);
  assert.ok(Object.isFrozen(DEFAULT_SETTINGS));
});
