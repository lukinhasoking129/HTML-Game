// Player and progression numbers, in one place.
// (x, y) of the hero is the centre of its body; the eye sits at (x + eyeOffsetX * facing, y + eyeOffsetY).
export const HERO = {
  maxHp: 150,
  speed: 150,
  pickupRadius: 60,
  armor: 0,
  regen: 0,
  weaponSlots: 4,
  passiveSlots: 4,
  radius: 20,
  height: 64,
  eyeOffsetX: -7, // for the hero facing right; multiply by facing
  eyeOffsetY: -8,
};

export const CONTACT_COOLDOWN = 0.5;

// XP needed to go from `level` to `level + 1`.
export const xpToNext = (level) => Math.round(3 + 7 * (level - 1) + 0.35 * (level - 1) ** 2);
