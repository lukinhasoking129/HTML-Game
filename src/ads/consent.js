// Asks the consent situation and opens the privacy form when the law asks for one. Callers get plain answers and never a rejected promise.
// Asking shows nothing. A request that fails (no internet, for example) is asked again later.
import { createRetry } from '../core/retry.js';

const ASK_MS = 60 * 1000; // a request still unanswered by then counts as failed

export function createConsent({ AdMob, onAllowed = () => {} }) {
  const retry = createRetry();
  let status = null; // the last consent status the plugin gave
  let formAvailable = false;
  let privacyStatus = null;
  let formOpen = false;
  let allowedDone = false;
  let asking = null; // the request in progress; calls made meanwhile share it

  // Runs the call and turns a throw into a rejection, so every answer goes through then.
  function attempt(call) {
    return new Promise((resolve) => resolve(call()));
  }

  // Runs onAllowed once, the first time the plugin says ads can be requested. A throwing callback changes nothing.
  function allowOnce() {
    if (allowedDone) return;
    allowedDone = true;
    try {
      onAllowed();
    } catch {
      // A broken callback must not break the consent state.
    }
  }

  // Keeps the plugin's answer. Gives false when the answer is not an object, which counts as a failure.
  function take(answer) {
    if (!answer || typeof answer !== 'object') return false;
    status = answer.status;
    if (typeof answer.isConsentFormAvailable === 'boolean') formAvailable = answer.isConsentFormAvailable;
    privacyStatus = answer.privacyOptionsRequirementStatus;
    if (answer.canRequestAds === true) allowOnce();
    return true;
  }

  // One request, with a time limit. Rejects when it fails or takes too long; an answer after that is ignored.
  function ask() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no answer')), ASK_MS);
      attempt(() => AdMob.requestConsentInfo({})).then(resolve, reject).then(() => clearTimeout(timer));
    });
  }

  // Asks the consent situation without showing anything. A failed request is asked again later.
  function check() {
    if (asking) return asking;
    asking = ask()
      .then(
        (answer) => {
          if (take(answer)) retry.reset();
          else retry.later(check);
        },
        () => retry.later(check),
      )
      .then(() => {
        asking = null;
      });
    return asking;
  }

  function formDue() {
    return status === 'REQUIRED' && formAvailable && !formOpen;
  }

  // Opens the consent form when it is due. true when it closed and its answer was kept; false when it failed or was not due.
  function showForm() {
    if (!formDue()) return Promise.resolve(false);
    formOpen = true;
    return attempt(() => AdMob.showConsentForm()).then(
      (answer) => {
        formOpen = false;
        return take(answer);
      },
      () => {
        formOpen = false;
        return false;
      },
    );
  }

  const privacy = {
    required: () => privacyStatus === 'REQUIRED',
    // Resolves when the options close, and checks the situation again without waiting for that check.
    open: () =>
      attempt(() => AdMob.showPrivacyOptionsForm()).then(() => {
        check();
      }),
  };

  return { check, formDue, showForm, privacy };
}
