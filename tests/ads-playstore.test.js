import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayStore } from '../src/ads/playstore.js';
import { createAds } from '../src/ads/ads.js';

const PRODUCT = 'remove_ads';
const TOKEN = 'tok-1';
const flush = () => new Promise((resolve) => setImmediate(resolve));

// Counts the calls of a plugin method; calls[i] is the argument of call i.
function spy(run) {
  const fn = (arg) => {
    fn.calls.push(arg);
    return run(arg);
  };
  fn.calls = [];
  return fn;
}

// A stand-in plugin: only the given methods exist, and any other one throws, as it does on a page without it.
function fakePlugin(name, methods) {
  return new Proxy(methods, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol' || prop === 'then') return undefined;
      throw new Error(`${name}.${prop} is not on this page`);
    },
  });
}

function fakeApp() {
  const listeners = {};
  const App = fakePlugin('App', {
    addListener(event, fn) {
      (listeners[event] ??= []).push(fn);
      return { remove() {} };
    },
  });
  return { App, emit: (event) => (listeners[event] ?? []).forEach((fn) => fn()) };
}

function nativeWith(over = {}) {
  return fakePlugin('NativePurchases', {
    getProduct: spy(() => Promise.resolve({ product: { priceString: 'R$ 9,90' } })),
    purchaseProduct: spy(() => Promise.resolve({ purchaseState: '1', purchaseToken: TOKEN, isAcknowledged: true })),
    getPurchases: spy(() => Promise.resolve({ purchases: [] })),
    acknowledgePurchase: spy(() => Promise.resolve({})),
    ...over,
  });
}

function makeStore({ native = nativeWith(), app = fakeApp() } = {}) {
  const { store, start } = createPlayStore({ NativePurchases: native, App: app.App, productId: PRODUCT });
  return { store, start, native, app };
}

const owned = (over = {}) => ({ productIdentifier: PRODUCT, purchaseState: '1', purchaseToken: TOKEN, isAcknowledged: false, ...over });
const pending = (over = {}) => ({ productIdentifier: PRODUCT, purchaseState: '2', purchaseToken: TOKEN, isAcknowledged: false, ...over });
const purchasesOf = (...purchases) => ({ purchases });
const codeError = (code) => Object.assign(new Error(code), { code });

test('price comes from one lookup of our product', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { store, start, native } = makeStore();
  start();
  assert.equal(store.price(), null);
  await flush();
  assert.equal(store.price(), 'R$ 9,90');
  assert.deepEqual(native.getProduct.calls, [{ productIdentifier: PRODUCT, productType: 'inapp' }]);
});

test('a failed price lookup is asked again after 5 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let asks = 0;
  const native = nativeWith({
    getProduct: spy(() => {
      asks += 1;
      return asks === 1 ? Promise.reject(codeError('NETWORK')) : Promise.resolve({ product: { priceString: 'R$ 9,90' } });
    }),
  });
  const { store, start } = makeStore({ native });
  start();
  await flush();
  assert.equal(store.price(), null);
  t.mock.timers.tick(4999);
  await flush();
  assert.equal(asks, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(store.price(), 'R$ 9,90');
  assert.equal(asks, 2);
});

test('a price lookup with no text is asked again after 5 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let asks = 0;
  const native = nativeWith({
    getProduct: spy(() => {
      asks += 1;
      return Promise.resolve(asks === 1 ? { product: {} } : { product: { priceString: 'R$ 9,90' } });
    }),
  });
  const { store, start } = makeStore({ native });
  start();
  await flush();
  assert.equal(store.price(), null);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(store.price(), 'R$ 9,90');
});

test('restore gives failed when the store query is rejected', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ getPurchases: spy(() => Promise.reject(codeError('SERVICE_DISCONNECTED'))) });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'failed');
});

test('restore gives failed when the store query throws', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    getPurchases: spy(() => {
      throw new Error('bridge gone');
    }),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'failed');
});

test('restore gives failed when the store answer has no purchase list', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ getPurchases: spy(() => Promise.resolve({})) });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'failed');
});

