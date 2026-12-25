// A stand-in for a real ad service and store, for ?ads=test: a full-screen placeholder with a countdown, and a purchase that
// charges nothing. The real ones plug into createAds (ads.js) with the same functions.
// Service: rewardedReady() and interstitialReady() say whether an ad is loaded; showRewarded({ onShown }) resolves to true only
// when it was watched to the end; showInterstitial({ onShown }) resolves to true when one was shown. onShown() is called once
// the ad is on the screen.
// Store: price() is the text for the button; buy() gives 'bought' (also when it was already owned), 'pending', 'cancelled' or
// 'failed'; restore() gives 'restored', 'none' or 'failed'.
// Privacy: required() is true, and open() shows a placeholder form and resolves when it is closed.
import { make, button } from '../ui/dom.js';

const REWARDED_SECONDS = 5;
const INTERSTITIAL_SECONDS = 3;
const OWNED_KEY = 'abyss-gazer-test-store'; // apart from the save, as a real store's account is

export function createSimulatedAds(root) {
  let owned = false; // for a session with the storage blocked

  function readOwned() {
    try {
      return window.localStorage.getItem(OWNED_KEY) === 'owned' || owned;
    } catch {
      return owned;
    }
  }

  function writeOwned() {
    owned = true;
    try {
      window.localStorage.setItem(OWNED_KEY, 'owned');
    } catch {
      // Storage blocked: owned for this session only.
    }
  }

  // Opens a full-screen box; build(box, close) fills it, and close(value) removes it and resolves the promise.
  // onShown() runs once the box is on the screen.
  function overlay(title, text, build, onShown) {
    return new Promise((resolve) => {
      const box = make('div', 'ag-testad');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', title);
      const close = (value) => {
        box.remove();
        resolve(value);
      };
      box.append(make('p', 'ag-testad-title', title), make('p', 'ag-testad-text', text));
      build(box, close);
      root.append(box);
      box.querySelector('button')?.focus();
      onShown?.();
    });
  }

  function countdown(line, seconds, text, onEnd) {
    let left = seconds;
    line.textContent = text(left);
    const timer = setInterval(() => {
      left -= 1;
      line.textContent = text(left);
      if (left > 0) return;
      clearInterval(timer);
      onEnd();
    }, 1000);
    return timer;
  }

  return {
    service: {
      rewardedReady: () => true,
      interstitialReady: () => true,
      showRewarded: ({ onShown } = {}) => overlay('Test ad', 'A rewarded ad plays here.', (box, close) => {
        const line = make('p', 'ag-testad-text');
        let watched = false;
        const leave = button('ag-btn', 'Close without the reward', () => {
          clearInterval(timer);
          close(watched);
        });
        const timer = countdown(line, REWARDED_SECONDS, (left) => (left > 0 ? `Reward in ${left}` : 'Reward earned'), () => {
          watched = true;
          leave.textContent = 'Close';
        });
        box.append(line, leave);
      }, onShown),
      showInterstitial: ({ onShown } = {}) => overlay('Test ad', 'A full-screen ad plays here.', (box, close) => {
        const line = make('p', 'ag-testad-text');
        const leave = button('ag-btn', 'Close', () => close(true));
        leave.disabled = true;
        countdown(line, INTERSTITIAL_SECONDS, (left) => (left > 0 ? `Close in ${left}` : ''), () => {
          leave.disabled = false;
          leave.focus();
        });
        box.append(line, leave);
      }, onShown),
    },
    privacy: {
      required: () => true,
      open: () => overlay('Test privacy options', 'The consent form opens here.', (box, close) => {
        box.append(button('ag-btn', 'Close', () => close('closed')));
      }),
    },
    store: {
      price: () => 'test',
      buy: () => overlay('Test purchase', 'Nothing is charged.', (box, close) => {
        box.append(
          button('ag-btn', 'Buy', () => {
            writeOwned();
            close('bought');
          }),
          button('ag-btn', 'Cancel', () => close('cancelled')),
        );
      }),
      restore: async () => (readOwned() ? 'restored' : 'none'),
    },
  };
}
