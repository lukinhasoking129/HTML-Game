import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSave } from '../src/core/save.js';
import { applyOwnership, countRun, interstitialDue, interstitialShown } from '../src/ads/policy.js';
import { createAds } from '../src/ads/ads.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const flush = () => new Promise((resolve) => setImmediate(resolve));

// A promise the test settles by hand, so no timer decides the outcome.
function manual() {
  let settle;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

function fakeService(over = {}) {
  return {
    rewardedReady: () => true,
    interstitialReady: () => true,
    showRewarded: () => Promise.resolve(true),
    showInterstitial: () => Promise.resolve(true),
    ...over,
  };
}

function fakeStore(over = {}) {
  return {
    price: () => 'R$ 9,90',
    buy: () => Promise.resolve('bought'),
    restore: () => Promise.resolve('restored'),
    ...over,
  };
}

function fakePrivacy(over = {}) {
  return {
    required: () => true,
    open: () => Promise.resolve('closed'),
    ...over,
  };
}

// Records every onBusy call, in order.
function busyLog() {
  const calls = [];
  return { calls, onBusy: (value) => calls.push(value) };
}

function saveWithCounts(runsFinished, runsSinceAd) {
  const save = defaultSave();
  save.ads = { runsFinished, runsSinceAd };
  return save;
}

// Plays runs one by one, showing the interstitial whenever it is due. Returns the run numbers that showed it.
function playRuns(save, runs, rewardOnRun = 0) {
  const shown = [];
  for (let run = 1; run <= runs; run += 1) {
    countRun(save);
    if (interstitialDue(save, { sinceReward: run === rewardOnRun ? 0 : Infinity })) {
      shown.push(run);
      interstitialShown(save);
    }
  }
  return shown;
}

test('countRun adds one to both counters and leaves the rest alone', () => {
  const save = defaultSave();
  countRun(save);
  assert.deepEqual(save.ads, { runsFinished: 1, runsSinceAd: 1 });
  assert.equal(save.noAdsPurchased, false);
});

test('over nine runs the interstitial is due exactly on runs 3, 6 and 9', () => {
  assert.deepEqual(playRuns(defaultSave(), 9), [3, 6, 9]);
});

test('a rewarded ad in the third run moves that interstitial to run 4, and the next one to run 7', () => {
  assert.deepEqual(playRuns(defaultSave(), 7, 3), [4, 7]);
});

test('the first run of a new player never shows an interstitial', () => {
  assert.equal(interstitialDue(saveWithCounts(1, 5)), false);
  assert.equal(interstitialDue(saveWithCounts(2, 3)), true);
});

test('sinceReward of 59 blocks the interstitial and 60 does not', () => {
  assert.equal(interstitialDue(saveWithCounts(3, 3), { sinceReward: 59 }), false);
  assert.equal(interstitialDue(saveWithCounts(3, 3), { sinceReward: 60 }), true);
});

test('interstitialDue is false while fewer than three runs have passed since the last one', () => {
  assert.equal(interstitialDue(saveWithCounts(4, 2)), false);
  assert.equal(interstitialDue(saveWithCounts(4, 3)), true);
});

test('interstitialShown resets only runsSinceAd', () => {
  const save = saveWithCounts(5, 4);
  interstitialShown(save);
  assert.deepEqual(save.ads, { runsFinished: 5, runsSinceAd: 0 });
});

test('a player who bought No Ads never gets an interstitial', () => {
  const save = defaultSave();
  save.noAdsPurchased = true;
  assert.deepEqual(playRuns(save, 9), []);
  const due = saveWithCounts(9, 9);
  due.noAdsPurchased = true;
  assert.equal(interstitialDue(due, { sinceReward: Infinity }), false);
});

test('enabled is true only with a service', () => {
  assert.equal(createAds().enabled, false);
  assert.equal(createAds({ service: fakeService() }).enabled, true);
});

test('busy is false before any ad, and is read through a getter', () => {
  const ads = createAds({ service: fakeService() });
  assert.equal(ads.busy, false);
});

test('canReward and canInterstitial follow the service readiness', () => {
  const ads = createAds({ service: fakeService({ rewardedReady: () => false }) });
  assert.equal(ads.canReward(), false);
  assert.equal(ads.canInterstitial(), true);
});

test('readiness that is not exactly true counts as not ready', () => {
  const ads = createAds({ service: fakeService({ rewardedReady: () => 'yes', interstitialReady: () => 1 }) });
  assert.equal(ads.canReward(), false);
  assert.equal(ads.canInterstitial(), false);
});

test('canReward and canInterstitial are false with no service', () => {
  const ads = createAds();
  assert.equal(ads.canReward(), false);
  assert.equal(ads.canInterstitial(), false);
});

test('a readiness check that throws counts as not ready', () => {
  const ads = createAds({ service: fakeService({ rewardedReady: () => { throw new Error('no sdk'); } }) });
  assert.equal(ads.canReward(), false);
});

test('while an ad is open no ad can be offered', async () => {
  const m = manual();
  const ads = createAds({ service: fakeService({ showRewarded: () => m.promise }), timeoutMs: 20 });
  const pending = ads.reward();
  assert.equal(ads.busy, true);
  assert.equal(ads.canReward(), false);
  assert.equal(ads.canInterstitial(), false);
  m.settle(true);
  assert.equal(await pending, true);
});

test('reward resolves true when the service resolves true, and onBusy runs once each way', async () => {
  const log = busyLog();
  const ads = createAds({ service: fakeService(), onBusy: log.onBusy, timeoutMs: 20 });
  assert.equal(await ads.reward(), true);
  assert.deepEqual(log.calls, [true, false]);
  assert.equal(ads.busy, false);
});

test('reward is false when the service resolves anything but exactly true', async () => {
  for (const answer of [false, 'yes', 1, null, undefined]) {
    const ads = createAds({ service: fakeService({ showRewarded: () => Promise.resolve(answer) }), timeoutMs: 20 });
    assert.equal(await ads.reward(), false, `answer ${String(answer)}`);
  }
});

test('reward is false and never rejects when the service rejects or throws at once', async () => {
  const rejects = createAds({
    service: fakeService({ showRewarded: () => Promise.reject(new Error('no ad')) }),
    timeoutMs: 20,
  });
  assert.equal(await rejects.reward(), false);
  const throws = createAds({
    service: fakeService({ showRewarded: () => { throw new Error('boom'); } }),
    timeoutMs: 20,
  });
  assert.equal(await throws.reward(), false);
  assert.equal(throws.busy, false);
});

test('reward is false without opening anything when no ad can be shown', async () => {
  let opened = 0;
  const show = () => {
    opened += 1;
    return Promise.resolve(true);
  };
  assert.equal(await createAds().reward(), false);
  assert.equal(await createAds({ service: fakeService({ rewardedReady: () => false, showRewarded: show }) }).reward(), false);
  assert.equal(opened, 0);
});

test('reward is false when the ad runs past timeoutMs, and busy goes back to false', async () => {
  const log = busyLog();
  const ads = createAds({
    service: fakeService({ showRewarded: () => new Promise(() => {}) }),
    onBusy: log.onBusy,
    timeoutMs: 20,
  });
  assert.equal(await ads.reward(), false);
  assert.equal(ads.busy, false);
  assert.deepEqual(log.calls, [true, false]);
});

test('an answer that comes after the timeout is ignored', async () => {
  const log = busyLog();
  const late = () => new Promise((resolve) => setTimeout(() => resolve(true), 60));
  const ads = createAds({ service: fakeService({ showRewarded: late }), onBusy: log.onBusy, timeoutMs: 20 });
  assert.equal(await ads.reward(), false);
  await wait(80);
  assert.deepEqual(log.calls, [true, false]);
  assert.equal(ads.busy, false);
});

test('the timeout timer is cleared once the ad answers', async () => {
  const cleared = [];
  const realClear = globalThis.clearTimeout;
  globalThis.clearTimeout = (id) => {
    cleared.push(id);
    return realClear(id);
  };
  try {
    const ads = createAds({ service: fakeService(), timeoutMs: 20 });
    assert.equal(await ads.reward(), true);
    assert.equal(cleared.length, 1);
  } finally {
    globalThis.clearTimeout = realClear;
  }
});

test('a second reward while one is open returns false and opens nothing new', async () => {
  let opened = 0;
  const m = manual();
  const ads = createAds({
    service: fakeService({
      showRewarded: () => {
        opened += 1;
        return m.promise;
      },
    }),
    timeoutMs: 20,
  });
  const first = ads.reward();
  assert.equal(await ads.reward(), false);
  assert.equal(opened, 1);
  m.settle(true);
  assert.equal(await first, true);
});

test('interstitial resolves true only on exactly true, and follows the same busy rules', async () => {
  const log = busyLog();
  const ads = createAds({ service: fakeService(), onBusy: log.onBusy, timeoutMs: 20 });
  assert.equal(await ads.interstitial(), true);
  assert.deepEqual(log.calls, [true, false]);

  const no = createAds({ service: fakeService({ showInterstitial: () => Promise.resolve('yes') }), timeoutMs: 20 });
  assert.equal(await no.interstitial(), false);

  const rejects = createAds({
    service: fakeService({ showInterstitial: () => Promise.reject(new Error('no ad')) }),
    timeoutMs: 20,
  });
  assert.equal(await rejects.interstitial(), false);

  const throws = createAds({
    service: fakeService({ showInterstitial: () => { throw new Error('boom'); } }),
    timeoutMs: 20,
  });
  assert.equal(await throws.interstitial(), false);
  assert.equal(throws.busy, false);
});

test('interstitial is false without opening anything when it is not ready', async () => {
  let opened = 0;
  const ads = createAds({
    service: fakeService({
      interstitialReady: () => false,
      showInterstitial: () => {
        opened += 1;
        return Promise.resolve(true);
      },
    }),
  });
  assert.equal(await ads.interstitial(), false);
  assert.equal(opened, 0);
});

test('interstitial is false when it runs past timeoutMs', async () => {
  const log = busyLog();
  const ads = createAds({
    service: fakeService({ showInterstitial: () => new Promise(() => {}) }),
    onBusy: log.onBusy,
    timeoutMs: 20,
  });
  assert.equal(await ads.interstitial(), false);
  assert.equal(ads.busy, false);
  assert.deepEqual(log.calls, [true, false]);
});

test('a second interstitial while one is open returns false', async () => {
  let opened = 0;
  const m = manual();
  const ads = createAds({
    service: fakeService({
      showInterstitial: () => {
        opened += 1;
        return m.promise;
      },
    }),
    timeoutMs: 20,
  });
  const first = ads.interstitial();
  assert.equal(await ads.interstitial(), false);
  assert.equal(opened, 1);
  m.settle(true);
  assert.equal(await first, true);
});

test('a broken onBusy does not stop the answer, and busy still goes back to false', async () => {
  const broken = () => {
    throw new Error('ui broke');
  };
  const ads = createAds({ service: fakeService(), store: fakeStore(), onBusy: broken, timeoutMs: 20 });
  assert.equal(await ads.reward(), true);
  assert.equal(ads.busy, false);
  assert.equal(await ads.buy(), 'bought');
  assert.equal(ads.busy, false);
});

test('buy passes through the four store answers', async () => {
  for (const answer of ['bought', 'pending', 'cancelled', 'failed']) {
    const ads = createAds({ store: fakeStore({ buy: () => Promise.resolve(answer) }) });
    assert.equal(await ads.buy(), answer);
  }
});

test('buy turns an unknown answer, a rejection or a throw into failed', async () => {
  const unknown = createAds({ store: fakeStore({ buy: () => Promise.resolve('maybe') }) });
  assert.equal(await unknown.buy(), 'failed');
  const rejects = createAds({ store: fakeStore({ buy: () => Promise.reject(new Error('x')) }) });
  assert.equal(await rejects.buy(), 'failed');
  const throws = createAds({
    store: fakeStore({
      buy: () => {
        throw new Error('x');
      },
    }),
  });
  assert.equal(await throws.buy(), 'failed');
  assert.equal(throws.busy, false);
});

test('buy and restore are failed with no store', async () => {
  const ads = createAds();
  assert.equal(await ads.buy(), 'failed');
  assert.equal(await ads.restore(), 'failed');
});

test('restore passes through its three answers and turns anything else into failed', async () => {
  for (const answer of ['restored', 'none', 'failed']) {
    const ads = createAds({ store: fakeStore({ restore: () => Promise.resolve(answer) }) });
    assert.equal(await ads.restore(), answer);
  }
  const unknown = createAds({ store: fakeStore({ restore: () => Promise.resolve('bought') }) });
  assert.equal(await unknown.restore(), 'failed');
  const rejects = createAds({ store: fakeStore({ restore: () => Promise.reject(new Error('x')) }) });
  assert.equal(await rejects.restore(), 'failed');
  const throws = createAds({
    store: fakeStore({
      restore: () => {
        throw new Error('x');
      },
    }),
  });
  assert.equal(await throws.restore(), 'failed');
  assert.equal(throws.busy, false);
});

test('buy marks busy while it waits, has no time limit, and reports busy once each way', async () => {
  const log = busyLog();
  const m = manual();
  const ads = createAds({ store: fakeStore({ buy: () => m.promise }), onBusy: log.onBusy, timeoutMs: 20 });
  const pending = ads.buy();
  await wait(40);
  assert.equal(ads.busy, true);
  m.settle('bought');
  assert.equal(await pending, 'bought');
  assert.deepEqual(log.calls, [true, false]);
  assert.equal(ads.busy, false);
});

test('while a purchase is pending no ad opens, and a second purchase or restore returns failed', async () => {
  let bought = 0;
  let restored = 0;
  const m = manual();
  const ads = createAds({
    service: fakeService(),
    store: fakeStore({
      buy: () => {
        bought += 1;
        return m.promise;
      },
      restore: () => {
        restored += 1;
        return Promise.resolve('restored');
      },
    }),
    timeoutMs: 20,
  });
  const pending = ads.buy();
  assert.equal(ads.canReward(), false);
  assert.equal(ads.canInterstitial(), false);
  assert.equal(await ads.reward(), false);
  assert.equal(await ads.buy(), 'failed');
  assert.equal(await ads.restore(), 'failed');
  assert.equal(bought, 1);
  assert.equal(restored, 0);
  m.settle('bought');
  assert.equal(await pending, 'bought');
});

test('price is the store text, or null with no store, a non-text answer or a throw', () => {
  assert.equal(createAds({ store: fakeStore() }).price(), 'R$ 9,90');
  assert.equal(createAds().price(), null);
  assert.equal(createAds({ store: fakeStore({ price: () => 9.9 }) }).price(), null);
  assert.equal(
    createAds({
      store: fakeStore({
        price: () => {
          throw new Error('x');
        },
      }),
    }).price(),
    null,
  );
});

test('an ad that stays open past the time limit keeps busy, and its true answer still pays out', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const m = manual();
  const ads = createAds({
    service: fakeService({
      showRewarded: ({ onShown }) => {
        onShown();
        return m.promise;
      },
    }),
  });
  const pending = ads.reward();
  t.mock.timers.tick(10 * 60 * 1000);
  assert.equal(ads.busy, true);
  m.settle(true);
  assert.equal(await pending, true);
});

