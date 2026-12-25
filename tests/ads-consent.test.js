import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConsent } from '../src/ads/consent.js';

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

function consentInfo(over = {}) {
  return {
    status: 'NOT_REQUIRED',
    isConsentFormAvailable: false,
    canRequestAds: false,
    privacyOptionsRequirementStatus: 'NOT_REQUIRED',
    ...over,
  };
}

function adMobWith(over = {}) {
  return fakePlugin('AdMob', {
    requestConsentInfo: spy(() => Promise.resolve(consentInfo())),
    showConsentForm: spy(() => Promise.resolve(consentInfo())),
    showPrivacyOptionsForm: spy(() => Promise.resolve()),
    ...over,
  });
}

const codeError = (code) => Object.assign(new Error(code), { code });

test('check asks for the consent situation without showing a form', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith();
  const consent = createConsent({ AdMob });
  await consent.check();
  assert.deepEqual(AdMob.requestConsentInfo.calls, [{}]);
  assert.equal(AdMob.showConsentForm.calls.length, 0);
});

test('checks made at the same time share one request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith();
  const consent = createConsent({ AdMob });
  await Promise.all([consent.check(), consent.check()]);
  assert.equal(AdMob.requestConsentInfo.calls.length, 1);
});

test('a failed check resolves, and is asked again after 5 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let asks = 0;
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => {
      asks += 1;
      return asks === 1 ? Promise.reject(codeError('NO_INTERNET')) : Promise.resolve(consentInfo());
    }),
  });
  const consent = createConsent({ AdMob });
  await consent.check();
  t.mock.timers.tick(4999);
  await flush();
  assert.equal(asks, 1);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(asks, 2);
});

test('an answer that is not an object counts as a failure and is asked again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith({ requestConsentInfo: spy(() => Promise.resolve(null)) });
  const consent = createConsent({ AdMob });
  await consent.check();
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(AdMob.requestConsentInfo.calls.length, 2);
});

test('onAllowed does not run unless canRequestAds is exactly true', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let allowed = 0;
  let answer = consentInfo({ canRequestAds: false });
  const AdMob = adMobWith({ requestConsentInfo: spy(() => Promise.resolve(answer)) });
  const consent = createConsent({ AdMob, onAllowed: () => (allowed += 1) });
  await consent.check();
  answer = consentInfo({ canRequestAds: 'true' });
  await consent.check();
  assert.equal(allowed, 0);
});

test('onAllowed runs once, however many answers allow ads', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let allowed = 0;
  const AdMob = adMobWith({ requestConsentInfo: spy(() => Promise.resolve(consentInfo({ canRequestAds: true }))) });
  const consent = createConsent({ AdMob, onAllowed: () => (allowed += 1) });
  await consent.check();
  await consent.check();
  assert.equal(AdMob.requestConsentInfo.calls.length, 2);
  assert.equal(allowed, 1);
});

test('a request that fails without internet is asked again and then allows ads', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let allowed = 0;
  let asks = 0;
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => {
      asks += 1;
      return asks === 1
        ? Promise.reject(codeError('NO_INTERNET'))
        : Promise.resolve(consentInfo({ canRequestAds: true }));
    }),
  });
  const consent = createConsent({ AdMob, onAllowed: () => (allowed += 1) });
  await consent.check();
  assert.equal(allowed, 0);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(AdMob.requestConsentInfo.calls.length, 2);
  assert.equal(allowed, 1);
});

test('a throwing onAllowed does not stop the answer from being kept', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => Promise.resolve(consentInfo({
      status: 'REQUIRED',
      isConsentFormAvailable: true,
      canRequestAds: true,
    }))),
  });
  const consent = createConsent({
    AdMob,
    onAllowed: () => {
      throw new Error('broken callback');
    },
  });
  await consent.check();
  assert.equal(consent.formDue(), true);
});

test('formDue is false before any answer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const consent = createConsent({ AdMob: adMobWith() });
  assert.equal(consent.formDue(), false);
});

