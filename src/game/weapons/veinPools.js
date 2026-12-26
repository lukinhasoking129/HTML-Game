// Vein Pools: pools of corrupt blood open under foes on screen and hurt whoever stands in them.
import { applyDamage } from '../combat.js';
import { visibleRect } from '../../core/camera.js';

const BOSS_OVERLAP = 0.5; // the Matriarch is wide enough to stand in many pools at once: the ones after the first hurt her this much
const FLOAT_EPS = 1e-9; // absorbs float error in the summed step times
const hits = []; // reused buffer for grid queries
const candidates = []; // reused buffer for foes on screen

// Returns false when no foe is on screen, so the timer waits for one.
export function fireVeinPools(world, lv, mods) {
  const p = world.player;
  const rect = visibleRect({ x: p.x, y: p.y }, world.view.w, world.view.h, world.view.zoom);
  candidates.length = 0;
  for (const e of world.enemies.items) {
    if (e.hp > 0 && !e.buried && e.x >= rect.x0 && e.x <= rect.x1 && e.y >= rect.y0 && e.y <= rect.y1) candidates.push(e);
  }
  if (candidates.length === 0) return false;

  const radius = lv.radius * mods.areaMul;
  const damage = lv.damage * mods.damageMul;
  let first = null; // the first pool opened this shot, where its sound plays
  // Pick up to lv.pools different foes, one pool each; a full pool list makes no more.
  for (let n = 0; n < lv.pools && candidates.length > 0; n++) {
    const k = world.rng.int(0, candidates.length - 1);
    const e = candidates[k];
    candidates[k] = candidates[candidates.length - 1];
    candidates.pop();
    const pool = world.pools.spawn();
    if (pool === null) break;
    first ??= { x: e.x, y: e.y };
    pool.x = e.x;
    pool.y = e.y;
    pool.radius = radius;
    pool.damage = damage;
    pool.life = lv.duration;
    pool.t = 0;
    pool.tick = lv.tick;
    pool.tickT = 0; // seconds until the next tick
    pool.ticks = 0;
    pool.maxTicks = Math.round(lv.duration / lv.tick); // a fixed count, so float sums never add a tick
    pool.pull = lv.pull ?? 0;
  }
  if (first) world.events.push({ type: 'pool', x: first.x, y: first.y }); // one sound per shot
  return true;
}

// Runs every step, no timer. Each pool ticks at once, then every `tick` seconds, until its life runs out.
export function updatePools(world, dt) {
  const pools = world.pools;
  for (let i = pools.items.length - 1; i >= 0; i--) {
    const pool = pools.items[i];
    if (pool.ticks < pool.maxTicks && pool.tickT <= 0) {
      tickPool(world, pool);
      pool.ticks++;
      pool.tickT += pool.tick;
    }
    if (pool.pull > 0) pullFoes(world, pool, dt);
    pool.tickT -= dt;
    pool.t += dt;
    if (pool.t >= pool.life - FLOAT_EPS) pools.release(pool); // eps: 180 steps of 1/60 sum to just under 3 s
  }
}

function tickPool(world, pool) {
  hits.length = 0;
  world.grid.query(pool.x, pool.y, pool.radius, hits); // filters by dist - radius <= pool.radius
  for (const e of hits) {
    if (e.hp <= 0) continue; // killed earlier this step: still in the grid
    let damage = pool.damage;
    if (e.boss) {
      if (world.time - (e.pooledAt ?? -Infinity) < pool.tick - FLOAT_EPS) damage *= BOSS_OVERLAP;
      else e.pooledAt = world.time;
    }
    applyDamage(world, e, damage, 'veinPools');
  }
}

// Abyssal Maw: foes inside the pool walk to its centre at `pull` u/s, every step. Bosses and elites stay put.
function pullFoes(world, pool, dt) {
  hits.length = 0;
  world.grid.query(pool.x, pool.y, pool.radius, hits);
  for (const e of hits) {
    if (e.hp <= 0 || e.boss || e.elite) continue;
    const dx = pool.x - e.x;
    const dy = pool.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > pool.radius || d < 1e-9) continue; // outside the pool, or already at its centre
    const step = Math.min(pool.pull * dt, d); // never overshoots the centre
    e.x += (dx / d) * step;
    e.y += (dy / d) * step;
  }
}