test('without timeoutMs an ad that never opens gives false after 20 seconds, not before', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ads = createAds({ service: fakeService({ showRewarded: () => new Promise(() => {}) }) });
  let answer = 'pending';
  ads.reward().then((value) => {
    answer = value;
  });
  t.mock.timers.tick(19999);
  await flush();
  assert.equal(answer, 'pending');
  t.mock.timers.tick(1);
  await flush();
  assert.equal(answer, false);
});

test('onShown does nothing when called twice, after the ad ended, or after the time limit', async () => {
  let shownLate;
  const ads = createAds({
    service: fakeService({
      showRewarded: ({ onShown }) => {
        shownLate = onShown;
        onShown();
        onShown();
        return Promise.resolve(true);
      },
    }),
    timeoutMs: 20,
  });
  assert.equal(await ads.reward(), true);
  assert.doesNotThrow(() => shownLate());
  assert.equal(ads.busy, false);

  let lateAfterTimeout;
  const slow = createAds({
    service: fakeService({
      showRewarded: ({ onShown }) => {
        lateAfterTimeout = onShown;
        return new Promise(() => {});
      },
    }),
    timeoutMs: 20,
  });
  assert.equal(await slow.reward(), false);
  assert.doesNotThrow(() => lateAfterTimeout());
  assert.equal(slow.busy, false);
});

