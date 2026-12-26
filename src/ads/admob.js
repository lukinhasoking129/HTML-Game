// Turns the AdMob and App plugins into the service that ads.js expects. Answers are plain: nothing here rejects or throws.
import { createRetry } from '../core/retry.js';
import { AD_IDS } from './ids.js';

const FRESH_MS = 55 * 60 * 1000; // an ad expires after 60 minutes, so a loaded one is replaced before that
const LOAD_MS = 60 * 1000; // a load, or the initialize, still unanswered by then counts as failed
const OPEN_MS = 30 * 1000; // an ad that has not appeared by then counts as failed
const RESUME_MS = 3 * 1000; // the game resumed with no close event: the ad counts as closed

// The two ad types differ only in names and in the reward, so one mechanism serves both.
const REWARDED = {
  adKey: 'rewarded',
  prepare: 'prepareRewardVideoAd',
  show: 'showRewardVideoAd',
  hasReward: true,
  shownEvent: 'onRewardedVideoAdShowed',
  rewardEvent: 'onRewardedVideoAdReward',
  dismissedEvent: 'onRewardedVideoAdDismissed',
  failedEvent: 'onRewardedVideoAdFailedToShow',
};

const INTERSTITIAL = {
  adKey: 'interstitial',
  prepare: 'prepareInterstitial',
  show: 'showInterstitial',
  hasReward: false,
  shownEvent: 'interstitialAdShowed',
  dismissedEvent: 'interstitialAdDismissed',
  failedEvent: 'interstitialAdFailedToShow',
};

// Calls a plugin method. A call that throws becomes a rejected promise.
function call(plugin, method, options) {
  try {
    return Promise.resolve(plugin[method](options));
  } catch (error) {
    return Promise.reject(error);
  }
}

// Registers a plugin listener. An error in the handler stays inside it.
function listen(plugin, event, handler) {
  try {
    plugin.addListener(event, (...args) => {
      try {
        handler(...args);
      } catch {
        // A broken handler must not reach the plugin.
      }
    });
  } catch {
    // Without the listener the ad only ends by its time limits.
  }
}

