// Bone Orbit: shards circle the hero on a cycle of active and off time, cutting the foes they touch.
import { applyDamage } from '../combat.js';
import { awayFrom } from '../geom.js';

const hits = []; // reused buffer for grid queries
// Active state of the previous step, per orbit. A fresh orbit has none, so its first active step counts as an activation.
const wasActive = new WeakMap();

// Runs every step, no timer. The cycle state (angle, active window) lives on world.orbit.
export function tickBoneOrbit(world, lv, mods, dt) {
  const orbit = world.orbit;
  const p = world.player;
  orbit.angle += lv.degPerSec * dt; // degrees, like degPerSec
  const cycle = lv.active + lv.off;
  orbit.cycleT = (orbit.cycleT + dt) % cycle;
  const was = wasActive.get(orbit) ?? false;
  orbit.active = lv.off === 0 || orbit.cycleT < lv.active;
  wasActive.set(orbit, orbit.active);
  // The sound marks only the step the orbit switches on (off 0: its first activation).
  if (orbit.active && !was) world.events.push({ type: 'orbit', x: p.x, y: p.y });

  orbit.shards.length = 0;
  if (!orbit.active) return;

  const r = lv.radius * mods.areaMul;
  for (let i = 0; i < lv.shards; i++) {
    const a = ((orbit.angle + (i * 360) / lv.shards) * Math.PI) / 180;
    orbit.shards.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
  }

  const reach = lv.shardRadius * mods.areaMul;
  if (lv.blockShots) cutShots(world, orbit.shards, reach);
  const amount = lv.damage * mods.damageMul;
  for (const s of orbit.shards) {
    hits.length = 0;
    world.grid.query(s.x, s.y, reach, hits);
    for (const e of hits) {
      if (e.hp <= 0) continue; // killed earlier this step: still in the grid
      if (world.time - e.orbitHitAt < lv.hitCooldown) continue;
      e.orbitHitAt = world.time;
      const u = awayFrom(p.x, p.y, e.x, e.y, p.facing); // push away from the hero
      applyDamage(world, e, amount, 'boneOrbit', u.x * lv.knockback, u.y * lv.knockback);
    }
  }
}

// Ossuary Ward: a shard that touches an enemy shot releases it. Backwards: release moves the last item into the freed slot.
function cutShots(world, shards, reach) {
  const shots = world.shots;
  for (let i = shots.items.length - 1; i >= 0; i--) {
    const s = shots.items[i];
    if (shards.some((sh) => Math.hypot(s.x - sh.x, s.y - sh.y) < s.radius + reach)) shots.release(s);
  }
}
