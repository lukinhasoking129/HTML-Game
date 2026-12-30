// XP crystals dropped by dead enemies, pulled in and collected by the hero. Pure logic.
import { RUSH, xpWorth } from '../data/waves.js';
import { addXp } from './levelup.js';

const GEM_ACCEL = 1200; // units/s^2 while pulled
const GEM_MAX_SPEED = 600; // units/s
const SCATTER = 10; // max offset from the drop point
const GEM_MERGE_AT = 300; // above this many crystals, the oldest calm ones merge
const GEM_MERGE_TO = 250;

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
    g.speed = 0;
    g.pulled = false;
    g.born = world.time;
  }
  mergeOldGems(world);
}

// Homing: straight at `p` with a ramping speed, capped so it never overshoots.
export function pullToward(obj, p, dt) {
  const dx = p.x - obj.x;
  const dy = p.y - obj.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0) {
    obj.speed = Math.min(GEM_MAX_SPEED, obj.speed + GEM_ACCEL * dt);
    const s = Math.min(dist, obj.speed * dt);
    obj.x += (dx / dist) * s;
    obj.y += (dy / dist) * s;
  }
}

// Over GEM_MERGE_AT crystals, the oldest ones that are not flying join into one, at the oldest's spot.
export function mergeOldGems(world) {
  const gems = world.gems;
  if (gems.count <= GEM_MERGE_AT) return;
  const calm = gems.items.filter((g) => !g.pulled).sort((a, b) => a.born - b.born);
  const group = Math.min(calm.length, gems.count - GEM_MERGE_TO + 1);
  if (group < 2) return;
  const keep = calm[0];
  for (let i = 1; i < group; i++) {
    keep.value += calm[i].value;
    gems.release(calm[i]);
  }
}

// Walks backwards: release() swaps the last item into the freed slot, which is already done.
export function updateGems(world, dt) {
  const p = world.player;
  const items = world.gems.items;
  for (let i = items.length - 1; i >= 0; i--) {
    const g = items[i];
    const dist = Math.hypot(p.x - g.x, p.y - g.y);
    if (!g.pulled && dist <= world.heroStats.pickupRadius) {
      g.pulled = true;
      g.speed = 0;
    }
    if (g.pulled) pullToward(g, p, dt);

    if (Math.hypot(p.x - g.x, p.y - g.y) < p.radius) {
      const share = world.mode === 'bossrush' ? RUSH.spawn : 1;
      addXp(world, world.hard ? g.value : (g.value * xpWorth(world.time / 60)) / share);
      world.events.push({ type: 'gem', value: g.value });
      world.gems.release(g);
    }
  }
}
