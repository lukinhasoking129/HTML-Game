// The Matriarch: spawn above the hero and her walk. Her attacks are added here in T2.
import { visibleRect } from '../core/camera.js';
import { BOSS } from '../data/boss.js';
import { ENEMIES } from '../data/enemies.js';
import { SPAWN_MARGIN } from '../data/waves.js';
import { spawnEnemy } from './enemies.js';

// Spawns her once, above the hero and out of view. Returns null when the pool is full, so the caller retries.
export function spawnBoss(world) {
  const p = world.player;
  const rect = visibleRect({ x: p.x, y: p.y }, world.view.w, world.view.h, world.view.zoom);
  const e = spawnEnemy(world, 'matriarch', p.x, rect.y0 - SPAWN_MARGIN);
  if (e === null) return null;
  e.hp = BOSS.hp; // no hpScale: her hp is fixed
  e.maxHp = BOSS.hp;
  e.scale = BOSS.height / ENEMIES.matriarch.height;
  e.boss = true;
  world.boss = e;
  world.bossSpawned = true;
  world.events.push({ type: 'bossIntro' });
  return e;
}

// Walks straight at the hero at BOSS.speed. She is never moved back, however far the hero goes.
export function updateBoss(world, dt) {
  const b = world.boss;
  const p = world.player;
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const dist = Math.hypot(dx, dy);
  if (dx !== 0) b.facing = dx > 0 ? 1 : -1;
  if (dist > 1e-6) {
    const step = Math.min(dist, BOSS.speed * dt);
    b.x += (dx / dist) * step;
    b.y += (dy / dist) * step;
  }
  b.flash = Math.max(0, b.flash - dt);
}