test('sync passes through restored, none and failed', async () => {
  for (const answer of ['restored', 'none', 'failed']) {
    const ads = createAds({ store: fakeStore({ restore: () => Promise.resolve(answer) }) });
    assert.equal(await ads.sync(), answer);
  }
});

test('sync turns an unknown answer, a rejection, a throw or a missing store into failed', async () => {
  const unknown = createAds({ store: fakeStore({ restore: () => Promise.resolve('bought') }) });
  assert.equal(await unknown.sync(), 'failed');
  const rejects = createAds({ store: fakeStore({ restore: () => Promise.reject(new Error('x')) }) });
  assert.equal(await rejects.sync(), 'failed');
  const throws = createAds({
    store: fakeStore({
      restore: () => {
        throw new Error('x');
      },
    }),
  });
  assert.equal(await throws.sync(), 'failed');
  assert.equal(await createAds().sync(), 'failed');
});

test('sync with an ad open returns failed without calling the store', async () => {
  let asked = 0;
  const m = manual();
  const ads = createAds({
    service: fakeService({ showRewarded: ({ onShown }) => {
      onShown();
      return m.promise;
    } }),
    store: fakeStore({
      restore: () => {
        asked += 1;
        return Promise.resolve('none');
      },
    }),
  });
  const pending = ads.reward();
  assert.equal(await ads.sync(), 'failed');
  assert.equal(asked, 0);
  m.settle(true);
  assert.equal(await pending, true);
});

