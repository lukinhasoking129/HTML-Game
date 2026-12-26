// The choice between the save on this device and the one in the player's account. Replacing progress asks once more, because it
// cannot be undone. Back or Esc leaves it for later.
import { make, button, formatTime } from './dom.js';

const SETTLE_MS = 600; // it can open just as the player taps something on the title: that tap must not answer
const FAILED = 'Could not reach your account. Nothing was changed.';

let layer = null;
let onKey = null;

function sideCard(name, note, side, action) {
  const card = make('div', 'ag-panel ag-save-side');
  card.append(make('h2', 'ag-tagline', name), make('p', 'ag-save-note', note));
  if (side.fresh) card.append(make('p', 'ag-save-note', 'Nothing earned yet'));
  else {
    const rows = [['Ichor', side.ichor], ['Upgrades', side.upgrades], ['Achievements', side.achievements], ['Best time', formatTime(side.bestTime)]];
    for (const [label, value] of rows) {
      const row = make('div', 'ag-row');
      row.append(make('span', null, label), make('span', 'ag-value', String(value)));
      card.append(row);
    }
  }
  card.append(action);
  return card;
}

const dateOf = (time) => (time === null ? 'Saved on another device' : `Saved ${new Date(time).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}`);

// choice: { device, cloud } from cloudsave.js. onPick(side) resolves to true when it was done; the caller then leaves this screen.
export function mount(root, { choice, onPick, onLater }) {
  unmount();
  const shownAt = performance.now();
  layer = make('div', 'ag-layer ag-save-choice');
  root.append(layer);
  const own = layer;
  let confirming = false;
  let busy = false;

  function fill(...nodes) {
    while (own.lastChild) own.lastChild.remove();
    own.append(...nodes);
  }

  async function pick(side) {
    if (busy) return;
    busy = true;
    const done = await onPick(side);
    busy = false;
    if (!done && layer === own) compare(FAILED);
  }

  function ask(side) {
    if (busy || performance.now() - shownAt < SETTLE_MS) return;
    const lost = side === 'cloud' ? choice.device : choice.cloud;
    if (lost.fresh) {
      pick(side);
      return;
    }
    confirming = true;
    const stack = make('div', 'ag-stack');
    const no = button('ag-btn', 'Go back', () => compare());
    stack.append(no, button('ag-btn', side === 'cloud' ? 'Yes, restore it' : 'Yes, keep this one', () => pick(side)));
    fill(
      make('h1', 'ag-h2', 'Are you sure?'),
      make('p', 'ag-save-text', side === 'cloud'
        ? 'The progress on this device will be replaced by the one in your account. This cannot be undone.'
        : 'The save in your account will be replaced by the progress on this device. This cannot be undone.'),
      stack,
    );
    no.focus();
  }

  function compare(notice = null) {
    confirming = false;
    const restore = button('ag-btn ag-btn-small', 'Restore this save', () => ask('cloud'));
    const keep = button('ag-btn ag-btn-small', 'Keep this save', () => ask('device'));
    const sides = make('div', 'ag-save-sides');
    sides.append(
      sideCard('Your account', dateOf(choice.cloud.savedAt), choice.cloud, restore),
      sideCard('This device', 'What you are playing with now', choice.device, keep),
    );
    const stack = make('div', 'ag-stack');
    if (notice) {
      const line = make('p', 'ag-notice', notice);
      line.setAttribute('role', 'status');
      stack.append(line);
    }
    stack.append(button('ag-btn', 'Decide later', () => { if (!busy) onLater(); }));
    fill(
      make('h1', 'ag-h2', 'Which save?'),
      make('p', 'ag-save-text', 'Your Google Play Games account has a save that is not the one on this device.'),
      sides,
      stack,
    );
    restore.focus();
  }

  compare();
  onKey = (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (confirming) compare();
    else onLater();
  };
  document.addEventListener('keydown', onKey);
}

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
  layer?.remove();
  layer = null;
}
