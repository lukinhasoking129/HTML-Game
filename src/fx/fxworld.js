// Visual effects state: particles, ground decals, damage numbers, reward bursts and screen-shake trauma.
// Pure logic, no DOM. Uses its own rng and never reads or writes the game world.
import { createRng } from '../core/rng.js';
import { noise1 } from '../core/noise.js';
import { HERO } from '../data/balance.js';

export const BONE = '#f1ffd4';
const GEM_COLOR = '#3fc4c0';
export const BOSS_COLORS = { hi: '#b83a9e', base: '#872a74' }; // the Matriarch's magenta
export const NUMBER_LIFE = 0.6;
export const DECAL_LIFE = 4;
// Seconds that a level gained, a Second Chance and an opened chest are shown (render/rewardfx.js draws them).
export const BURST_LIFE = { level: 0.68, revive: 1.14, chest: 1.08 };
const BURST_CAP = 6;
const CHEST_AWAY = 52; // units from the hero to the chest that opens behind him; a big one is farther
const BIG_CHEST_AWAY = 68;
export const DEBRIS_LIFE = 1.1; // seconds a loose puppet piece stays visible

export const IMPACT_LIFE = 0.17; // seconds the mark of a blow stays on the foe
const IMPACT_CAP = 60;
const IMPACT_WEAPONS = new Set(['clawSwipe', 'gazeBeam', 'boneOrbit', 'tentacleLash', 'bloodNova', 'boneHarpoon']); // the pools mark the floor

// Seconds that a Spitter's flash at the mouth, a splash on the hero and a splash on the floor stay.
export const SPIT_LIFE = { muzzle: 0.2, hit: 0.34, miss: 1 };
const SPIT_CAP = 60;

export const SLAM_LIFE = 2.6; // seconds the floor she broke stays broken
export const SHUT_LIFE = 0.28; // seconds her gaze takes to shut after a sweep
export const BOSS_DEATH_LIFE = 5; // seconds of real time from her death until the last of her is gone
const SLAM_TRAUMA = 0.35;
const PUSH_TRAUMA = 0.35; // the Second Chance pushes the foes away

export const BLAST_LIFE = 0.75; // seconds the bomb's wave takes to leave the screen
const BLAST_TRAUMA = 0.8;

const PARTICLE_CAP = 800;
const DECAL_CAP = 80;
const CROWD = 14; // stains on the floor from which a death leaves less behind, so a massacre does not hide the fight
const CROWD_LIFE = 2.2; // seconds its stain stays then
const NUMBER_CAP = 60;
const EXPLOSION_CAP = 4;
const TRAUMA_ADD = 0.3;
const BRUTE_TRAUMA_CAP = 0.45; // brutes die in groups late in a run: alone they never shake the screen harder than this
const ELITE_TRAUMA = 0.5;
const SHAKE_HZ = 14; // how many times a second the shake changes its mind: slow enough to read as a blow, not as a buzz
const SHAKE_MAX = 14; // units the screen moves at full trauma
export const HURT_LIFE = 0.45; // seconds the red edge stays on the side a blow came from
const HURT_CAP = 4;
const HURT_JOIN = 0.6; // radians: a blow from about the same side feeds the edge that is already lit
const GEM_SPARKS = 2; // sparks per crystal that reaches the hero
const TRAUMA_DECAY = 1.5; // per real second
const BIG_NUMBER = 50;
const PHASE_BURST = 16; // particles when she changes phase
const BURROW_BURST = 16; // particles where she sinks
const DEBRIS_CAP = 150; // loose pieces alive at once; the oldest go first
const SHARD_CAP = 240; // bone splinters of the Bone Burst effect alive at once
const SHARDS_PER_KILL = 5;
export const INK_LIFE = 1; // seconds a piece of the Ink Trail stays
const INK_CAP = 40; // points of the stroke alive at once
const INK_STEP = 8; // units the hero walks between two points
const FEET = 28; // units from the hero's centre down to the feet
export const CRACK_COLOR = '#0d0a0c';
export const EARTH_COLORS = ['#6b5040', '#8a6a50']; // clods flung up when she sinks or rises
export const DUST_COLOR = '#7a6a60';
const EARTH_BURST = 18; // clods per sink
const EARTH_GRAVITY = 600; // units per second squared, on the clods only
const RISE_RING = 14; // dust clouds round her when she rises
const RISE_DOWN = 78; // how far under the disc's middle the floor breaks when she rises, so her body does not hide it
const RISE_DUST = [158, 56]; // the ellipse they start on, round the broken floor
const SINK_DUST = [140, 48]; // the same round the hole she leaves
const HOLE_DOWN = 112; // from her centre down to the hole she sinks into and comes out of
const BURROW_TRAUMA = 0.25;
const RISE_TRAUMA = 0.45;
const MOUND_LAST = 0.15; // a brood mound stays this long after the prep ends
const BROOD_EARTH = 5; // clods per brood birth, at each point
const BROOD_TRAUMA = 0.15; // once per birth, not per point