export function createAdMobService({ AdMob, App, ids = AD_IDS } = {}) {
  const initRetry = createRetry();
  let initialized = false;
  let initializing = false;

  // One slot per ad type: the loaded ad, the load in progress, and the ad on screen.
  function createSlot(kind) {
    return {
      kind,
      ready: false,
      loadedAt: 0,
      loading: null,
      fresh: null,
      showing: null,
      retry: createRetry(),
    };
  }

  const rewarded = createSlot(REWARDED);
  const interstitial = createSlot(INTERSTITIAL);
  const slots = [rewarded, interstitial];

  function isReady(slot) {
    return slot.ready && slot.showing === null && Date.now() - slot.loadedAt < FRESH_MS;
  }

  // An initialize still unanswered after 60 s is tried again. The first good answer of any try starts the loads.
  function initialize() {
    if (initialized || initializing) return;
    initializing = true;
    let open = true;
    const failed = () => {
      if (!open || initialized) return;
      open = false;
      clearTimeout(limit);
      initializing = false;
      initRetry.later(initialize);
    };
    const limit = setTimeout(failed, LOAD_MS);
    call(AdMob, 'initialize', { maxAdContentRating: 'Teen', initializeForTesting: ids.test }).then(() => {
      clearTimeout(limit);
      if (initialized) return;
      initialized = true;
      initializing = false;
      initRetry.reset();
      loadAll();
    }, failed);
  }

  function loadAll() {
    for (const slot of slots) {
      if (!slot.ready) load(slot);
    }
  }

  // Asks the plugin for one ad of this type. A load still unanswered after 60 s counts as failed.
  function load(slot) {
    if (slot.loading || slot.showing) return;
    clearTimeout(slot.fresh);
    slot.ready = false;
    const attempt = { timer: null };
    slot.loading = attempt;
    attempt.timer = setTimeout(() => settle(slot, attempt, false), LOAD_MS);
    call(AdMob, slot.kind.prepare, { adId: ids[slot.kind.adKey] }).then(
      () => settle(slot, attempt, true),
      () => settle(slot, attempt, false),
    );
  }

  // Ends one load attempt. A late answer, after the 60 s limit or after a newer attempt, is ignored.
  function settle(slot, attempt, ok) {
    if (slot.loading !== attempt) return;
    clearTimeout(attempt.timer);
    slot.loading = null;
    if (!ok) {
      slot.retry.later(() => load(slot));
      return;
    }
    slot.ready = true;
    slot.loadedAt = Date.now();
    slot.retry.reset();
    slot.fresh = setTimeout(() => load(slot), FRESH_MS);
  }

  // Ends the ad on screen if it is still this one, answers once, and loads the next ad.
  function end(slot, session, ok) {
    if (!session || slot.showing !== session) return;
    slot.showing = null;
    clearTimeout(session.openTimer);
    clearTimeout(session.resumeTimer);
    session.resolve(ok === true);
    load(slot);
  }

  function onShown(slot) {
    const session = slot.showing;
    if (!session || session.shown) return;
    session.shown = true;
    clearTimeout(session.openTimer);
    try {
      session.onShown();
    } catch {
      // The caller's callback must not change the answer.
    }
  }

  function onPause() {
    for (const slot of slots) {
      const session = slot.showing;
      if (!session) continue;
      clearTimeout(session.resumeTimer);
      session.resumeTimer = null;
    }
  }

  function onResume() {
    for (const slot of slots) {
      const session = slot.showing;
      if (!session || !session.shown || session.resumeTimer) continue;
      session.resumeTimer = setTimeout(() => {
        end(slot, session, !slot.kind.hasReward || session.rewarded);
      }, RESUME_MS);
    }
  }

  // Listeners are registered once, here. Events with no ad in progress are ignored by end() and onShown().
  for (const slot of slots) {
    const { kind } = slot;
    listen(AdMob, kind.shownEvent, () => onShown(slot));
    listen(AdMob, kind.failedEvent, () => end(slot, slot.showing, false));
    listen(AdMob, kind.dismissedEvent, () => end(slot, slot.showing, !kind.hasReward || slot.showing?.rewarded === true));
    if (kind.rewardEvent) {
      listen(AdMob, kind.rewardEvent, () => {
        if (slot.showing) slot.showing.rewarded = true;
      });
    }
  }
  listen(App, 'pause', onPause);
  listen(App, 'resume', onResume);

  // Opens one ad. Resolves once, when it ends: true after a close (with the reward, for the rewarded type), false otherwise.
  function openAd(slot, options) {
    if (!isReady(slot)) return Promise.resolve(false);
    const onShownCallback = typeof options?.onShown === 'function' ? options.onShown : () => {};
    return new Promise((resolve) => {
      const session = {
        resolve,
        onShown: onShownCallback,
        shown: false,
        rewarded: false,
        openTimer: null,
        resumeTimer: null,
      };
      slot.showing = session;
      slot.ready = false;
      clearTimeout(slot.fresh);
      session.openTimer = setTimeout(() => end(slot, session, false), OPEN_MS);
      call(AdMob, slot.kind.show, { adId: ids[slot.kind.adKey] }).then(
        () => {
          if (slot.kind.hasReward && slot.showing === session) session.rewarded = true;
        },
        () => end(slot, session, false),
      );
    });
  }

  const service = {
    rewardedReady: () => isReady(rewarded),
    interstitialReady: () => isReady(interstitial),
    showRewarded: (options) => openAd(rewarded, options),
    showInterstitial: (options) => openAd(interstitial, options),
  };

  // Initializes once and then loads both ads. Calling it again only fills in what is missing.
  function start() {
    if (initialized) loadAll();
    else initialize();
  }

  return { service, start };
}
