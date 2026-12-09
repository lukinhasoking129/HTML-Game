// Claw Swipe: an arc in front of the hero, plus the back when backSwing is on.
import { applyDamage } from '../combat.js';
import { inArc } from '../geom.js';

const hits = []; // reused buffer for grid queries

// Returns true: the claw always fires once its timer is up.
export function fireClawSwipe(world, lv, mods) {
  const p = world.player;
  const range = lv.range * mods.areaMul;
  const arcRad = (lv.arcDeg * Math.PI) / 180;
  const amount = lv.damage * mods.damageMul;
  const dirs = lv.backSwing ? [p.facing, -p.facing] : [p.facing];

  hits.length = 0;
  world.grid.query(p.x, p.y, range, hits);
  for (const e of hits) {
    let inside = false;
    for (const d of dirs) {
      if (inArc(p.x, p.y, d, 0, arcRad, range, e.x, e.y, e.radius)) {
        inside = true;
        break;
      }
    }
    if (!inside) continue; // one hit per enemy per swing, even if both sides reach it

    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    // Push away from the hero; if they overlap exactly, push along the facing.
    const ux = d >= 1e-6 ? dx / d : p.facing;
    const uy = d >= 1e-6 ? dy / d : 0;
    applyDamage(world, e, amount, 'clawSwipe', ux * lv.knockback, uy * lv.knockback);
  }

  for (const dir of dirs) {
    world.effects.push({ kind: 'claw', x: p.x, y: p.y, dir, range, arcRad, t: 0, life: 0.18 });
  }
  return true;
}
