// The Android app around the page: its Back button, and going to the background and coming back. On the site none of this runs.

// True only inside the app, where Capacitor is on the page.
export function isNativeApp(capacitor = globalThis.Capacitor) {
  try {
    return capacitor?.isNativePlatform?.() === true;
  } catch {
    return false;
  }
}

// What Back does on each screen. 'escape' is the Escape key, which those screens already handle.
// The cards and the revive offer are left out: there a stray Back would cost the player something.
const BACK = new Map([
  ['start', 'leave'],
  ['title', 'leave'],
  ['run', 'pause'],
  ['paused', 'resume'],
  ['howto', 'title'],
  ['gameover', 'title'],
  ...['settings', 'upgrades', 'achievements', 'wardrobe', 'starter', 'credits', 'savedata', 'savechoice', 'cutscene', 'death', 'rise'].map((mode) => [mode, 'escape']),
]);

// covered: an ad or a store dialog is over the game. Null: Back does nothing.
export function backAction(mode, { covered = false } = {}) {
  return covered ? null : BACK.get(mode) ?? null;
}

// App: the Capacitor plugin. Listening to Back turns off what Android would do with it, so leave() sends the app to the background.
export function connectAppShell({ App, onBack, onPause, onResume }) {
  for (const [event, fn] of [['backButton', onBack], ['pause', onPause], ['resume', onResume]]) {
    try {
      App.addListener(event, () => fn());
    } catch {
      // Without the plugin the game still plays; only these signals are missing.
    }
  }
  return {
    leave() {
      try {
        Promise.resolve(App.minimizeApp()).catch(() => {});
      } catch {
        // Nothing to leave.
      }
    },
  };
}
