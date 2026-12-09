// Player and progression numbers, in one place.
// (x, y) of the hero is the centre of its body; the eye sits at y + eyeOffsetY.
export const HERO = {
  maxHp: 100,
  speed: 150,
  pickupRadius: 60,
  armor: 0,
  regen: 0,
  weaponSlots: 4,
  passiveSlots: 4,
  radius: 20,
  height: 64,
  eyeOffsetY: -8,
};

export const CONTACT_COOLDOWN = 0.5;

// XP needed to go from `level` to `level + 1`.
export const xpToNext = (level) => 5 + 8 * (level - 1);
