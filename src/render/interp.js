// Draws each moving object between its position one fixed step ago and its current one, so motion stays smooth between steps.
// shortcut: particles, damage numbers and effects are not interpolated (they live briefly); interpolate them too if they look jittery.
const JUMP = 64; // a bigger gap is a teleport (pool reuse, new run, camera reset): no interpolation

let stamp = 0; // bumped once per update; objects snapshotted in this step carry it in .ps
const changed = []; // reused buffer: what lerpIn moved, so lerpOut can put back the real values

function snap(o) {
  o.px = o.x;
  o.py = o.y;
  o.ps = stamp;
}

function snapList(list) {
  for (let i = 0; i < list.length; i++) snap(list[i]);
}

// Called first in every update, in every mode, so nothing still on screen keeps a stale previous position.
export function snapshotPrev(world, cam) {
  stamp++;
  snap(world.player);
  snapList(world.enemies.items);
  snapList(world.gems.items);
  snapList(world.items.items);
  snapList(world.shots.items);
  snapList(world.harpoons);
  snapList(world.brood);
  snap(cam);
}

// Moves o between its previous and current position. Returns true when it moved.
function lerpObj(o, alpha) {
  if (o.ps !== stamp) return false;
  if (Math.abs(o.x - o.px) > JUMP || Math.abs(o.y - o.py) > JUMP) return false;
  o.rx = o.x;
  o.ry = o.y;
  o.x = o.px + (o.x - o.px) * alpha;
  o.y = o.py + (o.y - o.py) * alpha;
  changed.push(o);
  return true;
}

function lerpList(list, alpha) {
  for (let i = 0; i < list.length; i++) lerpObj(list[i], alpha);
}

// Called right before drawFrame. Bone Orbit shards are rebuilt each step, so they follow the hero's shift instead.
export function lerpIn(world, cam, alpha) {
  const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  changed.length = 0;
  const hero = world.player;
  if (lerpObj(hero, a)) {
    const dx = hero.x - hero.rx;
    const dy = hero.y - hero.ry;
    const shards = world.orbit.shards;
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      s.rx = s.x;
      s.ry = s.y;
      s.x += dx;
      s.y += dy;
      changed.push(s);
    }
  }
  lerpList(world.enemies.items, a);
  lerpList(world.gems.items, a);
  lerpList(world.items.items, a);
  lerpList(world.shots.items, a);
  lerpList(world.harpoons, a);
  lerpList(world.brood, a);
  lerpObj(cam, a);
}

// Called right after drawFrame. Puts back the exact real values that lerpIn changed.
export function lerpOut(world, cam) {
  for (let i = 0; i < changed.length; i++) {
    const o = changed[i];
    o.x = o.rx;
    o.y = o.ry;
  }
  changed.length = 0;
}
