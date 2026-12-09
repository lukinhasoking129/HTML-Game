// In-run HUD: XP bar, level, timer, kills and hero HP. Pointer events pass through it.
import { xpToNext } from '../data/balance.js';
import { make, formatTime } from './dom.js';

let els = null;
let hudRoot = null;
let last = {}; // last text/width written per key, so unchanged values skip the DOM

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
    hpText: make('div', 'ag-hp-text'),
    hpFill,
  };
  const hp = make('div', 'ag-hp');
  hp.append(els.hpText, hpTrack);
  hud.append(xpTrack, els.lv, els.timer, els.kills, hp);
  root.append(hud);
  hudRoot = hud;
  last = {};
}

export function unmount() {
  hudRoot?.remove();
  hudRoot = null;
  els = null;
  last = {};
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
  set('hpText', `HP ${Math.ceil(world.player.hp)} / ${world.heroStats.maxHp}`, (v) => { els.hpText.textContent = v; });
  set('hpFill', `${hpRatio * 100}%`, (v) => { els.hpFill.style.width = v; });
}
