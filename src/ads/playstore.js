// Sells the one purchase through the Play Store plugin and gives its price. Callers get plain answers and never a rejected promise.
// A purchase that is owned but not confirmed yet is confirmed here, because the store refunds it after three days without that.
// A pending purchase is never confirmed: it is not paid yet.
import { createRetry } from '../core/retry.js';

const QUERY_WAIT_MS = 20000; // the store query gives up after this long
const DIALOG_WAIT_MS = 30000; // once the game is back on screen, a purchase still without an answer is decided by the query

export function createPlayStore({ NativePurchases, App, productId }) {
  let priceText = null;
  let started = false;
  const priceRetry = createRetry();
  const trades = new Set(); // purchase dialogs that still wait for an answer

  // Runs the call and turns a throw into a rejection, so every answer goes through then.
  function attempt(call) {
    return new Promise((resolve) => resolve(call()));
  }

  const ignore = () => {};

  function loadPrice() {
    attempt(() => NativePurchases.getProduct({ productIdentifier: productId, productType: 'inapp' })).then(
      (result) => {
        const text = result?.product?.priceString;
        if (typeof text === 'string' && text !== '') {
          priceText = text;
          priceRetry.reset();
        } else {
          priceRetry.later(loadPrice);
        }
      },
      () => priceRetry.later(loadPrice),
    );
  }

  // The game goes to pause while the store's dialog is open, and back to resume when it closes.
  function listen(event, fn) {
    try {
      App.addListener(event, fn);
    } catch {
      // Without the screen signals a purchase still works; only the 30 second decision is lost.
    }
  }
  listen('pause', () => {
    for (const trade of trades) trade.stopCount();
  });
  listen('resume', () => {
    for (const trade of trades) trade.startCount();
  });

  // Confirms an owned purchase that is not confirmed yet. Nothing waits for it, and its failure changes no answer.
  function acknowledge(purchase) {
    if (!purchase || purchase.isAcknowledged) return;
    attempt(() => NativePurchases.acknowledgePurchase({ purchaseToken: purchase.purchaseToken })).then(ignore, ignore);
  }

  // Looks at our product only. Gives 'owned' (with the purchase), 'pending' or 'none', or 'failed' when the store does not answer properly.
  function query() {
    return new Promise((resolve) => {
      let done = false;
      const finish = (found) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(found);
      };
      const timer = setTimeout(() => finish({ state: 'failed' }), QUERY_WAIT_MS);
      attempt(() => NativePurchases.getPurchases({ productType: 'inapp' })).then((result) => {
        const list = result?.purchases;
        if (!Array.isArray(list)) return finish({ state: 'failed' });
        const mine = list.filter((item) => item?.productIdentifier === productId);
        const bought = mine.find((item) => String(item.purchaseState) === '1');
        if (bought) return finish({ state: 'owned', purchase: bought });
        if (mine.some((item) => String(item.purchaseState) === '2')) return finish({ state: 'pending' });
        return finish({ state: 'none' });
      }, () => finish({ state: 'failed' }));
    });
  }

  function answerFromQuery(found) {
    if (found.state === 'owned') {
      acknowledge(found.purchase);
      return 'bought';
    }
    return found.state === 'pending' ? 'pending' : 'failed';
  }

  function restore() {
    return query().then((found) => {
      if (found.state === 'owned') {
        acknowledge(found.purchase);
        return 'restored';
      }
      return found.state === 'failed' ? 'failed' : 'none';
    });
  }

  function buy() {
    return new Promise((resolve) => {
      let open = true;
      let timer = null;
      const finish = (answer) => {
        if (!open) return;
        open = false;
        clearTimeout(timer);
        trades.delete(trade);
        resolve(answer);
      };
      const decideByQuery = () => {
        if (!open) return;
        query().then((found) => {
          if (open) finish(answerFromQuery(found));
        });
      };
      const trade = {
        startCount() {
          if (open && timer === null) {
            timer = setTimeout(() => {
              timer = null;
              decideByQuery();
            }, DIALOG_WAIT_MS);
          }
        },
        stopCount() {
          clearTimeout(timer);
          timer = null;
        },
      };
      trades.add(trade);

      attempt(() => NativePurchases.purchaseProduct({
        productIdentifier: productId,
        productType: 'inapp',
        quantity: 1,
        isConsumable: false,
        autoAcknowledgePurchases: true,
      })).then(
        (result) => {
          if (!open) return;
          const state = String(result?.purchaseState ?? '');
          if (state === '1') {
            acknowledge(result);
            finish('bought');
          } else if (state === '2') {
            finish('pending');
          } else {
            decideByQuery();
          }
        },
        (error) => {
          if (!open) return;
          const code = error?.code;
          if (code === 'PURCHASE_PENDING') finish('pending');
          else if (code === 'USER_CANCELED') finish('cancelled');
          else if (code === 'ITEM_ALREADY_OWNED') decideByQuery();
          else finish('failed');
        },
      );
    });
  }

  return {
    store: {
      price: () => priceText,
      buy,
      restore,
    },
    start() {
      if (started) return;
      started = true;
      loadPrice();
    },
  };
}