test('sync does not change busy or call onBusy', async () => {
  const log = busyLog();
  const ads = createAds({ store: fakeStore(), onBusy: log.onBusy });
  assert.equal(await ads.sync(), 'restored');
  assert.equal(ads.busy, false);
  assert.deepEqual(log.calls, []);
});

test('two syncs at the same time make one store query and share its answer', async () => {
  let asked = 0;
  const m = manual();
  const ads = createAds({
    store: fakeStore({
      restore: () => {
        asked += 1;
        return m.promise;
      },
    }),
  });
  const first = ads.sync();
  const second = ads.sync();
  m.settle('none');
  assert.equal(await first, 'none');
  assert.equal(await second, 'none');
  assert.equal(asked, 1);
});

test('a buy started during a sync makes the sync return failed, even when the store said none', async () => {
  const restore = manual();
  const bought = manual();
  const ads = createAds({ store: fakeStore({ restore: () => restore.promise, buy: () => bought.promise }) });
  const sync = ads.sync();
  const pending = ads.buy();
  restore.settle('none');
  assert.equal(await sync, 'failed');
  bought.settle('bought');
  assert.equal(await pending, 'bought');
});

test('privacyRequired is true only when the form says exactly true, and does not depend on busy', async () => {
  assert.equal(createAds().privacyRequired(), false);
  assert.equal(createAds({ privacy: fakePrivacy({ required: () => 'yes' }) }).privacyRequired(), false);
  assert.equal(
    createAds({
      privacy: fakePrivacy({
        required: () => {
          throw new Error('x');
        },
      }),
    }).privacyRequired(),
    false,
  );
  assert.equal(createAds({ privacy: fakePrivacy() }).privacyRequired(), true);

  const m = manual();
  const ads = createAds({
    service: fakeService({ showRewarded: ({ onShown }) => {
      onShown();
      return m.promise;
    } }),
    privacy: fakePrivacy(),
  });
  const pending = ads.reward();
  assert.equal(ads.privacyRequired(), true);
  m.settle(true);
  await pending;
});

