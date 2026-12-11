// Game over and victory screen: the run's numbers, the Ichor it banked, damage per weapon, then Retry (focused) or Title.
import { make, button, formatTime } from './dom.js';
import { WEAPONS } from '../data/weapons.js';
import { weaponName, weaponIconSrc } from './labels.js';

let layer = null;

// Which record each row can beat (the Fight row is the Boss Rush fight time).
const RECORD_OF = { Time: 'bestTime', Kills: 'bestKills', Fight: 'bestFight' };

function row(label, value, record = false) {
  const r = make('div', 'ag-row');
  const name = make('span', null, label);
  if (record) name.append(make('span', 'ag-record', 'New record!'));
  r.append(name, make('span', null, value));
  return r;
}

// Weapons that hit something, biggest damage first, with their share of the total.
// weaponLevels (weaponId → level) picks the evolved name and icon at level 6; without it the base ones show.
function damageBox(damage, weaponLevels) {
  const entries = Object.entries(damage ?? {}).filter(([, dealt]) => dealt > 0).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return null;
  const total = entries.reduce((sum, [, dealt]) => sum + dealt, 0);
  const box = make('div', 'ag-damage');
  box.append(make('div', 'ag-dmg-title', 'Damage'));
  for (const [id, dealt] of entries) {
    const level = weaponLevels?.[id];
    const icon = make('img', 'ag-dmg-icon');
    icon.src = weaponIconSrc(id, level);
    icon.alt = '';
    const line = make('div', 'ag-dmg-row');
    line.append(
      icon,
      make('span', null, WEAPONS[id] ? weaponName(id, level) : id),
      make('span', 'ag-dmg-num', Math.round(dealt).toLocaleString('en-US')),
      make('span', 'ag-dmg-pct', `${Math.round((dealt / total) * 100)}%`),
    );
    box.append(line);
  }
  return box;
}

// stats.extra: [label, value] pairs after Kills (Boss Rush adds its mode and fight time here).
// stats.ichorGained (Ichor banked this run) and stats.damage (weaponId → damage) come from bankRun and world.stats.
// newRecords: the keys bankRun reports as new ('bestTime', 'bestKills', 'bestFight', 'won').
export function mount(root, { stats, onRetry, onTitle, victory = false, newRecords = [] }) {
  unmount();
  const retry = button('ag-btn', 'Retry', onRetry);
  const beats = (label) => newRecords.includes(RECORD_OF[label]);

  const panel = make('div', 'ag-panel');
  const standard = [
    ['Time', formatTime(stats.time)],
    ['Level', String(stats.level)],
    ['Kills', String(stats.kills)],
    ...(stats.extra ?? []),
  ];
  panel.append(...standard.map(([label, value]) => row(label, value, beats(label))));
  if (stats.ichorGained !== undefined) panel.append(row('Ichor', `+${stats.ichorGained}`));

  layer = make('div', 'ag-layer');
  layer.append(
    victory
      ? make('h1', 'ag-h1 ag-win', 'The Abyss Blinks')
      : make('h1', 'ag-h1 ag-lose', 'Consumed'),
  );
  if (newRecords.includes('won')) layer.append(make('p', 'ag-first-win', 'First victory!'));
  layer.append(panel);
  const damage = damageBox(stats.damage, stats.weaponLevels);
  if (damage) layer.append(damage);
  const stack = make('div', 'ag-stack');
  stack.append(retry, button('ag-btn', 'Title', onTitle));
  layer.append(stack);
  root.append(layer);
  retry.focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
