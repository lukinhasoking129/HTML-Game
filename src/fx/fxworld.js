// Visual effects state: particles, ground decals, damage numbers, level-up bursts and screen-shake trauma.
// Pure logic, no DOM. Uses its own rng and never reads or writes the game world.
import { createRng } from '../core/rng.js';

// [highlight, base, shadow] per enemy, from the art palette in estilo-arte.md.
export const FX_COLORS = {
  crawler: ['#b0213a', '#85132a', '#5c1036'],
  flyer: ['#9c6c10', '#704a0b', '#4e260a'],
  brute: ['#7b2fb0', '#561a86', '#3f1456'],
  spitter: ['#537814', '#3a5410', '#263212'],
};
export const BONE = '#f1ffd4';
export const BOSS_COLORS = { hi: '#b83a9e', base: '#872a74' }; // the Matriarch's magenta
export const NUMBER_LIFE = 0.6;
export const DECAL_LIFE = 4;
export const BURST_LIFE = 0.4;
export const EXPLOSION_LIFE = 1.5; // her death: bursts for this long
export const EXPLOSION_STEP = 0.1; // seconds between bursts
export const DEBRIS_LIFE = 1; // seconds a loose puppet piece stays visible

const PARTICLE_CAP = 800;
const DECAL_CAP = 80;
const NUMBER_CAP = 60;
const EXPLOSION_CAP = 4;
const TRAUMA_ADD = 0.3;
const TRAUMA_DECAY = 1.5; // per real second
const BIG_NUMBER = 50;
const EXPLOSION_BURST = 10; // particles per burst
const PHASE_BURST = 16; // particles when she changes phase
const BURROW_BURST = 16; // particles where she sinks
const DEBRIS_CAP = 150; // loose pieces alive at once; the oldest go first
const DEBRIS_GRAVITY = 500; // units per second squared
const DEBRIS_POP = 120; // initial upward speed of a piece
const SHARD_CAP = 240; // bone splinters of the Bone Burst effect alive at once
const SHARDS_PER_KILL = 5;
export const INK_LIFE = 1; // seconds a piece of the Ink Trail stays
const INK_CAP = 40; // points of the stroke alive at once
const INK_STEP = 8; // units the hero walks between two points
const FEET = 28; // units from the hero's centre down to the feet

export function createFx(seed = 7) {
  return { rng: createRng(seed), particles: [], decals: [], numbers: [], bursts: [], explosions: [], debris: [], shards: [], ink: [], trauma: 0 };
}

// Pushes onto a capped list; when full, the oldest item is dropped to make room.
function pushCapped(list, cap, item) {
  if (list.length >= cap) list.shift();
  list.push(item);
}

function addTrauma(fx, amount) {
  fx.trauma = Math.min(1, fx.trauma + amount);
}

function spawnParticle(fx, x, y, color, chip) {
  if (fx.particles.length >= PARTICLE_CAP) return;
  const rng = fx.rng;
  const angle = rng.range(0, Math.PI * 2);
  const speed = chip ? rng.range(120, 220) : rng.range(60, 180);
  fx.particles.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    t: 0,
    life: rng.range(0.3, 0.7),
    color,
    size: chip ? rng.range(2, 3) : rng.range(3, 6),
    spin: rng.range(-8, 8),
    chip,
  });
}

// Magenta dust, or a bone chip when chip is true, at a point (the boss, or her death spot).
function spawnBossParticle(fx, at, chip) {
  const color = chip ? BONE : fx.rng.pick([BOSS_COLORS.hi, BOSS_COLORS.base]);
  spawnParticle(fx, at.x, at.y, color, chip);
}

// One loose piece of a puppet that died: it flies out of the centre in a random direction, spins, falls and fades.
function spawnDebris(fx, e, id) {
  const rng = fx.rng;
  const angle = rng.range(0, Math.PI * 2);
  const speed = rng.range(80, 160);
  fx.debris.push({
    type: e.enemyType,
    id,
    x: e.x,
    y: e.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed - DEBRIS_POP,
    rot: 0,
    spin: rng.range(-8, 8),
    facing: e.facing ?? 1,
    scale: e.scale ?? 1,
    t: 0,
  });
}