test('privacy opens nothing and gives false when the form is not required or an ad is open', async () => {
  let opened = 0;
  const open = () => {
    opened += 1;
    return Promise.resolve('closed');
  };
  const idle = createAds({ privacy: fakePrivacy({ required: () => false, open }) });
  assert.equal(await idle.privacy(), false);
  assert.equal(opened, 0);

  const m = manual();
  const ads = createAds({
    service: fakeService({ showRewarded: ({ onShown }) => {
      onShown();
      return m.promise;
    } }),
    privacy: fakePrivacy({ open }),
  });
  const pending = ads.reward();
  assert.equal(await ads.privacy(), false);
  assert.equal(opened, 0);
  m.settle(true);
  assert.equal(await pending, true);
});

test('privacy keeps busy up while the form is open, with no time limit, and is true whatever the form resolves with', async () => {
  const log = busyLog();
  const m = manual();
  const ads = createAds({ privacy: fakePrivacy({ open: () => m.promise }), onBusy: log.onBusy, timeoutMs: 20 });
  const pending = ads.privacy();
  await wait(40);
  assert.equal(ads.busy, true);
  m.settle('closed');
  assert.equal(await pending, true);
  assert.deepEqual(log.calls, [true, false]);
  assert.equal(ads.busy, false);
});

test('privacy is false when the form rejects or throws, and never rejects', async () => {
  const rejects = createAds({ privacy: fakePrivacy({ open: () => Promise.reject(new Error('x')) }) });
  assert.equal(await rejects.privacy(), false);
  assert.equal(rejects.busy, false);
  const throws = createAds({
    privacy: fakePrivacy({
      open: () => {
        throw new Error('x');
      },
    }),
  });
  assert.equal(await throws.privacy(), false);
  assert.equal(throws.busy, false);
});

test('the store answer turns the ads off, turns them back on after a refund, and changes nothing when it failed', () => {
  const save = defaultSave();
  assert.equal(applyOwnership(save, 'none'), false);
  assert.equal(applyOwnership(save, 'restored'), true);
  assert.equal(save.noAdsPurchased, true);
  assert.equal(applyOwnership(save, 'restored'), false);
  assert.equal(applyOwnership(save, 'failed'), false);
  assert.equal(applyOwnership(save, 'pending'), false);
  assert.equal(save.noAdsPurchased, true);
  assert.equal(applyOwnership(save, 'none'), true);
  assert.equal(save.noAdsPurchased, false);
  assert.equal(applyOwnership(save, 'bought'), true);
  assert.equal(save.noAdsPurchased, true);
});
