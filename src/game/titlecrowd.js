import { spawnEnemy } from './enemies.js';

// Background enemies for the title screen: they orbit the hero and never touch him.
// They do not go through updateEnemies, which would walk them into the hero.
const TYPES = ['crawler', 'flyer', 'spitter']; // cycled, so every type shows up
const MIN_DIST = 250; // orbit radius is picked in this range and never changes
const MAX_DIST = 450;
const MIN_W = 0.15; // rad/s, slow enough to read as a backdrop
const MAX_W = 0.3;

export function spawnTitleCrowd(world, count = 6) {
  const p = world.player;
  for (let i = 0; i < count; i++) {
    const a = world.rng.range(0, 2 * Math.PI);
    const r = world.rng.range(MIN_DIST, MAX_DIST);
    const e = spawnEnemy(world, TYPES[i % TYPES.length], p.x + r * Math.cos(a), p.y + r * Math.sin(a));
    if (e === null) break; // pool full
    e.orbitR = r;
    e.orbitW = world.rng.range(MIN_W, MAX_W) * (world.rng.chance(0.5) ? 1 : -1);
  }
}

// Moves every enemy in world.enemies on its orbit around the hero (the title has no other enemies).
export function updateTitleCrowd(world, dt) {
  const p = world.player;
  for (const e of world.enemies.items) {
    const a = Math.atan2(e.y - p.y, e.x - p.x) + e.orbitW * dt;
    const nx = p.x + e.orbitR * Math.cos(a);
    const ny = p.y + e.orbitR * Math.sin(a);
    const dx = nx - e.x;
    if (dx > 0) e.facing = 1;
    else if (dx < 0) e.facing = -1;
    e.x = nx;
    e.y = ny;
  }
}
