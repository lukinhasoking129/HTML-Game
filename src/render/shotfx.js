// The Spitter's shot in the cut-paper style: a drop of bile that swells at the mouth, a flash when it leaves, the drop in
// flight with a wet tail, and its splash on the hero or on the floor. Pure functions of time, in world units, painted
// once per frame of the animation and kept as images (see drawCell in deathfx.js). Every effect ends by shape.
import { addRibbon as ribbon, clamp, hash } from './weaponfx.js';
import { addImages, blot, drawCell, drop, fill, out, poly } from './deathfx.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const SHADE = '#537814';
const BILE = '#9cc22a';
const LIGHT = '#dcf27a';
const STAIN = ['#0b0f04', '#2b3a10', '#5d8418']; // [rim, stain, wet patch] on the floor
const TAU = Math.PI * 2;
const HEAD = 5.6; // the drop's radius: with its outline a little more than the 6 units that hit
const TAIL = 27;
const SHOT_FRAMES = 8;
const SHOT_FPS = 15;
const SWELL_FRAMES = 9;
const FRAMES = { muzzle: 9, hit: 11, miss: 16 };
const LOOKS = 2;
const LEAVE = 0.14; // seconds the drawn drop takes to go from the mouth to the shot's own line

// The mouth from the middle of a Spitter that faces right, in units; w 0..1: its wind-up, which leans it back.
const MOUTH = [12, -15.6];
const MOUTH_BACK = [5.4, -18.5];
const mouthX = (e, w) => (MOUTH[0] + (MOUTH_BACK[0] - MOUTH[0]) * w) * e.facing * e.scale;
const mouthY = (e, w) => (MOUTH[1] + (MOUTH_BACK[1] - MOUTH[1]) * w) * e.scale;

// The round head, facing +x. grow: how far its edge moves out.
function head(g, x, y, r, phase, grow = 0) {
  const pts = [];
  for (let j = 0; j < 11; j++) {
    const a = (-j / 11) * TAU; // the same way round as a ribbon, or the two would cut a hole in each other
    const q = r * (1 + 0.07 * Math.sin(3 * a + phase) + 0.05 * Math.sin(2 * a - phase)) + grow;
    pts.push([x + Math.cos(a) * q * 1.06, y + Math.sin(a) * q]);
  }
  poly(g, pts);
}

function paintShot(g, frame) {
  const f = frame / SHOT_FRAMES;
  const phase = f * TAU;
  const pts = [];
  for (let i = 0; i <= 9; i++) {
    const u = i / 9;
    pts.push([1 - TAIL * u, Math.sin(u * 5.2 - phase) * 2.7 * u]);
  }
  const half = (u) => 4.7 * (1 - u) ** 0.85 * (1 + 0.28 * Math.sin(u * 10 - phase) * Math.min(1, u * 3));
  const loose = (grow) => {
    for (let i = 0; i < 2; i++) {
      const go = (f + i * 0.5) % 1;
      drop(g, -TAIL + 5 - 15 * go, (i ? -1 : 1) * (1.5 + 2 * go), 0, 2.1 * (1 - go), 2.5 * (1 - go), grow);
    }
  };
  fill(g, INK, () => { head(g, 0, 0, HEAD, phase, 1.5); ribbon(g, pts, (u) => half(u) + 1.5 * (1 - 0.45 * u)); loose(1.1); });
  fill(g, SHADE, () => { head(g, 0, 0, HEAD, phase); ribbon(g, pts, half); });
  fill(g, BILE, () => { head(g, 0.7, -0.5, HEAD * 0.84, phase); ribbon(g, pts.slice(0, 8), (u) => half(u * 0.78) * 0.62); loose(0); });
  // The light sits in front, as a sickle: a dot in a black ring reads as an eye.
  const arc = [];
  for (let i = 0; i <= 5; i++) {
    const a = -1.5 + (i / 5) * 2;
    arc.push([0.7 + Math.cos(a) * HEAD * 0.58, -0.4 + Math.sin(a) * HEAD * 0.58]);
  }
  fill(g, LIGHT, () => ribbon(g, arc, (u) => 1.35 * Math.sin(Math.PI * u) ** 0.7));
  fill(g, BONE, () => ribbon(g, arc.slice(1, 4), (u) => 0.7 * Math.sin(Math.PI * u) ** 0.7));
}

