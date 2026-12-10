import { BOSS } from './boss.js';

// Enemy stats. Sizes are in world units.
export const ENEMIES = {
  crawler: { sprite: 'enemy-crawler', height: 35, radius: 14, hp: 10, speed: 70, damage: 2, xp: 1, knockbackResist: 0, move: 'straight' },
  flyer: { sprite: 'enemy-flyer', height: 38, radius: 14, hp: 8, speed: 130, damage: 3, xp: 1, knockbackResist: 0, move: 'wave' },
  brute: { sprite: 'enemy-brute', height: 115, radius: 40, hp: 120, speed: 45, damage: 15, xp: 10, knockbackResist: 0.8, move: 'straight' },
  spitter: { sprite: 'enemy-spitter', height: 45, radius: 16, hp: 25, speed: 60, damage: 6, xp: 3, knockbackResist: 0, move: 'keepAway', shot: { every: 2.5, windup: 0.3, speed: 180, radius: 6, life: 4 } },
  // The Matriarch: not in SPAWNABLE; the brute sprite stands in until the new art is approved. Scaled in game/boss.js.
  matriarch: { sprite: 'enemy-brute', height: 115, radius: BOSS.radius, hp: BOSS.hp, speed: BOSS.speed, damage: BOSS.damage, xp: 0, knockbackResist: 1, move: 'boss' },
};

// HP multiplier that grows with the minute of the run.
export const hpScale = (minute) => 1 + 0.12 * minute;

// Elites appear every `every` seconds: bigger, tougher, hit harder, drop more XP and a chest.
export const ELITE = { every: 90, scale: 1.3, hp: 8, damage: 1.5, xp: 5 };
