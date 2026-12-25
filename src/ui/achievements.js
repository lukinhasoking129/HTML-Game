// Achievements screen: the twelve achievements in table order, earned or locked, with progress where it counts. Back or Esc leaves.
import { make, button } from './dom.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { COLORS, ACCESSORIES, EFFECTS } from '../data/cosmetics.js';

// The cosmetic an achievement opens, as [kind, id]; null when it opens no cosmetic.
function prizeOf(achievement) {
  for (const [kind, table] of [['color', COLORS], ['accessory', ACCESSORIES], ['effect', EFFECTS]]) {
    const hit = Object.keys(table).find((id) => table[id].unlock === achievement);
    if (hit) return [kind, hit];
  }
  return null;
}

let layer = null;
let onKey = null;

// thumb(canvas, kind, id), optional, paints the prize of a medal once the screen is in the page.
export function mount(root, { save, onBack, thumb }) {
  unmount();
  const thumbs = [];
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

    const prize = prizeOf(id);
    const medal = make(prize ? 'canvas' : 'div', prize ? 'ag-medal' : 'ag-medal ag-medal-plain');
    medal.setAttribute('aria-hidden', 'true');
    if (prize) thumbs.push([medal, ...prize]);

    const row = make('div', done ? 'ag-ach-row ag-ach-done' : 'ag-ach-row ag-ach-locked');
    row.setAttribute('tabindex', '0');
    row.append(info, side, medal);
    if (a.progress && !done) {
      const [now, goal] = a.progress(save);
      const bar = make('progress', 'ag-ach-bar');
      bar.max = goal;
      bar.value = now;
      bar.setAttribute('aria-hidden', 'true');
      row.append(bar);
    }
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
  if (thumb) for (const t of thumbs) thumb(...t);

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
