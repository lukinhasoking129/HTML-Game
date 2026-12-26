// Runs each owned weapon: timed ones (FIRE) on their own timer, continuous ones (TICK) every step.
import { WEAPONS, WEAPON_ORDER, EVOLVED_LEVEL } from '../../data/weapons.js';
import { fireClawSwipe } from './clawSwipe.js';
import { fireGazeBeam } from './gazeBeam.js';
import { fireTentacleLash } from './tentacleLash.js';
import { tickBoneOrbit } from './boneOrbit.js';
import { fireBloodNova, updateNovas } from './bloodNova.js';
import { fireVeinPools, updatePools } from './veinPools.js';
import { fireBoneHarpoon, updateHarpoons } from './boneHarpoon.js';
import { fireBroodEyes, updateBrood } from './broodEyes.js';

const FIRE = {
  clawSwipe: fireClawSwipe,
  gazeBeam: fireGazeBeam,
  tentacleLash: fireTentacleLash,
  bloodNova: fireBloodNova,
  veinPools: fireVeinPools,
  boneHarpoon: fireBoneHarpoon,
  broodEyes: fireBroodEyes,
};
const TICK = { boneOrbit: tickBoneOrbit };

// A timer starts at 0, so the first shot lands one cooldown in.
export function updateWeapons(world, dt) {
  const mods = { damageMul: world.heroStats.damageMul, areaMul: world.heroStats.areaMul };
  const beat = dt * (world.heroStats.haste ?? 1); // Racing Pulse
  for (const id of WEAPON_ORDER) {
    const level = world.inventory.weapons[id] ?? 0;
    if (level < 1) continue;
    const lv = WEAPONS[id].levels[Math.min(level, EVOLVED_LEVEL) - 1];
    if (TICK[id]) {
      TICK[id](world, lv, mods, beat);
      continue;
    }
    let t = (world.weaponTimers[id] ?? 0) + beat;
    if (t >= lv.cooldown) {
      // A weapon with nothing to hit parks its timer at the cooldown until it can fire.
      if (FIRE[id](world, lv, mods)) t = Math.max(0, t - lv.cooldown);
      else t = lv.cooldown;
    }
    world.weaponTimers[id] = t;
  }
  // What is already out there ages every step, outside the timers above.
  updateNovas(world, dt);
  updatePools(world, dt);
  updateHarpoons(world, dt);
  updateBrood(world, dt);
}
