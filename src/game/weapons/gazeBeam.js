// Gaze Beam: beams from the hero's eye at the nearest foes; each beam hits everything along it.
import { applyDamage } from '../combat.js';
import { segmentHitsCircle } from '../geom.js';
import { HERO } from '../../data/balance.js';

const aims = []; // reused buffers for grid queries
const cands = [];

// Returns false when there is no target in reach, so the timer waits instead of resetting.
export function fireGazeBeam(world, lv, mods) {
  const p = world.player;
  const ox = p.x + HERO.eyeOffsetX * p.facing; // the eye as drawn
  const oy = p.y + HERO.eyeOffsetY;
  const length = lv.length * mods.areaMul;
  const width = lv.width * mods.areaMul;
  const amount = lv.damage * mods.damageMul;
  const dist = (e) => Math.hypot(e.x - ox, e.y - oy);

  aims.length = 0;
  world.grid.query(ox, oy, length, aims);
  const targets = aims
    .filter((e) => e.hp > 0 && dist(e) <= length) // killed earlier this step: still in the grid
    .sort((a, b) => dist(a) - dist(b))
    .slice(0, lv.beams);
  if (targets.length === 0) return false;
  world.events.push({ type: 'beam', x: ox, y: oy }); // one sound per shot

  const struck = new Set(); // an enemy takes at most one hit per shot
  for (const target of targets) {
    if (target.hp <= 0) continue; // killed by an earlier beam in this same shot
    const dx = target.x - ox;
    const dy = target.y - oy;
    const d = Math.hypot(dx, dy);
    // An enemy exactly on the eye gets a beam straight ahead, so no NaN.
    const ux = d >= 1e-6 ? dx / d : p.facing;
    const uy = d >= 1e-6 ? dy / d : 0;
    const x2 = ox + ux * length;
    const y2 = oy + uy * length;
    world.effects.push({ kind: 'beam', x1: ox, y1: oy, x2, y2, width, t: 0, life: 0.2 });

    cands.length = 0;
    world.grid.query((ox + x2) / 2, (oy + y2) / 2, length / 2 + width, cands);
    for (const e of cands) {
      if (e.hp <= 0 || struck.has(e)) continue;
      if (!segmentHitsCircle(ox, oy, x2, y2, width / 2, e.x, e.y, e.radius)) continue;
      struck.add(e);
      applyDamage(world, e, amount, 'gazeBeam');
    }
  }
  return true;
}
