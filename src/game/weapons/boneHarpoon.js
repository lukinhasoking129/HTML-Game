// Bone Harpoon: flies through the crowd at the nearest foe and is reeled back to the hero, cutting on both ways.
import { applyDamage } from '../combat.js';

const FAN = 0.45; // radians between the harpoons of one throw
const REEL = 1.25; // the way back is faster than the way out
const CATCH = 26; // this near the hero it is back in his hand
const LIFE = 5; // seconds: a hero who outruns it does not drag it forever

const AGAIN = 0.25; // a foe already run through by another harpoon of the same throw takes this much, so one big foe never eats them all
const hits = []; // reused buffer for grid queries

function nearest(world, x, y, reach) {
  hits.length = 0;
  world.grid.query(x, y, reach, hits);
  let best = null;
  let bestD = Infinity;
  for (const e of hits) {
    if (e.hp <= 0) continue; // killed earlier this step: still in the grid
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestD) { best = e; bestD = d; }
  }
  return best;
}

// Returns false when there is no target in reach, so the timer waits instead of resetting.
export function fireBoneHarpoon(world, lv, mods) {
  const p = world.player;
  const target = nearest(world, p.x, p.y, lv.range);
  if (!target) return false;
  const aim = target.x === p.x && target.y === p.y ? (p.facing > 0 ? 0 : Math.PI) : Math.atan2(target.y - p.y, target.x - p.x);
  const cut = { out: new Set(), back: new Set() }; // shared by the whole throw
  for (let i = 0; i < lv.harpoons; i++) {
    const angle = aim + (i === 0 ? 0 : i % 2 ? FAN : -FAN) * Math.ceil(i / 2);
    world.harpoons.push({
      x: p.x, y: p.y, angle, speed: lv.speed, left: lv.range, back: false, t: 0,
      radius: lv.radius * mods.areaMul, damage: lv.damage * mods.damageMul, knockback: lv.knockback, great: lv.great === true,
      cut, hit: new Set(), // foes cut on this way; the way back starts a new set
    });
  }
  world.events.push({ type: 'harpoon', x: p.x, y: p.y }); // one sound per throw
  return true;
}

// Runs every step, no timer.
export function updateHarpoons(world, dt) {
  const p = world.player;
  const list = world.harpoons;
  for (let i = list.length - 1; i >= 0; i--) {
    const h = list[i];
    h.t += dt;
    let step = h.speed * dt;
    if (h.back) {
      step *= REEL;
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (d <= Math.max(CATCH, step) || h.t > LIFE) {
        list.splice(i, 1);
        continue;
      }
      h.angle = Math.atan2(h.y - p.y, h.x - p.x); // the point stays outward, as on a rope
      h.x += ((p.x - h.x) / d) * step;
      h.y += ((p.y - h.y) / d) * step;
    } else {
      step *= 0.45 + 0.55 * Math.min(1, h.left / 110); // it loses speed at the end of the rope
      h.x += Math.cos(h.angle) * step;
      h.y += Math.sin(h.angle) * step;
      h.left -= step;
      if (h.left <= 0) {
        h.back = true;
        h.hit = new Set();
      }
    }
    hits.length = 0;
    world.grid.query(h.x, h.y, h.radius, hits);
    const push = h.back ? 0 : h.knockback;
    const cut = h.back ? h.cut.back : h.cut.out;
    for (const e of hits) {
      if (e.hp <= 0 || h.hit.has(e)) continue;
      h.hit.add(e);
      const damage = cut.has(e) ? h.damage * AGAIN : h.damage;
      cut.add(e);
      applyDamage(world, e, damage, 'boneHarpoon', Math.cos(h.angle) * push, Math.sin(h.angle) * push);
    }
  }
}