export function createFx(seed = 7) {
  return { rng: createRng(seed), particles: [], decals: [], numbers: [], bursts: [], blasts: [], explosions: [], gazes: [], debris: [], shards: [], ink: [], impacts: [], spits: [], hurts: [], trauma: 0, shakeT: 0 };
}

// Pushes onto a capped list; when full, the oldest item is dropped to make room.
function pushCapped(list, cap, item) {
  if (list.length >= cap) list.shift();
  list.push(item);
}

// cap: how far this kind of event may push the trauma; one already above it is left alone.
function addTrauma(fx, amount, cap = 1) {
  fx.trauma = Math.max(fx.trauma, Math.min(cap, fx.trauma + amount));
}

// The hero is hurt: the shake grows with the share of his life the blow took. It does not add up, so a crowd of Crawlers
// nibbling at him does not shake the screen all the time. The edge of the screen lights on the side the blow came from.
function onHurt(fx, e, world) {
  const share = (e.amount ?? 0) / (world.heroStats?.maxHp ?? HERO.maxHp);
  const shake = Math.min(0.6, 0.15 + 2.2 * share);
  addTrauma(fx, shake, shake);
  const ang = Number.isFinite(e.x) ? Math.atan2(e.y - world.player.y, e.x - world.player.x) : null;
  const k = Math.min(1, 0.12 + 5 * share);
  const lit = fx.hurts.find((h) => (h.ang === null || ang === null ? h.ang === ang : Math.abs(Math.atan2(Math.sin(h.ang - ang), Math.cos(h.ang - ang))) < HURT_JOIN));
  if (!lit) pushCapped(fx.hurts, HURT_CAP, { ang, k, t: 0 });
  else Object.assign(lit, { k: Math.max(k, lit.k * (1 - lit.t / HURT_LIFE)), t: 0 });
}

// A crystal reaches the hero: a couple of sparks in its colour.
function spawnGemSparks(fx, e, p) {
  const rng = fx.rng;
  for (let i = 0; i < GEM_SPARKS && fx.particles.length < PARTICLE_CAP; i++) {
    const angle = rng.range(-Math.PI, 0); // upward
    const speed = rng.range(70, 130);
    fx.particles.push({
      x: p.x + rng.range(-10, 10),
      y: p.y + rng.range(-6, 14),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      t: 0,
      life: rng.range(0.22, 0.36),
      color: e.value >= 5 && e.value < 20 ? BONE : GEM_COLOR,
      size: rng.range(2.5, 4),
    });
  }
}

function spawnParticle(fx, x, y, color) {
  if (fx.particles.length >= PARTICLE_CAP) return;
  const rng = fx.rng;
  const angle = rng.range(0, Math.PI * 2);
  const speed = rng.range(60, 180);
  fx.particles.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    t: 0,
    life: rng.range(0.3, 0.7),
    color,
    size: rng.range(3, 6),
  });
}

// Magenta dust at a point.
function spawnBossParticle(fx, at) {
  spawnParticle(fx, at.x, at.y, fx.rng.pick([BOSS_COLORS.hi, BOSS_COLORS.base]));
}

