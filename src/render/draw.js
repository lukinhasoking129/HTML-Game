// Draws one frame: floor, pools, gems and pickups, actors sorted by y, shots, orbit shards, effects, hero health bar. Browser only.
import { ENEMIES, ELITE } from '../data/enemies.js';
import { ITEMS } from '../data/items.js';
import { BOSS } from '../data/boss.js';
import { heroPose, enemyPose } from './pose.js';
import { heroPuppetPose, tipPose, HERO_HURT_TIME, SWIPE_TIME } from './heropose.js';
import { bossDeathPose, bossPuppetPose, HURT_TIME } from './bosspose.js';
import { hurtBody, PUPPET_PERIOD } from './puppetpose.js';
import { frameIndex, FRAMES, WINDUP_FRAMES, windupProgress, windupWhite, drawRig, activePassives } from './puppet.js';
import { shakeOffset, BONE, BOSS_COLORS, DECAL_LIFE, NUMBER_LIFE, HURT_LIFE, DEBRIS_LIFE, INK_LIFE, CRACK_COLOR } from '../fx/fxworld.js';
import { offscreenArrow } from './indicator.js';
import { createRng } from '../core/rng.js';
import { gemGrowth } from '../core/camera.js';
import { drawBeam, drawClaw, drawImpact, drawLashes, drawNova, drawPool, drawShardTrail, lashFeet } from './weaponfx.js';
import { drawFlame, ELITES } from './elitefx.js';
import { drawShot, drawSpit, drawSwell, SHOT_REACH } from './shotfx.js';
import { drawDeathAir, drawDeathFloor, deathReach, prepareDeaths } from './deathfx.js';
import { drawCharge, drawDeathPool, drawGush, drawSlamAir, drawSlamFloor, drawSlamWarn, drawSocket, drawSweep, drawSweepEnd, drawSweepWarn, BOSS_DEATH } from './bossfx.js';
import { drawHeroDeath } from './herodeath.js';
import { drawRewardAir, drawRewardBehind, drawRewardFloor } from './rewardfx.js';
import { drawBombGlow, drawBlast } from './bombfx.js';
import { drawBroodEye, drawHarpoon } from './thrownfx.js';
import { drawChestArrow, drawChestMark, drawChestRays } from './chestfx.js';
import { BOSS_GROUND, SHOT_LIFT, coverAlpha, drawAtmosphere, floorOf, noAtmosphere } from './atmosphere.js';
import { cutToShaft, lightAt, shaftNear } from './lightshaft.js';
import { LIGHT_STEPS, lightStep, litImage, litPiece, newLitFrame, paintLit } from './lit.js';
import { HERO } from '../data/balance.js';
import { WEAPONS } from '../data/weapons.js';

const FLOOR_TILE = 256; // world units
const SCYTHE_AT = 5; // the Sharp Bone level whose piece on the hero is the scythe
const BODY_X = 7; // units from the middle of his body to the middle of the sprite, which also holds the claw
const HERO_EYE_X = 0.4; // fraction of the sprite width where the eye (pivot) sits
const actors = []; // reused each frame
const blink = { next: -1, until: -1, last: 0 };
const enemyPoseOut = {}; // reused each frame, filled by enemyPose
const heroPoseOut = {}; // reused each frame, filled by heroPose
const hurtOut = { dx: 0, dy: 0, rot: 0 }; // reused each frame, filled by hurtBody

const randomGap = () => 3 + Math.random() * 2;

// Blink for 120 ms every 3 to 5 s. Render-only state, so it lives here and not in the world.
function heroBlinking(t) {
  if (t < blink.last) blink.next = blink.until = -1; // a new run or the title restarted animT
  blink.last = t;
  if (blink.next < 0) blink.next = t + randomGap();
  if (t >= blink.next) {
    blink.until = t + 0.12;
    blink.next = t + randomGap();
  }
  return t < blink.until;
}

// Draws a pre-rendered canvas centred on a screen point.
const drawCentred = (ctx, c, x, y) => ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2));

// True when a circle of radius r around a canvas point misses the canvas, so its draw call can be skipped.
const offCanvas = (x, y, r, cw, ch) => x + r < 0 || x - r > cw || y + r < 0 || y - r > ch;

