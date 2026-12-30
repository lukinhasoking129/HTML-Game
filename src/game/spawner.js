import { visibleRect } from '../core/camera.js';
import { ELITE } from '../data/enemies.js';
import { MAX_ALIVE, SPAWN_MARGIN, SPAWNABLE, SPECIAL_WAVES, HARD, RUSH, spawnRate, pickEnemyType } from '../data/waves.js';

const RING_PAD = 16; // ring enemies sit this far beyond the view's half-diagonal
const SIDE_JITTER = 8; // side enemies are scattered this far along their edge

// Seconds between elites: the Hard interval in Hard, else ELITE.every. Shared with debug.js and the elite reset below.
export const eliteInterval = (world) => (world.hard ? HARD.eliteEvery : ELITE.every);

// Random point on the border of `rect` grown by `margin`, so it is always outside `rect`.
// Each side is weighted by its length, which keeps the density even around the perimeter.
export function spawnPoint(rect, rng, margin = SPAWN_MARGIN) {
  const x0 = rect.x0 - margin;
  const x1 = rect.x1 + margin;
  const y0 = rect.y0 - margin;
  const y1 = rect.y1 + margin;
  const w = x1 - x0;
  const h = y1 - y0;
  const side = rng.weighted([['top', w], ['bottom', w], ['left', h], ['right', h]]);
  if (side === 'top') return { x: rng.range(x0, x1), y: y0 };
  if (side === 'bottom') return { x: rng.range(x0, x1), y: y1 };
  if (side === 'left') return { x: x0, y: rng.range(y0, y1) };
  return { x: x1, y: rng.range(y0, y1) };
}

// Accumulates spawn credit and spawns one enemy per whole unit. `spawn` is injected by stepWorld.
export function updateSpawner(world, dt, spawn) {
  if (world.enemies.count >= MAX_ALIVE || world.time >= world.nextBossAt) return; // the Matriarch takes over when she is due
  const share = world.hard ? HARD.spawn : world.mode === 'bossrush' ? RUSH.spawn : 1;
  world.spawnAcc += spawnRate(world.time / 60) * dt * share;
  const rect = visibleRect({ x: world.player.x, y: world.player.y }, world.view.w, world.view.h, world.view.zoom);
  while (world.spawnAcc >= 1) {
    world.spawnAcc -= 1;
    const type = pickEnemyType(world.time / 60, world.rng, SPAWNABLE);
    const { x, y } = spawnPoint(rect, world.rng);
    spawn(type, x, y);
    if (world.enemies.count >= MAX_ALIVE) break;
  }
}

// Elites and the scripted waves. `spawn(type, x, y, opts)` is injected by stepWorld and returns the enemy or null.
export function updateDirector(world, spawn) {
  if (world.time >= world.nextEliteAt && world.time < world.nextBossAt) {
    const rect = visibleRect({ x: world.player.x, y: world.player.y }, world.view.w, world.view.h, world.view.zoom);
    const type = pickEnemyType(world.time / 60, world.rng, SPAWNABLE);
    const { x, y } = spawnPoint(rect, world.rng);
    // A full pool returns null: keep nextEliteAt so the elite is retried on the next step.
    const every = eliteInterval(world);
    if (spawn(type, x, y, { elite: true })) world.nextEliteAt = (Math.floor(world.time / every) + 1) * every;
  }
  while (world.waveIndex < SPECIAL_WAVES.length && SPECIAL_WAVES[world.waveIndex].at <= world.time) {
    for (const group of SPECIAL_WAVES[world.waveIndex].groups) spawnGroup(world, group, spawn);
    world.waveIndex++;
  }
}

// 'ring': evenly around the hero, outside the view. 'side': along one random edge of the view grown by SPAWN_MARGIN.
function spawnGroup(world, group, spawn) {
  const { player: p, view } = world;
  const count = world.hard ? (group.hard ?? group.count) : group.count;
  const opts = group.elite ? { elite: true } : undefined;
  const rect = visibleRect({ x: p.x, y: p.y }, view.w, view.h, view.zoom);
  if (group.shape === 'ring') {
    const r = Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) / 2 + RING_PAD;
    const start = world.rng.range(0, 2 * Math.PI);
    for (let i = 0; i < count; i++) {
      const a = start + (2 * Math.PI * i) / count;
      spawn(group.type, p.x + r * Math.cos(a), p.y + r * Math.sin(a), opts);
    }
    return;
  }
  const x0 = rect.x0 - SPAWN_MARGIN;
  const x1 = rect.x1 + SPAWN_MARGIN;
  const y0 = rect.y0 - SPAWN_MARGIN;
  const y1 = rect.y1 + SPAWN_MARGIN;
  const side = world.rng.pick(['top', 'bottom', 'left', 'right']);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const jitter = world.rng.range(-SIDE_JITTER, SIDE_JITTER);
    if (side === 'top' || side === 'bottom') {
      spawn(group.type, x0 + (x1 - x0) * t + jitter, side === 'top' ? y0 : y1, opts);
    } else {
      spawn(group.type, side === 'left' ? x0 : x1, y0 + (y1 - y0) * t + jitter, opts);
    }
  }
}
