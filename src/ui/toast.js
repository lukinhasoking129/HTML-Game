// Achievement card: a panel at the top left for 3 s when an achievement is earned. Several come one after another.
// It takes no clicks and no focus (no button, no tab stop; CSS sets pointer-events: none). The timer runs in real time, so a pause does not hold it.
import { make } from './dom.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

export const CARD_MS = 3000;

// What a card says: the name, the unlock line (null when it opens nothing) and the Ichor.
export function cardText(id) {
  const a = ACHIEVEMENTS[id];
  return { name: a.name, unlocks: a.unlocks ? `Unlocks: ${a.unlocks}` : null, ichor: `+${a.ichor} Ichor` };
}

let host = null; // the box that holds the card on screen
let queue = []; // ids waiting their turn
let showing = false;
let timer = 0;

// root: the screen root. main.js mounts this once, so the card survives screen changes.
export function mount(root) {
  unmount();
  host = make('div', 'ag-ach-toasts');
  host.setAttribute('role', 'status');
  host.setAttribute('aria-live', 'polite');
  root.append(host);
}

export function unmount() {
  clearTimeout(timer);
  timer = 0;
  queue = [];
  showing = false;
  host?.remove();
  host = null;
}

// Queues the ids to show; the first one shows at once when no card is up.
export function announce(ids) {
  if (!host || ids.length === 0) return;
  queue.push(...ids);
  if (!showing) next();
}

function card(id) {
  const t = cardText(id);
  const el = make('div', 'ag-ach-card');
  el.append(make('span', 'ag-ach-card-label', 'Achievement unlocked'), make('span', 'ag-ach-card-name', t.name));
  if (t.unlocks) el.append(make('span', 'ag-ach-card-unlocks', t.unlocks));
  el.append(make('span', 'ag-ach-card-reward', t.ichor));
  return el;
}

// Shows the next card for CARD_MS, or clears the box when the queue is empty.
function next() {
  const id = queue.shift();
  if (id === undefined) {
    showing = false;
    host.replaceChildren();
    return;
  }
  showing = true;
  host.replaceChildren(card(id));
  timer = setTimeout(next, CARD_MS);
}
