// Pause screen: the run's build (weapons, passives, boons), a panel that explains the one in focus, the hero's numbers,
// then Resume, Settings and Quit. Esc and P are handled in main.js.
import { make, button, formatTime } from './dom.js';
import { moveFocus } from './focusnav.js';
import { weaponName, weaponIconSrc } from './labels.js';
import { WEAPONS, MAX_LEVEL, EVOLVED_LEVEL } from '../data/weapons.js';
import { PASSIVES, BOONS } from '../data/passives.js';
import { HERO } from '../data/balance.js';

// Weapon numbers shown on the panel: [key, label, unit]. A level without the key skips the line.
const NUMBERS = [
  ['damage', 'Damage', ''], ['cooldown', 'Cooldown', ' s'], ['range', 'Range', ''], ['length', 'Length', ''],
  ['width', 'Width', ''], ['radius', 'Radius', ''], ['beams', 'Beams', ''], ['shards', 'Shards', ''],
  ['pools', 'Pools', ''], ['rings', 'Rings', ''], ['duration', 'Duration', ' s'],
];
const ARROWS = { ArrowUp: 'prev', ArrowLeft: 'prev', ArrowDown: 'next', ArrowRight: 'next' };

const percent = (value) => `${Math.round(value * 100)}%`;
const round = (value) => Math.round(value * 100) / 100;

// What the owned levels of a passive add up to.
function passiveTotal(id, level) {
  const [stat, per] = Object.entries(PASSIVES[id].per)[0];
  const total = round(per * level);
  const text = {
    armor: `-${total} damage per hit`,
    speed: `+${percent(total)} speed`,
    pickupRadius: `+${percent(total)} pickup range`,
    damageMul: `+${percent(total)} damage`,
    areaMul: `+${percent(total)} area`,
    regen: `+${total} HP per second`,
  };
  return text[stat];
}

function weaponEntry(id, level, passives) {
  const weapon = WEAPONS[id];
  const evolved = level >= EVOLVED_LEVEL;
  const stats = weapon.levels[level - 1];
  const partner = PASSIVES[weapon.evolution.passive];
  const owned = (passives[partner.id] ?? 0) > 0;
  return {
    name: weaponName(id, level),
    icon: weaponIconSrc(id, level),
    mark: String(level),
    label: `${weaponName(id, level)}, level ${level}`,
    gold: evolved,
    level: evolved ? 'Evolved' : `Level ${level} of ${MAX_LEVEL}`,
    text: evolved ? weapon.evolution.blurb : weapon.blurb,
    numbers: NUMBERS.filter(([key]) => stats[key] !== undefined).map(([key, label, unit]) => `${label} ${stats[key]}${unit}`),
    note: evolved
      ? `Evolved from ${weapon.name} with ${partner.name}.`
      : `Evolves into ${weapon.evolution.name}: reach level ${MAX_LEVEL} and own ${partner.name} (${owned ? 'owned' : 'missing'}), then pick the Evolution card.`,
  };
}

function passiveEntry(id, level) {
  const passive = PASSIVES[id];
  const pair = Object.values(WEAPONS).find((w) => w.evolution.passive === id);
  return {
    name: passive.name,
    icon: `assets/icons/${id}.svg`,
    mark: String(level),
    label: `${passive.name}, level ${level}`,
    level: `Level ${level} of ${passive.maxLevel}`,
    text: passive.blurb,
    numbers: [`Total: ${passiveTotal(id, level)}`],
    note: pair ? `Evolves ${pair.name} into ${pair.evolution.name}.` : '',
  };
}

function boonEntry(id, count) {
  const boon = BOONS[id];
  return {
    name: boon.name,
    icon: boon.icon,
    mark: `×${count}`,
    label: `${boon.name}, ×${count}`,
    gold: boon.big,
    level: `Taken ×${count}`,
    text: boon.text,
    numbers: [],
    note: boon.big ? "From the Matriarch's chest." : 'Endless reward.',
  };
}

