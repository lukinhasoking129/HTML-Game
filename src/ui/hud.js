// In-run HUD: XP bar, level, timer, kills, hero HP, weapon and passive slots, Ichor counter and chest toast. Pointer events pass through it.
import { xpToNext } from '../data/balance.js';
import { PASSIVES } from '../data/passives.js';
import { make, formatTime } from './dom.js';
import { EVOLVED_LEVEL } from '../data/weapons.js';
import { hudSlots, cardIconSrc, weaponName, weaponIconSrc } from './labels.js';

const TOAST_MS = 2500;
const AWAKEN_MS = 2500;
export const WALKED = 40; // world units from the start: by then the move control is learnt

const COACH_MOVE = {
  keyboard: 'WASD / Arrows to move',
  gamepad: 'Left stick to move',
  touch: 'Drag to move',
};
const COACH_GEMS = 'Pick up crystals to level up';

// The lines a player's first run shows over the game, in place of a How to play screen.
export const createCoach = (world) => ({ x: world.player.x, y: world.player.y, walked: false });

// The line to show now: the move control until the hero walks, then the crystals until the first one; else null.
export function coachLine(world, device, coach) {
  if (!coach || world.level > 1 || world.xp > 0) return null;
  coach.walked ||= Math.hypot(world.player.x - coach.x, world.player.y - coach.y) >= WALKED;
  return coach.walked ? COACH_GEMS : (COACH_MOVE[device] ?? COACH_MOVE.keyboard);
}

let els = null;
let hudRoot = null;
let last = {}; // last text/width written per key, so unchanged values skip the DOM
let toastTimer = 0;
let awakenTimer = 0;
let wasSpawned = false; // to catch the moment world.bossSpawned turns true
let pauseBtn = null; // shown only on touch screens (CSS); null when the HUD has no pause button

// Share of the boss bar that is filled: hp over maxHp, 0 to 1.
export function bossFill(hp, maxHp) {
  return maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
}

// onPause: called when the pause button is tapped; the button exists but only shows on coarse pointers.
export function mount(root, { onPause } = {}) {
  unmount();
  const hud = make('div', 'ag-hud');
  const xpTrack = make('div', 'ag-xp');
  const xpFill = make('div', 'ag-xp-fill');
  xpTrack.append(xpFill);
  const hpTrack = make('div', 'ag-hp-track');
  const hpLost = make('div', 'ag-hp-lost'); // the life just lost: CSS makes it follow the fill late
  const hpFill = make('div', 'ag-hp-fill');
  hpTrack.append(hpLost, hpFill);
  // Boss bar: name, track, and thin marks at the phase changes (66 % and 33 %).
  const boss = make('div', 'ag-boss');
  const bossTrack = make('div', 'ag-boss-track');
  const bossFillEl = make('div', 'ag-boss-fill');
  bossTrack.append(bossFillEl);
  bossTrack.setAttribute('role', 'progressbar');
  bossTrack.setAttribute('aria-label', 'The Matriarch');
  bossTrack.setAttribute('aria-valuemin', '0');
  bossTrack.setAttribute('aria-valuemax', '100');
  bossTrack.setAttribute('aria-valuenow', '100');
  for (const at of [66, 33]) {
    const mark = make('div', 'ag-boss-mark');
    mark.style.left = `${at}%`;
    mark.setAttribute('aria-hidden', 'true');
    bossTrack.append(mark);
  }
  boss.append(make('div', 'ag-boss-name', 'THE MATRIARCH'), bossTrack);
  boss.setAttribute('aria-hidden', 'true'); // hidden until she is on the field
  const awakenEl = make('div', 'ag-awaken');
  awakenEl.setAttribute('role', 'status');
  awakenEl.setAttribute('aria-hidden', 'true');
  els = {
    xpFill,
    lv: make('div', 'ag-lv'),
    timer: make('div', 'ag-timer'),
    kills: make('div', 'ag-kills'),
    ichor: make('div', 'ag-ichor'),
    hpText: make('div', 'ag-hp-text'),
    hpFill,
    hpLost,
    hpTrack,
    slots: make('div', 'ag-slots'),
    toast: make('div', 'ag-toast'),
    boss,
    bossTrack,
    bossFill: bossFillEl,
    awaken: awakenEl,
    coach: make('div', 'ag-coach'),
  };
  els.coach.setAttribute('role', 'status');
  const hp = make('div', 'ag-hp');
  hp.append(els.hpText, hpTrack);
  // The boss bar sits before the toast so the .ag-boss.on ~ .ag-toast rule can move the toast down.
  hud.append(xpTrack, els.lv, els.timer, els.kills, els.ichor, hp, els.slots, boss, els.toast, els.awaken, els.coach);
  if (onPause) {
    pauseBtn = make('button', 'ag-pause-btn', 'II');
    pauseBtn.type = 'button';
    pauseBtn.setAttribute('aria-label', 'Pause');
    pauseBtn.addEventListener('click', onPause);
    hud.append(pauseBtn);
  }
  root.append(hud);
  hudRoot = hud;
  last = {};
  wasSpawned = false;
}

