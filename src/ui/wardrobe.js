// Wardrobe screen: the hero alone on a preview, the cape colours, the accessories and the effects to wear (None, or one whose achievement is earned).
// Back or Esc leaves. main.js draws the hero into the preview canvas each frame.
import { make, button } from './dom.js';
import { COLORS, ACCESSORIES, EFFECTS, equippedColor, equippedAccessory, equippedEffect } from '../data/cosmetics.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

let layer = null;
let onKey = null;
let canvas = null;

// One group of picture cards: a button for None (id null) and for each earned item, then the locked ones, which only show
// what opens them. The worn one is pressed; a click presses only the clicked one. thumbs collects [canvas, kind, id].
function choiceGroup(title, kind, table, worn, save, onChoose, thumbs) {
  const picture = (id) => {
    const c = make('canvas', 'ag-item-art');
    c.setAttribute('aria-hidden', 'true');
    thumbs.push([c, kind, id]);
    return c;
  };
  const open = Object.entries(table).filter(([, item]) => Object.hasOwn(save.achievements, item.unlock));
  const options = [[null, 'None'], ...open.map(([id, item]) => [id, item.name])];
  const buttons = options.map(([id, label]) => {
    const b = button('ag-item', label, () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      onChoose(id);
    });
    b.setAttribute('aria-pressed', String(id === worn));
    b.append(picture(id));
    return b;
  });
  const locked = Object.entries(table).filter(([, item]) => !Object.hasOwn(save.achievements, item.unlock)).map(([id, item]) => {
    const card = make('div', 'ag-item ag-locked');
    card.append(picture(id), make('span', 'ag-item-name', item.name), make('span', 'ag-item-goal', ACHIEVEMENTS[item.unlock].goal));
    return card;
  });
  const row = make('div', 'ag-wardrobe-row');
  row.append(...buttons, ...locked);
  const group = make('div', 'ag-wardrobe-group');
  group.append(make('p', 'ag-tagline', title), row);
  return { group, buttons, options, earned: open.length };
}

// thumb(canvas, kind, id), optional, paints a card's picture once the screen is in the page.
export function mount(root, { save, onPick, onPickAccessory, onPickEffect, onBack, thumb }) {
  unmount();
  const thumbs = [];
  const current = equippedColor(save);
  const colors = choiceGroup('Color', 'color', COLORS, current, save, onPick, thumbs);
  const accessories = choiceGroup('Accessory', 'accessory', ACCESSORIES, equippedAccessory(save), save, onPickAccessory, thumbs);
  const effects = choiceGroup('Effect', 'effect', EFFECTS, equippedEffect(save), save, onPickEffect, thumbs);

  canvas = make('canvas', 'ag-wardrobe-preview');
  canvas.setAttribute('aria-label', 'Hero preview');
  const mirror = make('div', 'ag-mirror');
  mirror.append(canvas);

  const left = make('div', 'ag-wardrobe-side');
  left.append(colors.group);
  const middle = make('div', 'ag-wardrobe-middle');
  middle.append(mirror);
  if (colors.earned + accessories.earned + effects.earned === 0) middle.append(make('p', 'ag-unlock', 'Earn achievements to unlock colors, accessories and effects.'));
  const right = make('div', 'ag-wardrobe-side');
  right.append(accessories.group, effects.group);
  const body = make('div', 'ag-wardrobe-body');
  body.append(left, middle, right);

  layer = make('div', 'ag-layer ag-wardrobe');
  layer.append(make('h1', 'ag-h2', 'Wardrobe'), body, button('ag-btn', 'Back', onBack));
  root.append(layer);
  colors.buttons[colors.options.findIndex(([id]) => id === current)].focus(); // after the append: a detached button takes no focus
  if (thumb) for (const t of thumbs) thumb(...t);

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
