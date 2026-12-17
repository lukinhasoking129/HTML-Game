// Wardrobe screen: the hero alone on a preview, and the cape colours to wear (None, or a colour whose achievement is earned).
// Back or Esc leaves. main.js draws the hero into the preview canvas each frame.
import { make, button } from './dom.js';
import { COLORS, equippedColor } from '../data/cosmetics.js';

let layer = null;
let onKey = null;
let canvas = null;

export function mount(root, { save, onPick, onBack }) {
  unmount();
  const current = equippedColor(save);
  const earned = Object.entries(COLORS).filter(([, c]) => Object.hasOwn(save.achievements, c.unlock));
  const options = [[null, 'None'], ...earned.map(([id, c]) => [id, c.name])];
  const swatches = options.map(([id, label]) => {
    const b = button('ag-btn ag-btn-small', label, () => {
      for (const o of swatches) o.setAttribute('aria-pressed', String(o === b));
      onPick(id);
    });
    b.setAttribute('aria-pressed', String(id === current));
    return b;
  });

  const row = make('div', 'ag-wardrobe-row');
  row.append(...swatches);
  canvas = make('canvas', 'ag-wardrobe-preview');
  canvas.setAttribute('aria-label', 'Hero preview');
  const parts = [make('h1', 'ag-h2', 'Wardrobe'), canvas, make('p', 'ag-tagline', 'Color'), row];
  if (earned.length === 0) parts.push(make('p', 'ag-unlock', 'Earn achievements to unlock colors.'));
  parts.push(button('ag-btn', 'Back', onBack));
  layer = make('div', 'ag-layer ag-wardrobe');
  layer.append(...parts);
  root.append(layer);
  swatches[options.findIndex(([id]) => id === current)].focus(); // after the append: a detached button takes no focus

  // Esc goes back, as in Achievements; the stopPropagation keeps main.js from reading the same key twice.
  onKey = (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onBack();
  };
  document.addEventListener('keydown', onKey);
}

// The preview canvas while the screen is up; null otherwise.
export function preview() {
  return canvas;
}

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
  layer?.remove();
  layer = null;
  canvas = null;
}
