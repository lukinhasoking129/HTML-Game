// Claw Swipe: an arc aimed at the nearest foe in reach, plus the back when backSwing is on.
import { applyDamage } from '../combat.js';
import { inArc } from '../geom.js';

const hits = []; // reused buffer for grid queries

// Returns true: the claw always fires once its timer is up.
export function fireClawSwipe(world, lv, mods) {
  const p = world.player;
  const range = lv.range * mods.areaMul;
  const arcRad = (lv.arcDeg * Math.PI) / 180;
  const amount = lv.damage * mods.damageMul;

  // The grid returns foes within range + radius; the nearest live one is the aim, else the facing.
  hits.length = 0;
  world.grid.query(p.x, p.y, range, hits);
  let aim = null;
  let aimD = Infinity;
  for (const e of hits) {
    if (e.hp <= 0) continue; // killed earlier this step: still in the grid
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < aimD) {
      aim = e;
      aimD = d;
    }
  }
  let ax = p.facing;
  let ay = 0;
  if (aim && aimD >= 1e-6) {
    ax = (aim.x - p.x) / aimD;
    ay = (aim.y - p.y) / aimD;
  }
  const dirs = lv.backSwing ? [[ax, ay], [-ax, -ay]] : [[ax, ay]];

  for (const e of hits) {
    let inside = false;
    for (const [dx, dy] of dirs) {
      if (inArc(p.x, p.y, dx, dy, arcRad, range, e.x, e.y, e.radius)) {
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

  for (const [dx, dy] of dirs) {
    world.effects.push({ kind: 'claw', x: p.x, y: p.y, angle: Math.atan2(dy, dx), range, arcRad, t: 0, life: 0.18 });
  }
  world.events.push({ type: 'claw', x: p.x, y: p.y });
  return true;
}
