export const MAX_ALIVE = 450;
// Spawns happen this far outside the visible rectangle.
export const SPAWN_MARGIN = 64;

// Types the spawner may place in a run.
export const SPAWNABLE = ['crawler', 'flyer', 'brute', 'spitter'];

// Scripted bursts, each leaving once when `at` seconds pass. 'ring' surrounds the hero; 'side' comes from one edge.
export const SPECIAL_WAVES = [
  { at: 120, groups: [{ shape: 'ring', type: 'crawler', count: 30 }] },
  { at: 240, groups: [{ shape: 'side', type: 'flyer', count: 40 }] },
  { at: 360, groups: [{ shape: 'side', type: 'brute', count: 6 }] },
  { at: 450, groups: [{ shape: 'ring', type: 'crawler', count: 15 }, { shape: 'side', type: 'flyer', count: 20 }, { shape: 'side', type: 'brute', count: 3 }] },
];

// Enemies per second at a given minute.
export const spawnRate = (minute) => 1.5 + 0.6 * minute;

// Hard (normal mode only): many more enemies, and elites come twice as often. Enemy hp, damage and speed are unchanged.
// Each crystal is worth `xp` of its value, or the bigger horde would level the hero faster and make Hard easier.
export const HARD = { spawn: 2.2, eliteEvery: 45, xp: 0.556 };

// Composition bands (table 5.8). A band applies while minute < until; the last one is open-ended.
export const COMPOSITION = [
  { until: 1, mix: { crawler: 100 } },
  { until: 2, mix: { crawler: 75, flyer: 25 } },
  { until: 3, mix: { crawler: 55, flyer: 25, spitter: 20 } },
  { until: Infinity, mix: { crawler: 45, flyer: 25, spitter: 15, brute: 15 } },
];

// Picks an enemy type for `minute`, only among `available`; weights are renormalized by rng.weighted.
export function pickEnemyType(minute, rng, available = SPAWNABLE) {
  const band = COMPOSITION.find((b) => minute < b.until);
  const entries = Object.entries(band.mix).filter(([type]) => available.includes(type));
  return rng.weighted(entries);
}
