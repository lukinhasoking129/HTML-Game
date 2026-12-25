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
export const KNOCK_DECAY = 8; // a push fades with exp(-8 * dt), so a push of v units per second moves a foe v / 8 units

// Second Chance: seconds without damage after the revive; seconds until his arms fling open and push the foes away; how
// far from him the push leaves them; and the share of a foe's knockbackResist that counts against it.
export const SECOND_CHANCE = { invuln: 3, pushAt: 0.43, pushRadius: 170, resist: 0.25 };

// The revive from an ad is the same, and then the push repeats every `every` seconds until the ground round him has been
// clear for `clear` seconds since the revive.
export const AD_REVIVE = { clear: 2, every: 0.4 };

// XP needed to go from `level` to `level + 1`.
export const xpToNext = (level) => Math.round(3 + 7 * (level - 1) + 0.35 * (level - 1) ** 2);
