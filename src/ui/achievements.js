// Achievements screen: the twelve achievements in table order, earned or locked, with progress where it counts. Back or Esc leaves.
import { make, button } from './dom.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

let layer = null;
let onKey = null;

export function mount(root, { save, onBack }) {
  unmount();
  const ids = Object.keys(ACHIEVEMENTS);
  const rows = ids.map((id) => {
    const a = ACHIEVEMENTS[id];
    const done = Boolean(save.achievements[id]);

    const info = make('div', 'ag-ach-info');
    info.append(make('span', 'ag-ach-name', a.name), make('span', 'ag-ach-goal', a.goal));
    if (a.unlocks) info.append(make('span', 'ag-ach-unlocks', `Unlocks: ${a.unlocks}`));

    const side = make('div', 'ag-ach-side');
    side.append(make('span', 'ag-ach-reward', `+${a.ichor} Ichor`), make('span', 'ag-ach-state', done ? `Done\n${save.achievements[id]}` : 'Locked'));
    if (a.progress) {
      const [now, goal] = a.progress(save);
      side.append(make('span', 'ag-ach-progress', `${now}/${goal}`));
    }

    const row = make('div', done ? 'ag-ach-row ag-ach-done' : 'ag-ach-row ag-ach-locked');
    row.setAttribute('tabindex', '0');
    row.append(info, side);
    return row;
  });

  const count = ids.filter((id) => save.achievements[id]).length;
  const list = make('div', 'ag-ach-list');
  list.append(...rows);
  const back = button('ag-btn', 'Back', onBack);
  layer = make('div', 'ag-layer ag-achievements');
  layer.append(make('h1', 'ag-h2', 'Achievements'), make('p', 'ag-tagline', `${count} of ${ids.length}`), list, back);
  root.append(layer);
  rows[0].focus();

  // Esc goes back, as in Upgrades; the stopPropagation keeps main.js from reading the same key twice.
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
