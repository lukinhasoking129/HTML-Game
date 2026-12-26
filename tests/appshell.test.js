import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backAction, connectAppShell, isNativeApp } from '../src/core/appshell.js';

test('isNativeApp is true only inside the app', () => {
  assert.equal(isNativeApp(undefined), false);
  assert.equal(isNativeApp({}), false);
  assert.equal(isNativeApp({ isNativePlatform: () => false }), false);
  assert.equal(isNativeApp({ isNativePlatform: () => { throw new Error('x'); } }), false);
  assert.equal(isNativeApp({ isNativePlatform: () => true }), true);
});

const BACK = {
  start: 'leave',
  title: 'leave',
  run: 'pause',
  paused: 'resume',
  settings: 'escape',
  upgrades: 'escape',
  achievements: 'escape',
  wardrobe: 'escape',
  credits: 'escape',
  savedata: 'escape',
  savechoice: 'escape',
  cutscene: 'escape',
  death: 'escape',
  rise: 'escape',
  howto: 'title',
  gameover: 'title',
  levelup: null,
  revive: null,
};

for (const [mode, action] of Object.entries(BACK)) {
  test(`Back on ${mode}: ${action ?? 'nothing'}`, () => {
    assert.equal(backAction(mode), action);
  });
}

test('Back does nothing under an ad, nor on a screen it does not know', () => {
  for (const mode of Object.keys(BACK)) assert.equal(backAction(mode, { covered: true }), null);
  assert.equal(backAction('other'), null);
});

test('connectAppShell passes on Back, pause and resume, and leave sends the app to the background', () => {
  const on = {};
  let left = 0;
  const App = {
    addListener: (event, fn) => { on[event] = fn; },
    minimizeApp: () => { left += 1; return Promise.reject(new Error('x')); },
  };
  const said = [];
  const shell = connectAppShell({
    App,
    onBack: () => said.push('back'),
    onPause: () => said.push('pause'),
    onResume: () => said.push('resume'),
  });
  on.backButton({ canGoBack: false });
  on.pause();
  on.resume();
  assert.deepEqual(said, ['back', 'pause', 'resume']);
  shell.leave();
  assert.equal(left, 1);
});

test('connectAppShell without the plugin does nothing', () => {
  for (const App of [undefined, { addListener() { throw new Error('x'); } }]) {
    const shell = connectAppShell({ App, onBack() {}, onPause() {}, onResume() {} });
    assert.doesNotThrow(() => shell.leave());
  }
});