export function unmount() {
  clearTimeout(toastTimer);
  clearTimeout(awakenTimer);
  toastTimer = 0;
  awakenTimer = 0;
  hudRoot?.remove();
  hudRoot = null;
  pauseBtn = null;
  els = null;
  last = {};
  wasSpawned = false;
}

// The pause button is live only during a run: on a menu it would take focus from the screen's own buttons.
export function setPauseEnabled(on) {
  if (pauseBtn) pauseBtn.disabled = !on;
}

// Shows the entrance line for 2.5 s; CSS does the fade (and the slide, unless reduced motion).
// Her birth cutscene already said she woke: the banner is not shown again.
export function seenBoss() {
  wasSpawned = true;
}

function awaken() {
  // The text is set only now, so a screen reader announces it once, when it shows.
  els.awaken.textContent = 'THE MATRIARCH AWAKENS';
  els.awaken.setAttribute('aria-hidden', 'false');
  els.awaken.classList.add('on');
  clearTimeout(awakenTimer);
  awakenTimer = setTimeout(() => {
    els.awaken.classList.remove('on');
    els.awaken.setAttribute('aria-hidden', 'true');
  }, AWAKEN_MS);
}

// Shows the lines for 2.5 s. A new call replaces the current toast.
export function toast(lines) {
  if (!els) return;
  els.toast.replaceChildren(...lines.map((line) => make('div', 'ag-toast-line', line)));
  els.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('on'), TOAST_MS);
}

// The first run's line (coachLine); null hides it.
export function coach(line) {
  if (!els) return;
  set('coach', line ?? '', (text) => {
    if (text) els.coach.textContent = text; // the old words stay while it fades out
    els.coach.classList.toggle('on', text !== '');
  });
}

// One slot: the item icon at 32 px with its level in the corner; an empty slot is a dim frame.
// A weapon at the evolution level gets the gold frame and the evolved name and icon.
function slotEl(slot) {
  if (!slot) return make('div', 'ag-slot empty');
  const weapon = slot.kind === 'weapon';
  const evolved = weapon && slot.level >= EVOLVED_LEVEL;
  const el = make('div', evolved ? 'ag-slot ag-slot--evolved' : 'ag-slot');
  const img = make('img');
  const name = weapon ? weaponName(slot.id, slot.level) : PASSIVES[slot.id].name;
  img.src = weapon ? weaponIconSrc(slot.id, slot.level) : cardIconSrc(slot);
  img.alt = name;
  img.width = 32;
  img.height = 32;
  img.draggable = false;
  el.append(img, make('span', 'ag-slot-lv', String(slot.level)));
  return el;
}

// Plays a short CSS animation again from its start: two classes with the same look take turns, so nothing has to reflow.
function pulse(el, name) {
  last[name] = !last[name];
  el.classList.toggle(`${name}-a`, last[name]);
  el.classList.toggle(`${name}-b`, !last[name]);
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
  const hurt = hpRatio < (last.hpRatio ?? 0) - 0.05; // a blow worth noticing, not a nibble
  last.hpRatio = hpRatio;
  set('hpFill', `${hpRatio * 100}%`, (v) => {
    els.hpFill.style.width = v;
    if (hurt) pulse(els.hpTrack, 'ag-hp-hit');
  });
  // In whole steps: a slow heal must not restart its CSS transition on every frame.
  set('hpLost', `${Math.ceil(hpRatio * 50) * 2}%`, (v) => { els.hpLost.style.width = v; });
  const boss = world.boss;
  set('bossOn', boss ? 'on' : 'off', (v) => {
    els.boss.classList.toggle('on', v === 'on');
    els.boss.setAttribute('aria-hidden', String(v !== 'on'));
  });
  if (boss) {
    set('bossFill', `${bossFill(boss.hp, boss.maxHp) * 100}%`, (v) => {
      els.bossFill.style.width = v;
      els.bossTrack.setAttribute('aria-valuenow', String(Math.round(bossFill(boss.hp, boss.maxHp) * 100)));
    });
  }
  if (world.bossSpawned && !wasSpawned) awaken();
  wasSpawned = !!world.bossSpawned;
}
