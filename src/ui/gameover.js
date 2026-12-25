// Game over and victory screen: the run's numbers, the Ichor it banked, achievements unlocked, damage per weapon, then Retry
// (focused) or Title. A defeat has its own layout (.ag-defeat in style.css), with what killed the hero in the abyss's eye and
// how close the run came to the Matriarch.
import { make, button, formatTime } from './dom.js';
import { WEAPONS } from '../data/weapons.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { weaponName, weaponIconSrc } from './labels.js';

let layer = null;
let eyeCanvas = null; // the abyss's eye of a defeat; main.js paints it each frame
let ichorValue = null; // the number of the Ichor row
let stack = null;
let exits = null; // the buttons that leave: Retry and Title
let next = null; // Continue, in their place when a full-screen ad comes first
let watch = null; // the ad that doubles the Ichor
let noticeLine = null;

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
    const bar = make('span', 'ag-dmg-bar'); // the longest one is the weapon that did the most
    bar.style.width = `${(dealt / entries[0][1]) * 100}%`;
    line.append(bar);
    box.append(line);
  }
  return box;
}

// progress: from runProgress. A line of text over a bar; with a time it also marks the best run before this one.
function progressBox(progress) {
  const box = make('div', 'ag-progress');
  const track = make('div', 'ag-progress-track');
  const fill = make('div', 'ag-progress-fill');
  track.append(fill);
  if (progress.kind === 'boss') {
    const left = Math.max(1, Math.ceil(progress.left * 100));
    box.className += ' ag-progress--boss';
    fill.style.width = `${left}%`;
    box.append(make('p', 'ag-progress-text', left === 100 ? 'The Matriarch was unhurt' : `The Matriarch had ${left}% life left`), track);
    return box;
  }
  const at = (time) => `${(time / progress.goal) * 100}%`;
  fill.style.width = at(progress.time);
  box.append(make('p', 'ag-progress-text', `${formatTime(Math.max(0, progress.goal - progress.time))} from the Matriarch`), track);
  if (progress.best !== null) {
    const mark = make('div', 'ag-progress-best');
    mark.style.left = at(progress.best);
    const label = make('span', null, `Best ${formatTime(progress.best)}`);
    label.style.transform = `translateX(-${at(progress.best)})`; // leans in as the mark nears an end, so it never leaves the bar
    mark.append(label);
    track.append(mark);
  }
  return box;
}

// stats.extra: [label, value] pairs after Kills (Boss Rush adds its mode and fight time here).
// stats.ichorGained (Ichor banked this run) and stats.damage (weaponId → damage) come from bankRun and world.stats.
// newRecords: the keys bankRun reports as new ('bestTime', 'bestKills', 'bestFight', 'bestBosses', 'won').
// cause: one line that says what killed the hero (deathCause); left out of a victory.
// achievements: the ids bankRun reports as newly unlocked (empty when none).
// onContinue: when given, Continue stands in place of Retry and Title until openExits is called.
// double: { onWatch }, or null when the Ichor cannot be doubled.
export function mount(root, { stats, onRetry, onTitle, victory = false, cause = null, progress = null, newRecords = [], achievements = [], onContinue = null, double = null }) {
  unmount();
  const retry = button('ag-btn', 'Retry', onRetry);
  const beats = (label) => newRecords.includes(RECORD_OF[label]);

  const panel = make('div', 'ag-panel');
  const standard = [
    ['Time', formatTime(stats.time)],
    ['Level', String(stats.level)],
    ['Kills', stats.kills.toLocaleString('en-US')],
    ...(stats.extra ?? []),
  ];
  panel.append(...standard.map(([label, value]) => row(label, value, beats(label))));
  if (stats.ichorGained !== undefined) {
    const line = row('Ichor', `+${stats.ichorGained}`);
    ichorValue = line.lastChild;
    panel.append(line);
  }
  if (achievements.length > 0) {
    const reward = achievements.reduce((sum, id) => sum + ACHIEVEMENTS[id].ichor, 0);
    panel.append(row('Bonus Ichor', `+${reward}`));
  }

  layer = make('div', victory ? 'ag-layer ag-victory' : 'ag-layer ag-defeat');
  layer.append(
    victory
      ? make('h1', 'ag-h1 ag-win', 'The Abyss Blinks')
      : make('h1', 'ag-h1 ag-lose', 'Consumed'),
  );
  if (!victory) {
    eyeCanvas = make('canvas', 'ag-eye');
    layer.append(eyeCanvas);
    if (cause) layer.append(make('p', 'ag-cause', cause));
  }
  const hard = stats.extra?.some(([label, value]) => label === 'Mode' && value === 'Hard'); // Hard keeps its own records
  if (newRecords.includes('won')) layer.append(make('p', 'ag-first-win', hard ? 'First Hard victory!' : 'First victory!'));
  layer.append(panel);
  if (progress && !victory) layer.append(progressBox(progress));
  const damage = damageBox(stats.damage, stats.weaponLevels);
  if (damage) layer.append(damage);
  if (achievements.length > 0) layer.append(achievedBox(achievements));
  stack = make('div', 'ag-stack');
  exits = [retry, button('ag-btn', 'Title', onTitle)];
  if (double) {
    watch = button('ag-btn ag-ad', 'Watch ad: 2x Ichor', double.onWatch);
    stack.append(watch);
  }
  if (onContinue) {
    next = button('ag-btn', 'Continue', onContinue);
    stack.append(next);
  } else {
    stack.append(...exits);
  }
  layer.append(stack);
  root.append(layer);
  (next ?? retry).focus({ preventScroll: true }); // it opens on the title; where it scrolls, the buttons stay in view by themselves
}

// Continue gives way to Retry and Title.
export function openExits() {
  if (!next) return;
  next.remove();
  next = null;
  stack.append(...exits);
  exits[0].focus({ preventScroll: true });
}

// The ad was watched: the row shows the new total, and the offer is gone.
export function doubled(total) {
  if (!layer) return;
  if (ichorValue) ichorValue.textContent = `+${total}`;
  watch?.remove();
  watch = null;
  notice('Ichor doubled!');
  (next ?? exits[0]).focus({ preventScroll: true });
}

// One line over the buttons.
export function notice(text) {
  if (!layer) return;
  if (!noticeLine) {
    noticeLine = make('p', 'ag-notice');
    noticeLine.setAttribute('role', 'status');
    stack.prepend(noticeLine);
  }
  noticeLine.textContent = text;
}

// The canvas of the abyss's eye, or null when no defeat is on screen.
export function eye() {
  return eyeCanvas;
}

export function unmount() {
  eyeCanvas = null;
  ichorValue = stack = exits = next = watch = noticeLine = null;
  layer?.remove();
  layer = null;
}