function heroRows(world) {
  const s = world.heroStats;
  return [
    ['HP', `${Math.ceil(world.player.hp)} / ${Math.round(s.maxHp)}`],
    ['Damage', percent(s.damageMul)],
    ['Area', percent(s.areaMul)],
    ['Speed', percent(s.speed / HERO.speed)],
    ['Armor', String(s.armor)],
    ['Regen', `${round(s.regen)}/s`],
    ['Pickup', percent(s.pickupRadius / HERO.pickupRadius)],
  ];
}

let layer = null;
let onKey = null;

export function mount(root, { world, onResume, onSettings, onQuit }) {
  unmount();
  const { weapons, passives } = world.inventory;
  const owned = (table) => Object.entries(table).filter(([, n]) => n > 0);
  const groups = [
    ['Weapons', owned(weapons).map(([id, level]) => weaponEntry(id, level, passives))],
    ['Passives', owned(passives).map(([id, level]) => passiveEntry(id, level))],
    ['Boons', owned(world.boons ?? {}).map(([id, count]) => boonEntry(id, count))],
  ].filter(([, entries]) => entries.length > 0);

  const detail = make('div', 'ag-build-detail');
  detail.setAttribute('aria-live', 'polite');
  let chosen = null;
  const show = (entry, slot) => {
    if (chosen) chosen.className = chosen.className.replace(' on', '');
    chosen = slot;
    slot.className += ' on';
    const head = make('div', 'ag-build-head');
    head.append(make('span', 'ag-build-name', entry.name), make('span', 'ag-build-level', entry.level));
    const numbers = make('ul', 'ag-build-numbers');
    numbers.append(...entry.numbers.map((line) => make('li', null, line)));
    detail.replaceChildren(head, make('p', 'ag-build-text', entry.text), numbers, make('p', 'ag-build-note', entry.note));
  };

  const list = make('div', 'ag-build-list');
  let first = null;
  for (const [title, entries] of groups) {
    const row = make('div', 'ag-build-row');
    for (const entry of entries) {
      const slot = button(entry.gold ? 'ag-build-slot gold' : 'ag-build-slot', undefined, () => show(entry, slot));
      slot.addEventListener('focus', () => show(entry, slot));
      slot.setAttribute('aria-label', entry.label);
      const icon = make('img');
      icon.src = entry.icon;
      icon.alt = '';
      icon.width = 48;
      icon.height = 48;
      icon.draggable = false;
      slot.append(icon, make('span', 'ag-build-mark', entry.mark));
      row.append(slot);
      first ??= [entry, slot];
    }
    list.append(make('h2', 'ag-build-title', title), row);
  }

  const stats = make('dl', 'ag-pause-stats');
  for (const [name, value] of heroRows(world)) {
    const cell = make('div');
    cell.append(make('dt', null, name), make('dd', null, value));
    stats.append(cell);
  }
  list.append(stats);

  const body = make('div', 'ag-pause-body');
  body.append(list, detail);

  const resume = button('ag-btn', 'Resume', onResume);
  const actions = make('div', 'ag-pause-actions');
  actions.append(resume, button('ag-btn', 'Settings', onSettings), button('ag-btn', 'Quit', onQuit));

  layer = make('div', 'ag-layer ag-pause');
  layer.append(
    make('h1', 'ag-h2', 'Paused'),
    make('p', 'ag-pause-run', `${formatTime(world.time)} · Level ${world.level} · ${world.stats.kills} kills`),
    body,
    actions,
  );
  root.append(layer);
  if (first) show(...first);
  resume.focus();

  onKey = (e) => {
    const dir = ARROWS[e.code];
    if (!dir) return;
    e.preventDefault();
    moveFocus(layer, dir);
  };
  document.addEventListener('keydown', onKey);
}

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
  layer?.remove();
  layer = null;
}
