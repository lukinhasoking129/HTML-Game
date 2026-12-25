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
  const heal = { left: lv.healCap ?? 0 }; // healing budget shared by all rings of this nova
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
      healPerHit: lv.healPerHit ?? 0,
      heal,
      hit: new Set(), // foes this ring has already hit
    });
  }
  world.events.push({ type: 'nova', x: p.x, y: p.y }); // one sound per nova, not per ring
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
        const dealt = applyDamage(world, e, ring.damage, ring.id, u.x * ring.knockback, u.y * ring.knockback);
        if (dealt > 0) healFromHit(world, ring);
      }
    }
    if (ring.t >= ring.grow + RING_FADE) novas.splice(i, 1);
  }
}

// Crimson Tide: each hit heals the hero, within the nova's shared budget and never above max life.
// The budget only shrinks by what is actually healed, so a full-life hero keeps it for later hits.
function healFromHit(world, ring) {
  const p = world.player;
  const room = Math.min(ring.healPerHit, ring.heal.left, world.heroStats.maxHp - p.hp);
  if (room <= 0) return;
  p.hp += room;
  ring.heal.left -= room;
}
