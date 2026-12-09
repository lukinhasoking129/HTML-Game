// Tentacle Lash: whips out to each side of the hero (and up and down from level 4), one hit per foe per shot.
import { applyDamage } from '../combat.js';
import { segmentHitsCircle } from '../geom.js';

const hits = []; // reused buffer for grid queries

// Returns true: the lash always fires once its timer is up.
export function fireTentacleLash(world, lv, mods) {
  const p = world.player;
  const length = lv.length * mods.areaMul;
  const width = lv.width * mods.areaMul;
  const amount = lv.damage * mods.damageMul;
  const ends = [
    [p.x + length, p.y],
    [p.x - length, p.y],
  ];
  if (lv.vertical) ends.push([p.x, p.y + length], [p.x, p.y - length]);

  hits.length = 0;
  world.grid.query(p.x, p.y, length + width / 2, hits);
  for (const e of hits) {
    if (e.hp <= 0) continue; // killed earlier this step: still in the grid
    // Looping over foes, not segments, gives one hit per foe even where two segments cross.
    const touched = ends.some(([x2, y2]) => segmentHitsCircle(p.x, p.y, x2, y2, width / 2, e.x, e.y, e.radius));
    if (!touched) continue;

    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    // Push away from the hero; if they overlap exactly, push along the facing.
    const ux = d >= 1e-6 ? dx / d : p.facing;
    const uy = d >= 1e-6 ? dy / d : 0;
    applyDamage(world, e, amount, 'tentacleLash', ux * lv.knockback, uy * lv.knockback);
  }

  world.effects.push({ kind: 'lash', x: p.x, y: p.y, length, width, vertical: lv.vertical, t: 0, life: 0.22 });
  return true;
}
