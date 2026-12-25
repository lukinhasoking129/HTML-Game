import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNativeAds } from '../src/ads/native.js';
import { createAds } from '../src/ads/ads.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

// The three plugins as Capacitor hands them over. calls lists every method in order; over replaces answers.
function fakeCapacitor(over = {}) {
  const calls = [];
  const plugin = (methods) => {
    const out = { addListener: () => ({ remove() {} }) };
    for (const [name, answer] of Object.entries(methods)) {
      out[name] = async (options) => {
        calls.push(name);
        return over[name] ? over[name](options) : answer;
      };
    }
    return out;
  };
  return {
    calls,
    Plugins: {
      App: plugin({}),
      AdMob: plugin({
        requestConsentInfo: { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' },
        initialize: undefined,
        prepareRewardVideoAd: {},
        prepareInterstitial: {},
      }),
      NativePurchases: plugin({
        getProduct: { product: { priceString: 'R$ 9,90' } },
        getPurchases: { purchases: [] },
      }),
    },
  };
}

test('without the plugins there is nothing to offer', () => {
  assert.equal(createNativeAds({ Capacitor: undefined }), null);
  assert.equal(createNativeAds({ Capacitor: { Plugins: {} } }), null);
  const partial = fakeCapacitor();
  delete partial.Plugins.NativePurchases;
  assert.equal(createNativeAds({ Capacitor: partial }), null);
});

test('no plugin method runs before start', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const Capacitor = fakeCapacitor();
  createNativeAds({ Capacitor });
  await flush();
  assert.deepEqual(Capacitor.calls, []);
});

test('after start the consent is asked first, and the ads and the price load', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] }); // a loaded ad waits 55 minutes to be replaced
  const Capacitor = fakeCapacitor();
  const native = createNativeAds({ Capacitor });
  const ads = createAds({ service: native.service, store: native.store, privacy: native.privacy });
  assert.equal(ads.canReward(), false);
  native.start();
  await flush();
  assert.ok(Capacitor.calls.indexOf('requestConsentInfo') < Capacitor.calls.indexOf('initialize'));
  assert.equal(ads.canReward(), true);
  assert.equal(ads.canInterstitial(), true);
  assert.equal(ads.price(), 'R$ 9,90');
  assert.equal(ads.privacyRequired(), false);
  assert.equal(await ads.sync(), 'none');
});

test('while the consent does not allow ads none is loaded, and the store still works', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const Capacitor = fakeCapacitor({
    requestConsentInfo: () => ({ status: 'REQUIRED', isConsentFormAvailable: true, canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' }),
  });
  const native = createNativeAds({ Capacitor });
  native.start();
  await flush();
  assert.equal(Capacitor.calls.includes('initialize'), false);
  assert.equal(Capacitor.calls.includes('prepareRewardVideoAd'), false);
  assert.equal(native.service.rewardedReady(), false);
  assert.equal(native.consent.formDue(), true);
  assert.equal(native.privacy.required(), true);
  assert.equal(native.store.price(), 'R$ 9,90');
});
