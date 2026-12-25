// The real ads and store of the Android app: joins the plugins that Capacitor puts on the page to what createAds (ads.js) expects.
// The site never loads this file.
import { createAdMobService } from './admob.js';
import { createConsent } from './consent.js';
import { AD_IDS, REMOVE_ADS_ID } from './ids.js';
import { createPlayStore } from './playstore.js';

// Null when a plugin is missing. Nothing is asked of the plugins until start(); the ads wait for the consent to allow them.
export function createNativeAds({ Capacitor = globalThis.Capacitor } = {}) {
  const { AdMob, App, NativePurchases } = Capacitor?.Plugins ?? {};
  if (!AdMob || !App || !NativePurchases) return null;

  const admob = createAdMobService({ AdMob, App, ids: AD_IDS });
  const play = createPlayStore({ NativePurchases, App, productId: REMOVE_ADS_ID });
  const consent = createConsent({ AdMob, onAllowed: admob.start });

  return {
    service: admob.service,
    store: play.store,
    privacy: consent.privacy,
    consent,
    start() {
      consent.check();
      play.start();
    },
  };
}
