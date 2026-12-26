// Weapon choice before a run: a card per weapon, the open ones start the run at once, the locked ones say what opens them.
// Back or Esc returns to the title.
import { make, button } from './dom.js';
import { WEAPONS, WEAPON_ORDER } from '../data/weapons.js';
import { openStarters, starterOf } from '../data/starters.js';

let layer = null;
let onKey = null;

function picture(id) {
  const img = make('img', 'ag-starter-icon');
  img.src = `assets/icons/${id}.svg`;
  img.alt = '';
  return img;
}

export function mount(root, { save, onPick, onBack }) {
  unmount();
  const open = openStarters(save);
  const last = starterOf(save);
  let focused = null;
  const grid = make('div', 'ag-starters');
  for (const id of WEAPON_ORDER) {
    const { name, blurb } = WEAPONS[id];
    let card;
    if (open.includes(id)) {
      card = button('ag-item ag-starter', '', () => onPick(id));
      if (id === last) focused = card;
    } else {
      card = make('div', 'ag-item ag-starter ag-locked');
    }
    const locked = !open.includes(id);
    card.append(picture(id), make('span', 'ag-starter-name', name), make('span', 'ag-starter-text', locked ? 'Evolve it once to start with it' : blurb));
    grid.append(card);
  }
  layer = make('div', 'ag-layer ag-starter-screen');
  layer.append(make('h1', 'ag-h2', 'Starting Weapon'), grid, button('ag-btn', 'Back', onBack));
  root.append(layer);
  focused.focus();

  // The stopPropagation keeps main.js from reading the same key twice, as in Achievements.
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