test('restore gives failed when the store does not answer within 20 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ getPurchases: spy(() => new Promise(() => {})) });
  const { store } = makeStore({ native });
  let answer;
  const done = store.restore().then((value) => {
    answer = value;
  });
  t.mock.timers.tick(19999);
  await flush();
  assert.equal(answer, undefined);
  t.mock.timers.tick(1);
  await done;
  assert.equal(answer, 'failed');
});

test('a purchase of another product does not count as bought', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned({ productIdentifier: 'coin_pack', isAcknowledged: false })))),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'none');
  assert.equal(native.acknowledgePurchase.calls.length, 0);
});

test('restore gives none when nothing was bought', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { store } = makeStore();
  assert.equal(await store.restore(), 'none');
});

test('restore gives none for a pending purchase and does not confirm it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ getPurchases: spy(() => Promise.resolve(purchasesOf(pending()))) });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'none');
  assert.equal(native.acknowledgePurchase.calls.length, 0);
});

test('a pending purchase that is later owned and unconfirmed is restored and confirmed with its token', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let list = [pending()];
  const native = nativeWith({ getPurchases: spy(() => Promise.resolve({ purchases: list })) });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'none');
  list = [owned()];
  assert.equal(await store.restore(), 'restored');
  assert.deepEqual(native.acknowledgePurchase.calls, [{ purchaseToken: TOKEN }]);
});

test('a purchase that leaves the list after a refund is no longer restored', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let list = [owned({ isAcknowledged: true })];
  const native = nativeWith({ getPurchases: spy(() => Promise.resolve({ purchases: list })) });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'restored');
  list = [];
  assert.equal(await store.restore(), 'none');
});

test('a purchase already confirmed is not confirmed again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ getPurchases: spy(() => Promise.resolve(purchasesOf(owned({ isAcknowledged: true })))) });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'restored');
  assert.equal(native.acknowledgePurchase.calls.length, 0);
});

test('a refused confirmation does not change the restore answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned()))),
    acknowledgePurchase: spy(() => Promise.reject(codeError('ACKNOWLEDGE_FAILED'))),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.restore(), 'restored');
  assert.equal(native.acknowledgePurchase.calls.length, 1);
});

test('buy asks the store for the one-time product, confirmed automatically', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { store, native } = makeStore();
  await store.buy();
  assert.deepEqual(native.purchaseProduct.calls, [
    { productIdentifier: PRODUCT, productType: 'inapp', quantity: 1, isConsumable: false, autoAcknowledgePurchases: true },
  ]);
});

test('buy gives bought and confirms the answered purchase when it is not confirmed yet', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => Promise.resolve({ purchaseState: '1', purchaseToken: TOKEN, isAcknowledged: false })),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'bought');
  assert.deepEqual(native.acknowledgePurchase.calls, [{ purchaseToken: TOKEN }]);
});

test('buy gives pending for a pending answer and does not confirm it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => Promise.resolve({ purchaseState: '2', purchaseToken: TOKEN, isAcknowledged: false })),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'pending');
  assert.equal(native.acknowledgePurchase.calls.length, 0);
});

test('buy decides by the store query when the answer has no purchase state', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => Promise.resolve({})),
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned({ isAcknowledged: true })))),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'bought');
  assert.equal(native.getPurchases.calls.length, 1);
});

test('buy gives pending for the PURCHASE_PENDING error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ purchaseProduct: spy(() => Promise.reject(codeError('PURCHASE_PENDING'))) });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'pending');
});

test('buy gives cancelled for the USER_CANCELED error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ purchaseProduct: spy(() => Promise.reject(codeError('USER_CANCELED'))) });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'cancelled');
});

test('buy gives bought for ITEM_ALREADY_OWNED when the query finds it owned', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => Promise.reject(codeError('ITEM_ALREADY_OWNED'))),
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned({ isAcknowledged: true })))),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'bought');
});

test('buy gives pending for ITEM_ALREADY_OWNED when the query finds it pending', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => Promise.reject(codeError('ITEM_ALREADY_OWNED'))),
    getPurchases: spy(() => Promise.resolve(purchasesOf(pending()))),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'pending');
});

