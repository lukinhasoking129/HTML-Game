export const MAX_ALIVE = 450;
// Spawns happen this far outside the visible rectangle.
export const SPAWN_MARGIN = 64;

// Types the spawner may place in a run.
export const SPAWNABLE = ['crawler', 'flyer', 'brute', 'spitter'];

// Scripted bursts, each leaving once when `at` seconds pass. 'ring' surrounds the hero; 'side' comes from one edge.
// A wave comes in small bursts a few seconds apart, so fewer foes are on screen at once. The entries are in order of time.
// hard: the count on Hard, where it differs (0 leaves the group out).
const ring = (at, type, count, extra = {}) => ({ at, groups: [{ shape: 'ring', type, count, ...extra }] });
const side = (at, type, count, extra = {}) => ({ at, groups: [{ shape: 'side', type, count, ...extra }] });

export const SPECIAL_WAVES = [
  side(40, 'crawler', 1, { elite: true, hard: 0 }), // an early chest
  ...[120, 125, 130].map((at) => ring(at, 'crawler', 6, { hard: 10 })),
  ...[240, 244, 248, 252].map((at) => side(at, 'flyer', 6, { hard: 10 })),
  ...[360, 366, 372].map((at) => side(at, 'brute', 2)),
  ring(450, 'crawler', 5),
  ring(454, 'crawler', 5),
  side(458, 'flyer', 7),
  ring(462, 'crawler', 5),
  side(465, 'flyer', 7),
  side(468, 'brute', 3),
  side(472, 'flyer', 6),
];

// Value at x on the line through points [x, y], in order of x.
export function along(points, x) {
  const i = Math.max(1, points.findIndex(([px]) => x <= px));
  const [x0, y0] = points[i - 1];
  const [x1, y1] = points[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

// Enemies per second at a given minute. The horde is thin while the hero has few weapons and reaches its full rate at
// 8:00. Hard has the full rate from the start.
const fullRate = (minute) => 1.5 + 0.6 * minute;
const EASY_RATE = [[0, 1.3], [2, 1.7], [4, 2.4], [6, 4.2], [8, fullRate(8)]];
export const spawnRate = (minute, hard = false) => (hard || minute >= 8 ? fullRate(minute) : along(EASY_RATE, minute));

// How much a crystal is worth: what the thinner horde does not drop goes into the crystals it does, and a little more,
// because fewer of them lie within reach. The hero levels at the pace of the full horde.
export const xpWorth = (minute) => 1 + 1.4 * (fullRate(minute) / spawnRate(minute) - 1);

// Hard (normal mode only): many more enemies, and elites come twice as often. Their hits are harder too (hitScale); speed is unchanged.
// Each crystal is worth `xp` of its value, or the bigger horde would level the hero faster and make Hard easier.
// heal: the same for the hearts, which drop per kill.
export const HARD = { spawn: 2.2, eliteEvery: 45, xp: 0.556, heal: 0.5 };

// Boss Rush: the run opens at 7:30, where the usual horde would flood the screen at once. It gets this share of it, and
// each crystal is worth that much more, so the build still grows as it did.
export const RUSH = { spawn: 0.5 };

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
