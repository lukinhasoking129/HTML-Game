// Game over and victory screen: the run's numbers, the Ichor it banked, achievements unlocked, damage per weapon, then Retry (focused) or Title.
import { make, button, formatTime } from './dom.js';
import { WEAPONS } from '../data/weapons.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { weaponName, weaponIconSrc } from './labels.js';

let layer = null;

// Which record each row can beat (Fight is the Boss Rush fight time, Matriarchs the endless count).
const RECORD_OF = { Time: 'bestTime', Kills: 'bestKills', Fight: 'bestFight', Matriarchs: 'bestBosses' };

function row(label, value, record = false) {
  const r = make('div', 'ag-row');
  const name = make('span', null, label);
  if (record) name.append(make('span', 'ag-record', 'New record!'));
  r.append(name, make('span', null, value));
  return r;
}

// Achievements unlocked this run, one line each; Unlocks only for the ones that open something.
function achievedBox(ids) {
  const box = make('div', 'ag-achieved');
  box.append(make('div', 'ag-achieved-title', 'Achievements unlocked'));
  for (const id of ids) {
    const a = ACHIEVEMENTS[id];
    const line = make('div', 'ag-achieved-row');
    line.append(make('span', 'ag-achieved-name', a.name));
    if (a.unlocks) line.append(make('span', 'ag-achieved-unlocks', `Unlocks: ${a.unlocks}`));
    box.append(line);
  }
  return box;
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
// newRecords: the keys bankRun reports as new ('bestTime', 'bestKills', 'bestFight', 'bestBosses', 'won').
// achievements: the ids bankRun reports as newly unlocked (empty when none).
export function mount(root, { stats, onRetry, onTitle, victory = false, newRecords = [], achievements = [] }) {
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
  if (achievements.length > 0) {
    const reward = achievements.reduce((sum, id) => sum + ACHIEVEMENTS[id].ichor, 0);
    panel.append(row('Bonus Ichor', `+${reward}`));
  }

  layer = make('div', 'ag-layer');
  layer.append(
    victory
      ? make('h1', 'ag-h1 ag-win', 'The Abyss Blinks')
      : make('h1', 'ag-h1 ag-lose', 'Consumed'),
  );
  const hard = stats.extra?.some(([label, value]) => label === 'Mode' && value === 'Hard'); // Hard keeps its own records
  if (newRecords.includes('won')) layer.append(make('p', 'ag-first-win', hard ? 'First Hard victory!' : 'First victory!'));
  layer.append(panel);
  const damage = damageBox(stats.damage, stats.weaponLevels);
  if (damage) layer.append(damage);
  if (achievements.length > 0) layer.append(achievedBox(achievements));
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