// The flash: a few uneven tongues of bile thrown the way the drop goes. They leave the mouth and thin out.
const TONGUES = [
  [[0.04, 30, 9], [0.5, 21, 6.4], [-0.6, 15, 5.4], [1.25, 11, 4], [-1.35, 8, 3.4]],
  [[-0.06, 29, 8.8], [-0.52, 22, 6.6], [0.66, 15, 5.2], [-1.25, 10, 4], [1.4, 9, 3.2]],
];
function paintMuzzle(g, look, p) {
  const go = out(p * 2.4);
  const leave = clamp((p - 0.3) / 0.7) ** 1.3;
  const list = TONGUES[look].map(([a, len, w], i) => {
    const from = len * leave * 0.92;
    const to = len * go;
    const pts = [];
    for (let j = 0; j <= 6; j++) {
      const d = from + ((to - from) * j) / 6;
      const b = a * (1 - 0.25 * (d / len)) + 0.05 * Math.sin(d * 0.5 + i);
      pts.push([Math.cos(b) * d, Math.sin(b) * d]);
    }
    const width = (w * (1 - 0.55 * leave)) / 2;
    return [pts, (u) => width * Math.sin(Math.PI * Math.min(1, 0.3 + 0.7 * u)) ** 0.8, to - from];
  }).filter(([, , len]) => len > 1.5);
  const puff = 7.5 * (1 - clamp(p / 0.62)) ** 0.8;
  const puffs = (color, x, r, grow) => { if (r > 0.6) fill(g, color, () => head(g, x, 0, r, look + 1, grow)); };
  fill(g, INK, () => { for (const [pts, h] of list) ribbon(g, pts, (u) => h(u) + 1.4 * (1 - 0.4 * u)); });
  puffs(INK, 1, puff, 1.5);
  fill(g, BILE, () => { for (const [pts, h] of list) ribbon(g, pts, h); });
  puffs(BILE, 1, puff, 0);
  fill(g, LIGHT, () => { for (const [pts, h] of list) ribbon(g, pts, (u) => h(u) * 0.66 * (1 - 0.5 * u)); });
  if (p < 0.6) fill(g, BONE, () => { for (const [pts, h] of list.slice(0, 3)) ribbon(g, pts.slice(0, 5), (u) => h(u) * 0.62 * (1 - u)); });
  puffs(BONE, 1.6, puff * 0.72, 0);
}

// Where the splash throws its drops: { a, d, r, land }. On the hero it bursts back and to the sides; on the floor it goes on.
function splashDrops(kind, look) {
  const s = look * 11 + (kind === 'hit' ? 2 : 5);
  const list = [];
  // Two uneven bunches on the hero, one each side of the blow, and one fan on the floor: evenly spread they read as a flower.
  const n = kind === 'hit' ? 8 : 7;
  const big = look % 2 ? 1 : -1; // the side with the longer jet
  for (let i = 0; i < n; i++) {
    const side = i < 5 ? big : -big;
    const mid = kind === 'hit' ? side * (side === big ? 1.75 : 2.35) : 0.5 * big * (i < 5 ? 1 : 0.6);
    const lead = i === 0 || i === 5;
    const wide = kind === 'hit' ? 1.1 : 1.3;
    list.push({ a: mid + (lead ? 0 : (hash(i, s) - 0.5) * wide), d: (lead ? 27 : 11) + (lead ? 8 : 15) * hash(i, s + 1), r: lead ? 2.9 : 1 + 1.2 * hash(i, s + 2), land: 0.5 + 0.45 * hash(i, s + 3) });
  }
  return list;
}
function sprayDrops(g, kind, look, time) {
  const p = (time - 0.07) / 0.93; // the bile spreads first; the drops leave from its edge, or they read as a clover
  if (p < 0) return;
  const list = splashDrops(kind, look).filter((d) => p < d.land);
  const each = (grow, k) => {
    for (const dr of list) {
      const u = p / dr.land;
      const d = 8 + (dr.d - 6) * out(u);
      drop(g, Math.cos(dr.a) * d, Math.sin(dr.a) * d, dr.a, dr.r * k * (1 - 0.75 * u ** 3), Math.min(d - 6, 13 * (1 - u) ** 1.2 + dr.r), grow);
    }
  };
  fill(g, INK, () => each(1.4, 1));
  fill(g, BILE, () => each(0, 1));
  fill(g, LIGHT, () => each(0, 0.45));
}
// The bile that sticks where it hits: a torn blot that opens and then shrinks from its edge.
function paintHit(g, look, p) {
  sprayDrops(g, 'hit', look, p); // under the blot, so they come out from its edge
  const r = 9.5 * out(p * 5 + 0.15) * (1 - clamp((p - 0.3) / 0.62)) ** 0.7;
  if (r > 1) {
    fill(g, INK, () => blot(g, 0, 0, r, look + 2, 0.85, 1.12, 0.16, 1.6));
    fill(g, BILE, () => blot(g, 0, 0, r, look + 2, 0.85, 1.12, 0.16));
    fill(g, p < 0.35 ? BONE : LIGHT, () => blot(g, -r * 0.08, -r * 0.12, r * 0.55, look + 4, 0.8, 1.05, 0.14));
  }
}
function paintMiss(g, look, p) {
  const q = clamp((p - 0.45) / 0.55);
  const r = 9 * out(p * 9) * (1 - q) ** 0.7;
  const marks = (grow, k) => {
    for (const dr of splashDrops('miss', look)) {
      const size = p * 2.6 < dr.land ? 0 : dr.r * k * (1 - clamp(q * 1.4));
      drop(g, Math.cos(dr.a) * dr.d, Math.sin(dr.a) * dr.d, dr.a, size, size * 0.5, size > 0.3 ? grow : 0);
    }
  };
  if (r > 0.8) {
    fill(g, STAIN[0], () => { blot(g, 0, 0, r, look + 5, 1.25, 0.85, 0.3, 1.3); marks(1.1, 1); });
    fill(g, STAIN[1], () => { blot(g, 0, 0, r, look + 5, 1.25, 0.85, 0.3); marks(0, 1); });
    fill(g, STAIN[2], () => blot(g, r * 0.12, -r * 0.12, r * 0.6 * (1 - q), look + 7, 1.2, 0.75, 0.3));
  }
  if (p * 2.6 < 1) sprayDrops(g, 'miss', look, p * 2.6);
}

