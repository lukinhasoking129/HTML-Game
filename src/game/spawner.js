import { visibleRect } from '../core/camera.js';
import { MAX_ALIVE, SPAWN_MARGIN, SPAWNABLE, spawnRate, pickEnemyType } from '../data/waves.js';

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

// Accumulates spawn credit and spawns one enemy per whole unit. `spawn` is injected (spawnEnemy lands in Task 4).
export function updateSpawner(world, dt, spawn) {
  if (world.enemies.count >= MAX_ALIVE) return;
  world.spawnAcc += spawnRate(world.time / 60) * dt;
  const rect = visibleRect({ x: world.player.x, y: world.player.y }, world.view.w, world.view.h, world.view.zoom);
  while (world.spawnAcc >= 1) {
    world.spawnAcc -= 1;
    const type = pickEnemyType(world.time / 60, world.rng, SPAWNABLE);
    const { x, y } = spawnPoint(rect, world.rng);
    spawn(type, x, y);
    if (world.enemies.count >= MAX_ALIVE) break;
  }
}