// Bone Burst effect: splinters fly out of the dead foe. With reduced motion they stay put, as a small star.
function spawnShards(fx, e, still) {
  const rng = fx.rng;
  const turn = rng.range(0, Math.PI * 2);
  for (let i = 0; i < SHARDS_PER_KILL; i++) {
    const angle = turn + (i * Math.PI * 2) / SHARDS_PER_KILL + rng.range(-0.5, 0.5);
    const speed = still ? 0 : rng.range(140, 240);
    const out = still ? 14 : 4;
    pushCapped(fx.shards, SHARD_CAP, {
      x: e.x + Math.cos(angle) * out,
      y: e.y + Math.sin(angle) * out,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      spin: still ? 0 : rng.range(-6, 6),
      len: rng.range(8, 17),
      t: 0,
      life: rng.range(0.3, 0.5),
    });
  }
}

// Ink Trail effect: a brush stroke under the hero's feet, one point every INK_STEP units walked, with splashes beside
// it (none with reduced motion).
export function stepTrail(fx, x, y, still = false) {
  const last = fx.ink[fx.ink.length - 1];
  if (last && Math.hypot(x - last.x, y + FEET - last.y) < INK_STEP) return;
  const rng = fx.rng;
  const splash = !still && rng.range(0, 1) < 0.3 ? [rng.range(-14, 14), rng.range(-9, 9), rng.range(1.5, 3)] : null;
  pushCapped(fx.ink, INK_CAP, { x, y: y + FEET, w: rng.range(9, 13), splash, t: 0 });
}

// debris.skip: how many of the batch's first pieces are left out, because the cap would drop them again.
function onKill(fx, e, pieces, debris, effect, still) {
  const palette = FX_COLORS[e.enemyType] ?? FX_COLORS.crawler;
  const rng = fx.rng;
  for (const id of pieces[e.enemyType] ?? []) {
    if (debris.skip > 0) debris.skip -= 1;
    else spawnDebris(fx, e, id);
  }
  if (effect === 'boneBurst') spawnShards(fx, e, still);
  const dust = effect === 'boneBurst' ? 0 : rng.int(8, 14);
  for (let i = 0; i < dust; i++) spawnParticle(fx, e.x, e.y, rng.pick(palette), false);
  const chips = rng.int(2, 4);
  for (let i = 0; i < chips; i++) spawnParticle(fx, e.x, e.y, BONE, true);
  pushCapped(fx.decals, DECAL_CAP, {
    x: e.x,
    y: e.y,
    r: rng.range(10, 18),
    color: palette[2],
    t: 0,
  });
  if (e.enemyType === 'brute' || e.elite) addTrauma(fx, TRAUMA_ADD);
}

// Turns this frame's world events into effects. Ignores events it does not draw (gem, chest, shot, ...).
// pieces: piece ids per enemy type that is drawn as a puppet; a kill of those types leaves them behind as loose pieces.
export function fxEvents(fx, events, world, { numbers = true, pieces = {}, effect = null, reducedMotion = false } = {}) {
  // The pieces this batch makes: the newest DEBRIS_CAP survive, so the first ones are not made, and the oldest pieces
  // already on the list leave before the new ones come in.
  let wanted = 0;
  for (const e of events) if (e.type === 'kill') wanted += (pieces[e.enemyType] ?? []).length;
  const debris = { skip: Math.max(0, wanted - DEBRIS_CAP) };
  fx.debris.splice(0, Math.max(0, fx.debris.length + wanted - debris.skip - DEBRIS_CAP));
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        if (!numbers) break;
        pushCapped(fx.numbers, NUMBER_CAP, {
          x: e.x + fx.rng.range(-8, 8),
          y: e.y,
          amount: e.amount,
          t: 0,
          big: e.amount >= BIG_NUMBER,
        });
        break;
      case 'kill':
        onKill(fx, e, pieces, debris, effect, reducedMotion);
        break;
      case 'playerHurt':
        addTrauma(fx, TRAUMA_ADD);
        break;
      case 'revive': // Second Chance reuses the level-up burst
      case 'levelup':
        fx.bursts.push({ x: world.player.x, y: world.player.y, t: 0 });
        break;
      case 'bossIntro':
        addTrauma(fx, 0.8);
        break;
      case 'bossPhase':
        addTrauma(fx, 0.5);
        if (world.boss) for (let i = 0; i < PHASE_BURST; i++) spawnBossParticle(fx, world.boss, false);
        break;
      case 'bossBurrow':
        for (let i = 0; i < BURROW_BURST; i++) spawnBossParticle(fx, e, false);
        break;
      case 'bossDeath':
        addTrauma(fx, 1);
        pushCapped(fx.explosions, EXPLOSION_CAP, { x: e.x, y: e.y, t: 0, next: 0, n: 0 });
        break;
      default: // bossAttack: the slam's shake comes with its ring (slamRing), so nothing here
        break;
    }
  }
}

