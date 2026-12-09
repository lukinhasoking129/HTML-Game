// Blood Nova: rings burst out from the hero, hurting and pushing each foe they reach once per ring.
import { applyDamage } from '../combat.js';
import { awayFrom } from '../geom.js';

const RING_GAP = 0.3; // seconds between the rings of a two-ring nova
const RING_FADE = 0.15; // seconds a ring lingers after it has fully grown

const hits = []; // reused buffer for grid queries

// Returns true: the nova always fires once its timer is up.
export function fireBloodNova(world, lv, mods) {
  const p = world.player;
  const radius = lv.radius * mods.areaMul;
  const damage = lv.damage * mods.damageMul;
  for (let i = 0; i < lv.rings; i++) {
    world.novas.push({
      x: p.x,
      y: p.y,
      t: -i * RING_GAP,
      grow: lv.growTime,
      radius,
      damage,
      knockback: lv.knockback,
      id: 'bloodNova',
      hit: new Set(), // foes this ring has already hit
    });
  }
  return true;
}

// Runs every step, no timer. A ring's reach grows from 0 to its radius over `grow` seconds.
export function updateNovas(world, dt) {
  const p = world.player;
  const novas = world.novas;
  for (let i = novas.length - 1; i >= 0; i--) {
    const ring = novas[i];
    ring.t += dt;
    // A delayed ring (t < 0) only ages; it must not hit before it starts growing.
    if (ring.t >= 0) {
      const reach = ring.radius * Math.min(1, ring.t / ring.grow);
      hits.length = 0;
      world.grid.query(ring.x, ring.y, reach, hits); // filters by dist - radius <= reach
      for (const e of hits) {
        if (e.hp <= 0 || ring.hit.has(e)) continue; // dead, or already hit by this ring
        ring.hit.add(e);
        const u = awayFrom(ring.x, ring.y, e.x, e.y, p.facing);
        applyDamage(world, e, ring.damage, ring.id, u.x * ring.knockback, u.y * ring.knockback);
      }
    }
    if (ring.t >= ring.grow + RING_FADE) novas.splice(i, 1);
  }
}
