// Debug panel, shown only with ?debug=1: FPS, live counts and five cheat buttons. Mounted once; it stays up in every mode.
import { xpToNext } from '../data/balance.js';
import { WEAPON_ORDER } from '../data/weapons.js';
import { SPAWNABLE, SPECIAL_WAVES } from '../data/waves.js';
import { BOSS } from '../data/boss.js';
import { addXp } from '../game/levelup.js';
import { spawnEnemy } from '../game/enemies.js';
import { eliteInterval } from '../game/spawner.js';
import { make, button } from './dom.js';

let panel = null;
let els = null;
let last = {}; // last text per key, so unchanged values skip the DOM

// Runs the action on the current world, then drops focus so WASD keeps working.
const act = (fn) => (e) => {
  fn(window.__game);
  e.currentTarget.blur();
};

export function mount(root) {
  unmount();
  els = {
    fps: make('div', 'ag-debug-line'),
    ms: make('div', 'ag-debug-line'),
    enemies: make('div', 'ag-debug-line'),
    gems: make('div', 'ag-debug-line'),
    seed: make('div', 'ag-debug-line'),
    invincible: button('ag-debug-btn', '', act((w) => { w.invincible = !w.invincible; })),
  };
  panel = make('div', 'ag-debug');
  panel.append(
    els.fps,
    els.ms,
    els.enemies,
    els.gems,
    els.seed,
    els.invincible,
    button('ag-debug-btn', '+1 min', act((w) => { w.time += 60; })),
    button('ag-debug-btn', 'Boss', act(jumpToBoss)),
    button('ag-debug-btn', 'Level up', act((w) => { addXp(w, xpToNext(w.level) - w.xp); })),
    button('ag-debug-btn', 'Elite', act((w) => { spawnEnemy(w, w.rng.pick(SPAWNABLE), w.player.x + 200, w.player.y, { elite: true }); })),
    // Debug only: may go past the 4 weapon slots.
    button('ag-debug-btn', 'All weapons', act((w) => { for (const id of WEAPON_ORDER) w.inventory.weapons[id] = Math.max(5, w.inventory.weapons[id] ?? 0); })),
  );
  root.append(panel);
  last = {};
}

// The Boss button: the clock jumps to 7:59 the way the Boss Rush start does, so the waves and the elite that fell before are skipped.
export function jumpToBoss(w) {
  const t = BOSS.at - 1;
  w.time = t;
  const first = SPECIAL_WAVES.findIndex((wave) => wave.at >= t);
  w.waveIndex = first < 0 ? SPECIAL_WAVES.length : first;
  const every = eliteInterval(w);
  w.nextEliteAt = (Math.floor(t / every) + 1) * every;
}

export function unmount() {
  panel?.remove();
  panel = null;
  els = null;
  last = {};
}

function set(key, value, apply) {
  if (last[key] === value) return;
  last[key] = value;
  apply(value);
}

// stats: { fps, ms, enemies, gems, seed, invincible }. Writes the DOM only for values that changed.
export function update(stats) {
  if (!els) return;
  set('fps', `FPS ${stats.fps}`, (v) => { els.fps.textContent = v; });
  set('ms', `ms ${stats.ms.toFixed(1)}`, (v) => { els.ms.textContent = v; });
  set('enemies', `enemies ${stats.enemies}`, (v) => { els.enemies.textContent = v; });
  set('gems', `gems ${stats.gems}`, (v) => { els.gems.textContent = v; });
  set('seed', `seed ${stats.seed}`, (v) => { els.seed.textContent = v; });
  set('invincible', `Invincible: ${stats.invincible ? 'ON' : 'OFF'}`, (v) => { els.invincible.textContent = v; });
}
