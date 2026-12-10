// Tentacle Lash: one tentacle aims at the nearest live foe, the other goes the opposite way (from level 4, two more sideways).
// One hit per foe per shot.
import { applyDamage } from '../combat.js';
import { awayFrom, segmentHitsCircle } from '../geom.js';

const hits = []; // reused buffer for grid queries

// Returns true: the lash always fires once its timer is up.
export function fireTentacleLash(world, lv, mods) {
  const p = world.player;
  const length = lv.length * mods.areaMul;
  const width = lv.width * mods.areaMul;
  const amount = lv.damage * mods.damageMul;

  // Aim at the nearest live foe; no foe, or one exactly on the hero (distance < 1e-6), means the facing.
  let near = null;
  let best = Infinity;
  for (const e of world.enemies.items) {
    if (e.hp <= 0) continue;
    const d2 = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (d2 < best) {
      best = d2;
      near = e;
    }
  }
  let ax = p.facing;
  let ay = 0;
  if (near && best >= 1e-12) {
    const d = Math.sqrt(best);
    ax = (near.x - p.x) / d;
    ay = (near.y - p.y) / d;
  }

  const ends = [
    [p.x + ax * length, p.y + ay * length],
    [p.x - ax * length, p.y - ay * length],
  ];
  if (lv.vertical) ends.push([p.x - ay * length, p.y + ax * length], [p.x + ay * length, p.y - ax * length]);

  hits.length = 0;
  world.grid.query(p.x, p.y, length + width / 2, hits);
  for (const e of hits) {
    if (e.hp <= 0) continue; // killed earlier this step: still in the grid
    // Looping over foes, not segments, gives one hit per foe even where two segments cross.
    const touched = ends.some(([x2, y2]) => segmentHitsCircle(p.x, p.y, x2, y2, width / 2, e.x, e.y, e.radius));
    if (!touched) continue;

    const u = awayFrom(p.x, p.y, e.x, e.y, p.facing); // push away from the hero
    applyDamage(world, e, amount, 'tentacleLash', u.x * lv.knockback, u.y * lv.knockback);
  }

  world.effects.push({ kind: 'lash', x: p.x, y: p.y, length, width, vertical: lv.vertical, angle: Math.atan2(ay, ax), t: 0, life: 0.22 });
  return true;
}
