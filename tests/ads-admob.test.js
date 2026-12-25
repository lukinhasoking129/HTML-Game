import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdMobService } from '../src/ads/admob.js';
import { createAds } from '../src/ads/ads.js';
import { AD_IDS } from '../src/ads/ids.js';

const MIN = 60 * 1000;
const flush = () => new Promise((resolve) => setImmediate(resolve));

// A promise the test settles by hand.
function manual() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Records what a service promise resolved with; value stays undefined while it is pending.
function track(promise) {
  const out = { value: undefined };
  promise.then((value) => {
    out.value = value;
  });
  return out;
}

// A stand-in for a Capacitor plugin. Every call is logged. A method that is not listed throws, as on a page without the plugin.
function fakePlugin(name, methods = {}) {
  const log = [];
  const listeners = new Map();
  const target = {
    log,
    count: (method) => log.filter((entry) => entry[0] === method).length,
    addListener(event, fn) {
      log.push(['addListener', event]);
      listeners.set(event, [...(listeners.get(event) ?? []), fn]);
      return { remove() {} };
    },
    emit(event, ...args) {
      for (const fn of listeners.get(event) ?? []) fn(...args);
    },
  };
  for (const [method, impl] of Object.entries(methods)) {
    target[method] = (...args) => {
      log.push([method, ...args]);
      return impl(...args);
    };
  }
  return new Proxy(target, {
    get(obj, prop) {
      if (typeof prop === 'symbol' || prop in obj) return obj[prop];
      throw new Error(`${name}.${prop} is not on this page`);
    },
  });
}

// By default the plugin answers at once, and the reward promise stays open until the test decides.
function fakeAdMob(over = {}) {
  return fakePlugin('AdMob', {
    initialize: () => Promise.resolve(),
    prepareRewardVideoAd: () => Promise.resolve(),
    prepareInterstitial: () => Promise.resolve(),
    showRewardVideoAd: () => new Promise(() => {}),
    showInterstitial: () => Promise.resolve(),
    ...over,
  });
}

// Builds the service, starts it and lets the plugin answers land.
async function started(AdMob = fakeAdMob()) {
  const App = fakePlugin('App');
  const { service, start } = createAdMobService({ AdMob, App, ids: AD_IDS });
  start();
  await flush();
  return { AdMob, App, service };
}

test('listeners are registered once at creation, and nothing is called before start', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = fakeAdMob();
  const App = fakePlugin('App');
  createAdMobService({ AdMob, App, ids: AD_IDS });
  assert.equal(AdMob.log.filter(([m]) => m === 'addListener').length, 7);
  assert.equal(App.log.filter(([m]) => m === 'addListener').length, 2);
  assert.equal(AdMob.count('initialize'), 0);
  assert.equal(AdMob.count('prepareRewardVideoAd'), 0);
});

test('start initializes once, even when called again while the plugin is still answering', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const init = manual();
  const AdMob = fakeAdMob({ initialize: () => init.promise });
  const App = fakePlugin('App');
  const { start } = createAdMobService({ AdMob, App, ids: AD_IDS });
  start();
  start();
  await flush();
  assert.equal(AdMob.count('initialize'), 1);
  init.resolve();
  await flush();
  start();
  await flush();
  assert.equal(AdMob.count('initialize'), 1);
  assert.equal(AdMob.count('prepareRewardVideoAd'), 1);
  assert.equal(AdMob.count('prepareInterstitial'), 1);
  assert.deepEqual(AdMob.log.find(([m]) => m === 'initialize')[1], { maxAdContentRating: 'Teen', initializeForTesting: true });
});

test('a failed initialize is tried again after the retry wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let calls = 0;
  const AdMob = fakeAdMob({
    initialize: () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve();
    },
  });
  await started(AdMob);
  assert.equal(AdMob.count('initialize'), 1);
  t.mock.timers.tick(4999);
  await flush();
  assert.equal(AdMob.count('initialize'), 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(AdMob.count('initialize'), 2);
  assert.equal(AdMob.count('prepareRewardVideoAd'), 1);
});

