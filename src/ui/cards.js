// Level-up screen: one card per option from rollCards. Keys 1-3, Left/Right to move focus, Enter or click to pick.
import { make, button } from './dom.js';
import { cardIconSrc } from './labels.js';

const DIGIT_INDEX = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
const SETTLE_MS = 200; // ignore input this long after the cards appear, so a fast double-click cannot pick the next roll

let layer = null;
let onKey = null;
let shownAt = 0;

// The corner tag: NEW for new items, "LV from → to" for upgrades, nothing for heal and ichor.
function tagFor(card) {
  if (card.kind === 'newWeapon' || card.kind === 'newPassive') return 'NEW';
  if (card.kind === 'weaponUp' || card.kind === 'passiveUp') return `LV ${card.from} → ${card.to}`;
  if (card.kind === 'evolution') return 'Evolution';
  return null;
}

export function mount(root, { cards, onPick }) {
  unmount();
  shownAt = performance.now();
  const settled = () => performance.now() - shownAt >= SETTLE_MS;
  const buttons = cards.map((card, i) => {
    const cls = card.kind === 'evolution' ? 'ag-btn ag-card ag-card--evolution' : 'ag-btn ag-card';
    const b = button(cls, undefined, () => { if (settled()) onPick(card); });
    b.append(make('span', 'ag-card-key', String(i + 1)));
    const tag = tagFor(card);
    if (tag) b.append(make('span', 'ag-tag', tag));
    const icon = make('img', 'ag-card-icon');
    icon.src = cardIconSrc(card);
    icon.alt = card.name;
    icon.width = 64;
    icon.height = 64;
    icon.draggable = false;
    b.append(icon, make('span', 'ag-card-name', card.name), make('span', 'ag-card-text', card.text));
    if (card.hint) b.append(make('span', 'ag-card-hint', card.hint));
    return b;
  });

  onKey = (e) => {
    if (e.repeat || !settled()) { e.preventDefault(); return; } // held keys must not pick several cards
    const i = DIGIT_INDEX[e.code];
    if (i !== undefined && buttons[i]) {
      e.preventDefault();
      buttons[i].click();
    } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      const cur = buttons.indexOf(document.activeElement);
      const step = e.code === 'ArrowRight' ? 1 : -1;
      const next = cur < 0 ? 0 : (cur + step + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  };
  window.addEventListener('keydown', onKey);

  layer = make('div', 'ag-layer');
  layer.append(make('h2', 'ag-h2', 'Level Up'), make('div', 'ag-cards'));
  layer.lastChild.append(...buttons);
  root.append(layer);
  buttons[0]?.focus();
}

export function unmount() {
  if (onKey) window.removeEventListener('keydown', onKey);
  onKey = null;
  layer?.remove();
  layer = null;
}
