import { BOSS } from './boss.js';
import { along } from './waves.js';

// Enemy stats. Sizes are in world units.
export const ENEMIES = {
  crawler: { sprite: 'enemy-crawler', height: 35, radius: 14, hp: 10, speed: 70, damage: 2, xp: 1, knockbackResist: 0, move: 'straight' },
  flyer: { sprite: 'enemy-flyer', height: 38, radius: 14, hp: 8, speed: 130, damage: 3, xp: 1, knockbackResist: 0, move: 'wave' },
  brute: { sprite: 'enemy-brute', height: 115, radius: 40, hp: 120, speed: 45, damage: 15, xp: 10, knockbackResist: 0.8, move: 'straight' },
  spitter: { sprite: 'enemy-spitter', height: 45, radius: 16, hp: 25, speed: 60, damage: 6, xp: 3, knockbackResist: 0, move: 'keepAway', shot: { every: 2.5, windup: 0.3, speed: 180, radius: 6, life: 4 } },
  // The Matriarch: not in SPAWNABLE; spawned only by game/boss.js.
  matriarch: { sprite: 'enemy-matriarch', height: BOSS.height, radius: BOSS.radius, hp: BOSS.hp, speed: BOSS.speed, damage: BOSS.damage, xp: 0, knockbackResist: 1, move: 'boss' },
};

// HP multiplier that grows with the minute of the run: slowly while the hero's weapons are at their first levels, and in
// full from 8:00 on. Hard has the full one from the start.
const fullScale = (minute) => 1 + 0.12 * minute;
const EASY_SCALE = [[0, 1], [2, 1.05], [4, 1.25], [6, 1.65], [8, fullScale(8)]];
export const hpScale = (minute, hard = false) => (hard || minute >= 8 ? fullScale(minute) : along(EASY_SCALE, minute));

// Damage multiplier of a foe by the minute it is born in: the hero's health, armor and healing grow, so the same hit
// weighs less and less. It stops at 8:00; Endless goes on from there with its own rate (BOSS.endless.horde).
const HIT_SCALE = [[0, 1], [2, 1.1], [4, 1.4], [6, 1.7], [8, 2]];
const HARD_HIT_SCALE = [[0, 1.2], [2, 1.4], [4, 1.8], [6, 2.2], [8, 2.5]];
export const hitScale = (minute, hard = false) => along(hard ? HARD_HIT_SCALE : HIT_SCALE, Math.min(minute, 8));

// Elites appear every `every` seconds: bigger, tougher, hit harder, drop more XP and a chest.
// The small foes grow more than the Brute, so the elite's own drawing is seen in a crowd.
export const ELITE = { every: 90, scale: { crawler: 1.65, flyer: 1.6, spitter: 1.55, brute: 1.3 }, hp: 8, damage: 1.5, xp: 5 };