test('an initialize with no answer for 60 s is tried again, and a late answer still starts the ads once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const first = manual();
  let calls = 0;
  const AdMob = fakeAdMob({
    initialize: () => {
      calls += 1;
      return calls === 1 ? first.promise : new Promise(() => {});
    },
  });
  await started(AdMob);
  t.mock.timers.tick(MIN);
  await flush();
  assert.equal(AdMob.count('initialize'), 1);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(AdMob.count('initialize'), 2);
  first.resolve();
  await flush();
  assert.equal(AdMob.count('prepareRewardVideoAd'), 1);
  t.mock.timers.tick(5 * MIN);
  await flush();
  assert.equal(AdMob.count('initialize'), 2);
});

test('a failed load is tried again per ad type, and a good load resets the wait', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let calls = 0;
  const AdMob = fakeAdMob({
    prepareInterstitial: () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('no fill')) : Promise.resolve();
    },
  });
  const { service } = await started(AdMob);
  assert.equal(service.interstitialReady(), false);
  assert.equal(service.rewardedReady(), true);
  assert.equal(AdMob.count('prepareInterstitial'), 1);
  t.mock.timers.tick(4999);
  await flush();
  assert.equal(AdMob.count('prepareInterstitial'), 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(AdMob.count('prepareInterstitial'), 2);
  assert.equal(service.interstitialReady(), true);
  assert.equal(AdMob.count('prepareRewardVideoAd'), 1);
});

test('a load with no answer for 60 s counts as failed, and its late answer is ignored', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const first = manual();
  const second = manual();
  const answers = [first, second];
  const AdMob = fakeAdMob({
    prepareRewardVideoAd: () => answers.shift()?.promise ?? Promise.resolve(),
  });
  const { service } = await started(AdMob);
  assert.equal(service.rewardedReady(), false);
  t.mock.timers.tick(60 * 1000);
  await flush();
  assert.equal(AdMob.count('prepareRewardVideoAd'), 1);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(AdMob.count('prepareRewardVideoAd'), 2);
  first.resolve();
  await flush();
  assert.equal(service.rewardedReady(), false);
  second.resolve();
  await flush();
  assert.equal(service.rewardedReady(), true);
});

test('a loaded ad is replaced by a new one at 55 minutes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = fakeAdMob();
  const { service } = await started(AdMob);
  assert.equal(service.rewardedReady(), true);
  t.mock.timers.tick(55 * MIN - 1);
  await flush();
  assert.equal(service.rewardedReady(), true);
  assert.equal(AdMob.count('prepareRewardVideoAd'), 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(AdMob.count('prepareRewardVideoAd'), 2);
  assert.equal(service.rewardedReady(), true);
});

test('a reward earned with the ad open does not resolve until the ad is closed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  await flush();
  AdMob.emit('onRewardedVideoAdShowed');
  AdMob.emit('onRewardedVideoAdReward');
  await flush();
  assert.equal(result.value, undefined);
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, true);
});

test('closing a rewarded ad without the reward gives false', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  AdMob.emit('onRewardedVideoAdShowed');
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, false);
});

test('closing a full-screen ad gives true', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  const result = track(service.showInterstitial({ onShown() {} }));
  await flush();
  AdMob.emit('interstitialAdShowed');
  AdMob.emit('interstitialAdDismissed');
  await flush();
  assert.equal(result.value, true);
});

test('an ad that fails to open gives false', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  await flush();
  AdMob.emit('onRewardedVideoAdFailedToShow');
  await flush();
  assert.equal(result.value, false);
});

test('the showInterstitial promise resolves at once and does not end the ad', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  const result = track(service.showInterstitial({ onShown() {} }));
  await flush();
  assert.equal(result.value, undefined);
  AdMob.emit('interstitialAdShowed');
  AdMob.emit('interstitialAdDismissed');
  await flush();
  assert.equal(result.value, true);
});

test('a rewarded ad open for 10 minutes with the game paused is not ended', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, App, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  AdMob.emit('onRewardedVideoAdShowed');
  App.emit('pause');
  t.mock.timers.tick(10 * MIN);
  await flush();
  assert.equal(result.value, undefined);
  AdMob.emit('onRewardedVideoAdReward');
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, true);
});

test('after the game resumes with no close event, the ad ends 3 s later with true when rewarded', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, App, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  AdMob.emit('onRewardedVideoAdShowed');
  AdMob.emit('onRewardedVideoAdReward');
  App.emit('resume');
  t.mock.timers.tick(2999);
  await flush();
  assert.equal(result.value, undefined);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(result.value, true);
});

