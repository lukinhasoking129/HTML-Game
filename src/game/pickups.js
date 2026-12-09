// XP crystals dropped by dead enemies, pulled in and collected by the hero. Pure logic.
import { addXp } from './levelup.js';

const GEM_ACCEL = 1200; // units/s^2 while pulled
const GEM_MAX_SPEED = 600; // units/s
const SCATTER = 10; // max offset from the drop point

// Splits an XP amount into crystal values, greedy over 20, 5 and 1.
export function splitXp(v) {
  const out = [];
  for (const chunk of [20, 5, 1]) {
    while (v >= chunk) {
      out.push(chunk);
      v -= chunk;
    }
  }
  return out;
}

// Scatters crystals around (x, y). With the pool full, the XP goes straight to the hero.
export function dropXp(world, x, y, v) {
  for (const value of splitXp(v)) {
    const g = world.gems.spawn();
    if (!g) {
      addXp(world, value);
      continue;
    }
    g.x = x + world.rng.range(-SCATTER, SCATTER);
    g.y = y + world.rng.range(-SCATTER, SCATTER);
    g.value = value;
    g.radius = 6;
    g.vx = 0;
    g.vy = 0;
    g.pulled = false;
  }
}

// Walks backwards: release() swaps the last item into the freed slot, which is already done.
export function updateGems(world, dt) {
  const p = world.player;
  const items = world.gems.items;
  for (let i = items.length - 1; i >= 0; i--) {
    const g = items[i];
    const dx = p.x - g.x;
    const dy = p.y - g.y;
    const dist = Math.hypot(dx, dy);
    if (!g.pulled && dist <= world.heroStats.pickupRadius) g.pulled = true;

    if (g.pulled) {
      if (dist > 0) {
        g.vx += (dx / dist) * GEM_ACCEL * dt;
        g.vy += (dy / dist) * GEM_ACCEL * dt;
      }
      const sp = Math.hypot(g.vx, g.vy);
      if (sp > GEM_MAX_SPEED) {
        g.vx *= GEM_MAX_SPEED / sp;
        g.vy *= GEM_MAX_SPEED / sp;
      }
      g.x += g.vx * dt;
      g.y += g.vy * dt;
    }

    if (Math.hypot(p.x - g.x, p.y - g.y) < p.radius) {
      addXp(world, g.value);
      world.events.push({ type: 'gem', value: g.value });
      world.gems.release(g);
    }
  }
}
