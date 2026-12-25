// Settings screen: volume sliders, display toggles, Fullscreen and Back. Each change goes to onChange at once.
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

export function mount(root, { settings, onChange, onBack }) {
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
  const back = button('ag-btn', 'Back', onBack);
  buttons.append(back);

  const sound = make('div', 'ag-panel ag-options');
  sound.append(make('h2', 'ag-tagline', 'Sound'), ...sliderRows);
  const screen = make('div', 'ag-panel ag-options');
  screen.append(make('h2', 'ag-tagline', 'Screen'), ...toggleRows);
  const columns = make('div', 'ag-settings-columns');
  columns.append(sound, screen);
  const panel = make('div', 'ag-settings');
  panel.append(columns, buttons);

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
