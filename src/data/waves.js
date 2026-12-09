import { ENEMIES } from './enemies.js';

export const MAX_ALIVE = 450;
// Spawns happen this far outside the visible rectangle.
export const SPAWN_MARGIN = 64;

// Types the spawner may place in a run; the Spitter joins once its art exists (Task 8).
export const SPAWNABLE = ['crawler', 'flyer', 'brute'];

// Enemies per second at a given minute.
export const spawnRate = (minute) => 1.5 + 0.6 * minute;

// Composition bands (table 5.8). A band applies while minute < until; the last one is open-ended.
export const COMPOSITION = [
  { until: 1, mix: { crawler: 100 } },
  { until: 2, mix: { crawler: 75, flyer: 25 } },
  { until: 3, mix: { crawler: 55, flyer: 25, spitter: 20 } },
  { until: Infinity, mix: { crawler: 45, flyer: 25, spitter: 15, brute: 15 } },
];

// Picks an enemy type for `minute`, only among `available`; weights are renormalized by rng.weighted.
export function pickEnemyType(minute, rng, available = Object.keys(ENEMIES)) {
  const band = COMPOSITION.find((b) => minute < b.until);
  const entries = Object.entries(band.mix).filter(([type]) => available.includes(type));
  return rng.weighted(entries);
}
