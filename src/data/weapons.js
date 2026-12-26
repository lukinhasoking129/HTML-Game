// Highest level before the evolution, and the evolution level itself. Every weapon's levels array has EVOLVED_LEVEL entries.
export const MAX_LEVEL = 5;
export const EVOLVED_LEVEL = 6;

// Weapon stats per level. Each level holds the full, already-computed values.
// Level 6 (the sixth entry) is the evolution: the same slot with its own stats and a new effect.
export const WEAPONS = {
  clawSwipe: {
    id: 'clawSwipe',
    name: 'Claw Swipe',
    blurb: 'Slashes in an arc where you face.',
    levels: [
      { cooldown: 1.0, damage: 15, range: 70, arcDeg: 120, knockback: 160, backSwing: false },
      { cooldown: 1.0, damage: 18, range: 70, arcDeg: 120, knockback: 160, backSwing: false },
      { cooldown: 1.0, damage: 18, range: 70, arcDeg: 120, knockback: 160, backSwing: true },
      { cooldown: 0.85, damage: 18, range: 70, arcDeg: 120, knockback: 160, backSwing: true },
      { cooldown: 0.85, damage: 22, range: 91, arcDeg: 120, knockback: 160, backSwing: true },
      { cooldown: 0.75, damage: 30, range: 100, arcDeg: 360, knockback: 160, backSwing: false },
    ],
    evolution: {
      id: 'rendingTalons',
      name: 'Rending Talons',
      blurb: 'Your claws sweep a full circle around you.',
      passive: 'sharpBone',
    },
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
      { cooldown: 1.0, damage: 26, length: 420, width: 18, beams: 5 },
    ],
    evolution: {
      id: 'thousandGaze',
      name: 'Thousand Gaze',
      blurb: 'Five piercing beams strike the nearest foes.',
      passive: 'manyEyes',
    },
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
      {
        shards: 6, radius: 80, degPerSec: 180, damage: 16, hitCooldown: 0.5, shardRadius: 10, knockback: 40,
        active: 4, off: 0, blockShots: true,
      },
    ],
    evolution: {
      id: 'ossuaryWard',
      name: 'Ossuary Ward',
      blurb: 'Six bone shards orbit you, and a shard that touches an enemy shot clears it.',
      passive: 'thickHide',
    },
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
      { cooldown: 0.8, damage: 28, length: 224, width: 30, knockback: 60, vertical: true, diagonals: true },
    ],
    evolution: {
      id: 'writhingMass',
      name: 'Writhing Mass',
      blurb: 'Eight lashes: the four straight ones and four diagonal ones.',
      passive: 'quickTendrils',
    },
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
      { cooldown: 2.2, damage: 40, radius: 168, knockback: 320, rings: 2, growTime: 0.35, healPerHit: 1, healCap: 10 },
    ],
    evolution: {
      id: 'crimsonTide',
      name: 'Crimson Tide',
      blurb: 'Two blood rings. Each foe a ring hits heals you a little.',
      passive: 'hunger',
    },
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
      { cooldown: 2.5, damage: 14, radius: 70, duration: 4, tick: 0.5, pools: 4, pull: 60 },
    ],
    evolution: {
      id: 'abyssalMaw',
      name: 'Abyssal Maw',
      blurb: 'Four pools open under foes and pull them toward their centre.',
      passive: 'abyssalPull',
    },
  },
  boneHarpoon: {
    id: 'boneHarpoon',
    name: 'Bone Harpoon',
    blurb: 'A harpoon runs foes through, then comes back through them.',
    levels: [
      { cooldown: 1.7, damage: 13, range: 230, radius: 15, speed: 560, knockback: 60, harpoons: 1 },
      { cooldown: 1.7, damage: 18, range: 230, radius: 15, speed: 560, knockback: 60, harpoons: 1 },
      { cooldown: 1.7, damage: 18, range: 300, radius: 15, speed: 620, knockback: 60, harpoons: 1 },
      { cooldown: 1.7, damage: 18, range: 300, radius: 15, speed: 620, knockback: 60, harpoons: 2 },
      { cooldown: 1.4, damage: 23, range: 300, radius: 15, speed: 620, knockback: 60, harpoons: 2 },
      { cooldown: 1.3, damage: 30, range: 360, radius: 22, speed: 700, knockback: 80, harpoons: 3, great: true },
    ],
    evolution: {
      id: 'leviathanHooks',
      name: 'Leviathan Hooks',
      blurb: 'Three great harpoons run through everything, both ways.',
      passive: 'weakSpots',
    },
  },
  broodEyes: {
    id: 'broodEyes',
    name: 'Brood Eyes',
    blurb: 'Small eyes swim out, hunt foes and burst on them.',
    levels: [
      { cooldown: 1.6, damage: 14, range: 380, burst: 30, speed: 300, eyes: 2 },
      { cooldown: 1.6, damage: 14, range: 380, burst: 30, speed: 300, eyes: 3 },
      { cooldown: 1.6, damage: 19, range: 380, burst: 30, speed: 300, eyes: 3 },
      { cooldown: 1.6, damage: 19, range: 380, burst: 38, speed: 300, eyes: 4 },
      { cooldown: 1.3, damage: 21, range: 380, burst: 38, speed: 300, eyes: 5 },
      { cooldown: 1.35, damage: 20, range: 460, burst: 42, speed: 360, eyes: 6, bites: 2 },
    ],
    evolution: {
      id: 'ravenousBrood',
      name: 'Ravenous Brood',
      blurb: 'Six eyes hunt at once, and each one bursts on two foes.',
      passive: 'racingPulse',
    },
  },
};

// Each new weapon joins WEAPON_ORDER in the task that creates its module, so cards never offer one without code.
export const WEAPON_ORDER = ['clawSwipe', 'gazeBeam', 'boneOrbit', 'tentacleLash', 'bloodNova', 'veinPools', 'boneHarpoon', 'broodEyes'];
