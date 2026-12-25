// The hero's good moments in the cut-paper style: a level gained, a chest opened and the Second Chance. Pure functions of
// the burst's own time (fx.bursts), in world units, painted ahead on a few small sheets (see makeSheet in deathfx.js).
// Each has a start, a peak and an end made by shape: the eye shuts, the chest folds, the arms thin out and sink.
import { addRibbon as ribbon, clamp, hash } from './weaponfx.js';
import { SECOND_CHANCE } from '../data/balance.js';
import { BURST_LIFE } from '../fx/fxworld.js';
import { addImages, blot, drop, fill, makeSheet, out, poly } from './deathfx.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b';
const TEAL = ['#0d315a', '#085a6c', '#078095', '#3fc4c0', '#a8f0e2']; // from the shade to the light
const GOLD = ['#b06a14', '#f0a830', '#ffd86a']; // [shade, body, light]
const BLOOD = ['#5c1036', '#85132a', '#b0213a', '#d9617c'];
const VOID = '#0a1b2c';
const WINE = '#8f3e48';
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const ease = (u) => { const v = clamp(u); return v * v * (3 - 2 * v); };
const mix = (a, b, k) => a + (b - a) * k;
const steps = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// ---- Level up: a great eye opens on the floor, with the hero as its pupil, and shuts into a line.
export const LEVEL = { slit: 0.05, open: 0.17, hold: 0.36, shut: 0.56, life: BURST_LIFE.level };
const EYE_FRAMES = 8;
const EYE_W = 84;
// The lids at x: how far up and down the eye is open there. o: 0..1 how open it is.
const lids = (x, o) => {
  const k = Math.max(0, 1 - Math.abs(x / EYE_W) ** 1.8);
  return [-(36 * o * k ** 0.8 * (1 + 0.1 * Math.sin(x / 26)) + 0.8 * k), 27 * o * k ** 0.95 * (1 - 0.1 * Math.sin(x / 21)) + 0.8 * k];
};
// look: tones takes the place of TEAL; iris and pupil make those parts bigger. pupil(points): paints inside the pupil.
function paintEye(g, o, { tones = TEAL, iris = 1, pupil = 1, inPupil = null } = {}) {
  const N = 18;
  const xs = steps(N + 1, (i) => (i / N * 2 - 1) * EYE_W);
  const shape = (up, down, wide) => poly(g, [
    ...xs.map((x) => [x * wide, lids(x, o)[0] - up * (0.35 + 0.65 * (1 - (x / EYE_W) ** 2))]),
    ...xs.slice(1, -1).reverse().map((x) => [x * wide, lids(x, o)[1] + down * (0.35 + 0.65 * (1 - (x / EYE_W) ** 2))]),
  ]);
  fill(g, INK, () => shape(8.5 * o + 2, 5 * o + 1.8, 1.07));
  fill(g, tones[2], () => shape(6 * o + 0.7, 3 * o + 0.6, 1.035));
  fill(g, INK, () => shape(2.4 * o, 1.4 * o, 1));
  fill(g, BONE_SHADE, () => shape(0, 0, 0.965));
  if (o < 0.2) return;
  // Whatever is on the ball stays between the lids.
  const inside = (pts) => pts.map(([x, y]) => { const [a, b] = lids(x, o); return [x, Math.min(b, Math.max(a, y))]; });
  fill(g, BONE, () => poly(g, inside([...xs.map((x) => [x * 0.95, -99]), ...xs.slice(1, -1).reverse().map((x) => [x * 0.95, mix(-30, 14, (1 - (x / EYE_W) ** 4)) * o - 2 * Math.sin(x / 15)])])));
  fill(g, WINE, () => {
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const y = (hash(i, 3) - 0.5) * 26;
      const from = 70 - 0.9 * Math.abs(y);
      const len = 16 + 14 * hash(i, 5);
      ribbon(g, inside(steps(5, (j) => [side * (from - (len * j) / 4), y * (1 - 0.1 * j) + (j % 2 ? 2.4 : -1.2) * (hash(i, 7) + 0.4)])), (u) => 0.95 * (1 - u) + 0.1);
    }
  });
  const round = (rx, ry, seed, rag) => inside(steps(24, (j) => {
    const a = (j / 24) * TAU;
    const k = 1 + rag * Math.sin(5 * a + seed) + rag * 0.7 * Math.sin(8 * a + seed * 2);
    return [Math.cos(a) * rx * k, 1 + Math.sin(a) * ry * k];
  }));
  const disc = (rx, ry, seed, rag, k = iris) => poly(g, round(rx * k, ry * k, seed, rag));
  fill(g, INK, () => disc(41, 31, 1, 0.012));
  fill(g, tones[1], () => disc(38, 28.5, 1, 0.015));
  fill(g, tones[2], () => disc(33, 24.5, 2, 0.05));
  fill(g, tones[3], () => { // fibres of the iris, long and short
    for (let i = 0; i < 17; i++) {
      const a = ((i + 0.5 * hash(i, 11)) / 17) * TAU;
      const r0 = 21 * pupil;
      const r1 = r0 + 6 + 8 * hash(i, 12);
      ribbon(g, inside(steps(4, (j) => { const r = mix(r0, r1, j / 3); const b = a + 0.05 * j; return [Math.cos(b) * r, 1 + Math.sin(b) * r * 0.74]; })), (u) => 1.5 * (1 - u) ** 0.8 + 0.1);
    }
  });
  fill(g, INK, () => disc(22.5, 16.6, 4, 0.02, pupil));
  fill(g, VOID, () => disc(20.5, 14.8, 4, 0.02, pupil));
  inPupil?.(round(20.5 * pupil, 14.8 * pupil, 4, 0.02));
}

