import { ENEMIES, ELITE, hpScale, hitScale } from '../data/enemies.js';
import { KNOCK_DECAY } from '../data/balance.js';
import { visibleRect } from '../core/camera.js';
import { spawnPoint } from './spawner.js';
import { fireShot } from './shots.js';
import { hordeScale } from './endless.js';

const SEP_MAX = 60; // max separation speed per enemy, in units/s
const WAVE_AMP = 0.6; // sideways bend of the 'wave' movement, relative to the direction to the hero
const RESPAWN_FACTOR = 1.5; // enemies beyond this many diagonals of the view are moved back
const KEEP_MAX = 250; // keepAway enemies hold about this far from the hero...
const KEEP_VIEW = 0.4; // ...or this fraction of the visible width, whichever is smaller
const KEEP_BAND = 20; // slack around the keep distance before the enemy moves
const SHOT_RANGE = 150; // a spitter fires only within keep + this distance

const neighbours = []; // reused buffer for grid queries

export function spawnEnemy(world, type, x, y, { elite = false } = {}) {
  const e = world.enemies.spawn();
  if (e === null) return null;
  const def = ENEMIES[type];
  const scale = elite ? ELITE.scale[type] ?? 1.3 : 1;
  // The Matriarch keeps her own hp and hits (endless rounds scale her in game/endless.js, not here).
  const horde = (key) => (type === 'matriarch' ? 1 : hordeScale(world, key));
  const hp = def.hp * hpScale(world.time / 60, world.hard) * (elite ? ELITE.hp : 1) * horde('hpPerMinute');
  e.type = type;
  e.x = x;
  e.y = y;
  e.vx = 0;
  e.vy = 0;
  e.kx = 0;
  e.ky = 0;
  e.hp = hp;
  e.maxHp = hp;
  e.radius = def.radius * scale;
  e.scale = scale;
  e.elite = elite;
  e.boss = false; // pooled objects are reused: a former boss must not stay one
  e.buried = false; // ...and a former burrowing one must not stay under the ground
  e.bornAt = -1; // world.time of a brood birth, for the jump out of the ground (draw.js); -1 for the rest
  e.xp = elite ? def.xp * ELITE.xp : def.xp;
  e.flash = 0;
  e.whiteAt = -Infinity; // world.time it last turned white (combat.js)
  e.hurtT = 0; // seconds left of the puppet's hit pose
  e.contactCd = 0;
  e.orbitHitAt = -Infinity;
  e.facing = 1;
  e.phase = world.rng.range(0, 2 * Math.PI);
  const hit = type === 'matriarch' ? 1 : hitScale(world.time / 60, world.hard);
  e.damage = def.damage * (elite ? ELITE.damage : 1) * hit * horde('damagePerMinute');
  e.shotT = def.shot ? world.rng.range(0, def.shot.every) : 0; // staggered, so a flock does not fire together
  e.windup = false;
  return e;
}

export function updateEnemies(world, dt) {
  const p = world.player;
  const rect = visibleRect({ x: p.x, y: p.y }, world.view.w, world.view.h, world.view.zoom);
  const diag = Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0);
  const farDist = RESPAWN_FACTOR * diag;
  const keep = Math.min(KEEP_MAX, KEEP_VIEW * (rect.x1 - rect.x0));
  const knockDecay = Math.exp(-KNOCK_DECAY * dt);

  for (const e of world.enemies.items) {
    const def = ENEMIES[e.type];
    e.hurtT = Math.max(0, e.hurtT - dt);
    if (def.move === 'boss') continue; // walked by updateBoss; never repositioned

    // Direction to the hero; zero when on top of it, so no NaN.
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dist = Math.hypot(dx, dy);
    let dirX = 0;
    let dirY = 0;
    if (dist >= 1e-6) {
      dirX = dx / dist;
      dirY = dy / dist;
    }
    if (dx !== 0) e.facing = dx > 0 ? 1 : -1;

    if (def.move === 'keepAway') {
      // Too close: back off. In the band around keep: hold still. Far: walk in.
      if (dist < keep - KEEP_BAND) {
        dirX = -dirX;
        dirY = -dirY;
      } else if (dist <= keep + KEEP_BAND) {
        dirX = 0;
        dirY = 0;
      }
    } else if (def.move === 'wave') {
      const s = Math.sin(world.time * 4 + e.phase) * WAVE_AMP;
      // perp = (-dir.y, dir.x)
      const nx = dirX - dirY * s;
      const ny = dirY + dirX * s;
      const len = Math.hypot(nx, ny);
      if (len >= 1e-6) {
        dirX = nx / len;
        dirY = ny / len;
      }
    }

    // Light separation from overlapping neighbours, capped at SEP_MAX.
    let sepX = 0;
    let sepY = 0;
    neighbours.length = 0;
    world.grid.query(e.x, e.y, e.radius, neighbours);
    for (const o of neighbours) {
      if (o === e) continue;
      const ox = e.x - o.x;
      const oy = e.y - o.y;
      const d = Math.hypot(ox, oy);
      const sum = e.radius + o.radius;
      // Coincident centres: push along a fixed direction taken from the phase.
      const ux = d >= 1e-6 ? ox / d : Math.cos(e.phase);
      const uy = d >= 1e-6 ? oy / d : Math.sin(e.phase);
      const overlap = (sum - d) / sum;
      sepX += ux * overlap;
      sepY += uy * overlap;
    }
    const sepLen = Math.hypot(sepX, sepY);
    const sepK = SEP_MAX / Math.max(1, sepLen);

    e.vx = dirX * def.speed + e.kx + sepX * sepK;
    e.vy = dirY * def.speed + e.ky + sepY * sepK;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.kx *= knockDecay;
    e.ky *= knockDecay;
    e.flash = Math.max(0, e.flash - dt);

    if (def.shot) {
      const { every, windup } = def.shot;
      const near = dist <= keep + SHOT_RANGE;
      e.shotT += dt;
      if (e.shotT >= every) {
        if (near) {
          fireShot(world, e);
          e.shotT = 0;
        } else {
          e.shotT = every - windup; // wait just outside range, warn when it gets close
        }
      }
      e.windup = near && e.shotT >= every - windup;
    }

    if (Math.hypot(e.x - p.x, e.y - p.y) > farDist) {
      const pt = spawnPoint(rect, world.rng);
      e.x = pt.x;
      e.y = pt.y;
    }
  }
}
