// In-run HUD: XP bar, level, timer, kills, hero HP, weapon and passive slots, Ichor counter and chest toast. Pointer events pass through it.
import { xpToNext } from '../data/balance.js';
import { WEAPONS } from '../data/weapons.js';
import { PASSIVES } from '../data/passives.js';
import { make, formatTime } from './dom.js';
import { hudSlots, cardIconSrc } from './labels.js';

const TOAST_MS = 2500;

let els = null;
let hudRoot = null;
let last = {}; // last text/width written per key, so unchanged values skip the DOM
let toastTimer = 0;

export function mount(root) {
  unmount();
  const hud = make('div', 'ag-hud');
  const xpTrack = make('div', 'ag-xp');
  const xpFill = make('div', 'ag-xp-fill');
  xpTrack.append(xpFill);
  const hpTrack = make('div', 'ag-hp-track');
  const hpFill = make('div', 'ag-hp-fill');
  hpTrack.append(hpFill);
  els = {
    xpFill,
    lv: make('div', 'ag-lv'),
    timer: make('div', 'ag-timer'),
    kills: make('div', 'ag-kills'),
    ichor: make('div', 'ag-ichor'),
    hpText: make('div', 'ag-hp-text'),
    hpFill,
    slots: make('div', 'ag-slots'),
    toast: make('div', 'ag-toast'),
  };
  const hp = make('div', 'ag-hp');
  hp.append(els.hpText, hpTrack);
  hud.append(xpTrack, els.lv, els.timer, els.kills, els.ichor, hp, els.slots, els.toast);
  root.append(hud);
  hudRoot = hud;
  last = {};
}

export function unmount() {
  clearTimeout(toastTimer);
  toastTimer = 0;
  hudRoot?.remove();
  hudRoot = null;
  els = null;
  last = {};
}

// Shows the lines for 2.5 s. A new call replaces the current toast.
export function toast(lines) {
  if (!els) return;
  els.toast.replaceChildren(...lines.map((line) => make('div', 'ag-toast-line', line)));
  els.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('on'), TOAST_MS);
}

// One slot: the item icon at 32 px with its level in the corner; an empty slot is a dim frame.
function slotEl(slot) {
  const el = make('div', slot ? 'ag-slot' : 'ag-slot empty');
  if (!slot) return el;
  const img = make('img');
  const name = slot.kind === 'weapon' ? WEAPONS[slot.id].name : PASSIVES[slot.id].name;
  img.src = cardIconSrc(slot);
  img.alt = name;
  img.width = 32;
  img.height = 32;
  img.draggable = false;
  el.append(img, make('span', 'ag-slot-lv', String(slot.level)));
  return el;
}

function set(key, value, apply) {
  if (last[key] === value) return;
  last[key] = value;
  apply(value);
}

export function update(world) {
  if (!els) return;
  const xpRatio = Math.min(1, world.xp / xpToNext(world.level));
  const hpRatio = Math.max(0, Math.min(1, world.player.hp / world.heroStats.maxHp));
  set('xp', `${xpRatio * 100}%`, (v) => { els.xpFill.style.width = v; });
  set('lv', `LV ${world.level}`, (v) => { els.lv.textContent = v; });
  set('timer', formatTime(world.time), (v) => { els.timer.textContent = v; });
  set('kills', `KILLS ${world.stats.kills}`, (v) => { els.kills.textContent = v; });
  set('ichor', `ICHOR ${world.ichor}`, (v) => { els.ichor.textContent = v; });
  const slots = hudSlots(world.inventory);
  set('slots', JSON.stringify(slots), () => els.slots.replaceChildren(...slots.map(slotEl)));
  set('hpText', `HP ${Math.ceil(world.player.hp)} / ${world.heroStats.maxHp}`, (v) => { els.hpText.textContent = v; });
  set('hpFill', `${hpRatio * 100}%`, (v) => { els.hpFill.style.width = v; });
}