test('buy gives failed for ITEM_ALREADY_OWNED when the query fails', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => Promise.reject(codeError('ITEM_ALREADY_OWNED'))),
    getPurchases: spy(() => Promise.reject(codeError('SERVICE_DISCONNECTED'))),
  });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'failed');
});

test('buy gives failed for ITEM_ALREADY_OWNED when the query finds nothing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ purchaseProduct: spy(() => Promise.reject(codeError('ITEM_ALREADY_OWNED'))) });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'failed');
});

test('buy gives failed for any other error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({ purchaseProduct: spy(() => Promise.reject(codeError('BILLING_UNAVAILABLE'))) });
  const { store } = makeStore({ native });
  assert.equal(await store.buy(), 'failed');
});

test('buy waits without a time limit while the game is not resumed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let answerPurchase;
  const native = nativeWith({
    purchaseProduct: spy(() => new Promise((resolve) => {
      answerPurchase = resolve;
    })),
  });
  const { store } = makeStore({ native });
  let answer;
  const done = store.buy().then((value) => {
    answer = value;
  });
  t.mock.timers.tick(10 * 60 * 1000);
  await flush();
  assert.equal(answer, undefined);
  assert.equal(native.getPurchases.calls.length, 0);
  answerPurchase({ purchaseState: '2', purchaseToken: TOKEN, isAcknowledged: false });
  await done;
  assert.equal(answer, 'pending');
});

test('after the game resumes and 30 seconds pass with no answer, buy decides by the store query', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => new Promise(() => {})),
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned({ isAcknowledged: true })))),
  });
  const { store, app } = makeStore({ native });
  let answer;
  const done = store.buy().then((value) => {
    answer = value;
  });
  app.emit('resume');
  t.mock.timers.tick(29999);
  await flush();
  assert.equal(answer, undefined);
  t.mock.timers.tick(1);
  await done;
  assert.equal(answer, 'bought');
  assert.equal(native.getPurchases.calls.length, 1);
});

test('a pause cancels the 30 second count, and a new resume starts it again from zero', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const native = nativeWith({
    purchaseProduct: spy(() => new Promise(() => {})),
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned({ isAcknowledged: true })))),
  });
  const { store, app } = makeStore({ native });
  let answer;
  const done = store.buy().then((value) => {
    answer = value;
  });
  app.emit('resume');
  t.mock.timers.tick(20000);
  app.emit('pause');
  t.mock.timers.tick(60000);
  await flush();
  assert.equal(answer, undefined);
  assert.equal(native.getPurchases.calls.length, 0);
  app.emit('resume');
  t.mock.timers.tick(29999);
  await flush();
  assert.equal(answer, undefined);
  t.mock.timers.tick(1);
  await done;
  assert.equal(answer, 'bought');
});

test('a late purchase answer after the decision is ignored and confirms nothing again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let answerPurchase;
  const native = nativeWith({
    purchaseProduct: spy(() => new Promise((resolve) => {
      answerPurchase = resolve;
    })),
    getPurchases: spy(() => Promise.resolve(purchasesOf(owned()))),
  });
  const { store, app } = makeStore({ native });
  let answer;
  const done = store.buy().then((value) => {
    answer = value;
  });
  app.emit('resume');
  t.mock.timers.tick(30000);
  await done;
  assert.equal(answer, 'bought');
  assert.equal(native.acknowledgePurchase.calls.length, 1);
  answerPurchase({ purchaseState: '1', purchaseToken: TOKEN, isAcknowledged: false });
  await flush();
  assert.equal(native.acknowledgePurchase.calls.length, 1);
  assert.equal(answer, 'bought');
});

test('ads restore through createAds: restored, then none after a refund, then failed when the query fails', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let list = [owned({ isAcknowledged: true })];
  let broken = false;
  const native = nativeWith({
    getPurchases: spy(() => (broken
      ? Promise.reject(codeError('SERVICE_DISCONNECTED'))
      : Promise.resolve({ purchases: list }))),
  });
  const { store } = makeStore({ native });
  const ads = createAds({ store });
  assert.equal(await ads.sync(), 'restored');
  list = [];
  assert.equal(await ads.sync(), 'none');
  broken = true;
  assert.equal(await ads.sync(), 'failed');
});