// One loose piece of a puppet that died: the blow (ang) throws it in one short hop, and it lands lying down. It tips over
// on the way but never spins. dx, dy: how far it goes; hop: how high; fly: seconds in the air, longer for a higher hop;
// tilt: how much it tips, in radians; side: which way, for a piece from the middle of the body.
function spawnDebris(fx, e, id, ang, still) {
  const rng = fx.rng;
  const angle = ang + rng.range(-1.3, 1.3);
  const reach = rng.range(24, 58);
  const hop = rng.range(16, 44);
  fx.debris.push({
    type: e.enemyType,
    id,
    x: e.x,
    y: e.y,
    dx: Math.cos(angle) * reach,
    dy: Math.sin(angle) * reach,
    hop,
    fly: 0.32 + hop * 0.004,
    tilt: rng.range(0.3, 0.9),
    side: rng.pick([-1, 1]),
    facing: e.facing ?? 1,
    scale: e.scale ?? 1,
    elite: e.elite === true, // it falls in the elite's colours
    still, // reduced motion: it is on the floor at once
    t: 0,
  });
}

// Clods of earth thrown up and pulled down by gravity. They are plain particles with a g field.
function spawnEarth(fx, x, y, n) {
  const rng = fx.rng;
  for (let i = 0; i < n && fx.particles.length < PARTICLE_CAP; i++) {
    const angle = rng.range(-Math.PI * 0.9, -Math.PI * 0.1); // upward, the y axis points down
    const speed = rng.range(160, 300);
    fx.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      t: 0,
      life: rng.range(0.6, 0.9),
      color: rng.pick(EARTH_COLORS),
      size: rng.range(4, 8), // the side of the square
      rot: 0, // a clod turns: rot and spin are read only on clods
      spin: rng.range(-8, 8),
      g: EARTH_GRAVITY,
    });
  }
}

// Dust clouds of cut paper: they burst out, roll away from the point and shrink to nothing. ring [rx, ry]: they start on that
// ellipse round the point, which reads as a circle on the floor. With reduced motion they stay where they are and only fade.
function spawnDust(fx, x, y, n, still, ring = null, size = [34, 56]) {
  const rng = fx.rng;
  const [rx, ry] = ring ?? [0, 0];
  const angles = Array.from({ length: n }, (_, i) => (ring ? (i / n) * Math.PI * 2 + rng.range(-0.12, 0.12) : rng.range(0, Math.PI * 2)));
  angles.sort((a, b) => Math.sin(a) - Math.sin(b)); // the far ones first, so the near ones lie over them
  for (const a of angles) {
    if (fx.particles.length >= PARTICLE_CAP) return;
    const near = ring ? rng.range(0.9, 1.1) : 0;
    const speed = still ? 0 : rng.range(40, 90);
    fx.particles.push({
      x: x + Math.cos(a) * rx * near,
      y: y + Math.sin(a) * ry * near,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed * 0.5,
      t: 0,
      life: rng.range(0.7, 1.0),
      color: DUST_COLOR,
      size: rng.range(size[0], size[1]), // the radius of the cloud
      puff: true,
      back: ring !== null && Math.sin(a) < -0.25, // on the far side of the ring: drawn behind her
      look: rng.int(0, 1) + (Math.cos(a) < 0 ? 2 : 0), // which cloud: the last two roll to the left
      grow: still ? 0 : 0.35, // the radius grows by this share of itself while it rolls
    });
  }
}

// Cracks in the floor: n zigzags of span[0] to span[1] units (60 to 140 by default) from the point, kept as one decal with
// their points fixed here.
function spawnCracks(fx, x, y, n, span = [60, 140]) {
  const rng = fx.rng;
  const lines = [];
  for (let i = 0; i < n; i++) {
    let ang = rng.range(0, Math.PI * 2);
    const len = rng.range(span[0], span[1]);
    const segs = rng.int(3, 4);
    const pts = [x, y];
    let px = x;
    let py = y;
    for (let s = 0; s < segs; s++) {
      ang += rng.range(-0.6, 0.6);
      px += (Math.cos(ang) * len) / segs;
      py += (Math.sin(ang) * len) / segs;
      pts.push(px, py);
    }
    lines.push(pts);
  }
  pushCapped(fx.decals, DECAL_CAP, { kind: 'crack', x, y, lines, w: rng.range(3, 4), t: 0 });
}