// Ages a list by dt and removes what has expired. Items with a t field only.
function age(list, dt, life) {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].t += dt;
    if (list[i].t >= life) list.splice(i, 1);
  }
}

// gameDt moves the effects (they freeze in the micro-pause); realDt drains the trauma and times her death explosion.
export function updateFx(fx, gameDt, realDt) {
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.t += gameDt;
    if (p.t >= p.life) {
      fx.particles[i] = fx.particles[fx.particles.length - 1]; // order of particles does not matter
      fx.particles.pop();
      continue;
    }
    const drag = Math.max(0, 1 - 3 * gameDt);
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * gameDt;
    p.y += p.vy * gameDt;
  }
  // Her death: a burst every EXPLOSION_STEP until EXPLOSION_LIFE, then the explosion is removed.
  for (let i = fx.explosions.length - 1; i >= 0; i--) {
    const ex = fx.explosions[i];
    ex.t += realDt; // real time: the death fight is in slow motion, and the victory screen waits 1.5 s real
    while (ex.next < EXPLOSION_LIFE - 1e-9 && ex.next <= ex.t) {
      const chip = ex.n++ % 3 === 0; // a third of each burst is bone chips
      for (let k = 0; k < EXPLOSION_BURST; k++) spawnBossParticle(fx, ex, chip && k % 2 === 0);
      ex.next += EXPLOSION_STEP;
    }
    if (ex.t >= EXPLOSION_LIFE) fx.explosions.splice(i, 1);
  }
  for (const n of fx.numbers) n.y -= 30 * gameDt;
  age(fx.numbers, gameDt, NUMBER_LIFE);
  age(fx.decals, gameDt, DECAL_LIFE);
  age(fx.bursts, gameDt, BURST_LIFE);
  for (const d of fx.debris) {
    d.vy += DEBRIS_GRAVITY * gameDt;
    d.x += d.vx * gameDt;
    d.y += d.vy * gameDt;
    d.rot += d.spin * gameDt;
  }
  age(fx.debris, gameDt, DEBRIS_LIFE);
  age(fx.ink, gameDt, INK_LIFE);
  for (let i = fx.shards.length - 1; i >= 0; i--) {
    const s = fx.shards[i];
    s.t += gameDt;
    if (s.t >= s.life) {
      fx.shards.splice(i, 1);
      continue;
    }
    const drag = Math.max(0, 1 - 4 * gameDt);
    s.vx *= drag;
    s.vy *= drag;
    s.x += s.vx * gameDt;
    s.y += s.vy * gameDt;
  }
  fx.trauma = Math.max(0, fx.trauma - TRAUMA_DECAY * realDt);
}

// Screen offset for this frame: trauma squared times maxU, in a random direction from the fx rng.
export function shakeOffset(fx, maxU = 6) {
  if (fx.trauma <= 0) return { x: 0, y: 0 };
  const angle = fx.rng.range(0, Math.PI * 2);
  const m = fx.trauma * fx.trauma * maxU;
  return { x: Math.cos(angle) * m, y: Math.sin(angle) * m };
}
