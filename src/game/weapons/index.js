// Runs each owned weapon on its own timer.
import { WEAPONS, WEAPON_ORDER } from '../../data/weapons.js';
import { fireClawSwipe } from './clawSwipe.js';
import { fireGazeBeam } from './gazeBeam.js';

const FIRE = { clawSwipe: fireClawSwipe, gazeBeam: fireGazeBeam };

// A timer starts at 0, so the first shot lands one cooldown in.
export function updateWeapons(world, dt) {
  const mods = { damageMul: world.heroStats.damageMul, areaMul: world.heroStats.areaMul };
  for (const id of WEAPON_ORDER) {
    const level = world.inventory.weapons[id] ?? 0;
    if (level < 1) continue;
    const lv = WEAPONS[id].levels[Math.min(level, 5) - 1];
    let t = (world.weaponTimers[id] ?? 0) + dt;
    if (t >= lv.cooldown) {
      // A weapon with nothing to hit parks its timer at the cooldown until it can fire.
      if (FIRE[id](world, lv, mods)) t = Math.max(0, t - lv.cooldown);
      else t = lv.cooldown;
    }
    world.weaponTimers[id] = t;
  }
}
