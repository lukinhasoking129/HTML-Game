// Settings screen: volume sliders, display toggles, the purchase that removes the ads (where there are any), Fullscreen and Back.
// Each change goes to onChange at once.
import { make, button } from './dom.js';

let layer = null;
let onKey = null;

const SLIDERS = [
  { key: 'master', label: 'Master' },
  { key: 'music', label: 'Music' },
  { key: 'sfx', label: 'Effects' },
];
const TOGGLES = [
  { key: 'shake', label: 'Screen shake' },
  { key: 'reducedMotion', label: 'Reduced motion' },
  { key: 'damageNumbers', label: 'Damage numbers' },
  { key: 'atmosphere', label: 'Mist and lights' },
  { key: 'showFps', label: 'Show FPS' },
];

const BUY_TEXT = {
  bought: 'Thank you! The ads between runs are gone.',
  pending: 'Payment pending. The ads go away on their own once the store confirms it.',
  cancelled: 'Purchase cancelled.',
  failed: 'Could not reach the store. Try again later.',
};
const RESTORE_TEXT = {
  restored: 'Purchase restored. The ads between runs are gone.',
  none: 'No purchase found on this account.',
  failed: BUY_TEXT.failed,
};

const PRIVACY_FAILED = 'Could not open the privacy options. Try again later.';

// store: { owned, price, onBuy, onRestore, onPrivacy }; onBuy and onRestore resolve to a key of the texts above.
// onPrivacy, when the privacy law asks for that button, resolves to false when the options did not open.
function adsPanel(store) {
  const panel = make('div', 'ag-panel ag-options ag-store');
  const about = make('p', 'ag-store-text');
  const buttons = make('div', 'ag-store-buttons');
  const message = make('p', 'ag-store-text ag-store-message');
  message.setAttribute('role', 'status');
  const restore = button('ag-btn ag-btn-small', 'Restore Purchases', async () => {
    const result = await store.onRestore();
    message.textContent = RESTORE_TEXT[result];
    if (result === 'restored') setOwned();
  });
  const buy = button('ag-btn ag-btn-small', store.price ? `Remove Ads (${store.price})` : 'Remove Ads', async () => {
    const result = await store.onBuy();
    message.textContent = BUY_TEXT[result];
    if (result === 'bought') setOwned();
  });
  function setOwned() {
    buy.remove();
    about.textContent = 'Ads removed. The ones you choose to watch for a reward are still there.';
    restore.focus();
  }
  about.textContent = 'One payment removes the full-screen ads between runs. The ones you choose to watch for a reward stay.';
  buttons.append(buy, restore);
  if (store.onPrivacy) {
    buttons.append(button('ag-btn ag-btn-small', 'Privacy options', async () => {
      message.textContent = (await store.onPrivacy()) ? '' : PRIVACY_FAILED;
    }));
  }
  panel.append(make('h2', 'ag-tagline', 'Ads'), about, buttons, message);
  if (store.owned) setOwned();
  return panel;
}

// onSaveData, from the title only, opens the Save data screen.
export function mount(root, { settings, onChange, onBack, store = null, onSaveData = null }) {
  unmount();
  // The object we send on is the one main.js keeps, so the M key's in-place mute shows up here too.
  let current = settings;
  const change = (key, value) => {
    current = { ...current, [key]: value };
    onChange(current);
  };

  const sliderRows = SLIDERS.map(({ key, label }) => {
    const id = `ag-set-${key}`;
    const input = make('input');
    input.type = 'range';
    input.id = id;
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.value = String(Math.round(settings[key] * 100));
    const out = make('span', 'ag-value', input.value);
    input.addEventListener('input', () => {
      out.textContent = input.value;
      change(key, Number(input.value) / 100);
    });
    const name = make('label', null, label);
    name.htmlFor = id;
    const row = make('div', 'ag-field');
    row.append(name, input, out);
    return row;
  });

  const toggleRows = TOGGLES.map(({ key, label }) => {
    const box = make('input');
    box.type = 'checkbox';
    box.checked = settings[key];
    box.addEventListener('change', () => change(key, box.checked));
    const row = make('label', 'ag-check');
    row.append(box, make('span', null, label));
    return row;
  });

  const buttons = make('div', 'ag-stack');
  if (document.fullscreenEnabled) {
    buttons.append(button('ag-btn', 'Fullscreen', () => {
      const toggled = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen();
      toggled?.catch(() => {}); // refused (e.g. no user gesture): the button just does nothing
    }));
  }
  if (onSaveData) buttons.append(button('ag-btn', 'Save data', onSaveData));
  const back = button('ag-btn', 'Back', onBack);
  buttons.append(back);

  const sound = make('div', 'ag-panel ag-options');
  sound.append(make('h2', 'ag-tagline', 'Sound'), ...sliderRows);
  const screen = make('div', 'ag-panel ag-options');
  screen.append(make('h2', 'ag-tagline', 'Screen'), ...toggleRows);
  const columns = make('div', 'ag-settings-columns');
  columns.append(sound, screen);
  const panel = make('div', 'ag-settings');
  panel.append(columns);
  if (store) panel.append(adsPanel(store));
  panel.append(buttons);

  layer = make('div', 'ag-layer');
  layer.append(make('h1', 'ag-h2', 'Settings'), panel);
  root.append(layer);

  // Esc goes back. Stopping it here keeps main.js from also reading it as Resume after a Back from the pause.
  onKey = (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onBack();
  };
  document.addEventListener('keydown', onKey);

  sliderRows[0].querySelector('input').focus();
}

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
  layer?.remove();
  layer = null;
}
