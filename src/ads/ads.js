// The one door the game uses for ads, purchases and the privacy options. Callers get plain answers and never a rejected promise.
// The service shows ads and calls onShown() once an ad is on screen; the time limit only covers the opening, so a long ad is fine.
// The store sells the one purchase, restores it (sync asks without a screen) and gives its price.
// The privacy form, when the law asks for one, is opened from the game's options and is never time-limited.

const BUY_ANSWERS = new Set(['bought', 'pending', 'cancelled', 'failed']);
const RESTORE_ANSWERS = new Set(['restored', 'none', 'failed']);

export function createAds({
  service = null,
  store = null,
  privacy: privacyForm = null,
  onBusy = () => {},
  timeoutMs = 20000,
} = {}) {
  let busy = false;
  let tradeCount = 0; // counts every buy or restore that starts, so a sync can tell its answer is old
  let syncing = null; // the store query in progress; callers that ask meanwhile share it

  // The flag changes before the listener runs, so a listener that throws cannot leave it wrong.
  function setBusy(value) {
    busy = value;
    try {
      onBusy(value);
    } catch {
      // A broken listener must not change the answer.
    }
  }

  // Runs work() while busy is up. Its value, or the failed value when it throws or rejects, is the answer. Never rejects.
  function holdBusy(work, failed) {
    setBusy(true);
    let answer;
    try {
      answer = Promise.resolve(work());
    } catch {
      setBusy(false);
      return Promise.resolve(failed);
    }
    return answer
      .then((value) => value, () => failed)
      .then((result) => {
        setBusy(false);
        return result;
      });
  }

  // True only when nothing is open and the service's readiness check says exactly true.
  function ready(method) {
    if (!service || busy) return false;
    try {
      return service[method]() === true;
    } catch {
      return false;
    }
  }

  // Opens one ad. Resolves true only when the service resolves exactly true; every other path gives false.
  function show(method, readyMethod) {
    if (!ready(readyMethod)) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      let shown = false;
      let timer = null;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setBusy(false);
        resolve(ok);
      };
      // Once the ad is on screen the time limit is over; only the service's answer ends it now.
      const onShown = () => {
        if (settled || shown) return;
        shown = true;
        clearTimeout(timer);
      };
      setBusy(true);
      timer = setTimeout(() => finish(false), timeoutMs);
      try {
        Promise.resolve(service[method]({ onShown })).then((answer) => finish(answer === true), () => finish(false));
      } catch {
        finish(false);
      }
    });
  }

  // Whether the game must offer the privacy options. Only exactly true counts; busy does not matter.
  function privacyRequired() {
    if (!privacyForm) return false;
    try {
      return privacyForm.required() === true;
    } catch {
      return false;
    }
  }

  // Asks the store one question, with no screen and no busy flag. The answer is one of the given words, or 'failed'.
  function ask(method, answers) {
    if (!store || typeof store[method] !== 'function') return Promise.resolve('failed');
    let answer;
    try {
      answer = Promise.resolve(store[method]());
    } catch {
      return Promise.resolve('failed');
    }
    return answer.then((value) => (answers.has(value) ? value : 'failed'), () => 'failed');
  }

  // A purchase has no time limit: the store answers when the player is done with its dialog.
  function trade(method, answers) {
    if (!store || busy || typeof store[method] !== 'function') return Promise.resolve('failed');
    tradeCount += 1;
    syncing = null;
    return holdBusy(() => ask(method, answers), 'failed');
  }

  return {
    enabled: Boolean(service),
    get busy() {
      return busy;
    },
    canReward: () => ready('rewardedReady'),
    canInterstitial: () => ready('interstitialReady'),
    reward: () => show('showRewarded', 'rewardedReady'),
    interstitial: () => show('showInterstitial', 'interstitialReady'),
    price() {
      try {
        const text = store ? store.price() : null;
        return typeof text === 'string' ? text : null;
      } catch {
        return null;
      }
    },
    buy: () => trade('buy', BUY_ANSWERS),
    restore: () => trade('restore', RESTORE_ANSWERS),
    // Asks the store, with no screen, whether the purchase is owned. A question that a buy or restore overtakes is 'failed'.
    sync() {
      if (busy || !store || typeof store.restore !== 'function') return Promise.resolve('failed');
      if (!syncing) {
        const started = tradeCount;
        const query = ask('restore', RESTORE_ANSWERS).then((answer) => (tradeCount === started ? answer : 'failed'));
        syncing = query;
        query.then(() => {
          if (syncing === query) syncing = null;
        });
      }
      return syncing;
    },
    privacyRequired,
    // Opens the privacy form. true once it resolves, whatever it resolves with; false when it is not required, busy, or fails.
    privacy() {
      if (!privacyRequired() || busy) return Promise.resolve(false);
      return holdBusy(() => Promise.resolve(privacyForm.open()).then(() => true), false);
    },
  };
}