// The elite's flame behind it, placed from the feet; the baked rim of this frame goes between the flame's black
// edge and its colour. Without a rig (the pieces did not load) there is a flame and no rim.
function drawEliteFlame(ctx, e, rig, puppets, c, x, y, zd, still, t) {
  if (!ELITES[e.type]) return;
  const h = rig ? c.spriteH : c.height;
  const [vx, vy, vw, vh] = rig?.viewBox ?? ELITES[e.type].viewBox;
  const k = h / vh;
  const place = () => ctx.setTransform(e.facing, 0, 0, 1, x - (vx + vw / 2) * k * e.facing, y + h / 2 - (vy + vh) * k);
  drawFlame(ctx, e.type, t + e.phase, still, zd, place, rig?.rim && (() => drawPuppet(ctx, e, rig, puppets.cache.rim(rig, c), x, y, still)));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// Paints the elites' images ahead, one per call, so the first elite does not drop frames: of each frame of a foe its
// colours, then its rim, then its white flash. Like prepareDeaths, each is drawn once, one pixel wide. It starts over for a
// new zoom or cache.
const elitesReady = { cache: null, zoom: 0, still: false, n: 0 };
function prepareElites(ctx, puppets, cache, zoom, still) {
  if (!puppets?.elites?.size) return;
  const r = elitesReady;
  if (r.cache !== puppets.cache || r.zoom !== zoom || r.still !== still) Object.assign(r, { cache: puppets.cache, zoom, still, n: 0 });
  const rigs = [...puppets.elites.values()];
  const step = r.n % 3;
  const nth = Math.floor(r.n / 3);
  const rig = rigs[nth % rigs.length];
  const i = Math.floor(nth / rigs.length); // the walk frames first, then the wind-up of the foe that shoots
  if (i >= FRAMES + WINDUP_FRAMES) return;
  r.n++;
  const winding = i >= FRAMES;
  if (winding && !ENEMIES[rig.type].shot) return;
  const h = enemyWorldH(cache, rig.type) * ELITE.scale[rig.type] * tallOf(rig);
  const of = (white) => (winding ? r.cache.windup(rig, (i - FRAMES) / (WINDUP_FRAMES - 1), h, zoom, white) : r.cache.frame(rig, i, h, zoom, white, still));
  ctx.drawImage(step === 1 ? r.cache.rim(rig, of(false)) : of(step === 2), 0, 0, 1, 1);
}

// Paints the foes' images in the light of a shaft ahead, one per call, so the first crowd in one does not flicker.
const litReady = { cache: null, zoom: 0, still: false, n: 0 };
function prepareLit(ctx, puppets, cache, zoom, still) {
  if (!puppets?.rigs?.size) return;
  const r = litReady;
  if (r.cache !== puppets.cache || r.zoom !== zoom || r.still !== still) Object.assign(r, { cache: puppets.cache, zoom, still, n: 0 });
  const rigs = [...puppets.rigs.values()].filter((rig) => ENEMIES[rig.type] && rig.type !== 'matriarch');
  if (r.n >= rigs.length * FRAMES * LIGHT_STEPS) return;
  const rig = rigs[Math.floor(r.n / (FRAMES * LIGHT_STEPS))];
  const c = r.cache.frame(rig, Math.floor(r.n / LIGHT_STEPS) % FRAMES, enemyWorldH(cache, rig.type), zoom, false, still);
  ctx.drawImage(paintLit(c, (r.n++ % LIGHT_STEPS) + 1), 0, 0, 1, 1);
}

// The Spitter's flashes and splashes of one kind (fx.spits).
function drawSpits(ctx, fx, kind, toX, toY, zd, cw, ch) {
  for (const sp of fx.spits) {
    if (sp.kind !== kind) continue;
    const x = toX(sp.x);
    const y = toY(sp.y);
    if (!offCanvas(x, y, SHOT_REACH * sp.scale * zd, cw, ch)) drawSpit(ctx, sp, x, y, zd);
  }
}

// A puppet is drawn as its baked walk frame at the feet, like a sprite. A hit turns the whole frame around the root
// pivot and moves it; the head shake of the pose is not baked in, so only the body moves.
function drawPuppet(ctx, e, rig, c, x, y, reducedMotion, sx = 1, sy = 1) {
  // The baked frame has margins around the sprite box (padX each side, padTop above, padBottom below); the feet are at the box's bottom centre.
  ctx.setTransform(e.facing * sx, 0, 0, sy, x, y + c.spriteH / 2);
  if (!(e.hurtT > 0)) {
    ctx.drawImage(c, -c.width / 2, c.padBottom - c.height);
    return;
  }
  const body = hurtBody(e.type, e.hurtT, reducedMotion, hurtOut);
  const [vx, vy, vw, vh] = rig.viewBox;
  const k = c.spriteH / vh; // device px per viewBox unit
  const px = c.padX + (rig.root.pivot[0] - vx) * (c.spriteW / vw); // the root pivot, in the frame's px
  const py = c.padTop + (rig.root.pivot[1] - vy) * k;
  ctx.translate(-c.width / 2 + px + body.dx * k, c.padBottom - c.height + py + body.dy * k);
  ctx.rotate(body.rot);
  ctx.translate(-px, -py);
  ctx.drawImage(c, 0, 0);
}

const BOSS_GLOW = 0.62; // how much brighter the full light of a shaft makes her

let scratch = null; // the Matriarch alone, to light her

// She is wider than a shaft and made of pieces that overlap, so she is drawn apart, cut to the shape of the shaft, and that
// is added on. e: her; x, y: px of her middle; size: px across that she fits in; paint(g, x, y): draws her.
function lightBoss(ctx, e, x, y, size, zd, paint) {
  const r = BOSS.height / 2;
  const floor = e.y + BOSS_GROUND;
  if (!shaftNear(e.x - r, e.x + r, floor)) return;
  scratch ??= document.createElement('canvas');
  if (scratch.width !== size) {
    scratch.width = size;
    scratch.height = size;
  }
  const g = scratch.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  const c = size / 2;
  paint(g, c, c);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const light = cutToShaft(g, e.x - r, e.x + r, floor, (wx) => c + (wx - e.x) * zd, (wy) => c + (wy - e.y) * zd, zd);
  // Added on, it multiplies her colours: her black outline stays black.
  ctx.globalAlpha = BOSS_GLOW * light;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(scratch, x - c, y - c);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

// Drawn height in world units: the data height when the enemy has one (the Matriarch), else her sprite's.
// An elite's drawing is taller than the plain foe's and on the same scale: how much taller, and the y that keeps its feet
// where the plain one's are. h: its height in px.
const tallOf = (rig) => rig?.tall ?? 1;
const feetY = (rig, y, h) => (rig?.tall ? y + (h / rig.tall - h) / 2 + ((rig.foot ?? 0) * h) / rig.viewBox[3] : y);

function enemyWorldH(cache, type) {
  return ENEMIES[type].height ?? cache.worldSize(ENEMIES[type].sprite).h;
}

// Foe sprite at its size (elites are bigger), mirrored by facing, with a per-type motion pose.
// Spitters flash white once as their windup starts. The pivot is the feet, like the hero's.
// A type with a puppet rig (puppets.rigs) is drawn as its walk frame instead, and its own pose is in the frame.
// The Matriarch (puppets.boss) is drawn live from her pieces; bossState is trackBossTimers' state for this frame.
// now is world.time: a brood crawler jumps out of the ground for BIRTH_TIME after its birth (none with reducedMotion).
export function drawEnemy(ctx, e, cache, zoom, zd, toX, toY, t, cw, ch, puppets, reducedMotion, bossState, now = 0) {
  const name = ENEMIES[e.type].sprite;
  const shot = ENEMIES[e.type].shot;
  const winding = e.windup ? windupProgress(e.shotT, shot.every, shot.windup) : 1;
  const white = e.flash > 0 || (e.windup && windupWhite(winding));
  const rig = (e.elite && puppets?.elites?.get(e.type)) || puppets?.rigs.get(e.type);
  const worldH = enemyWorldH(cache, e.type) * e.scale * tallOf(rig);
  let c;
  if (rig && e.windup) {
    c = puppets.cache.windup(rig, winding, worldH, zoom, white);
  } else if (rig) {
    c = puppets.cache.frame(rig, frameIndex(t, e.phase, PUPPET_PERIOD[e.type], FRAMES), worldH, zoom, white, reducedMotion);
  } else {
    c = cache.get(name, worldH, zoom, white);
  }
  const x = Math.round(toX(e.x));
  const middle = Math.round(toY(e.y));
  const y = Math.round(feetY(rig, middle, c.spriteH));
  // Reach from the centre: the feet pivot is half a sprite below it, and the rotated sprite stays inside its diagonal; an elite's frame has room for its long limbs and most of its flame.
  if (offCanvas(x, y, Math.hypot(c.width, c.height) + c.height / 2 + 8 + 4 * zd, cw, ch)) return;
  const [jx, jy] = birthScale(e, now, reducedMotion);
  if (e.elite) drawEliteFlame(ctx, e, rig, puppets, c, x, y, zd, reducedMotion, t);
  if (rig) {
    drawPuppet(ctx, e, rig, white ? c : litImage(c, lightAt(e.x, floorOf(e))), x, y, reducedMotion, jx, jy);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (e.windup) drawSwell(ctx, e, winding, x, middle, zd);
    return;
  }
  if (e.type === 'matriarch' && puppets?.boss && bossState) {
    const pose = bossPuppetPose(t, bossState);
    drawBossPuppet(ctx, puppets, pose, x, y, e.facing, c, worldH, zoom, white);
    if (!white && !(pose.sink > 0)) lightBoss(ctx, e, x, y, Math.ceil(c.height * 1.8), zd, (g, gx, gy) => drawBossPuppet(g, puppets, pose, gx, gy, e.facing, c, worldH, zoom, false));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  const pose = enemyPose(e.type, t, e.phase, enemyPoseOut);
  // One matrix for translate x rotate x scale (facing mirrors the x axis): the sprite is drawn at its feet.
  const cs = Math.cos(pose.rot * e.facing);
  const sn = Math.sin(pose.rot * e.facing);
  const kx = pose.sx * e.facing * jx;
  const ky = pose.sy * jy;
  ctx.setTransform(cs * kx, sn * kx, -sn * ky, cs * ky, x + pose.ox * zd, y + c.height / 2 + pose.oy * zd);
  ctx.drawImage(white ? c : litImage(c, lightAt(e.x, floorOf(e))), -c.width / 2, -c.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const BIRTH_TIME = 0.3; // seconds a brood crawler takes to jump out of the ground
const NO_SCALE = [1, 1];
const birthOut = [1, 1]; // reused: [x, y] scale of a crawler that has just been born

// Squash and stretch of a new crawler, feet fixed: flat and wide, then tall and thin, then settled. [1, 1] otherwise.
function birthScale(e, now, reducedMotion) {
  if (reducedMotion || !(e.bornAt >= 0) || now - e.bornAt >= BIRTH_TIME) return NO_SCALE;
  const k = (now - e.bornAt) / BIRTH_TIME;
  if (k < 0.5) {
    const u = k * 2;
    birthOut[0] = 1.3 - 0.4 * u;
    birthOut[1] = 0.3 + 0.85 * u;
  } else {
    const u = (k - 0.5) * 2;
    birthOut[0] = 0.9 + 0.1 * u;
    birthOut[1] = 1.15 - 0.15 * u;
  }
  return birthOut;
}

// Loose pieces of puppets that died. Each leaves its place in the body in one short hop, tipping round its own joint (not round
// the foe's feet, which would swing it in an orbit), lies on the floor and shrinks away.
const DEBRIS_SHRINK = 0.35; // seconds at the end of its life
const DEBRIS_DROP = 0.85; // share of its height over the feet that a piece loses
const DEBRIS_SPREAD = 0.5; // how much farther from the middle of the body it ends, as a share of where its joint was
const DEBRIS_FLAT = 0.7; // its height on the floor: it lies down
function drawDebris(ctx, fx, cache, puppets, zoom, toX, toY, cw, ch) {
  for (const d of fx.debris) {
    const rig = (d.elite && puppets.elites?.get(d.type)) || puppets.rigs.get(d.type);
    if (!rig) continue;
    const c = puppets.cache.part(rig, d.id, enemyWorldH(cache, d.type) * d.scale * tallOf(rig), zoom);
    const u = d.still ? 1 : Math.min(1, d.t / d.fly);
    const x = toX(d.x + d.dx * u);
    const y = feetY(rig, toY(d.y + d.dy * u - d.hop * 4 * u * (1 - u)), c.height);
    if (offCanvas(x, y, Math.hypot(c.width, c.height) + c.height / 2, cw, ch)) continue;
    const [vx, vy, vw, vh] = rig.viewBox;
    const joint = rig.byId?.[d.id]?.pivot ?? [vx + vw / 2, vy + vh / 2];
    const px = ((joint[0] - vx) / vw) * c.width; // the joint, in the piece's px
    const py = ((joint[1] - vy) / vh) * c.height;
    const fall = u * u;
    const k = Math.min(1, (DEBRIS_LIFE - d.t) / DEBRIS_SHRINK);
    const off = px - c.width / 2;
    const side = Math.abs(off) > 0.06 * c.width ? -Math.sign(off) : d.side; // limbs hang down, so they open outward; the middle goes to either side
    const cs = Math.cos(d.tilt * side * fall) * k;
    const sn = Math.sin(d.tilt * side * fall) * k;
    const flat = 1 - (1 - DEBRIS_FLAT) * fall;
    ctx.setTransform(cs * d.facing, sn * flat, -sn * d.facing, cs * flat,
      x + off * (1 + DEBRIS_SPREAD * u) * d.facing, y - c.height / 2 + py + (c.height - py) * DEBRIS_DROP * fall);
    ctx.drawImage(litImage(c, lightAt(d.x, d.y + 10)), -px, -py);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); // the last piece's turn must not reach what is drawn after this
}

const INK = '#010101';
const WINE_RGB = '176, 33, 58'; // #b0213a, the vignette colour

const CRACK_GLOW_LIFE = 0.8; // the magenta line on a crack fades out in this many seconds
const CLOD_OUTLINE = '#1a0f14';
const CLOD_CORNERS = [[1, 1], [-1, 1], [-1, -1], [1, -1]];

// The dust clouds are one sheet, drawn scaled. It is made on first use, never per frame.
export function defaultSpriteCanvas(w, h = w) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
let makeSpriteCanvas = defaultSpriteCanvas;
let dustSpriteCache = null;
// Tests pass a fake canvas factory; null restores the default.
export function setSpriteCanvasFactory(fn) {
  makeSpriteCanvas = fn ?? defaultSpriteCanvas;
  dustSpriteCache = null;
}
const DUST_CELL = 192; // px of one cloud in the sheet
const DUST_LOOKS = 4; // two clouds that roll to the right, then the same two to the left
const DUST_FLOOR = 0.34; // where the flat underside lies, as a share of the radius below the middle
const DUST_TONES = { ink: '#0b0a0b', shade: '#37373a', body: '#55544f', light: '#7f7b6f' };
// The lumps of each cloud, the front one first and the tail last: [x, y, radius], as shares of the cloud's radius.
const DUST_LUMPS = [
  [[0.44, -0.02, 0.44], [-0.02, -0.2, 0.36], [-0.4, 0.1, 0.26], [-0.7, 0.24, 0.14]],
  [[0.5, 0.08, 0.34], [0.12, -0.16, 0.46], [-0.36, 0.04, 0.3], [-0.68, 0.22, 0.17]],
];
// Cut paper: black round the whole cloud, its shade, the body, a lit piece on top and the curl of the front lump. Flat tones.
function dustSprite() {
  if (dustSpriteCache) return dustSpriteCache;
  const c = makeSpriteCanvas(DUST_CELL * DUST_LOOKS, DUST_CELL);
  const g = c.getContext('2d');
  const R = DUST_CELL / 2 - 7;
  for (let look = 0; look < DUST_LOOKS; look++) {
    const lumps = DUST_LUMPS[look % 2];
    const side = look < 2 ? 1 : -1;
    const at = (x, y) => [DUST_CELL * (look + 0.5) + side * x, DUST_CELL / 2 + y];
    const shape = (color, pts) => {
      g.fillStyle = color;
      g.beginPath();
      pts.forEach(([x, y], i) => { if (i === 0) g.moveTo(...at(x, y)); else g.lineTo(...at(x, y)); });
      g.closePath();
      g.fill();
    };
    // Eleven uneven corners, never a circle, cut off flat at the floor.
    const lump = (color, dx, dy, scale, extra, list = lumps) => list.forEach(([x, y, r], n) => shape(color, Array.from({ length: 11 }, (_, i) => {
      const a = ((i + 0.3 * Math.sin(i * 5.3 + n * 2.1)) / 11) * Math.PI * 2;
      const q = r * R * scale * (0.95 + 0.07 * Math.sin(i * 3.7 + n * 4.4 + look)) + extra;
      return [(x + dx) * R + Math.cos(a) * q, Math.min((y + dy) * R + Math.sin(a) * q, DUST_FLOOR * R + extra)];
    })));
    lump(DUST_TONES.ink, 0, 0, 1, 6);
    lump(DUST_TONES.shade, 0, 0, 1, 0);
    lump(DUST_TONES.body, 0.02, -0.08, 0.88, 0);
    lump(DUST_TONES.light, 0.05, -0.17, 0.58, 0, lumps.slice(0, 3));
    lump(DUST_TONES.body, 0.02, -0.06, 0.56, 0, lumps.slice(0, 3)); // leaves of the lit piece only a rim on top
    const [x, y, r] = lumps[look % 2]; // the curl: a sliver that winds in and closes to a point at both ends
    const curl = Array.from({ length: 13 }, (_, i) => [i / 12, -2.5 + (i / 12) * 5.2]);
    const edge = (w) => curl.map(([u, a]) => {
      const q = r * R * (0.6 - 0.38 * u) + w * Math.sin(Math.PI * u);
      return [x * R + Math.cos(a) * q, y * R + Math.sin(a) * q];
    });
    shape(DUST_TONES.ink, [...edge(3), ...edge(-3).reverse()]);
  }
  dustSpriteCache = c;
  return c;
}
// Size of a cloud, as a share of its radius, at k (0 to 1) of its life: it bursts out, then it is eaten away.
export function dustScale(k, grow) {
  if (grow === 0) return 1;
  const out = 0.35 + 0.65 * (1 - (1 - Math.min(1, k / 0.22)) ** 2);
  const gone = 1 - Math.max(0, (k - 0.45) / 0.55) ** 1.6;
  return out * (1 + grow * k) * gone;
}

// The crack's lines, one path for each pass.
function strokeCracks(ctx, d, toX, toY) {
  ctx.beginPath();
  for (const pts of d.lines) {
    ctx.moveTo(toX(pts[0]), toY(pts[1]));
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(toX(pts[i]), toY(pts[i + 1]));
  }
  ctx.stroke();
}

// Cracks: a wide near-black line, and over it a thin magenta line that fades first (the Matriarch's glow).
function drawCrack(ctx, d, toX, toY, zd) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.7 * (1 - d.t / DECAL_LIFE);
  ctx.strokeStyle = CRACK_COLOR;
  ctx.lineWidth = d.w * 1.6 * zd;
  strokeCracks(ctx, d, toX, toY);
  if (d.t < CRACK_GLOW_LIFE) {
    ctx.globalAlpha = 1 - d.t / CRACK_GLOW_LIFE;
    ctx.strokeStyle = BOSS_COLORS.hi;
    ctx.lineWidth = d.w * 0.45 * zd;
    strokeCracks(ctx, d, toX, toY);
  }
  ctx.restore();
}

// Brood mound: a dark clod of earth that pulses (0.8 to 1.1) until its crias are out. Still with reduced motion.
function drawMound(ctx, d, toX, toY, zd, reducedMotion) {
  const s = reducedMotion ? 1 : 0.95 + 0.15 * Math.sin(TAU * 3 * d.t);
  ctx.globalAlpha = 0.9 * (1 - d.t / d.life);
  ctx.fillStyle = '#3a2a22';
  ctx.strokeStyle = '#1a0f14';
  ctx.lineWidth = 2 * zd;
  ctx.beginPath();
  ctx.ellipse(toX(d.x), toY(d.y), 14 * s * zd, 9 * s * zd, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
}

// What lies on the floor: the stains of the dead (deathfx.js), her cracks, the floor she broke and brood mounds.
export function drawDecals(ctx, fx, toX, toY, zd, reducedMotion = false) {
  for (const d of fx.decals) {
    if (d.kind === 'death') {
      const x = toX(d.x);
      const y = toY(d.y);
      if (!offCanvas(x, y, deathReach(d) * zd, ctx.canvas.width, ctx.canvas.height)) drawDeathFloor(ctx, d, x, y, zd);
      continue;
    }
    if (d.kind === 'slam') {
      drawSlamFloor(ctx, d, toX(d.x), toY(d.y), zd);
      continue;
    }
    if (d.kind === 'crack') {
      drawCrack(ctx, d, toX, toY, zd);
      continue;
    }
    if (d.kind === 'mound') {
      drawMound(ctx, d, toX, toY, zd, reducedMotion);
      continue;
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// What each death throws in the air, over the living.
function drawDeaths(ctx, fx, toX, toY, zd) {
  for (const d of fx.decals) {
    if (d.kind !== 'death') continue;
    const x = toX(d.x);
    const y = toY(d.y);
    if (!offCanvas(x, y, deathReach(d) * zd, ctx.canvas.width, ctx.canvas.height)) drawDeathAir(ctx, d, x, y, zd);
  }
}

// Ink Trail: the stroke thins towards its old end. Opaque black, then a thin deep-blue sheen along it.
function drawInk(ctx, fx, toX, toY, zd) {
  const pts = fx.ink;
  ctx.lineCap = 'round';
  for (const [color, size, lift] of [[INK, 1, 0], ['#0d315a', 0.22, 2]]) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (Math.hypot(b.x - a.x, b.y - a.y) > 60) continue; // a jump, not a walk
      ctx.lineWidth = b.w * size * (1 - b.t / INK_LIFE) * zd;
      ctx.beginPath();
      ctx.moveTo(toX(a.x), toY(a.y - lift));
      ctx.lineTo(toX(b.x), toY(b.y - lift));
      ctx.stroke();
    }
    if (lift) continue; // no sheen on the splashes
    for (const p of pts) {
      if (!p.splash) continue;
      const [dx, dy, r] = p.splash;
      ctx.beginPath();
      ctx.arc(toX(p.x + dx), toY(p.y + dy), r * (1 - p.t / INK_LIFE) * zd, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

// Bone Burst: pointed splinters with a black outline, turned to where they fly. They fade in 4 steps, and each step is
// one black and one bone fill, so a full list costs 8 fills and not 2 per splinter.
function drawShards(ctx, fx, toX, toY, zd, cw, ch) {
  for (let step = 1; step <= 4; step++) {
    const list = fx.shards.filter((s) => Math.ceil(4 * (1 - (s.t / s.life) ** 2)) === step);
    if (list.length === 0) continue;
    ctx.globalAlpha = step / 4;
    for (const [color, grow] of [[INK, 1.6], [BONE, 0]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const s of list) {
        const x = toX(s.x);
        const y = toY(s.y);
        if (offCanvas(x, y, s.len * zd + 4, cw, ch)) continue;
        const c = Math.cos(s.angle + s.spin * s.t);
        const d = Math.sin(s.angle + s.spin * s.t);
        const l = (s.len / 2 + grow * 1.4) * zd;
        const w = (2.2 + grow) * zd;
        ctx.moveTo(x + c * l, y + d * l);
        ctx.lineTo(x - d * w, y + c * w);
        ctx.lineTo(x - c * l, y - d * l);
        ctx.lineTo(x + d * w, y - c * w);
        ctx.closePath();
      }
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// Dust squares, clods of earth (turning squares with a dark outline) and dust
// clouds. The squares and the clods fade over their life. back: only the clouds behind the Matriarch, or only the rest.
export function drawParticles(ctx, fx, toX, toY, zd, cw, ch, back = false) {
  let color = null;
  for (const p of fx.particles) {
    if ((p.back ?? false) !== back) continue;
    const x = toX(p.x);
    const y = toY(p.y);
    const s = p.size * zd;
    if (offCanvas(x, y, 2 * s + 2, cw, ch)) continue; // a cloud grows to nearly twice its size
    ctx.globalAlpha = 1 - p.t / p.life;
    if (p.color !== color) {
      color = p.color;
      ctx.fillStyle = color;
    }
    if (p.puff) { // dust cloud: solid paper that ends by shape; only a still one fades
      const k = p.t / p.life;
      const r = s * dustScale(k, p.grow);
      ctx.globalAlpha = p.grow === 0 ? 1 - k : 1;
      ctx.drawImage(dustSprite(), p.look * DUST_CELL, 0, DUST_CELL, DUST_CELL, x - r, y - r, 2 * r, 2 * r);
      continue;
    }
    if (p.rot !== undefined) { // a clod of earth: a turning square with a dark outline
      const h = s / 2;
      const cs = Math.cos(p.rot);
      const sn = Math.sin(p.rot);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const [u, v] = CLOD_CORNERS[i];
        const px = x + (u * cs - v * sn) * h;
        const py = y + (u * sn + v * cs) * h;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = CLOD_OUTLINE;
      ctx.lineWidth = 1.5 * zd;
      ctx.stroke();
      continue;
    }
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const NUMBER_POP = 0.12; // seconds a number takes to settle to its size

// Damage numbers: cream with a black outline. Two font settings per frame, one normal and one for big hits.
const GOLD = '#ffd86a'; // a weak spot hit
function drawNumbers(ctx, fx, toX, toY, zd, cw, ch) {
  if (fx.numbers.length === 0) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4 * zd;
  ctx.strokeStyle = INK;
  ctx.fillStyle = BONE;
  for (const big of [false, true]) {
    const px = (big ? 28 : 20) * zd;
    ctx.font = `900 ${px}px "Arial Black", "Segoe UI Black", Impact, system-ui, sans-serif`;
    for (const n of fx.numbers) {
      if (n.big !== big) continue;
      const x = toX(n.x);
      const y = toY(n.y);
      if (offCanvas(x, y, 4 * px, cw, ch)) continue; // room for a four-digit number
      ctx.fillStyle = n.crit ? GOLD : BONE;
      ctx.globalAlpha = 1 - (n.t / NUMBER_LIFE) ** 3; // solid while it is read, then gone
      const text = String(Math.round(n.amount));
      const left = 1 - n.t / NUMBER_POP;
      if (left > 0) { // it lands big and settles
        const k = 1 + (n.big ? 0.9 : 0.5) * left * left;
        ctx.setTransform(k, 0, 0, k, x, y);
        ctx.strokeText(text, 0, 0);
        ctx.fillText(text, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        continue;
      }
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    }
  }
  ctx.globalAlpha = 1;
}

// Red edge of the screen when the hero is under 25 % life, pulsing at 1.1 Hz and stronger the lower the life.
function drawVignette(ctx, world, t, cw, ch) {
  const frac = world.player.hp / world.heroStats.maxHp;
  if (frac >= 0.25) return;
  const low = 1 - Math.max(0, frac) / 0.25; // 0 at 25 % life (no jump in), 1 at none
  const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * 1.1 * t);
  const alpha = 0.75 * low * (0.6 + 0.4 * pulse); // 0.75 is the old peak at 0 % life
  const cx = cw / 2;
  const cy = ch / 2;
  const r = Math.hypot(cw, ch) / 2;
  const g = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r);
  g.addColorStop(0, `rgba(${WINE_RGB}, 0)`);
  g.addColorStop(1, `rgba(${WINE_RGB}, ${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);
}

// The edge of the screen lights red on the side a blow came from; a blow with no place lights the whole rim faintly.
let hurtSprite = null;
function drawHurtEdge(ctx, fx, cw, ch) {
  if (fx.hurts.length === 0) return;
  if (!hurtSprite) {
    hurtSprite = makeSpriteCanvas(128);
    const g = hurtSprite.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, a] of [[0, 0.95], [0.35, 0.6], [0.7, 0.18], [1, 0]]) grad.addColorStop(at, `rgba(${WINE_RGB}, ${a})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const long = Math.max(cw, ch) * 0.42;
  const deep = Math.min(cw, ch) * 0.24;
  for (const h of fx.hurts) {
    const u = h.t / HURT_LIFE;
    ctx.globalAlpha = h.k * (1 - u) * (1 - u);
    const sides = h.ang === null ? [0, Math.PI / 2, Math.PI, -Math.PI / 2] : [h.ang];
    for (const ang of sides) {
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const far = Math.min(cw / 2 / Math.max(1e-6, Math.abs(cs)), ch / 2 / Math.max(1e-6, Math.abs(sn))); // to the edge of the screen
      const side = cw * Math.abs(sn) > ch * Math.abs(cs); // the ray leaves by the top or the bottom
      const rx = side ? long : deep;
      const ry = side ? deep : long;
      ctx.drawImage(hurtSprite, cw / 2 + cs * far - rx, ch / 2 + sn * far - ry, 2 * rx, 2 * ry);
    }
  }
  ctx.globalAlpha = 1;
}

// The life he has just lost stays on his bar as a pale strip for a moment, then drains. Render-only, like his timers.
const LAG_WAIT = 0.25; // seconds before it drains
const LAG_SPEED = 0.9; // share of the bar per second
const hpLag = { world: null, frac: 1, from: 0, last: -1, now: 1 };
export function trackHpLag(s, world, t) {
  const frac = Math.max(0, world.player.hp / world.heroStats.maxHp);
  if (s.world !== world || t < s.last) Object.assign(s, { world, frac, now: frac, from: t, last: t });
  if (frac < s.now) s.from = t; // a new blow: the strip waits again
  s.now = frac;
  if (t - s.from > LAG_WAIT) s.frac -= LAG_SPEED * (t - s.last);
  s.frac = Math.max(s.frac, frac);
  s.last = t;
  return s.frac;
}

// The Matriarch's effects. They keep their own fades, so the generic alpha of step 7 skips them.
const TAU = 2 * Math.PI;

// Ground warnings sit under the gems and actors, so they never hide a foe.
function drawBossWarns(ctx, world, toX, toY, zd, reducedMotion) {
  for (const fx of world.effects) {
    if (fx.type === 'sweepWarn') drawSweepWarn(ctx, fx, toX(fx.x), toY(fx.y), zd, reducedMotion);
    else if (fx.type === 'slamWarn') drawSlamWarn(ctx, fx, toX(fx.x), toY(fx.y), zd, reducedMotion);
  }
}

// Arrows on the screen edge toward the two nearest chests out of view, clear of the HUD as hers is.
function drawChestArrows(ctx, world, cam, view, t, reducedMotion, coarse, imageOf) {
  const far = (it) => (it.x - world.player.x) ** 2 + (it.y - world.player.y) ** 2;
  const chests = world.items.items.filter((it) => it.kind === 'chest' || it.kind === 'bigChest').sort((a, b) => far(a) - far(b));
  const dpr = view.dpr || 1;
  const len = (coarse ? 32 : 26) * dpr * (reducedMotion ? 1 : 1 + 0.08 * Math.sin(TAU * t));
  let shown = 0;
  for (const it of chests) {
    const a = offscreenArrow(it, cam, view, 40, 0, coarse ? (view.h > view.w ? TOUCH_HUD.tall : TOUCH_HUD.wide) : 90);
    if (!a) continue;
    drawChestArrow(ctx, a, imageOf(it), dpr, len);
    if (++shown === 2) return;
  }
}

// Arrow on the screen edge toward the Matriarch; while she is buried it points at her disc. Pulses slowly unless reducedMotion.
// The arrow is in CSS px from offscreenArrow; the canvas is device px, so it is scaled by dpr.
// coarse: a touch screen gets a longer arrow (36 px instead of 28), and keeps it under the HUD, which is all at the top there.
const TOUCH_HUD = { tall: 225, wide: 116 }; // CSS px from the top edge down to under the boss bar, phone upright (with a notch) and sideways
function drawBossArrow(ctx, world, cam, view, t, reducedMotion, coarse = false) {
  const b = world.boss;
  if (!b) return;
  // Her body is half her drawn height either side of her centre; the disc is a point, so it gets no pad.
  const burrowing = b.ai.stage === 'burrowWarn';
  const a = offscreenArrow(burrowing ? b.ai : b, cam, view, 40, burrowing ? 0 : (BOSS.height / 2) * view.zoom,
    coarse ? (view.h > view.w ? TOUCH_HUD.tall : TOUCH_HUD.wide) : 40);
  if (!a) return;
  const dpr = view.dpr || 1;
  const len = (coarse ? 36 : 28) * dpr * (reducedMotion ? 1 : 1 + 0.08 * Math.sin(TAU * t));
  ctx.save();
  ctx.translate(a.x * dpr, a.y * dpr);
  ctx.rotate(a.angle);
  ctx.beginPath();
  ctx.moveTo(len / 2, 0);
  ctx.lineTo(-len / 2, -len * 0.45);
  ctx.lineTo(-len * 0.2, 0);
  ctx.lineTo(-len / 2, len * 0.45);
  ctx.closePath();
  ctx.fillStyle = BOSS_COLORS.hi;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3 * dpr;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

// The hero as a paper puppet, drawn live from the cache's pieces at the sprite's size. The viewBox maps to the sprite's box,
// which hangs from the eye pivot with its bottom on the ground, as the sprite is drawn; facing mirrors it.
// extras and tipOf: the passive pieces to draw and the pose of each tentacle tip (see drawRig); none by default.
// lash: { feet, draw } while foot tentacles are out: those feet (and the tips on them) are left out, and draw paints the
// tentacles in screen space right before the cloak, so its hem falls over their roots.
// light: the step of light on him (render/lit.js).
export function drawHeroPuppet(ctx, puppets, pose, eyeX, footY, facing, worldH, zoom, blinking, extras = null, tipOf = null, lash = null, light = 0) {
  const rig = puppets.hero;
  const [vx, vy, vw, vh] = rig.viewBox;
  const { width: w, height: h } = puppets.cache.part(rig, rig.parts[0].id, worldH, zoom); // the piece size of this frame
  const sx = w / vw;
  const sy = h / vh;
  ctx.setTransform(facing * sx, 0, 0, sy, eyeX + facing * (-vx * sx - HERO_EYE_X * w), footY - vy * sy - h);
  drawRig(ctx, rig, pose, (p, passive) => {
    if (lash?.feet.includes(passive ? p.parent : p.id)) return null;
    if (passive) return litPiece(puppets.cache.passive(rig, p, worldH, zoom), light, facing);
    if (lash && p.id === 'cloak') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      lash.draw();
      ctx.restore();
    }
    return litPiece(blinking && p.id === 'head' ? puppets.cache.blink(rig, worldH, zoom) : puppets.cache.part(rig, p.id, worldH, zoom), light, facing);
  }, extras, tipOf);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const DEMO_EVERY = 1.2; // seconds between two strikes or bursts on the Wardrobe preview
// A stroke that curls away to the hero's left, its far end nearly gone, as if he had just walked there.
const DEMO_INK = Array.from({ length: 10 }, (_, i) => ({ x: -54 + i * 6, y: -2 - 0.12 * (9 - i) ** 2, w: 11, t: (INK_LIFE * (9 - i)) / 10 }));

// The equipped effect on the Wardrobe preview, in world units around the hero's feet: the ink lies under him, the strike
// and the burst repeat over him. With reduced motion the splinters stay put.
function drawEffectDemo(ctx, effect, t, toX, toY, zd, w, h, reducedMotion) {
  const age = t % DEMO_EVERY;
  if (effect === 'inkTrail') {
    drawInk(ctx, { ink: DEMO_INK }, toX, toY, zd);
  } else if (effect === 'wineClaw' && age < 0.18) {
    drawClaw(ctx, { angle: 0, arcRad: (110 * Math.PI) / 180, range: 58, t: age, life: 0.18 }, toX(0), toY(-44), zd, true, reducedMotion);
  } else if (effect === 'boneBurst' && age < 0.4) {
    const out = reducedMotion ? 14 : 4 + 60 * age;
    const shards = [0, 1, 2, 3, 4].map((i) => {
      const angle = 0.3 + (i * 2 * Math.PI) / 5;
      return { x: 40 + Math.cos(angle) * out, y: -30 + Math.sin(angle) * out, angle, spin: 0, len: 13, t: age, life: 0.4 };
    });
    drawShards(ctx, { shards }, toX, toY, zd, w, h);
  }
}

// The hero alone on its own canvas (the Wardrobe), idle, at the size the canvas is shown.
export function drawHeroPreview(canvas, puppets, cache, t, reducedMotion, dpr, effect = null) {
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (w === 0 || h === 0) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const size = cache.worldSize('hero');
  // The hero's box fills 70% of the height and stands on 95%, so the top 25% is free for a crown or horns (about 15% of the box).
  const zoom = (canvas.clientHeight * 0.7) / size.h;
  const eyeX = w / 2 - (0.5 - HERO_EYE_X) * ((h * 0.7 * size.w) / size.h);
  const footY = h * 0.95;
  const zd = zoom * dpr;
  const demo = () => drawEffectDemo(ctx, effect, t, (x) => w / 2 + x * zd, (y) => footY + y * zd, zd, w, h, reducedMotion);
  if (effect === 'inkTrail') demo(); // on the floor, under the hero
  if (puppets?.hero) {
    const extras = heroExtras(puppets.hero, {}, puppets.accessory);
    drawHeroPuppet(ctx, puppets, heroPuppetPose(t, { moving: false, reducedMotion }), eyeX, footY, 1, size.h, zoom, false, extras);
  } else {
    const c = cache.get('hero', size.h, zoom);
    ctx.drawImage(c, eyeX - HERO_EYE_X * c.width, footY - c.height);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (effect !== 'inkTrail') demo();
}

// The Matriarch as a paper puppet, drawn live from the cache's pieces at the sprite's size: the viewBox maps to the sprite's box
// (c, centred on x, y, its bottom at the feet), as the sprite is drawn; facing mirrors it. With pose.sink > 0 everything
// below the ground line is cut away, so she sinks into and rises out of the ground.
// The hole she sinks into: an ellipse on the ground with a ragged edge (24 points, drawn once per rig, from a fixed seed),
// its lower half is the mouth that clips her, and a lip of earth covers the mouth in front. Her body goes in behind it.
const HOLE_POINTS = 24;
const HOLE_LIP = 0.06; // the lip's thickness, as a share of the ellipse's ry
const holeCache = new WeakMap();
function holeShape(rig) {
  let h = holeCache.get(rig);
  if (h) return h;
  const [vx, , vw] = rig.viewBox;
  const rng = createRng(11);
  const cx = vx + vw / 2;
  const rx = 0.42 * vw;
  const ry = 0.28 * rx;
  const pts = [];
  const drop = []; // how far the lip rises above the mouth at each mouth point: zero at both ends
  for (let i = 0; i < HOLE_POINTS; i++) {
    const a = (i * TAU) / HOLE_POINTS;
    const f = 1 + rng.range(-0.08, 0.08);
    pts.push(cx + Math.cos(a) * rx * f, rig.ground + Math.sin(a) * ry * f);
    if (i <= HOLE_POINTS / 2) drop.push(HOLE_LIP * ry * Math.sin(a));
  }
  const pebbles = [];
  const n = rng.int(5, 7);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0.15, Math.PI - 0.15);
    pebbles.push({ x: cx + Math.cos(a) * rx * 0.96, y: rig.ground + Math.sin(a) * ry * 0.96, r: rng.range(2, 3) });
  }
  h = { pts, drop, pebbles, rx, cx };
  holeCache.set(rig, h);
  return h;
}

// The hole itself, the whole ellipse.
function traceHole(ctx, h) {
  const pts = h.pts;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

// What stays visible while she sinks: everything above the ground line, and below it only what is above the mouth.
function traceMouth(ctx, rig, h) {
  const [vx, , vw, vh] = rig.viewBox;
  const G = rig.ground;
  const pts = h.pts;
  ctx.beginPath();
  ctx.moveTo(vx - vw, G - 3 * vh);
  ctx.lineTo(vx + 2 * vw, G - 3 * vh);
  ctx.lineTo(vx + 2 * vw, G);
  ctx.lineTo(pts[0], G);
  for (let i = 1; i <= HOLE_POINTS / 2; i++) ctx.lineTo(pts[2 * i], pts[2 * i + 1]);
  ctx.lineTo(vx - vw, G);
  ctx.closePath();
}

// The lip: a crescent of earth over the mouth, from its right end to its left end, with a few pebbles.
function drawLip(ctx, h, alpha) {
  const pts = h.pts;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 1; i <= HOLE_POINTS / 2; i++) ctx.lineTo(pts[2 * i], pts[2 * i + 1]);
  for (let i = HOLE_POINTS / 2; i >= 0; i--) ctx.lineTo(pts[2 * i], pts[2 * i + 1] - h.drop[i]);
  ctx.closePath();
  ctx.fillStyle = '#5a4033';
  ctx.fill();
  ctx.strokeStyle = CLOD_OUTLINE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#8a6a50';
  for (const p of h.pebbles) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawBossPuppet(ctx, puppets, pose, x, y, facing, c, worldH, zoom, white) {
  const rig = puppets.boss;
  const [vx, vy, vw, vh] = rig.viewBox;
  const sx = c.width / vw;
  const sy = c.height / vh;
  ctx.setTransform(facing * sx, 0, 0, sy, x + facing * (-vx * sx - c.width / 2), y - c.height / 2 - vy * sy);
  const sunk = pose.sink > 0;
  let hole = null;
  if (sunk) {
    hole = holeShape(rig);
    const alpha = Math.min(1, pose.sink * 3); // the hole shows early in the sink
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = CRACK_COLOR;
    traceHole(ctx, hole);
    ctx.fill();
    ctx.restore();
    ctx.save();
    traceMouth(ctx, rig, hole); // keeps all above the ground line and above the mouth, however far a piece reaches
    ctx.clip();
  }
  drawRig(ctx, rig, pose, (p) => puppets.cache.part(rig, p.id, worldH, zoom, white));
  if (sunk) {
    ctx.restore();
    drawLip(ctx, hole, Math.min(1, pose.sink * 3));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// The Matriarch's pose timers, kept between frames in render time t, as the hero's are. The stage before the current one
// is remembered (prevStage, which the pause undoes), and a hp drop starts the hit. A new world, or a t that runs back, starts them over.
export function createBossTimers() {
  return { world: null, stage: null, prevStage: null, hp: 0, hitStart: -1, hitSide: 0, last: -1 };
}

// Writes the state bossPuppetPose reads into out. She walks only in the pause, so moving is the pause itself.
export function trackBossTimers(s, world, t, out, reducedMotion = false) {
  const b = world.boss;
  const ai = b.ai;
  if (s.world !== world || t < s.last) Object.assign(s, { world, stage: null, prevStage: null, hp: b.hp, hitStart: -1, hitSide: 0 });
  s.last = t;
  if (ai.stage !== s.stage) {
    s.prevStage = s.stage;
    s.stage = ai.stage;
  }
  if (b.hp < s.hp) { // the hit comes from the hero's side, in the sprite's own left and right
    s.hitStart = t;
    s.hitSide = Math.sign(world.player.x - b.x) * b.facing;
  }
  s.hp = b.hp;
  out.stage = ai.stage;
  out.stageT = ai.dur - ai.t;
  out.stageDur = ai.dur;
  out.prevStage = s.prevStage;
  out.emerging = ai.stage === 'slamRing' && s.prevStage === 'burrowWarn';
  out.moving = ai.stage === 'pause';
  out.hurtT = s.hitStart >= 0 && t - s.hitStart < HURT_TIME ? HURT_TIME - (t - s.hitStart) : 0;
  out.hurtSide = s.hitSide;
  out.reducedMotion = reducedMotion;
  return out;
}

// Her death: the puppet falls apart where she stood and goes down into its own puddle. d: an item of fx.explosions.
const BOSS_FEET = 140; // units from her centre down to the ground line
function drawBossCorpse(ctx, d, puppets, cache, zoom, zd, x, y) {
  const pose = bossDeathPose(d.t, d.still);
  if (!pose || !puppets?.boss) return;
  const rig = puppets.boss;
  const c = cache.get(ENEMIES.matriarch.sprite, BOSS.height, zoom);
  const [vx, vy, vw, vh] = rig.viewBox;
  const sx = c.width / vw;
  const sy = c.height / vh;
  ctx.save();
  ctx.setTransform(d.facing * sx, 0, 0, sy, x + d.facing * (-vx * sx - c.width / 2), y - c.height / 2 - vy * sy);
  // What passes the ground line is under the puddle, whose near edge is round. A convex shape of eight sides, because the
  // browser clips to one for free; a curve here cost 4 ms.
  ctx.beginPath();
  for (const [x, y] of [[-240, -600], [240, -600], [240, 0], [115, 20], [45, 30], [-45, 30], [-115, 20], [-240, 0]]) ctx.lineTo(vx + vw / 2 + x, rig.ground + y);
  ctx.closePath();
  ctx.clip();
  const eye = rig.byId.eye.pivot;
  drawRig(ctx, rig, pose, (p) => {
    if (p.id === 'eye' && d.t >= BOSS_DEATH.burst) {
      drawSocket(ctx, eye[0], eye[1], 38, zd);
      return null;
    }
    return puppets.cache.part(rig, p.id, BOSS.height, zoom, d.t < 0.07);
  });
  ctx.restore();
}

const bossTimers = createBossTimers(); // render-only state, like the hero's timers
const bossTimerOut = { stage: null, stageT: 0, stageDur: 0, prevStage: null, emerging: false, moving: false, hurtT: 0, hurtSide: 0, reducedMotion: false };

// The hero's swipe and hit timers, kept between frames in render time t. A claw effect that was not there last frame
// starts the swipe, which runs on after the effect is gone (the effect lives 0.18 s, the swipe pose 0.25 s). A hp drop
// starts the hit pose. A new world (a new run, the title) or a t that runs back starts both over; a heal does not hit.
export function createHeroTimers() {
  return { world: null, ref: null, swipeStart: -1, hp: 0, hitStart: -1, last: -1 };
}

// Writes swipeT (-1 with no swipe) and hurtT (0 with no hit) into out.
export function trackHeroTimers(s, world, t, out) {
  const p = world.player;
  if (s.world !== world || t < s.last) Object.assign(s, { world, ref: null, swipeStart: -1, hp: p.hp, hitStart: -1 });
  s.last = t;
  let fx = null;
  for (const e of world.effects) if (e.kind === 'claw' && (!fx || e.t < fx.t)) fx = e; // the newest claw effect
  if (fx && fx !== s.ref) {
    s.ref = fx;
    s.swipeStart = t;
  }
  const since = s.swipeStart < 0 ? -1 : t - s.swipeStart;
  out.swipeT = since >= 0 && since < SWIPE_TIME ? since : -1;
  if (p.hp < s.hp) s.hitStart = t;
  s.hp = p.hp;
  out.hurtT = s.hitStart >= 0 && t - s.hitStart < HERO_HURT_TIME ? HERO_HURT_TIME - (t - s.hitStart) : 0;
  return out;
}

const heroTimers = createHeroTimers(); // render-only state, like the blink
const heroTimerOut = { swipeT: -1, hurtT: 0 }; // reused each frame, filled by trackHeroTimers

// The hero's extra pieces: the passive pieces for these levels, then the equipped accessory (its id, or null; a rig without
// that piece gives none). The list is rebuilt only when the rig, the levels or the accessory change.
let heroExtrasRig = null;
let heroExtrasKey = null;
let heroExtrasList = [];
function heroExtras(rig, levels, accessory) {
  const key = Object.keys(levels).map((id) => id + ':' + levels[id]).join() + '|' + accessory;
  if (rig !== heroExtrasRig || key !== heroExtrasKey) {
    heroExtrasRig = rig;
    heroExtrasKey = key;
    heroExtrasList = [...activePassives(rig, levels), ...(rig.accessories ?? []).filter((a) => a.id === accessory)];
  }
  return heroExtrasList;
}

// Size of the Bone Orbit shards, 0..1: they grow in and shrink out in 0.15 s at the ends of their active window.
const ORBIT_POP = 0.15;
function orbitScale(world) {
  const lv = WEAPONS.boneOrbit.levels[(world.inventory?.weapons?.boneOrbit ?? 0) - 1];
  if (!lv || lv.off === 0) return 1;
  const { cycleT } = world.orbit;
  return Math.max(0.02, Math.min(1, cycleT / ORBIT_POP, (lv.active - cycleT) / ORBIT_POP));
}

// fx: effects state from createFx, or null for no effects (the screenshot tool draws that way).
// opts.scene: the state from deathScene or riseScene while he dies or comes into the run: he is drawn over the world, with what killed him (world.death).
// opts.atmosphere: stains, mist, shadows and light on the floor (render/atmosphere.js).
// opts: shake, numbers, reducedMotion and puppets ({ cache, rigs, hero, boss }; the enemy types, the hero and the Matriarch drawn as paper puppets). The shake moves a local camera copy only, never cam.
export function drawFrame(ctx, world, cam, view, cache, t, fx = null, opts = {}) {
  const { shake = true, numbers = true, reducedMotion = false, atmosphere = false } = opts;
  const puppets = opts.puppets ?? null;
  const scene = opts.scene ?? null;
  const zd = view.zoom * (view.dpr || 1); // device pixels per world unit
  const zoom = view.zoom;
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const sh = fx && shake && !reducedMotion ? shakeOffset(fx) : { x: 0, y: 0 };
  const camX = cam.x + sh.x;
  const camY = cam.y + sh.y;
  const toX = (x) => (x - camX) * zd + cw / 2;
  const toY = (y) => (y - camY) * zd + ch / 2;
  const p = world.player;
  // One layer of the levels, chests and Second Chance: a chest stays where it opened, the rest goes with the hero.
  const drawRewards = (layer) => {
    const heroX = toX(p.x - BODY_X * p.facing);
    for (const b of fx?.bursts ?? []) {
      const chest = b.kind === 'chest';
      layer(ctx, b, chest ? toX(b.x) : heroX, toY(chest ? b.y : p.y), zd, heroX, toY(p.y));
    }
  };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (scene?.black) { // nothing of the world shows
    drawHeroDeath(ctx, scene, { x: toX(p.x), y: toY(p.y), zd, cw, ch });
    return;
  }
  newLitFrame();
  if (fx && atmosphere) prepareLit(ctx, puppets, cache, zoom, reducedMotion);
  if (fx && !scene && prepareDeaths(ctx, zd)) prepareElites(ctx, puppets, cache, zoom, reducedMotion); // under the floor, which covers them

  // 1. Floor: a 256-unit tile used as a repeating pattern, shifted by the camera.
  const tile = cache.get('floor', FLOOR_TILE, zoom);
  const ox = (((-camX * zd + cw / 2) % tile.width) + tile.width) % tile.width;
  const oy = (((-camY * zd + ch / 2) % tile.height) + tile.height) % tile.height;
  const pattern = ctx.createPattern(tile, 'repeat');
  pattern.setTransform(new DOMMatrix([1, 0, 0, 1, ox, oy]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, cw, ch);

  // 1b. Blood decals (only with effects), on the floor under the pools.
  if (fx) drawDecals(ctx, fx, toX, toY, zd, reducedMotion);
  if (fx) for (const d of fx.explosions) drawDeathPool(ctx, d, toX(d.x), toY(d.y + BOSS_FEET - 14), zd);
  if (fx) drawSpits(ctx, fx, 'miss', toX, toY, zd, cw, ch);
  if (fx) drawInk(ctx, fx, toX, toY, zd);

  const lit = atmosphere ? drawAtmosphere(ctx, world, toX, toY, zd, cw, ch, t, { still: reducedMotion, scene: !!scene, blasts: fx?.blasts }) : noAtmosphere(); // the light of a shaft on the hero

  // 2. Vein Pools lie on the floor, under everything else.
  for (const pool of world.pools.items) {
    const x = toX(pool.x);
    const y = toY(pool.y);
    if (!offCanvas(x, y, pool.radius * 1.1 * zd, cw, ch)) drawPool(ctx, pool, x, y, zd, reducedMotion);
  }
  if (fx && puppets) drawDebris(ctx, fx, cache, puppets, zoom, toX, toY, cw, ch); // the dead lie under the living
  drawRewards(drawRewardFloor);
  drawBossWarns(ctx, world, toX, toY, zd, reducedMotion);

  // 3. Gems, centred and never mirrored.
  const gemName = (value) => (value >= 20 ? 'gem-large' : value >= 5 ? 'gem-medium' : 'gem-small');
  const grown = gemGrowth(zoom);
  for (const g of world.gems.items) {
    const c = cache.get(gemName(g.value), cache.worldSize(gemName(g.value)).h * grown, zoom);
    const x = toX(g.x);
    const y = toY(g.y);
    if (offCanvas(x, y, Math.hypot(c.width, c.height) / 2 + 1, cw, ch)) continue;
    drawCentred(ctx, litImage(c, lightAt(g.x, g.y)), x, y);
  }
  const isChest = (it) => it.kind === 'chest' || it.kind === 'bigChest';
  const itemImage = (it) => {
    const name = ITEMS[it.kind].sprite;
    const scale = it.kind === 'bigChest' ? 2 : grown; // the Matriarch's chest is far bigger than the elites'
    return cache.get(name, cache.worldSize(name).h * scale, zoom);
  };
  for (const it of world.items.items) {
    const c = itemImage(it);
    const x = toX(it.x);
    const y = toY(it.y);
    if (offCanvas(x, y, Math.hypot(c.width, c.height) / 2 + 1, cw, ch)) continue;
    if (isChest(it)) drawChestRays(ctx, x, y, c.height, t, reducedMotion);
    if (it.kind === 'bomb') drawBombGlow(ctx, x, y, zd, t, reducedMotion);
    drawCentred(ctx, litImage(c, lightAt(it.x, it.y)), x, y);
  }

  if (fx) drawParticles(ctx, fx, toX, toY, zd, cw, ch, true);

  // 4. Hero and enemies, back to front by y.
  actors.length = 0;
  // The Matriarch is buried from the start of her sink; her puppet still shows the sink itself.
  const sinking = (e) => e === world.boss && e.ai.stage === 'burrowSink' && puppets?.boss;
  for (const e of world.enemies.items) if (!e.buried || sinking(e)) actors.push(e);
  actors.push(p);
  for (const d of fx?.explosions ?? []) actors.push(d);
  actors.sort((a, b) => a.y - b.y);

  // The hero also blinks while invulnerable after a Second Chance (3 s, a flip every 0.1 s).
  const blinking = heroBlinking(t) || (p.invulnT > 0 && Math.floor(p.invulnT / 0.1) % 2 === 0);
  const bossState = puppets?.boss && world.boss ? trackBossTimers(bossTimers, world, t, bossTimerOut, reducedMotion) : null;

  // down: px he is drawn lower; shut: his eye is closed; again: only his body, seen through the Matriarch.
  const drawHero = (down, shut, again = false) => {
    // Hero: pivot at the eye, on the ground (bottom of the sprite).
    const size = cache.worldSize('hero');
    const pivotX = toX(p.x - size.w / 2 + HERO_EYE_X * size.w);
    const pivotY = toY(p.y + size.h / 2) + down;
    if (!again) drawRewards(drawRewardBehind);
    const lashes = scene || again ? [] : world.effects.filter((e) => e.kind === 'lash');
    const lash = lashes.length === 0 ? null : {
      feet: lashes.flatMap(lashFeet),
      draw: () => drawLashes(ctx, lashes, toX(p.x), toY(p.y), zd, reducedMotion, p.facing),
    };
    if (puppets?.hero) {
      trackHeroTimers(heroTimers, world, t, heroTimerOut);
      const pose = heroPuppetPose(p.animT, { moving: p.moving, swipeT: heroTimerOut.swipeT, hurtT: heroTimerOut.hurtT, reducedMotion });
      const extras = heroExtras(puppets.hero, world.inventory?.passives ?? {}, puppets.accessory); // the title's world has none
      const tipState = { moving: p.moving, reducedMotion };
      drawHeroPuppet(ctx, puppets, pose, pivotX, pivotY, p.facing, size.h, zoom, shut, extras, (x) => tipPose(p.animT, tipState, x), lash, lightStep(lit));
      return;
    }
    // No puppet parts (they did not load): the whole sprite with the breathing and hop pose, over his tentacles.
    ctx.setTransform(1, 0, 0, 1, 0, 0); // the hero's translate builds on the transform, so start from identity
    lash?.draw();
    const heroPoseNow = heroPose(p.animT, p.moving, heroPoseOut);
    const c = cache.get(shut ? 'hero-blink' : 'hero', size.h, zoom);
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(heroPoseNow.rot * p.facing);
    ctx.scale(heroPoseNow.sx * p.facing, heroPoseNow.sy);
    ctx.translate(0, heroPoseNow.oy * zd);
    ctx.drawImage(c, -HERO_EYE_X * c.width, -c.height);
    ctx.restore();
  };

  let heroDrawn = false;
  for (const a of actors) {
    if (a.still !== undefined) { // her body falling apart: only an item of fx.explosions has the field
      drawBossCorpse(ctx, a, puppets, cache, zoom, zd, toX(a.x), toY(a.y));
      continue;
    }
    if (a !== p) {
      const through = heroDrawn && !scene ? coverAlpha(a, p) : 1;
      if (through < 1) ctx.globalAlpha = through;
      drawEnemy(ctx, a, cache, zoom, zd, toX, toY, t, cw, ch, puppets, reducedMotion, bossState, world.time);
      if (through < 1) ctx.globalAlpha = 1;
      if (heroDrawn && !scene && a === world.boss && !a.buried && Math.abs(a.x - p.x) < a.radius && Math.abs(a.y - p.y) < a.radius) {
        ctx.globalAlpha = 0.6; // she covers him: he shows through her
        drawHero(0, blinking, true);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
      }
      continue;
    }

    heroDrawn = true;
    if (!scene) drawHero(0, blinking); // in a scene he is drawn over everything (step 11)
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); // enemies leave their own matrix set; the shots below draw in screen space
  for (const it of world.items.items) {
    if (!isChest(it)) continue;
    const x = toX(it.x);
    const y = toY(it.y);
    const { height } = itemImage(it);
    if (!offCanvas(x, y, height * 5, cw, ch)) drawChestMark(ctx, x, y - height * 0.35, height, t, reducedMotion);
  }
  if (fx) {
    drawDeaths(ctx, fx, toX, toY, zd);
    for (const d of fx.decals) if (d.kind === 'slam') drawSlamAir(ctx, d, toX(d.x), toY(d.y), zd);
    for (const d of fx.gazes) drawSweepEnd(ctx, d, toX(d.x), toY(d.y), zd);
    for (const d of fx.explosions) drawGush(ctx, d, toX(d.x + BOSS.attacks.eye.x * d.facing), toY(d.y + BOSS.attacks.eye.y), zd);
  }

  // 5. Bone Orbit shards, point first along their circle around the hero, each with the cut it leaves behind it.
  const orbitK = orbitScale(world);
  for (const s of world.orbit.shards) drawShardTrail(ctx, toX(s.x), toY(s.y), toX(p.x), toY(p.y), zd, orbitK, world.orbit.shards.length);
  const shardC = cache.get('bone-shard', cache.worldSize('bone-shard').h, zoom);
  for (const s of world.orbit.shards) {
    ctx.save();
    ctx.translate(toX(s.x), toY(s.y));
    ctx.rotate(Math.atan2(s.y - p.y, s.x - p.x) + Math.PI);
    ctx.scale(orbitK, orbitK);
    ctx.drawImage(litImage(shardC, lightAt(s.x, s.y + HERO.height / 2)), -shardC.width / 2, -shardC.height / 2);
    ctx.restore();
  }

  // 6. Effects. The hero's leave from where he is now, so they stay on him while he walks.
  for (const fx of world.effects) {
    ctx.save();
    ctx.lineCap = 'round';
    if (fx.kind === 'claw') {
      drawClaw(ctx, fx, toX(p.x), toY(p.y), zd, opts.effect === 'wineClaw', reducedMotion, world.inventory.passives.sharpBone >= SCYTHE_AT);
    } else if (fx.type === 'sweepWarn') {
      drawCharge(ctx, fx, toX(fx.x), toY(fx.y), zd);
    } else if (fx.type === 'sweep') {
      drawSweep(ctx, fx, toX(fx.x), toY(fx.y), zd, reducedMotion);
    } else if (fx.kind === 'beam') {
      const eyeX = p.x + HERO.eyeOffsetX * p.facing;
      drawBeam(ctx, fx, toX(eyeX), toY(p.y + HERO.eyeOffsetY), toX(fx.x2), toY(fx.y2), zd, reducedMotion);
    }
    ctx.restore();
  }
  for (const h of world.harpoons) drawHarpoon(ctx, h, toX(h.x), toY(h.y), toX(p.x), toY(p.y + 6), zd, reducedMotion);
  for (const b of world.brood) drawBroodEye(ctx, b, toX(b.x), toY(b.y), zd, reducedMotion);
  for (const ring of world.novas) drawNova(ctx, ring, toX(ring.x), toY(ring.y), zd, reducedMotion);
  if (fx) {
    for (const im of fx.impacts) {
      const x = toX(im.x);
      const y = toY(im.y);
      if (!offCanvas(x, y, 48 * zd, cw, ch)) drawImpact(ctx, im, x, y, zd, reducedMotion);
    }
  }

  drawRewards(drawRewardAir);
  if (fx) for (const b of fx.blasts) drawBlast(ctx, b, toX(b.x), toY(b.y), zd, cw, ch);

  // 7. Enemy shots, over the hero's effects: a threat is never hidden.
  for (const s of world.shots.items) {
    const x = toX(s.x);
    const y = toY(s.y);
    if (!offCanvas(x, y, SHOT_REACH * zd, cw, ch)) drawShot(ctx, s, x, y, zd, reducedMotion, lightAt(s.x, s.y + SHOT_LIFT));
  }
  if (fx) {
    drawSpits(ctx, fx, 'muzzle', toX, toY, zd, cw, ch);
    drawSpits(ctx, fx, 'hit', (dx) => toX(p.x + dx), (dy) => toY(p.y + dy), zd, cw, ch); // it stays on the hero
  }

  // Particles, damage numbers (only with effects).
  if (fx) {
    drawParticles(ctx, fx, toX, toY, zd, cw, ch);
    drawShards(ctx, fx, toX, toY, zd, cw, ch);
    if (numbers) drawNumbers(ctx, fx, toX, toY, zd, cw, ch);
  }

  // 8. Hero health bar, 36 units below the hero's centre.
  if (!scene) {
    const barX = toX(p.x - 20);
    const barY = toY(p.y + 36);
    ctx.fillStyle = '#010101';
    ctx.fillRect(barX, barY, 40 * zd, 5 * zd);
    if (fx) {
      ctx.fillStyle = BONE;
      ctx.fillRect(barX, barY, 40 * zd * trackHpLag(hpLag, world, t), 5 * zd);
    }
    ctx.fillStyle = '#b0213a';
    ctx.fillRect(barX, barY, 40 * zd * Math.max(0, p.hp / world.heroStats.maxHp), 5 * zd);
  }

  // 9. Vignette over the whole screen (only with effects).
  if (fx) drawHurtEdge(ctx, fx, cw, ch);
  if (fx) drawVignette(ctx, world, t, cw, ch);

  // 10. Matriarch arrow, over the world and under the DOM HUD.
  if (!scene) drawChestArrows(ctx, world, cam, view, t, reducedMotion, opts.coarse, itemImage);
  if (!scene) drawBossArrow(ctx, world, cam, view, t, reducedMotion, opts.coarse);

  // 11. The hero's death or his start, over everything.
  if (scene) {
    const { foe, shot, by } = world.death ?? {};
    const killer = () => {
      if (foe && foe.hp > 0) drawEnemy(ctx, foe, cache, zoom, zd, toX, toY, t, cw, ch, puppets, reducedMotion, bossState, world.time);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (shot) drawShot(ctx, shot, toX(shot.x), toY(shot.y), zd, reducedMotion);
      const sweep = by === 'sweep' && world.effects.find((e) => e.type === 'sweep');
      if (sweep) {
        ctx.save();
        ctx.lineCap = 'round';
        drawSweep(ctx, sweep, toX(sweep.x), toY(sweep.y), zd, reducedMotion);
        ctx.restore();
      }
    };
    drawHeroDeath(ctx, scene, { x: toX(p.x), y: toY(p.y), zd, cw, ch, killer, small: !foe || foe.radius < 30, hero: drawHero });
  }
}
