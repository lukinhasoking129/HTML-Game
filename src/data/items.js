// Pickups that drop from enemies or come from chests. Chance is per kill.
export const ITEMS = {
  heal: { sprite: 'item-heal', chance: 0.01, heal: 30, radius: 8 },
  magnet: { sprite: 'item-magnet', chance: 0.003, radius: 8 },
  ichor: { sprite: 'item-ichor', chance: 0.02, value: 1, radius: 8 },
  chest: { sprite: 'item-chest', ichor: 25, radius: 8 },
  // Endless only: kills every foe on screen and takes bossShare of the Matriarch's max hp, never her last point.
  // gap: seconds from one bomb falling to the next, so a big blast cannot chain into more bombs.
  bomb: { sprite: 'item-bomb', chance: 0.004, gap: 60, bossShare: 0.15, radius: 12 },
  bigChest: { sprite: 'item-chest', radius: 16 }, // endless: the Matriarch's drop, never rolled (rollDrops skips it)
};
