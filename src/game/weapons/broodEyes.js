// Brood Eyes: small eyes swim out of the hero, each hunts a foe of its own and bursts on it.
import { applyDamage } from '../combat.js';

const TURN = 7; // radians per second an eye can turn
const LIFE = 3.2; // seconds before an eye that finds nothing shuts
const SEEK = 460; // how far an eye looks for its next foe
const EYE = 9; // body radius, for the touch
const AGAIN = 0.4; // a foe already burst by an eye of the same brood takes this much, so one big foe never eats the whole brood

const hits = []; // reused buffer for grid queries
const alive = (e) => e.hp > 0 && !e.buried;

// The nearest foe to (x, y) that is not in skip; null when there is none in reach.
function prey(world, x, y, reach, skip) {
  hits.length = 0;
  world.grid.query(x, y, reach, hits);
  let best = null;
  let bestD = Infinity;
  for (const e of hits) {
    if (!alive(e) || skip.has(e)) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestD) { best = e; bestD = d; }
  }
  return best;
}

// Returns false when there is no target in reach, so the timer waits instead of resetting.
export function fireBroodEyes(world, lv, mods) {
  const p = world.player;
  const taken = new Set();
  const burst = new Set(); // shared by the whole brood
  if (!prey(world, p.x, p.y, lv.range, taken)) return false;
  for (let i = 0; i < lv.eyes; i++) {
    const target = prey(world, p.x, p.y, lv.range, taken);
    if (target) taken.add(target);
    else if (i > 0) taken.clear(); // fewer foes than eyes: the rest share them
    // They leave fanned out round his back, so they are seen before they turn on their prey.
    const angle = (p.facing > 0 ? Math.PI : 0) + (i - (lv.eyes - 1) / 2) * 0.62;
    world.brood.push({
      x: p.x + Math.cos(angle) * 14, y: p.y + Math.sin(angle) * 14, angle, target: target ?? null, t: 0, speed: lv.speed,
      burst: lv.burst * mods.areaMul, damage: lv.damage * mods.damageMul, bites: lv.bites ?? 1, great: lv.bites > 1, hit: new Set(), burstOn: burst,
    });
  }
  world.events.push({ type: 'brood', x: p.x, y: p.y }); // one sound per brood
  return true;
}

// Runs every step, no timer.
export function updateBrood(world, dt) {
  const list = world.brood;
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    b.t += dt;
    if (b.t > LIFE) {
      list.splice(i, 1);
      continue;
    }
    // A dead foe's slot may already hold a new one far away, so a prey out of reach is dropped too.
    if (b.target && (!alive(b.target) || b.hit.has(b.target) || Math.hypot(b.target.x - b.x, b.target.y - b.y) > SEEK * 1.3)) b.target = null;
    b.target ??= prey(world, b.x, b.y, SEEK, b.hit);
    if (b.target) {
      const want = Math.atan2(b.target.y - b.y, b.target.x - b.x);
      const off = Math.atan2(Math.sin(want - b.angle), Math.cos(want - b.angle));
      const turn = TURN * dt * (1 + b.t * 1.5); // it turns harder with time, so it never circles its prey
      b.angle += Math.max(-turn, Math.min(turn, off));
    }
    b.x += Math.cos(b.angle) * b.speed * dt;
    b.y += Math.sin(b.angle) * b.speed * dt;
    if (!b.target || Math.hypot(b.target.x - b.x, b.target.y - b.y) > b.target.radius + EYE) continue;
    hits.length = 0;
    world.grid.query(b.x, b.y, b.burst, hits);
    for (const e of hits) {
      if (!alive(e) || b.hit.has(e)) continue;
      b.hit.add(e);
      applyDamage(world, e, b.burstOn.has(e) ? b.damage * AGAIN : b.damage, 'broodEyes');
      b.burstOn.add(e);
    }
    b.hit.add(b.target);
    world.events.push({ type: 'broodBurst', x: b.x, y: b.y, r: b.burst, great: b.great });
    b.bites -= 1;
    b.target = null;
    b.t = Math.min(b.t, LIFE * 0.4); // time enough to reach the next one
    if (b.bites <= 0) list.splice(i, 1);
  }
}
