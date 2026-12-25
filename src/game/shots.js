// Enemy projectiles (Spitter spit). Pure logic: no DOM, no canvas.
import { ENEMIES } from '../data/enemies.js';
import { damagePlayer } from './player.js';

// Fires a shot from enemy `e` at the hero's position now. Returns null when the pool is full.
export function fireShot(world, e) {
  const shot = world.shots.spawn();
  if (shot === null) return null;
  const { speed, radius, life } = ENEMIES[e.type].shot;
  const p = world.player;
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const d = Math.hypot(dx, dy);
  // On top of the hero there is no direction to aim at: fire along the facing.
  const dirX = d >= 1e-6 ? dx / d : e.facing;
  const dirY = d >= 1e-6 ? dy / d : 0;
  shot.x = e.x;
  shot.y = e.y;
  shot.vx = dirX * speed;
  shot.vy = dirY * speed;
  shot.radius = radius;
  shot.damage = e.damage;
  shot.t = 0;
  shot.life = life;
  shot.facing = e.facing; // facing and scale only place the drawing at the mouth
  shot.scale = e.scale ?? 1;
  world.events.push({ type: 'shot', x: e.x, y: e.y, ang: Math.atan2(dirY, dirX), facing: shot.facing, scale: shot.scale });
  return shot;
}

// Only the effects read this event: the splash on the hero, or on the floor.
function endShot(world, s, hit) {
  world.events.push({ type: 'shotEnd', x: s.x, y: s.y, ang: Math.atan2(s.vy, s.vx), hit });
}

export function updateShots(world, dt) {
  const p = world.player;
  const shots = world.shots;
  // Backwards: release moves the last item into the freed slot, and that one is already done.
  for (let i = shots.items.length - 1; i >= 0; i--) {
    const s = shots.items[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.t += dt;
    if (Math.hypot(s.x - p.x, s.y - p.y) < s.radius + p.radius) {
      damagePlayer(world, s.damage, { by: 'shot', shot: { ...s } }); // a copy: the shot goes back to the pool
      endShot(world, s, true);
      shots.release(s);
    } else if (s.t >= s.life) {
      endShot(world, s, false);
      shots.release(s);
    }
  }
}