function paintSwell(g, w) {
  const r = HEAD * 0.95 * (0.35 + 0.65 * w);
  const turn = w * 6;
  fill(g, INK, () => head(g, 0, -r * 0.5, r, turn, 1.4));
  fill(g, SHADE, () => head(g, 0, -r * 0.5, r, turn));
  fill(g, BILE, () => head(g, -r * 0.11, -r * 0.62, r * 0.8, turn));
  fill(g, LIGHT, () => ribbon(g, [[-0.56, -0.6], [-0.41, -0.98], [0, -1.17]].map(([a, b]) => [a * r, b * r]), (u) => 0.22 * r * Math.sin(Math.PI * u)));
}

const PAINT = { muzzle: paintMuzzle, hit: paintHit, miss: paintMiss };
const shotPaint = (frame) => (g) => paintShot(g, frame);
const spitPaint = (kind, look, frame) => (g) => PAINT[kind](g, look, (frame + 0.5) / FRAMES[kind]);
const swellPaint = (frame) => (g) => paintSwell(g, (frame + 1) / SWELL_FRAMES);
const IMAGES = [];
for (let f = 0; f < SHOT_FRAMES; f++) IMAGES.push([`shot:${f}`, shotPaint(f)]);
for (let f = 0; f < SWELL_FRAMES; f++) IMAGES.push([`swell:${f}`, swellPaint(f)]);
for (const kind of Object.keys(PAINT)) for (let look = 0; look < LOOKS; look++) for (let f = 0; f < FRAMES[kind]; f++) IMAGES.push([`${kind}:${look}:${f}`, spitPaint(kind, look, f)]);
addImages(IMAGES);

// Draws one image at x, y turned to ang and stretched by kx, ky. Leaves the transform reset.
function place(ctx, key, zd, x, y, ang, kx, ky, paint, light = 0) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  ctx.setTransform(c * kx, s * kx, -s * ky, c * ky, x, y);
  drawCell(ctx, key, zd, 1, paint, light);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// How far from its middle a drawing reaches, in units, so what is off the screen is skipped.
export const SHOT_REACH = 48;

// s: a world shot; x, y: its place on the canvas. It leaves the mouth, not the middle of the body.
// light: a shaft's on it, 0..1.
export function drawShot(ctx, s, x, y, zd, still = false, light = 0) {
  const k = 1 - clamp(s.t / LEAVE);
  const frame = still ? 0 : Math.floor(s.t * SHOT_FPS) % SHOT_FRAMES;
  const from = s.facing === undefined ? 0 : k * k;
  const ox = from ? mouthX(s, 0) * from * zd : 0;
  const oy = from ? mouthY(s, 0) * from * zd : 0;
  place(ctx, `shot:${frame}`, zd, x + ox, y + oy, Math.atan2(s.vy, s.vx), 1 - 0.5 * k, 1 + 0.15 * k, shotPaint(frame), light);
}

// The drop that swells at the mouth before the shot. w: the wind-up, 0..1; x, y: the middle of the Spitter.
export function drawSwell(ctx, e, w, x, y, zd) {
  if (w <= 0.05) return;
  const frame = Math.min(SWELL_FRAMES - 1, Math.floor(w * SWELL_FRAMES));
  place(ctx, `swell:${frame}`, zd, x + mouthX(e, w) * zd, y + mouthY(e, w) * zd, 0, e.scale, e.scale, swellPaint(frame));
}

// sp: an item of fx.spits. x, y: its place on the canvas (the middle of the shooter for a flash).
export function drawSpit(ctx, sp, x, y, zd) {
  const look = sp.seed % LOOKS;
  const n = FRAMES[sp.kind];
  const frame = sp.still ? Math.floor(n * 0.3) : Math.min(n - 1, Math.floor((sp.t / sp.life) * n)); // reduced motion: one still drawing
  const flash = sp.kind === 'muzzle';
  const k = flash ? sp.scale : 1;
  place(ctx, `${sp.kind}:${look}:${frame}`, zd, flash ? x + mouthX(sp, 0) * zd : x, flash ? y + mouthY(sp, 0) * zd : y, sp.ang, k, k, spitPaint(sp.kind, look, frame));
}
