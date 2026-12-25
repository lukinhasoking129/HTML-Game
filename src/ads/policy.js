// When the full-screen ad between runs (the interstitial) is due. Pure: it only reads and changes the save it is given.

// An interstitial is due after this many finished runs since the last one.
export const INTERSTITIAL_EVERY = 3;
// Seconds of the run: a rewarded ad seen this recently holds the interstitial back, so two ads never come back to back.
export const REWARD_GAP = 60;

// Counts one finished run.
export function countRun(save) {
  save.ads.runsFinished += 1;
  save.ads.runsSinceAd += 1;
}

// True when an interstitial should show after a run. Never after the player's first run, never once Remove Ads was bought.
export function interstitialDue(save, { sinceReward = Infinity } = {}) {
  if (save.noAdsPurchased) return false;
  if (save.ads.runsFinished < 2) return false;
  if (sinceReward < REWARD_GAP) return false;
  return save.ads.runsSinceAd >= INTERSTITIAL_EVERY;
}

// Call after an interstitial has been shown, so the count starts again.
export function interstitialShown(save) {
  save.ads.runsSinceAd = 0;
}

// Writes the store's answer about Remove Ads in the save: owned turns the forced ads off, and 'none' (a refund) turns them back on.
// Any other answer, such as a failed question, changes nothing. True when the save changed.
export function applyOwnership(save, answer) {
  const owned = answer === 'bought' || answer === 'restored';
  if (!owned && answer !== 'none') return false;
  if (save.noAdsPurchased === owned) return false;
  save.noAdsPurchased = owned;
  return true;
}
