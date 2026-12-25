// Upgrades screen: the six shop upgrades with level, effect, price and Buy, then Refund all (two taps) and Back.
// It only shows the save it gets; main.js runs buy/refundAll and mounts the screen again with the new save.
import { make, button } from './dom.js';
import { SHOP, SHOP_ORDER } from '../data/shop.js';
import { costOf } from '../game/shop.js';

// The picture of each upgrade, borrowed from the run's icons.
const ICONS = { vitality: 'thickHide', swiftness: 'quickTendrils', power: 'sharpBone', magnetism: 'abyssalPull', recovery: 'hunger', secondChance: 'ossuaryWard' };

let layer = null;
let onKey = null;

// Ichor the levels cost in total: what Refund all gives back.
function spent(save) {
  let total = 0;
  for (const id of SHOP_ORDER) {
    for (let n = 1; n <= (save.shop[id] ?? 0); n++) total += costOf(id, n);
  }
  return total;
}

// notice: an optional line above the bottom buttons, e.g. an achievement that the last purchase earned.
export function mount(root, { save, onBuy, onRefund, onBack, focusId, notice }) {
  unmount();
  const buys = {};
  const list = make('div', 'ag-shop-list');
  for (const id of SHOP_ORDER) {
    const item = SHOP[id];
    const level = save.shop[id] ?? 0;
    const maxed = level >= item.maxLevel;
    const price = maxed ? 0 : costOf(id, level + 1);

    const pips = make('span', 'ag-pips', '●'.repeat(level) + '○'.repeat(item.maxLevel - level));
    pips.setAttribute('role', 'img');
    pips.setAttribute('aria-label', `Level ${level} of ${item.maxLevel}`);
    const info = make('div', 'ag-shop-info');
    info.append(make('span', 'ag-shop-name', item.name), pips, make('span', 'ag-shop-blurb', item.blurb));

    const buy = button('ag-btn ag-btn-small', maxed ? 'Max' : `Buy · ${price}`, () => onBuy(id));
    buy.setAttribute('aria-label', maxed ? `${item.name} maxed` : `Buy ${item.name} level ${level + 1}, ${price} Ichor`);
    buy.disabled = maxed || save.ichor < price;
    buys[id] = buy;

    const rowEl = make('div', 'ag-shop-row');
    const icon = make('img', 'ag-shop-icon');
    icon.src = `assets/icons/${ICONS[id]}.svg`;
    icon.alt = '';
    rowEl.append(info, buy, icon);
    list.append(rowEl);
  }

  const total = spent(save);
  const refund = button('ag-btn', 'Refund all', () => {
    // The first tap only arms the button; the second one really refunds.
    if (refund.textContent === 'Refund all') {
      refund.textContent = `Sure? Refund ${total}`;
      return;
    }
    onRefund();
  });
  refund.disabled = total === 0;
  const back = button('ag-btn', 'Back', onBack);

  // The notice sits at the bottom with the buttons, so it is in view after a purchase even on short screens.
  const stack = make('div', 'ag-stack');
  if (notice) {
    const line = make('p', 'ag-notice', notice);
    line.setAttribute('role', 'status');
    stack.append(line);
  }
  stack.append(refund, back);
  layer = make('div', 'ag-layer ag-upgrades');
  layer.append(make('h1', 'ag-h2', 'Upgrades'), make('p', 'ag-tagline', `Ichor: ${save.ichor}`), list, stack);
  root.append(layer);

  // Focus goes back to the button the player just used (focusId), else the first Buy that works, else Back.
  const target = [buys[focusId], ...SHOP_ORDER.map((id) => buys[id]), back].find((b) => b && !b.disabled);
  target.focus();

  // Esc goes back, as in Settings; the stopPropagation keeps main.js from reading the same key twice.
  onKey = (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onBack();
  };
  document.addEventListener('keydown', onKey);
}

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
  layer?.remove();
  layer = null;
}
