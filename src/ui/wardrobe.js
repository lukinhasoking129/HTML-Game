// Wardrobe screen: the hero alone on a preview, the cape colours, the accessories and the effects to wear (None, or one whose achievement is earned).
// Back or Esc leaves. main.js draws the hero into the preview canvas each frame.
import { make, button } from './dom.js';
import { COLORS, ACCESSORIES, EFFECTS, equippedColor, equippedAccessory, equippedEffect } from '../data/cosmetics.js';

let layer = null;
let onKey = null;
let canvas = null;

// One row of buttons: None (id null) and the given ids. The worn one is pressed; a click presses only the clicked one.
function choiceRow(options, worn, onChoose) {
  const buttons = options.map(([id, label]) => {
    const b = button('ag-btn ag-btn-small', label, () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      onChoose(id);
    });
    b.setAttribute('aria-pressed', String(id === worn));
    return b;
  });
  const row = make('div', 'ag-wardrobe-row');
  row.append(...buttons);
  return { row, buttons };
}

export function mount(root, { save, onPick, onPickAccessory, onPickEffect, onBack }) {
  unmount();
  const current = equippedColor(save);
  const earned = Object.entries(COLORS).filter(([, c]) => Object.hasOwn(save.achievements, c.unlock));
  const options = [[null, 'None'], ...earned.map(([id, c]) => [id, c.name])];
  const colors = choiceRow(options, current, onPick);

  const currentAccessory = equippedAccessory(save);
  const earnedAccessories = Object.entries(ACCESSORIES).filter(([, a]) => Object.hasOwn(save.achievements, a.unlock));
  const accessories = choiceRow([[null, 'None'], ...earnedAccessories.map(([id, a]) => [id, a.name])], currentAccessory, onPickAccessory);

  const currentEffect = equippedEffect(save);
  const earnedEffects = Object.entries(EFFECTS).filter(([, e]) => Object.hasOwn(save.achievements, e.unlock));
  const effects = choiceRow([[null, 'None'], ...earnedEffects.map(([id, e]) => [id, e.name])], currentEffect, onPickEffect);

  canvas = make('canvas', 'ag-wardrobe-preview');
  canvas.setAttribute('aria-label', 'Hero preview');
  const parts = [
    make('h1', 'ag-h2', 'Wardrobe'), canvas,
    make('p', 'ag-tagline', 'Color'), colors.row,
    make('p', 'ag-tagline', 'Accessory'), accessories.row,
    make('p', 'ag-tagline', 'Effect'), effects.row,
  ];
  if (earned.length === 0 && earnedAccessories.length === 0 && earnedEffects.length === 0) parts.push(make('p', 'ag-unlock', 'Earn achievements to unlock colors, accessories and effects.'));
  parts.push(button('ag-btn', 'Back', onBack));
  layer = make('div', 'ag-layer ag-wardrobe');
  layer.append(...parts);
  root.append(layer);
  colors.buttons[options.findIndex(([id]) => id === current)].focus(); // after the append: a detached button takes no focus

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
