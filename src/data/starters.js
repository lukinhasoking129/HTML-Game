// The weapon a run starts with. Two are open from the start, one for close up and one for far; evolving any other once opens it.
import { WEAPON_ORDER } from './weapons.js';

export const FIRST_WEAPONS = Object.freeze(['clawSwipe', 'gazeBeam']);

const isOpen = (save, id) => FIRST_WEAPONS.includes(id) || save.counters.evolvedWeapons.includes(id);

export const openStarters = (save) => WEAPON_ORDER.filter((id) => isOpen(save, id));

// The last one picked, or the claw while that one is not open in this save.
export const starterOf = (save) => (WEAPON_ORDER.includes(save.startWeapon) && isOpen(save, save.startWeapon) ? save.startWeapon : FIRST_WEAPONS[0]);

// Weapons evolved in this run that the save did not have open: they are written down at once, so closing the game loses none.
export function openEvolved(save, ids) {
  const fresh = ids.filter((id) => !isOpen(save, id));
  for (const id of ids) if (!save.counters.evolvedWeapons.includes(id)) save.counters.evolvedWeapons.push(id);
  return fresh;
}
