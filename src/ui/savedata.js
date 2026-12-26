// Save data screen, from Settings: where the progress is kept, the copy in the player's account, and deleting either.
import { make, button } from './dom.js';

const TEXT = {
  none: 'Your progress is saved on this device only.',
  waiting: 'Checking your Google Play Games account...',
  signedOut: 'Your progress is saved on this device only. Sign in to Google Play Games to keep a copy in your account.',
  synced: 'Your progress is saved on this device and in your Google Play Games account.',
  choice: 'Your account has another save. Until you choose one, nothing is sent to it.',
  newer: 'The save in your account is from a newer version of the game. Update the game to use it.',
  unreadable: 'The save in your account could not be read, so it was left as it is. You can delete it.',
  failed: 'Could not reach your Google Play Games account. The game will try again on its own.',
  off: 'Your progress is saved on this device only. The copy in your account is turned off.',
};
const IN_ACCOUNT = new Set(['synced', 'choice', 'newer', 'unreadable', 'failed']); // a copy may be there to delete
const NOT_DELETED = 'Could not reach your account, so nothing was deleted. Try again later.';

let layer = null;
let onKey = null;
let refresh = null;

// state: the state of cloudsave.js. onConnect, onChoose; onDeleteCloud and onDeleteAll resolve to true when it was done.
export function mount(root, { state: first, onConnect, onChoose, onDeleteCloud, onDeleteAll, onBack }) {
  unmount();
  layer = make('div', 'ag-layer ag-save-data');
  root.append(layer);
  const own = layer;
  let state = first;
  let confirming = false;
  let busy = false;

  function fill(text, notice, ...buttons) {
    while (own.lastChild) own.lastChild.remove();
    const stack = make('div', 'ag-stack');
    if (notice) {
      const line = make('p', 'ag-notice', notice);
      line.setAttribute('role', 'status');
      stack.append(line);
    }
    stack.append(...buttons);
    own.append(make('h1', 'ag-h2', confirming ? 'Are you sure?' : 'Save data'), make('p', 'ag-save-text', text), stack);
  }

  // Runs one thing at a time. The screen may have been left by the time it ends.
  async function run(job, after) {
    if (busy) return;
    busy = true;
    const result = await job();
    busy = false;
    if (layer === own) after(result);
  }

  function confirm(text, yes, job, doneText) {
    confirming = true;
    const no = button('ag-btn', 'Go back', () => { if (!busy) main(); });
    fill(text, null, no, button('ag-btn', yes, () => run(job, (done) => main(done ? doneText : NOT_DELETED))));
    no.focus();
  }

  function main(notice = null) {
    confirming = false;
    const list = [];
    if (state === 'signedOut' || state === 'off') list.push(button('ag-btn', 'Save to my account', () => run(onConnect, () => main())));
    if (state === 'choice') list.push(button('ag-btn', 'Choose a save', onChoose));
    if (IN_ACCOUNT.has(state)) {
      list.push(button('ag-btn', 'Delete from my account', () => confirm(
        'The copy in your Google Play Games account will be deleted and no new one will be made. The progress on this device stays.',
        'Yes, delete the copy', onDeleteCloud, 'The copy in your account was deleted.',
      )));
    }
    list.push(button('ag-btn', 'Delete all my progress', () => confirm(
      `Ichor, upgrades, records, achievements, looks and settings will be deleted from this device${IN_ACCOUNT.has(state) ? ' and from your account' : ''}. This cannot be undone.${state === 'none' ? '' : ' The Remove Ads purchase belongs to your Google account and stays.'}`,
      'Yes, delete everything', onDeleteAll, 'Your progress was deleted.',
    )));
    const back = button('ag-btn', 'Back', onBack);
    list.push(back);
    fill(TEXT[state], notice, ...list);
    back.focus();
  }

  refresh = (next) => {
    state = next;
    if (!confirming && !busy) main();
  };
  main();
  onKey = (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (confirming) main();
    else onBack();
  };
  document.addEventListener('keydown', onKey);
}

// The account's answer changed while the screen was open.
export function update(state) {
  refresh?.(state);
}

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
  refresh = null;
  layer?.remove();
  layer = null;
}