test('formDue needs REQUIRED status and an available form', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let answer;
  const AdMob = adMobWith({ requestConsentInfo: spy(() => Promise.resolve(answer)) });
  const consent = createConsent({ AdMob });

  answer = consentInfo({ status: 'REQUIRED', isConsentFormAvailable: false });
  await consent.check();
  assert.equal(consent.formDue(), false);

  answer = consentInfo({ status: 'NOT_REQUIRED', isConsentFormAvailable: true });
  await consent.check();
  assert.equal(consent.formDue(), false);

  answer = consentInfo({ status: 'REQUIRED', isConsentFormAvailable: true });
  await consent.check();
  assert.equal(consent.formDue(), true);
});

test('formDue is false while the consent form is open', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let closeForm;
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => Promise.resolve(consentInfo({ status: 'REQUIRED', isConsentFormAvailable: true }))),
    showConsentForm: spy(() => new Promise((resolve) => {
      closeForm = resolve;
    })),
  });
  const consent = createConsent({ AdMob });
  await consent.check();
  assert.equal(consent.formDue(), true);
  const opening = consent.showForm();
  assert.equal(consent.formDue(), false);
  closeForm(consentInfo({ status: 'OBTAINED' }));
  assert.equal(await opening, true);
});

test('showForm does nothing and gives false when no form is due', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith();
  const consent = createConsent({ AdMob });
  assert.equal(await consent.showForm(), false);
  assert.equal(AdMob.showConsentForm.calls.length, 0);
});

test('showForm takes the answer after the form closes and gives true', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let allowed = 0;
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => Promise.resolve(consentInfo({ status: 'REQUIRED', isConsentFormAvailable: true }))),
    showConsentForm: spy(() => Promise.resolve(consentInfo({ status: 'OBTAINED', canRequestAds: true }))),
  });
  const consent = createConsent({ AdMob, onAllowed: () => (allowed += 1) });
  await consent.check();
  assert.equal(await consent.showForm(), true);
  assert.equal(consent.formDue(), false);
  assert.equal(allowed, 1);
});

test('showForm gives false when the form fails, and the form stays due', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => Promise.resolve(consentInfo({ status: 'REQUIRED', isConsentFormAvailable: true }))),
    showConsentForm: spy(() => Promise.reject(codeError('FORM_UNAVAILABLE'))),
  });
  const consent = createConsent({ AdMob });
  await consent.check();
  assert.equal(await consent.showForm(), false);
  assert.equal(consent.formDue(), true);
});

test('privacy.required follows the last privacy options status', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let answer;
  const AdMob = adMobWith({ requestConsentInfo: spy(() => Promise.resolve(answer)) });
  const consent = createConsent({ AdMob });
  assert.equal(consent.privacy.required(), false);

  answer = consentInfo({ privacyOptionsRequirementStatus: 'REQUIRED' });
  await consent.check();
  assert.equal(consent.privacy.required(), true);

  answer = consentInfo({ privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
  await consent.check();
  assert.equal(consent.privacy.required(), false);
});

test('privacy.open shows the options and checks again without waiting for that check', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith({
    requestConsentInfo: spy(() => new Promise(() => {})),
  });
  const consent = createConsent({ AdMob });
  await consent.privacy.open();
  assert.equal(AdMob.showPrivacyOptionsForm.calls.length, 1);
  assert.equal(AdMob.requestConsentInfo.calls.length, 1);
});

test('privacy.open rejects when the options cannot open, and does not check again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const AdMob = adMobWith({
    showPrivacyOptionsForm: spy(() => Promise.reject(codeError('FORM_UNAVAILABLE'))),
  });
  const consent = createConsent({ AdMob });
  await assert.rejects(consent.privacy.open(), { code: 'FORM_UNAVAILABLE' });
  assert.equal(AdMob.requestConsentInfo.calls.length, 0);
});

test('a request with no answer for 60 seconds counts as failed, and its late answer is ignored', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const answer = { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' };
  const waiting = [];
  let allowed = 0;
  const consent = createConsent({
    AdMob: { requestConsentInfo: () => new Promise((resolve) => waiting.push(resolve)) },
    onAllowed: () => { allowed += 1; },
  });
  let settled = false;
  consent.check().then(() => { settled = true; });
  await flush();
  t.mock.timers.tick(59999);
  await flush();
  assert.equal(settled, false);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(settled, true);
  waiting[0](answer);
  await flush();
  assert.equal(allowed, 0);
  t.mock.timers.tick(5000);
  await flush();
  assert.equal(waiting.length, 2);
  waiting[1](answer);
  await flush();
  assert.equal(allowed, 1);
});
