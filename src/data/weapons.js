// Weapon stats per level. Each level holds the full, already-computed values.
export const WEAPONS = {
  clawSwipe: {
    id: 'clawSwipe',
    name: 'Claw Swipe',
    blurb: 'Slashes in an arc where you face.',
    levels: [
      { cooldown: 1.0, damage: 12, range: 70, arcDeg: 120, knockback: 160, backSwing: false },
      { cooldown: 1.0, damage: 16, range: 70, arcDeg: 120, knockback: 160, backSwing: false },
      { cooldown: 1.0, damage: 16, range: 70, arcDeg: 120, knockback: 160, backSwing: true },
      { cooldown: 0.85, damage: 16, range: 70, arcDeg: 120, knockback: 160, backSwing: true },
      { cooldown: 0.85, damage: 22, range: 91, arcDeg: 120, knockback: 160, backSwing: true },
    ],
  },
  gazeBeam: {
    id: 'gazeBeam',
    name: 'Gaze Beam',
    blurb: 'Your eye fires a piercing beam at the nearest foe.',
    levels: [
      { cooldown: 1.4, damage: 15, length: 300, width: 10, beams: 1 },
      { cooldown: 1.4, damage: 15, length: 300, width: 10, beams: 2 },
      { cooldown: 1.4, damage: 21, length: 300, width: 10, beams: 2 },
      { cooldown: 1.4, damage: 21, length: 300, width: 15, beams: 2 },
      { cooldown: 1.12, damage: 21, length: 300, width: 15, beams: 3 },
    ],
  },
};

// Phase 2 adds the other four weapons here.
export const WEAPON_ORDER = ['clawSwipe', 'gazeBeam'];