// The floor broken by her blow (render/bossfx.js draws it).
function spawnSlam(fx, e, still, down = 0) {
  pushCapped(fx.decals, DECAL_CAP, { kind: 'slam', x: e.x, y: e.y + down, seed: Math.abs(Math.round(e.x * 3 + e.y)), still, life: SLAM_LIFE, t: 0 });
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

// A Spitter's shot: the flash at the mouth, or the splash at its end. Nothing here comes from the rng.
function pushSpit(fx, kind, e, still) {
  const seed = Math.abs(Math.round(e.x * 3 + e.y));
  pushCapped(fx.spits, SPIT_CAP, { kind, x: e.x, y: e.y, ang: e.ang ?? 0, facing: e.facing ?? 1, scale: e.scale ?? 1, seed, still, life: SPIT_LIFE[kind], t: 0 });
}

// A level, a Second Chance or a chest. The first two stay on the hero, so a new one takes the place of the last; a chest
// opens on the floor behind him, and the gold runs after him.
function pushBurst(fx, kind, p, still, big = false) {
  const chest = kind === 'chest';
  if (!chest) fx.bursts = fx.bursts.filter((b) => b.kind !== kind);
  const side = p.facing > 0 ? -1 : 1;
  pushCapped(fx.bursts, BURST_CAP, {
    kind,
    x: chest ? p.x + side * (big ? BIG_CHEST_AWAY : CHEST_AWAY) : p.x,
    y: chest ? p.y + FEET : p.y,
    side,
    big,
    still,
    life: BURST_LIFE[kind],
    t: 0,
  });
}

// The pieces a dead foe leaves whole. The flyer's wings do not: they come down in scraps (render/deathfx.js).
const TORN = { flyer: ['wing_l', 'wing_r'] };
const wholePieces = (pieces, type) => (pieces[type] ?? []).filter((id) => !TORN[type]?.includes(id));

// debris.skip: how many of the batch's first pieces are left out, because the cap would drop them again.
// The death itself is one decal, drawn by kind of foe in render/deathfx.js: air is false when Bone Burst takes the place
// of the splash.
function onKill(fx, e, player, pieces, debris, effect, still) {
  const ang = player ? Math.atan2(e.y - player.y, e.x - player.x) : 0;
  for (const id of wholePieces(pieces, e.enemyType)) {
    if (debris.skip > 0) debris.skip -= 1;
    else spawnDebris(fx, e, id, ang, still);
  }
  if (effect === 'boneBurst' || e.elite) spawnShards(fx, e, still);
  const crowd = fx.decals.filter((d) => d.kind === 'death').length;
  pushCapped(fx.decals, DECAL_CAP, {
    kind: 'death',
    type: e.enemyType,
    x: e.x,
    y: e.y,
    ang,
    seed: Math.abs(Math.round(e.x * 3 + e.y)),
    scale: e.elite ? e.scale ?? 1 : 1,
    air: effect !== 'boneBurst',
    scraps: e.enemyType === 'flyer' ? (crowd > CROWD ? 2 : 4) : 0, // bits of torn wing
    life: crowd > CROWD ? CROWD_LIFE : DECAL_LIFE,
    still,
    t: 0,
  });
  if (e.elite) addTrauma(fx, ELITE_TRAUMA);
  else if (e.enemyType === 'brute') addTrauma(fx, TRAUMA_ADD, BRUTE_TRAUMA_CAP);
}

// Turns this frame's world events into effects. Ignores events it does not draw (chest, claw, ...).
// pieces: piece ids per enemy type that is drawn as a puppet; a kill of those types leaves them behind as loose pieces.
export function fxEvents(fx, events, world, { numbers = true, pieces = {}, effect = null, reducedMotion = false } = {}) {
  // The pieces this batch makes: the newest DEBRIS_CAP survive, so the first ones are not made, and the oldest pieces
  // already on the list leave before the new ones come in.
  let wanted = 0;
  for (const e of events) if (e.type === 'kill') wanted += wholePieces(pieces, e.enemyType).length;
  const debris = { skip: Math.max(0, wanted - DEBRIS_CAP) };
  fx.debris.splice(0, Math.max(0, fx.debris.length + wanted - debris.skip - DEBRIS_CAP));
  for (const e of events) {
    switch (e.type) {
      case 'hit':
        // The mark takes nothing from the rng, so the rest of the effects stay the same with or without it.
        if (IMPACT_WEAPONS.has(e.weaponId)) {
          const ang = Math.atan2(e.y - world.player.y, e.x - world.player.x);
          pushCapped(fx.impacts, IMPACT_CAP, { kind: e.weaponId, x: e.x, y: e.y, ang, seed: Math.round(e.x * 3 + e.y), t: 0 });
        }
        if (!numbers) break;
        pushCapped(fx.numbers, NUMBER_CAP, {
          x: e.x + fx.rng.range(-8, 8),
          y: e.y,
          amount: e.amount,
          t: 0,
          big: e.amount >= BIG_NUMBER || e.crit === true,
          ...(e.crit ? { crit: true } : {}),
        });
        break;
      case 'broodBurst': // one mark per eye, where it burst, not one per foe
        pushCapped(fx.impacts, IMPACT_CAP, { kind: e.great ? 'ravenousBrood' : 'broodEyes', x: e.x, y: e.y, ang: 0, seed: Math.round(e.x * 3 + e.y), t: 0 });
        break;
      case 'kill':
        onKill(fx, e, world.player, pieces, debris, effect, reducedMotion);
        break;
      case 'shot':
        pushSpit(fx, 'muzzle', e, reducedMotion);
        break;
      case 'shotEnd': // a hit stays on the hero while he walks, so its place is kept from his
        pushSpit(fx, e.hit ? 'hit' : 'miss', e.hit ? { ...e, x: e.x - world.player.x, y: e.y - world.player.y } : e, reducedMotion);
        break;
      case 'playerHurt':
        onHurt(fx, e, world);
        break;
      case 'gem':
        if (!reducedMotion) spawnGemSparks(fx, e, world.player);
        break;
      case 'revive':
        pushBurst(fx, 'revive', world.player, reducedMotion);
        break;
      case 'revivePush': // his arms fling the foes away
        if (!reducedMotion) addTrauma(fx, PUSH_TRAUMA);
        break;
      case 'levelup':
        pushBurst(fx, 'level', world.player, reducedMotion);
        break;
      case 'item':
        if (e.kind === 'chest' || e.kind === 'bigChest') pushBurst(fx, 'chest', world.player, reducedMotion, e.kind === 'bigChest');
        break;
      case 'bomb':
        fx.blasts.push({ x: e.x, y: e.y, still: reducedMotion, life: BLAST_LIFE, t: 0 });
        if (numbers && e.bossHit) pushCapped(fx.numbers, NUMBER_CAP, { ...e.bossHit, t: 0, big: true });
        if (!reducedMotion) addTrauma(fx, BLAST_TRAUMA);
        break;
      case 'bossIntro':
        addTrauma(fx, 0.8);
        break;
      case 'bossPhase':
        addTrauma(fx, 0.5);
        if (world.boss) for (let i = 0; i < PHASE_BURST; i++) spawnBossParticle(fx, world.boss);
        break;
      case 'bossBurrow':
        for (let i = 0; i < BURROW_BURST; i++) spawnBossParticle(fx, e);
        spawnCracks(fx, e.x, e.y, fx.rng.int(7, 9));
        spawnDust(fx, e.x, e.y + HOLE_DOWN, fx.rng.int(10, 14), reducedMotion, SINK_DUST);
        if (!reducedMotion) {
          spawnEarth(fx, e.x, e.y, EARTH_BURST);
          addTrauma(fx, BURROW_TRAUMA);
        }
        break;
      case 'sweepEnd':
        fx.gazes.push({ x: e.x, y: e.y, angle: e.angle, dir: e.dir, len: e.len, width: e.width, life: SHUT_LIFE, t: 0 });
        break;
      case 'bossSlam':
        spawnSlam(fx, e, reducedMotion);
        if (!reducedMotion) addTrauma(fx, SLAM_TRAUMA);
        break;
      case 'bossEmerge':
        spawnSlam(fx, e, reducedMotion, RISE_DOWN);
        spawnDust(fx, e.x, e.y + HOLE_DOWN, RISE_RING, reducedMotion, RISE_DUST);
        if (!reducedMotion) addTrauma(fx, RISE_TRAUMA);
        break;
      case 'broodPrep':
        for (const pt of e.points) {
          pushCapped(fx.decals, DECAL_CAP, { kind: 'mound', x: pt.x, y: pt.y, life: e.time + MOUND_LAST, t: 0 });
          spawnCracks(fx, pt.x, pt.y, 3, [20, 40]);
        }
        break;
      case 'broodBirth':
        for (const pt of e.points) {
          if (!reducedMotion) spawnEarth(fx, pt.x, pt.y, BROOD_EARTH);
          spawnDust(fx, pt.x, pt.y, 2, reducedMotion, null, [13, 19]);
        }
        if (!reducedMotion) addTrauma(fx, BROOD_TRAUMA);
        break;
      case 'bossDeath':
        addTrauma(fx, 1);
        pushCapped(fx.explosions, EXPLOSION_CAP, { x: e.x, y: e.y, facing: e.facing ?? 1, still: reducedMotion, t: 0 });
        break;
      default: // bossAttack: the slam's shake comes with its blow (bossSlam), so nothing here
        break;
    }
  }
}

// Ages a list by dt and removes what has expired. Items with a t field; an item with its own life field uses that.
function age(list, dt, life) {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].t += dt;
    if (list[i].t >= (list[i].life ?? life)) list.splice(i, 1);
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
    if (p.g) p.vy += p.g * gameDt; // only the clods of earth fall
    if (p.rot !== undefined) p.rot += p.spin * gameDt;
    const drag = Math.max(0, 1 - 3 * gameDt);
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * gameDt;
    p.y += p.vy * gameDt;
  }
  // Her death (render/bossfx.js draws it).
  for (let i = fx.explosions.length - 1; i >= 0; i--) {
    const ex = fx.explosions[i];
    ex.t += realDt; // real time: the death fight is in slow motion, and the victory screen waits 1.5 s real
    if (ex.t >= BOSS_DEATH_LIFE) fx.explosions.splice(i, 1);
  }
  for (const n of fx.numbers) n.y -= 30 * gameDt;
  age(fx.numbers, gameDt, NUMBER_LIFE);
  age(fx.decals, gameDt, DECAL_LIFE);
  age(fx.bursts, gameDt, 0);
  age(fx.blasts, gameDt, BLAST_LIFE);
  age(fx.debris, gameDt, DEBRIS_LIFE);
  age(fx.ink, gameDt, INK_LIFE);
  age(fx.impacts, gameDt, IMPACT_LIFE);
  age(fx.spits, gameDt, 0);
  age(fx.gazes, gameDt, SHUT_LIFE);
  age(fx.hurts, realDt, HURT_LIFE);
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
  fx.shakeT += realDt;
}

// Screen offset for this frame: up to trauma squared times maxU on each axis. It follows a smooth noise in time, so the
// screen swings instead of jumping to a new place every frame.
export function shakeOffset(fx, maxU = SHAKE_MAX) {
  if (fx.trauma <= 0) return { x: 0, y: 0 };
  const m = fx.trauma * fx.trauma * maxU;
  return { x: noise1(fx.shakeT * SHAKE_HZ, 1) * m, y: noise1(fx.shakeT * SHAKE_HZ, 2) * m };
}
