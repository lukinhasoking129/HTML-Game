// The one door the game uses for ads and purchases. Callers get plain answers and never a rejected promise.
// The service shows ads; the store sells the one purchase and restores it.

const BUY_ANSWERS = new Set(['bought', 'pending', 'cancelled', 'failed']);
const RESTORE_ANSWERS = new Set(['restored', 'none', 'failed']);

export function createAds({ service = null, store = null, onBusy = () => {}, timeoutMs = 180000 } = {}) {
  let busy = false;

  // The flag changes before the listener runs, so a listener that throws cannot leave it wrong.
  function setBusy(value) {
    busy = value;
    try {
      onBusy(value);
    } catch {
      // A broken listener must not change the answer.
    }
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
      let timer = null;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        setBusy(false);
        resolve(ok);
      };
      setBusy(true);
      timer = setTimeout(() => finish(false), timeoutMs);
      try {
        Promise.resolve(service[method]()).then((answer) => finish(answer === true), () => finish(false));
      } catch {
        finish(false);
      }
    });
  }

  // A purchase has no time limit: the store answers when the player is done with its dialog.
  function trade(method, answers) {
    if (!store || busy || typeof store[method] !== 'function') return Promise.resolve('failed');
    setBusy(true);
    let answer;
    try {
      answer = Promise.resolve(store[method]());
    } catch {
      setBusy(false);
      return Promise.resolve('failed');
    }
    return answer
      .then((value) => (answers.has(value) ? value : 'failed'), () => 'failed')
      .then((result) => {
        setBusy(false);
        return result;
      });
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
  };
}