// How open and how wide the eye is, t seconds into the clock of LEVEL.
export function eyeAt(t) {
  const open = t < LEVEL.open ? ease((t - LEVEL.slit * 0.6) / (LEVEL.open - LEVEL.slit * 0.6)) : 1 - ease((t - LEVEL.hold) / (LEVEL.shut - LEVEL.hold));
  return { open, wide: Math.min(0.15 + 0.85 * out(t / LEVEL.slit), 1 - clamp((t - LEVEL.shut) / (LEVEL.life - LEVEL.shut)) ** 1.6) };
}
// The abyss's own eye, painted live at any size (k: px per unit), its middle at x, y; red on Hard.
const RED = ['#2a0716', '#5c1036', '#85132a', '#d9617c'];
export function drawAbyssEye(ctx, { open, wide = 1 }, x, y, k, { red = false, ...look } = {}) {
  if (wide <= 0.02) return;
  ctx.setTransform(k * wide, 0, 0, k * Math.min(1, 0.4 + wide), x, y);
  paintEye(ctx, open, { ...look, tones: red ? RED : TEAL });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
const eyeOpen = (f) => ((f + 0.35) / (EYE_FRAMES - 0.65)) ** 1.15;
const eyes = makeSheet('levelEye', steps(EYE_FRAMES, (f) => (g) => paintEye(g, eyeOpen(f))), 380);

// Drops of light that leave the eye and rise round him: they stretch as they go up and dry out at the top.
// [x, y of the foot, size, delay]: uneven, none over his face.
const RISING = [[-62, 0, 0.8, 0.07], [-45, 12, 1.25, 0.01], [-33, -12, 0.6, 0.12], [-54, -8, 0.5, 0.17], [36, 16, 0.75, 0.09], [50, -2, 1.35, 0], [66, 3, 0.7, 0.05], [43, -14, 0.5, 0.16]];
const RISE_TIME = 0.4;

// ---- Second Chance: the arms of his mantle close over him, beat once and fling open.
export const REVIVE = { shut: 0.2, beat: SECOND_CHANCE.pushAt, open: 0.58, back: 0.74, life: BURST_LIFE.revive };
// Angles along an arm on his right side, from the root to the tip, in degrees: 0 is outward, -90 up.
const POSE = {
  curled: [-80, -75, -50, 60, 230],
  shut: [-24, -80, -128, -122, -40],
  tight: [-32, -92, -138, -128, -10],
  open: [-62, -40, -8, 14, -120],
  flat: [-12, 0, 8, -10, -170],
};
const ARM = [ // [from, to, how far between, length, width]
  ['curled', 'shut', 0, 0.3, 0.7], ['curled', 'shut', 0.3, 0.58, 0.9], ['curled', 'shut', 0.65, 0.84, 1], ['curled', 'shut', 0.92, 0.97, 1],
  ['shut', 'tight', 0, 1, 1], ['shut', 'tight', 1, 0.98, 1.1],
  ['tight', 'open', 0.32, 1, 1.05], ['tight', 'open', 0.8, 1.05, 1], ['tight', 'open', 1.14, 1.06, 0.95], ['tight', 'open', 1, 1, 0.95],
  ['open', 'flat', 0.3, 0.9, 0.85], ['open', 'flat', 0.65, 0.72, 0.7], ['open', 'flat', 0.9, 0.5, 0.52], ['open', 'flat', 1, 0.27, 0.34],
];
function paintArm(g, [a, b, k, len, wide]) {
  const n = 18;
  const angle = (u) => {
    const at = u * 4;
    const i = Math.min(3, Math.floor(at));
    const of = (p) => mix(POSE[p][i], POSE[p][i + 1], ease(at - i) * 0.5 + (at - i) * 0.5);
    return mix(of(a), of(b), k) * DEG;
  };
  const pts = [[0, 0]];
  for (let i = 0; i < n; i++) {
    const t = angle((i + 0.5) / n);
    const step = ((96 * len) / n) * (i > n - 6 ? 0.72 : 1.09);
    pts.push([pts[i][0] + Math.cos(t) * step, pts[i][1] + Math.sin(t) * step]);
  }
  const h = (u) => 12.5 * wide * (1 - 0.84 * u ** 1.15) * (u > 0.97 ? 0.6 : 1) * Math.min(1, 0.3 + 7 * u) ** 0.7;
  fill(g, INK, () => ribbon(g, pts, (u, i, side) => h(u) + (1.5 + 0.9 * hash(i * 2 + side, 4)) * (u > 0.97 ? 0.6 : 1) * Math.min(1, wide * 1.2)));
  fill(g, TEAL[1], () => ribbon(g, pts, h));
  fill(g, TEAL[2], () => ribbon(g, pts, (u, i, side) => (side < 0 ? -h(u) * 0.15 : h(u) * 0.84)));
  // Suckers on the outer side, smaller toward the tip.
  for (const [grow, color] of [[0.8, INK], [0, TEAL[3]]]) {
    fill(g, color, () => {
      for (let i = 2; i < n - 2; i += 2) {
        const [x, y] = pts[i];
        const t = Math.atan2(pts[i + 1][1] - pts[i - 1][1], pts[i + 1][0] - pts[i - 1][0]);
        const w = h(i / n);
        const r = w * 0.27 + grow;
        if (w < 1.6) continue;
        const cx = x - Math.sin(t) * w * 0.4;
        const cy = y + Math.cos(t) * w * 0.4;
        poly(g, steps(7, (j) => [cx + Math.cos(t + (j / 7) * TAU) * r * 1.15, cy + Math.sin(t + (j / 7) * TAU) * r * 0.95]));
      }
    });
  }
}
const arms = makeSheet('reviveArm', ARM.map((a) => (g) => paintArm(g, a)));
// Where the arms are rooted, as an angle round his feet (0 to his right, 90 toward the viewer), and their size.
const ROOTS = [[-158, 0.94], [-84, 1.06], [-22, 1], [172, 0.9], [8, 0.98], [128, 0.86], [52, 0.94], [96, 0.74]];
const armFrame = (t) => {
  const R = REVIVE;
  if (t < R.shut) return Math.min(3, Math.floor((t / R.shut) * 4));
  if (t < R.beat) return t > R.shut + 0.09 && t < R.beat - 0.05 ? 5 : 4;
  if (t < R.open) return 6 + Math.min(2, Math.floor(((t - R.beat) / (R.open - R.beat)) * 3));
  if (t < R.back) return 9;
  return 10 + Math.min(3, Math.floor(((t - R.back) / (R.life - R.back)) * 4));
};
const paintSpill = (g) => {
  fill(g, '#1d0510', () => blot(g, 0, 0, 55, 5.2, 1.25, 0.46, 0.3, 2));
  fill(g, '#470d29', () => blot(g, 0, 0, 55, 5.2, 1.25, 0.46, 0.3));
  fill(g, '#6d1230', () => blot(g, 8, -4, 34, 7.7, 1.3, 0.42, 0.34));
};

// ---- Drops, for the blood of the Second Chance and the gold of the chest: a round head and a tail behind it.
const DROP_TAILS = [2, 9];
const drops = (tones) => DROP_TAILS.map((tail) => (g) => {
  fill(g, INK, () => drop(g, 0, 0, 0, 4, tail, 1.4));
  fill(g, tones[0], () => drop(g, 0, 0, 0, 4, tail));
  fill(g, tones[1], () => drop(g, 0, 0, 0, 3.7, tail, 0, -1));
  fill(g, tones[2], () => drop(g, 0.4, -0.7, 0, 1.6, tail * 0.5, 0, -1));
});
const bits = makeSheet('rewardBits', [paintSpill, ...drops(BLOOD.slice(1)), ...drops(GOLD), ...drops([TEAL[2], TEAL[3], TEAL[4]])]);
const BLOOD_DROP = 1;
const GOLD_DROP = 3;
const LIGHT_DROP = 5;

// ---- Chest: the lid flies open, gold gushes out and runs to the hero, and the box folds flat.
export const CHEST = { land: 0.06, lid: 0.17, gush: 0.09, gushed: 0.62, fold: 0.8, life: BURST_LIFE.chest };
// The shapes of assets/item-chest.svg, without the light that leaks from the closed lid; the hinge is on the left.
const BOX = [
  [INK, [1.2, 18, 42.1, 16.3, 41.6, 38, 21.9, 39.4, 1.8, 38.5]],
  ['#66422b', [2.7, 19.3, 40.2, 18.2, 39.4, 35.9, 21.8, 37.2, 3.9, 36.4]],
  ['#45291b', [3.3, 30.9, 21.7, 31.7, 39.7, 30.1, 39.3, 35.9, 21.7, 37.2, 3.8, 36.3]],
  [INK, [9.1, 18.3, 8.1, 24.3, 7.9, 31, 8.9, 37.9, 14.3, 37.3, 14.7, 30.8, 14.5, 24.5, 15.5, 17.6]],
  [BONE, [9.8, 19.1, 9.6, 24.4, 9.6, 30.9, 9.8, 36.9, 13.6, 36.6, 13.2, 30.9, 13.2, 24.5, 13.6, 19.3]],
  [INK, [27.6, 18, 28.3, 24.3, 27.5, 30.7, 26.3, 38, 33.2, 38.5, 33.2, 31.1, 33.7, 24.2, 33.1, 17.8]],
  [BONE, [28.6, 18.9, 29, 24.3, 28.9, 30.8, 28.2, 36.5, 31.9, 36.9, 32.5, 31, 32.6, 24.3, 32.4, 18.7]],
  [INK, [0.8, 29.9, 1.1, 39.1, 9.4, 38.9]],
  [BONE, [1.7, 31.7, 2.5, 37.6, 7.5, 38]],
  [INK, [41.4, 28.7, 40.9, 38, 33.1, 38.7]],
  [BONE, [40.5, 30.9, 40.1, 37.2, 35.1, 37.6]],
];
const HOLLOW = [ // the open mouth of the box, seen a bit from above, full of gold
  [INK, [1.2, 19, 5, 11.5, 38, 10.4, 42.3, 17.6, 40, 20.6, 3, 21.2]],
  [GOLD[0], [4, 18.6, 7, 13.4, 36.6, 12.4, 39.6, 17.2]],
  [GOLD[1], [6, 18.6, 11, 14.8, 18, 15.6, 24, 13.6, 33, 15, 37.8, 17.3]],
  [GOLD[2], [10, 17.6, 14, 15.8, 19, 16.8, 25, 14.9, 28, 17.2]],
];
const LID = [
  [INK, [-0.1, 20.4, 0.8, 11.2, 5.7, 4, 13.3, -0.2, 22.1, -1.6, 30.8, -0.2, 37.6, 0.5, 41.7, 5.8, 42.8, 10.7, 25, 15.2]],
  ['#85583e', [1.9, 18.3, 2.4, 11.7, 6.8, 5.3, 14, 1.6, 22.2, -0.2, 30.6, 0.6, 36.4, 2.4, 40.5, 6.5, 41.1, 9.7, 24.8, 14.2]],
  ['#66422b', [2, 16.7, 24.7, 12.6, 41.2, 8.5, 41.3, 9.7, 24.8, 14.2, 1.7, 18.4]],
  [INK, [6.7, 1.5, 6, 7.1, 7.4, 12.5, 8.4, 18.6, 13.8, 16.4, 12.8, 11.4, 12, 7.1, 13.4, 2]],
  [BONE, [7.9, 3, 7.6, 7.1, 8.1, 12.3, 9.4, 17, 13, 15.9, 11.7, 11.7, 11.2, 7.1, 11.7, 3.3]],
  [INK, [24.4, -0.5, 26.6, 4.7, 27.4, 8.8, 26.7, 14.1, 33.7, 14.3, 32.8, 8.5, 32.6, 3.4, 31.3, -2.3]],
  [BONE, [26.6, 0.7, 27.9, 4.4, 28.5, 8.8, 28.3, 12.6, 32, 12.7, 32.1, 8.5, 31.4, 3.7, 30.2, -0.4]],
  [INK, [26.8, 17.6, 24.4, 21.6, 20.7, 23.5, 16.5, 20.2, 14.6, 16.2, 16.5, 12.9, 19.6, 9.8, 24.6, 11.2]],
  [BONE, [24.8, 17.4, 23.2, 20.3, 20.8, 21.6, 17.6, 19.4, 16.7, 16.2, 17.5, 13.6, 20, 11.8, 23.2, 12.7]],
  [INK, [20.9, 11.4, 24.6, 16.7, 20.9, 21.6, 17, 16.7]],
  [TEAL[3], [20.9, 13.4, 23.4, 16.7, 20.9, 20.5, 18.4, 16.7]],
  [TEAL[4], [20.9, 13.4, 18.4, 16.7, 20.9, 16.7]],
];
const CHEST_SCALE = 0.86; // units per point of the drawing: a third bigger than the pickup, so it reads while it opens
const HINGE = [2, 18.5];
// at: the point of the drawing that sits at 0, 0.
const paintShapes = (list, at) => (g) => {
  for (const [color, xy] of list) fill(g, color, () => poly(g, steps(xy.length / 2, (i) => [(xy[2 * i] - at[0]) * CHEST_SCALE, (xy[2 * i + 1] - at[1]) * CHEST_SCALE])));
};
const FLOOR = [21.5, 39];
const chestParts = makeSheet('chestParts', [paintShapes([...HOLLOW, ...BOX], FLOOR), paintShapes(LID, HINGE)]);
// The gold: one tall jet and two uneven ones to the sides, that leave the box, tear off and fall into drops.
const GUSH_FRAMES = 9;
const JETS = [[-98, 74, 6.4, 0], [-58, 50, 4.8, 0.07], [-134, 38, 4, 0.12], [-80, 52, 3.4, 0.2], [-114, 58, 3, 0.25]]; // [degrees, height, width, delay]
function paintGush(g, f) {
  const p = (f + 0.5) / GUSH_FRAMES;
  const list = JETS.flatMap(([deg, tall, wide, late], i) => {
    const u = clamp((p - late) / 0.7);
    const head = out(u * 1.5);
    const foot = clamp((u - 0.4) / 0.6) ** 1.2;
    if (head - foot < 0.04) return [];
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    const pts = steps(10, (j) => { const v = mix(foot, head, j / 9); return [c * tall * v * 1.15, s * tall * (v - 0.28 * v * v * (1 + u)) * 1.25]; });
    const [x, y] = pts[9];
    const a = Math.atan2(y - pts[8][1], x - pts[8][0]);
    const R = wide * (1 - 0.5 * foot) * Math.min(1, 0.5 + 2 * u);
    return [{ pts, x, y, a, R, foot }];
  });
  // A thread that swells into a round head.
  const all = (color, grow, k, side = 0) => {
    fill(g, color, () => { for (const j of list) ribbon(g, j.pts, (v, i, sd) => (side && sd > 0 ? 0 : (j.R * (0.34 * (1 - j.foot) + 0.42 * v * v) + grow) * k)); });
    fill(g, color, () => { for (const j of list) drop(g, j.x, j.y, j.a, j.R * k, j.R * 1.4, grow, side); });
  };
  all(INK, 1.6, 1);
  all(GOLD[0], 0, 1);
  all(GOLD[1], 0, 0.94, -1);
  all(GOLD[2], 0, 0.5, -1);
}
const gush = makeSheet('chestGush', steps(GUSH_FRAMES, (f) => (g) => paintGush(g, f)));
const COINS = 10;

export const REWARD_SHEETS = [eyes, arms, bits, chestParts, gush];
addImages(REWARD_SHEETS.map((s) => s.image));

// Draws part i of a sheet at x, y px, turned to ang and stretched by kx, ky. Leaves the transform reset.
function put(ctx, sheet, i, zd, x, y, ang, kx, ky) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  ctx.setTransform(c * kx, s * kx, -s * ky, c * ky, x, y);
  sheet.draw(ctx, i, zd);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
const FEET = 27; // units from the hero's middle down to the ground he stands on

// b: an item of fx.bursts { kind: 'level' | 'revive' | 'chest', still, big, side, t }. x, y: the hero's middle on the canvas, or
// the chest's foot. zd: px per unit. Three layers: under the actors, right behind the hero, and over everyone but the enemy shots.
export function drawRewardFloor(ctx, b, x, y, zd) {
  if (b.kind === 'level') {
    const t = b.still ? LEVEL.open : b.t;
    const { open: o, wide } = eyeAt(t);
    if (wide <= 0.02) return;
    put(ctx, eyes, Math.min(EYE_FRAMES - 1, Math.floor(o * EYE_FRAMES)), zd, x, y + FEET * zd, 0, wide, Math.min(1, 0.4 + wide));
  } else if (b.kind === 'revive' && !b.still) {
    const k = 1 - ease(b.t / REVIVE.beat); // the blood he lost runs back to him
    if (k > 0.03) put(ctx, bits, 0, zd, x, y + FEET * zd, 0, k, k);
  }
}

// The arms of his mantle at time b.t of REVIVE: the ones behind him, or the ones in front.
export function drawArms(ctx, b, x, y, zd, front) {
  const t = b.still ? REVIVE.open + 0.01 : b.t;
  const f = armFrame(t);
  const beat = t > REVIVE.shut && t < REVIVE.beat ? 0.07 * Math.sin(((t - REVIVE.shut) / (REVIVE.beat - REVIVE.shut)) * Math.PI) : 0;
  for (const [deg, size] of ROOTS) {
    if (front !== deg > 0 && deg !== 8 && deg !== 172) continue;
    if (!front && (deg === 8 || deg === 172)) continue;
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    put(ctx, arms, f, zd, x + c * 25 * zd, y + (FEET + 2 + 8 * s) * zd, 0, Math.sign(c) * (0.42 + 0.58 * Math.abs(c)) * size * (1 - beat), size * (1 + beat));
  }
}
// x, y: as in drawRewardFloor: the hero's middle, or the chest's foot. The box stays behind him, so it never hides him.
export function drawRewardBehind(ctx, b, x, y, zd) {
  if (b.kind === 'revive') drawArms(ctx, b, x, y, zd, false);
  else if (b.kind === 'chest') drawBox(ctx, b, x, y, zd);
}

function drawLevelAir(ctx, b, x, y, zd) {
  if (b.still) return;
  for (const [dx, dy, size, late] of RISING) {
    const p = (b.t - 0.04 - late) / RISE_TIME;
    if (p <= 0 || p >= 1) continue;
const k = size * Math.min(1, p * 6) * (p > 0.7 ? (1 - p) / 0.3 : 1);
    const long = 1 + 0.9 * Math.sin(Math.PI * Math.min(1, p * 1.3)) ** 2;
    put(ctx, bits, LIGHT_DROP + (p < 0.55 ? 1 : 0), zd, x + dx * (1 + 0.1 * p) * zd, y + (FEET + dy - (52 + 34 * size) * out(p)) * zd, -Math.PI / 2, k * long, k);
  }
}
function drawReviveAir(ctx, b, x, y, zd) {
  drawArms(ctx, b, x, y, zd, true);
  const p = (b.t - REVIVE.beat) / 0.42;
  if (b.still || p <= 0 || p >= 1) return;
  for (let i = 0; i < 13; i++) { // blood flung off in three uneven bunches
    const bunch = [-0.35, -1.35, -2.75][i % 3];
    const a = bunch + (hash(i, 21) - 0.5) * 0.9;
    const far = 44 + 46 * hash(i, 22);
    const u = p / (0.7 + 0.3 * hash(i, 23));
    if (u >= 1) continue;
    const go = 0.25 + 0.75 * out(u);
    const up = 52 * (0.5 + hash(i, 24)) * (u - u * u * 1.5);
    const k = (0.45 + 0.7 * hash(i, 25)) * (u > 0.75 ? (1 - u) / 0.25 : 1);
    const px = Math.cos(a) * far * go;
    const py = Math.sin(a) * far * 0.8 * go - up;
    put(ctx, bits, BLOOD_DROP + (u < 0.5 ? 1 : 0), zd, x + px * zd, y + (py + 2) * zd, Math.atan2(Math.sin(a) * 0.8 * (1 - u) * 90 - 52 * (1 - 3 * u), Math.cos(a) * (1 - u) * 90 + 0.01), k, k);
  }
}
const chestSize = (b) => (b.big ? 1.6 : 1);
const chestTime = (b) => (b.still ? CHEST.lid : b.t);
function drawBox(ctx, b, x, y, zd) {
  const C = CHEST;
  const S = chestSize(b);
  const t = chestTime(b);
  const land = t < C.land ? 0.72 + 0.28 * (t / C.land) : 1 + 0.12 * Math.sin(clamp((t - C.land) / 0.16) * Math.PI);
  const fold = clamp((t - C.fold) / 0.16); // flat as paper, then the strip that is left shortens
  const gone = clamp((t - C.fold - 0.14) / (C.life - C.fold - 0.14));
  const sx = -S * b.side * (2 - land) * (1 + 0.2 * fold) * (1 - gone); // the lid opens away from the hero
  const sy = S * land * Math.max(0.07, 1 - fold ** 1.5);
  if (Math.abs(sx) > 0.02) {
    const swing = clamp((t - C.land * 0.7) / (C.lid - C.land * 0.7));
    const lid = -1.4 * ease(swing) * (1 + 0.22 * Math.sin(clamp((t - C.lid) / 0.3) * TAU) * (1 - clamp((t - C.lid) / 0.3)));
    const part = (i, turn, [px, py]) => { // everything folds with the box
      ctx.setTransform(sx, 0, 0, sy, x, y);
      ctx.translate((px - FLOOR[0]) * CHEST_SCALE * zd, (py - FLOOR[1]) * CHEST_SCALE * zd);
      ctx.rotate(turn);
      chestParts.draw(ctx, i, zd);
    };
    if (swing > 0.5) part(1, lid, HINGE); // the open lid is behind the box
    part(0, 0, FLOOR);
    if (swing <= 0.5) part(1, lid, HINGE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
// hx, hy: the hero's middle on the canvas: the gold runs to where he is now.
function drawGold(ctx, b, x, y, zd, hx, hy) {
  const S = chestSize(b);
  const mouth = 21 * CHEST_SCALE * S;
  const g = (chestTime(b) - CHEST.gush) / (CHEST.gushed - CHEST.gush);
  if (g > 0 && g < 1) put(ctx, gush, Math.floor(g * GUSH_FRAMES), zd, x, y - mouth * zd, 0, S * b.side, S);
  if (b.still) return;
  for (let i = 0; i < COINS; i++) {
    const p = (b.t - 0.22 - 0.36 * (i + hash(i, 31)) / COINS) / (0.38 + 0.08 * hash(i, 32));
    if (p <= 0 || p >= 1) continue;
    // Up out of the jet, then it falls toward the hero, faster and faster.
    const a = -Math.PI / 2 + (hash(i, 33) - 0.5) * 2.4;
    const at = (q) => {
      const go = out(q * 1.4);
      const home = clamp((q - 0.25) / 0.75) ** 2;
      const ax = x + Math.cos(a) * 40 * S * go * zd;
      const ay = y + (-mouth - 18 * S + Math.sin(a) * 40 * S * go + 26 * q * q) * zd;
      return [mix(ax, hx, home), mix(ay, hy + 4 * zd, home)];
    };
    const [px, py] = at(p);
    const [qx, qy] = at(p + 0.03);
    const k = (0.62 + 0.5 * hash(i, 34)) * Math.min(1, p * 5) * (p > 0.86 ? (1 - p) / 0.14 : 1);
    put(ctx, bits, GOLD_DROP + (p > 0.72 ? 1 : 0), zd, px, py, Math.atan2(qy - py, qx - px), k, k);
  }
}
export function drawRewardAir(ctx, b, x, y, zd, hx = x, hy = y) {
  if (b.kind === 'level') drawLevelAir(ctx, b, x, y, zd);
  else if (b.kind === 'revive') drawReviveAir(ctx, b, x, y, zd);
  else drawGold(ctx, b, x, y, zd, hx, hy);
}
