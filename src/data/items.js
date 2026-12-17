// Pickups that drop from enemies or come from chests. Chance is per kill.
export const ITEMS = {
  heal: { sprite: 'item-heal', chance: 0.01, heal: 30, radius: 8 },
  magnet: { sprite: 'item-magnet', chance: 0.003, radius: 8 },
  ichor: { sprite: 'item-ichor', chance: 0.02, value: 1, radius: 8 },
  chest: { sprite: 'item-chest', ichor: 25, radius: 8 },
  bigChest: { sprite: 'item-chest', radius: 16 }, // endless: the Matriarch's drop, never rolled (rollDrops skips it)
};
