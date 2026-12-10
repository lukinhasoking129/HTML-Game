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
  boneOrbit: {
    id: 'boneOrbit',
    name: 'Bone Orbit',
    blurb: 'Bone shards circle you, cutting what they touch.',
    levels: [
      { shards: 2, radius: 80, degPerSec: 180, damage: 8, hitCooldown: 0.5, shardRadius: 10, knockback: 40, active: 3, off: 3 },
      { shards: 3, radius: 80, degPerSec: 180, damage: 8, hitCooldown: 0.5, shardRadius: 10, knockback: 40, active: 3, off: 3 },
      { shards: 3, radius: 80, degPerSec: 180, damage: 8, hitCooldown: 0.5, shardRadius: 10, knockback: 40, active: 4, off: 3 },
      { shards: 4, radius: 80, degPerSec: 180, damage: 12, hitCooldown: 0.5, shardRadius: 10, knockback: 40, active: 4, off: 3 },
      { shards: 4, radius: 80, degPerSec: 180, damage: 12, hitCooldown: 0.5, shardRadius: 10, knockback: 40, active: 4, off: 0 },
    ],
  },
  tentacleLash: {
    id: 'tentacleLash',
    name: 'Tentacle Lash',
    blurb: 'Tentacles whip at the nearest foe and behind you.',
    levels: [
      { cooldown: 1.3, damage: 14, length: 160, width: 30, knockback: 60, vertical: false },
      { cooldown: 1.3, damage: 18, length: 160, width: 30, knockback: 60, vertical: false },
      { cooldown: 1.3, damage: 18, length: 224, width: 30, knockback: 60, vertical: false },
      { cooldown: 1.3, damage: 18, length: 224, width: 30, knockback: 60, vertical: true },
      { cooldown: 0.975, damage: 24, length: 224, width: 30, knockback: 60, vertical: true },
    ],
  },
  bloodNova: {
    id: 'bloodNova',
    name: 'Blood Nova',
    blurb: 'A ring of blood bursts out from you, pushing foes away.',
    levels: [
      { cooldown: 3, damage: 20, radius: 140, knockback: 320, rings: 1, growTime: 0.35 },
      { cooldown: 3, damage: 20, radius: 168, knockback: 320, rings: 1, growTime: 0.35 },
      { cooldown: 3, damage: 30, radius: 168, knockback: 320, rings: 1, growTime: 0.35 },
      { cooldown: 2.4, damage: 30, radius: 168, knockback: 320, rings: 1, growTime: 0.35 },
      { cooldown: 2.4, damage: 30, radius: 168, knockback: 320, rings: 2, growTime: 0.35 },
    ],
  },
  veinPools: {
    id: 'veinPools',
    name: 'Vein Pools',
    blurb: 'Pools of corrupt blood open under foes and keep hurting them.',
    levels: [
      { cooldown: 2.5, damage: 6, radius: 45, duration: 3, tick: 0.5, pools: 1 },
      { cooldown: 2.5, damage: 6, radius: 45, duration: 3, tick: 0.5, pools: 2 },
      { cooldown: 2.5, damage: 6, radius: 58.5, duration: 3, tick: 0.5, pools: 2 },
      { cooldown: 2.5, damage: 6, radius: 58.5, duration: 4, tick: 0.5, pools: 2 },
      { cooldown: 2.5, damage: 10, radius: 58.5, duration: 4, tick: 0.5, pools: 3 },
    ],
  },
};

// Each new weapon joins WEAPON_ORDER in the task that creates its module, so cards never offer one without code.
export const WEAPON_ORDER = ['clawSwipe', 'gazeBeam', 'boneOrbit', 'tentacleLash', 'bloodNova', 'veinPools'];