test('after the game resumes with no close event, the ad ends 3 s later with false without the reward', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, App, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  AdMob.emit('onRewardedVideoAdShowed');
  App.emit('resume');
  t.mock.timers.tick(2999);
  await flush();
  assert.equal(result.value, undefined);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(result.value, false);
});

test('a pause within the 3 s cancels the count', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, App, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  AdMob.emit('onRewardedVideoAdShowed');
  App.emit('resume');
  t.mock.timers.tick(1000);
  App.emit('pause');
  t.mock.timers.tick(10000);
  await flush();
  assert.equal(result.value, undefined);
  AdMob.emit('onRewardedVideoAdReward');
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, true);
});

test('a resume before the ad appears does not count', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, App, service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  App.emit('resume');
  t.mock.timers.tick(10000);
  await flush();
  assert.equal(result.value, undefined);
  AdMob.emit('onRewardedVideoAdShowed');
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, false);
});

test('onShown is called once, when the ad appears', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  let shown = 0;
  service.showRewarded({
    onShown: () => {
      shown += 1;
    },
  });
  AdMob.emit('onRewardedVideoAdShowed');
  AdMob.emit('onRewardedVideoAdShowed');
  assert.equal(shown, 1);
});

test('an ad that does not appear within 30 s gives false', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { service } = await started();
  const result = track(service.showRewarded({ onShown() {} }));
  t.mock.timers.tick(29999);
  await flush();
  assert.equal(result.value, undefined);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(result.value, false);
});

test('after an ad ends the next one loads, and a show with no ad ready gives false without calling the plugin', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const pending = manual();
  const AdMob = fakeAdMob({
    prepareInterstitial: () => (AdMob.count('prepareInterstitial') === 1 ? Promise.resolve() : pending.promise),
  });
  const { service } = await started(AdMob);
  const result = track(service.showInterstitial({ onShown() {} }));
  AdMob.emit('interstitialAdShowed');
  AdMob.emit('interstitialAdDismissed');
  await flush();
  assert.equal(result.value, true);
  assert.equal(AdMob.count('prepareInterstitial'), 2);
  assert.equal(service.interstitialReady(), false);
  const again = track(service.showInterstitial({ onShown() {} }));
  await flush();
  assert.equal(again.value, false);
  assert.equal(AdMob.count('showInterstitial'), 1);
  pending.resolve();
  await flush();
  assert.equal(service.interstitialReady(), true);
});

test('an event with no ad in progress is ignored, and an event of one kind does not touch the other', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  AdMob.emit('interstitialAdDismissed');
  AdMob.emit('onRewardedVideoAdDismissed');
  let shown = 0;
  const result = track(service.showRewarded({
    onShown: () => {
      shown += 1;
    },
  }));
  await flush();
  AdMob.emit('interstitialAdShowed');
  AdMob.emit('interstitialAdDismissed');
  await flush();
  assert.equal(result.value, undefined);
  assert.equal(shown, 0);
  AdMob.emit('onRewardedVideoAdShowed');
  assert.equal(shown, 1);
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, false);
});

test('a plugin that throws never breaks an answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = fakeAdMob({
    showRewardVideoAd: () => {
      throw new Error('boom');
    },
  });
  const { service } = await started(AdMob);
  assert.equal(service.rewardedReady(), true);
  const result = track(service.showRewarded({ onShown() {} }));
  await flush();
  assert.equal(result.value, false);
  assert.equal(AdMob.count('showRewardVideoAd'), 1);

  const broken = fakeAdMob({
    initialize: () => {
      throw new Error('boom');
    },
  });
  const App = fakePlugin('App');
  const { service: quiet, start } = createAdMobService({ AdMob: broken, App, ids: AD_IDS });
  assert.doesNotThrow(() => start());
  await flush();
  assert.equal(quiet.rewardedReady(), false);
});

test('through createAds, a reward with the ad open for 5 minutes is true', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { AdMob, service } = await started();
  const ads = createAds({ service });
  const result = track(ads.reward());
  await flush();
  AdMob.emit('onRewardedVideoAdShowed');
  t.mock.timers.tick(5 * MIN);
  await flush();
  assert.equal(result.value, undefined);
  AdMob.emit('onRewardedVideoAdReward');
  AdMob.emit('onRewardedVideoAdDismissed');
  await flush();
  assert.equal(result.value, true);
});
