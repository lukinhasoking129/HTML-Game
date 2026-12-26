// The Matriarch's attacks and death in the cut-paper style: her gaze as a ray out of the pupil with a line that winds round it, warnings drawn as veins that
// close in, a blow that breaks the floor in slabs, and a death in stages. Pure functions of time, in world units. They
// are painted ahead and kept as images (see drawCell in deathfx.js), and the big ones are put together from small images:
// a path filled live costs milliseconds, and one image of a thin vein across the screen is megabytes of nothing. Every effect ends by shape. Only looks: the areas and the times
// belong to game/boss.js.
import { addRibbon as ribbon, clamp, hash } from './weaponfx.js';
import { BOSS_DEATH_LIFE } from '../fx/fxworld.js';
import { addImages, blot, drawCell, drop, fill, makeSheet, out, poly } from './deathfx.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b';
const FLESH = ['#561d52', '#872a74', '#b83a9e']; // [shade, body, light]
const VEIN = '#e070c0';
const WINE = '#8f3e48';
const PUPIL = '#4a0d2b';
const WARN = '#b0213a'; // the game's danger red
const WARN_HI = '#ef5a70';
const TAU = Math.PI * 2;
const lerp = (a, b, u) => a + (b - a) * u;

// A crooked vein from x, y: points of a zigzag `len` long that heads for a.
function vein(x, y, a, len, n, seed, wild = 0.8) {
  const pts = [[x, y]];
  for (let j = 1; j <= n; j++) {
    const b = a + (j % 2 ? 1 : -1) * wild * (0.35 + 0.65 * hash(j, seed)) * 0.7;
    x += (Math.cos(b) * len) / n;
    y += (Math.sin(b) * len) / n;
    pts.push([x, y]);
  }
  return pts;
}
// The first k (0..1) of a line.
function cut(pts, k) {
  if (k >= 1) return pts;
  const n = (pts.length - 1) * k;
  const m = Math.floor(n);
  const a = pts[m];
  const b = pts[m + 1];
  return [...pts.slice(0, m + 1), [lerp(a[0], b[0], n - m), lerp(a[1], b[1], n - m)]];
}
const lines = (g, color, list, grow = 0) => fill(g, color, () => { for (const [pts, h] of list) if (pts.length > 1) ribbon(g, pts, (u, i, side) => h(u, i, side) + grow * (1 - 0.5 * u)); });

// ---- The gaze: a heavy ray of her light that bursts out of the pupil. A white-hot core, and one line that winds round
// it without end, over it and then behind it. Drawn along +x.
const GAZE_FRAMES = 8;
const GAZE_FPS = 22;
const SHUT_FRAMES = 7;
const COIL = 87.5; // units between two turns of the line round the ray; it runs one turn in each round of the frames
const FLOW = 175; // units the ray streams in one round of the frames
// The burst round the pupil: uneven tongues, longer the way the ray goes. r: its size.
const TONGUES = [[0.5, 1.25], [-0.62, 1.1], [1.25, 0.72], [-1.4, 0.86], [2.2, 0.55], [-2.35, 0.62], [3.05, 0.42]];
function flare(g, r, turn, grow, k) {
  for (const [i, [a, len]] of TONGUES.entries()) {
    const L = r * len * (0.88 + 0.12 * Math.sin(turn + i * 2.4)) * k + grow * 1.5;
    const pts = [0, 1, 2, 3, 4].map((j) => { const u = j / 4; const b = a * (1 - 0.22 * u); return [Math.cos(b) * L * u, Math.sin(b) * L * u]; });
    ribbon(g, pts, (u) => (r * 0.27 * k + grow) * (1 - u) ** 0.75);
  }
  poly(g, Array.from({ length: 11 }, (_, j) => { const a = (-j / 11) * TAU; const q = r * 0.5 * k * (0.94 + 0.12 * hash(j, 8)) + grow; return [Math.cos(a) * q, Math.sin(a) * q]; })); // the same way round as a ribbon
}
// off: 0 while it lasts; 0..1 as its tail leaves the eye and it thins and breaks up.
function paintGaze(g, len, half, f, off) {
  const ph = (f / GAZE_FRAMES) * TAU;
  const tail = off > 0 ? len * 0.5 * off ** 1.4 : 0;
  const thin = 1 - off ** 1.3;
  const N = 64;
  const pts = Array.from({ length: N + 1 }, (_, i) => [tail + ((len - tail) * i) / N, 0]);
  const xs = (u) => tail + (len - tail) * u;
  // Broken in lumps while it dies: gaps open along it.
  const lump = (x) => (off <= 0 ? 1 : clamp(1.35 - off * 1.5 + 0.75 * Math.sin(x * 0.075 + 1)));
  const ends = (x) => clamp((len - x) / 34) ** 0.7 * (off > 0 ? clamp((x - tail) / 60) ** 0.8 : 1);
  const wave = (x, side) => 0.07 * Math.sin((x / FLOW) * TAU * 2 - ph + side) + 0.05 * Math.sin((x / FLOW) * TAU * 5 - ph * 2 + side * 2);
  const w = (k) => (u, i, side) => { const x = xs(u); return half * (k + wave(x, side)) * ends(x) * thin * lump(x); };
  // The line that winds round it: half of each turn passes behind the ray and half in front, wider than the ray, so it
  // stands clear of it. It is heavy in front and thin behind, and the turns run to the tip.
  const back = [];
  const front = [];
  for (let i = -2; i < (len / COIL) * 2 + 2; i++) {
    const over = i % 2 === 0;
    const from = (i / 2 + f / GAZE_FRAMES) * COIL;
    const line = [];
    for (let j = 0; j <= 12; j++) {
      const c = Math.PI * (i + j / 12); // half a turn, from one side of the ray to the other
      const x = from + (COIL * j) / 24 + (over ? 9 : -9) * Math.sin(Math.PI * (j / 12)); // it leans, like a coil seen a little from the side
      const open = clamp((x - tail) / 70);
      if (x < tail + 8 || x > len - 12) continue;
      line.push([x, -Math.cos(c) * half * 1.62 * open ** 0.7 * thin]);
    }
    if (line.length < 4) continue;
    const size = (over ? 4.6 : 2.7) * thin * lump(line[0][0]);
    (over ? front : back).push([line, (u) => size * (over ? 0.42 + 0.58 * Math.sin(Math.PI * u) : 0.7 + 0.3 * Math.cos(TAU * u))]);
  }
  const wind = (list, grow) => { for (const [pts, h] of list) ribbon(g, pts, (u) => h(u) + grow); };
  fill(g, INK, () => wind(back, 1.6));
  fill(g, FLESH[1], () => wind(back, 0));
  fill(g, INK, () => ribbon(g, pts, (u, i, side) => { const q = w(1)(u, i, side); return q > 0.4 ? q + 2.2 : 0; }));
  if (off <= 0) fill(g, INK, () => flare(g, 40, ph, 2.4, 1));
  fill(g, FLESH[1], () => ribbon(g, pts, w(1)));
  if (off <= 0) fill(g, FLESH[1], () => flare(g, 40, ph, 0, 1));
  fill(g, FLESH[2], () => { ribbon(g, pts, w(0.82)); if (off <= 0) flare(g, 34, ph, 0, 1); });
  fill(g, VEIN, () => { ribbon(g, pts, w(0.6)); if (off <= 0) flare(g, 27, ph, 0, 1); });
  fill(g, BONE, () => { ribbon(g, pts, (u, i, side) => Math.max(0, w(0.36)(u, i, side) * (1 - 0.5 * off))); if (off <= 0) flare(g, 18, ph, 0, 1); });
  fill(g, INK, () => wind(front, 1.8));
  fill(g, FLESH[2], () => wind(front, 0));
  fill(g, '#f7b9e6', () => { for (const [pts, h] of front) ribbon(g, pts, (u, i, side) => (side > 0 ? h(u) * 0.55 : -h(u) * 0.05)); });
}
// The light that gathers in her pupil during the warning: slivers drawn in, and a burst that swells. k: 0..1.
const CHARGE_FRAMES = 8;
function paintCharge(g, k) {
  const beat = 1 + 0.1 * Math.sin(k * 26);
  const motes = [];
  for (let i = 0; i < 14; i++) {
    const u = (k * 2.6 + hash(i, 101)) % 1;
    const a = ((i + 0.7 * hash(i, 102)) / 14) * TAU;
    const d = (1 - u) * (62 + 24 * hash(i, 103)) + 10;
    const L = 20 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.05));
    if (L < 4) continue;
    motes.push([[0, 1, 2, 3].map((j) => { const q = d + (L * j) / 3; const b = a + 0.12 * (j / 3); return [Math.cos(b) * q, Math.sin(b) * q]; }), (v) => 2.5 * (1 - v) ** 0.8 * Math.min(1, u * 4)]);
  }
  lines(g, INK, motes, 1.3);
  lines(g, '#f7b9e6', motes);
  const r = (12 + 27 * k ** 1.2) * beat;
  fill(g, INK, () => flare(g, r, k * 20, 2, 1));
  fill(g, FLESH[2], () => flare(g, r, k * 20, 0, 1));
  fill(g, VEIN, () => flare(g, r * 0.76, k * 20, 0, 1));
  fill(g, BONE, () => flare(g, r * 0.5, k * 20, 0, 1));
}

// ---- The warnings. The flat areas are filled live at their exact size; over them go veins that grow with the time left.
const BAND_FRAMES = 8;
// The gaze's first line: two edge veins at its real width and a crooked one between them that runs out to the tip.
function paintBand(g, len, half, k) {
  const edge = [];
  const N = 40;
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= N; i++) pts.push([(len * i) / N, s * (half - 1.3)]);
    edge.push([pts, (u, i) => 1 + 0.9 * hash(i, s + 3)]);
  }
  lines(g, INK, edge, 0.9);
  lines(g, WARN, edge);
  const mid = [[0, 0]];
  for (let x = 0, i = 1; x < len; i++) {
    x += 13 + 12 * hash(i, 2);
    mid.push([Math.min(x, len), (i % 2 ? 1 : -1) * half * (0.12 + 0.4 * hash(i, 5))]);
  }
  const run = Math.min(1, 0.12 + 0.88 * k);
  const shown = cut(mid, run);
  const list = [[shown, (u) => (2.6 + 1.6 * k) * (1 - 0.75 * u)]];
  for (let i = 2; i < shown.length - 1; i += 1) {
    const [x, y] = mid[i];
    const s = Math.sign(y);
    const k2 = clamp((run - i / mid.length) * 7);
    list.push([cut([[x, y], [x + 9, s * half * 0.72], [x + 13, s * half * 0.68], [x + 20, s * (half - 1.5)]], k2), (u) => 1.7 * (1 - 0.6 * u)]);
  }
  lines(g, INK, list, 1);
  lines(g, WARN_HI, list);
}
// The veins of the wedge that the gaze is about to sweep: arcs round the eye that creep the way it will turn (+y). Each is
// kept as short slices, on one image, and shows them one by one. [radius, how far round]
const CREEPERS = [[150, 0.93], [232, 0.7], [318, 0.97], [410, 0.78], [505, 0.95], [610, 0.74]];
const creep = CREEPERS.map(([r, far], i) => {
  const end = (Math.PI / 2) * far;
  const N = Math.round((r * end) / 30) + 3;
  const pts = Array.from({ length: N + 1 }, (_, j) => {
    const a = (end * (j + 0.5 * (j && j < N ? hash(j, i + 25) - 0.5 : 0))) / N;
    const q = r + 9 * Math.sin(j * 0.9 + i * 2) + 9 * (hash(j, i + 20) - 0.5);
    return [Math.cos(a) * q, Math.sin(a) * q];
  });
  const w = 2.6 + r / 330;
  const thick = (j) => w * (1 - (0.85 * j) / N) + 0.2;
  const slices = [];
  for (let from = 0; from < N; from += 2) {
    const to = Math.min(N, from + 2);
    const [x, y] = pts[from];
    const len = Math.hypot(pts[to][0] - x, pts[to][1] - y);
    const ang = Math.atan2(pts[to][1] - y, pts[to][0] - x);
    const c = Math.cos(ang);
    const n = Math.sin(ang);
    const own = pts.slice(from, to + 1).map(([u, v]) => [(u - x) * c + (v - y) * n, (v - y) * c - (u - x) * n]); // laid along +x
    const line = own.map((p) => [...p]);
    if (from) line[0][0] -= 1.5; // over the end of the one before, so no gap shows where the vein bends
    const list = [[line, (u) => lerp(thick(from), thick(to), u)]];
    for (let j = Math.max(1, from); j < to; j++) {
      if (hash(j, i + 31) < 0.35) continue;
      const side = hash(j, i + 32) < 0.5 ? 1 : -1;
      list.push([vein(...own[j - from], (end * j) / N + Math.PI / 2 - ang - side * 0.6, 20 + 26 * hash(j, i + 30), 3, j + i * 7, 0.55), (u) => w * (1 - (0.7 * j) / N) * 0.7 * (1 - u) + 0.25]);
    }
    const paint = (g) => { for (const [color, grow] of [[INK, 1], [WARN, 0]]) fill(g, color, () => { for (const [p, h] of list) ribbon(g, p, (u) => h(u) + (grow && (p === line ? 1 : 1 - 0.5 * u))); }); };
    slices.push({ x, y, ang, len, thick: thick(from), from: from / N, to: to / N, paint });
  }
  return slices;
});
const TIP = 50; // units: the growing end of a vein, stretched to the length it has
const paintTip = (g) => { for (const [color, grow] of [[INK, 1], [WARN, 0]]) fill(g, color, () => ribbon(g, [[-1, 0], [TIP * 0.35, 1], [TIP * 0.7, -1], [TIP, 0]], (u) => 3 * (1 - u) + grow * (1 - 0.5 * u))); };
const veins = [paintTip];
for (const q of creep.flat()) q.i = veins.push(q.paint) - 1;
const sheet = makeSheet('veins', veins);

// The blow's disc, radius 100: a heavy rim whose outer edge is the exact area, blood that floods in from the rim, and
// veins that reach the middle when the blow lands, where a slit pupil opens.
const DISC = 100;
const DISC_FRAMES = 10;
function paintDisc(g, k) {
  const N = 48;
  const circle = (r) => { for (let i = 0; i < N; i++) { const a = (i / N) * TAU; const q = typeof r === 'function' ? r(a, i) : r; if (i) g.lineTo(Math.cos(a) * q, Math.sin(a) * q); else g.moveTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
  const hole = (r) => { for (let i = N; i >= 0; i--) { const a = (i / N) * TAU; const q = Math.max(0, r(a, i % N)); if (i < N) g.lineTo(Math.cos(a) * q, Math.sin(a) * q); else g.moveTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
  const flood = (a) => (DISC - 5) * (1 - k ** 0.9) * (1 + 0.1 * Math.sin(5 * a + 1) + 0.07 * Math.sin(9 * a + 2)) ;
  if (k < 0.98) fill(g, '#6d1428', () => { circle(DISC - 1); hole(flood); });
  else fill(g, '#6d1428', () => circle(DISC - 1));
  const list = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.6 * hash(i, 1)) / n) * TAU;
    const lead = i % 3 === 0;
    const L = (DISC - 6) * (lead ? 1.12 : 0.6 + 0.3 * hash(i, 2));
    const pts = vein(Math.cos(a) * (DISC - 3), Math.sin(a) * (DISC - 3), a + Math.PI + (hash(i, 3) - 0.5) * 0.7, L, lead ? 7 : 5, i + 11, 0.95);
    const run = clamp(k * 1.05 + 0.06);
    const w = (lead ? 3.6 : 2.6) * (0.7 + 0.3 * k);
    list.push([cut(pts, run), (u) => w * (1 - 0.8 * u)]);
    for (const j of lead ? [2, 4] : [2]) {
      const L2 = 24 * clamp((run * (pts.length - 1) - j) / 1.6);
      if (L2 > 3) list.push([vein(pts[j][0], pts[j][1], a + Math.PI + (j % 4 ? 1 : -1) * 1.1, L2, 3, i * 5 + j, 0.7), (u) => w * 0.6 * (1 - u) + 0.3]);
    }
  }
  lines(g, INK, list, 1.1);
  lines(g, WARN_HI, list);
  const rim = (w, seed) => (a, i) => DISC - w * (0.75 + 0.5 * hash(i, seed));
  fill(g, INK, () => { circle(DISC); hole(rim(6.4, 4)); });
  fill(g, WARN_HI, () => { circle(DISC - 1.4); hole(rim(4.4, 4)); });
}

// ---- The blow: the floor breaks in plates that heave up, ring after ring, and settle crooked; the gaps are full of her
// light, which drains away. Chunks are thrown up over it.
const SLAM = { rise: 0.45, riseFrames: 11, drain: 0.5, drainFrames: 4, dry: 0.8, dryFrames: 5 };
const FLAT = 0.86; // the floor is seen a little from the side
// A point of the broken floor: the grid of plates, bent by the same waves for every plate, so neighbours keep one edge.
const bend = (a, r) => {
  const q = r * (1 + 0.1 * Math.sin(3 * a + r * 0.05) + 0.07 * Math.sin(7 * a + 1 + r * 0.03));
  const b = a + 0.13 * Math.sin(r * 0.07 + 2 * a);
  return [Math.cos(b) * q, Math.sin(b) * q * FLAT];
};
const plates = (() => {
  const list = [];
  for (const [n, r0, r1, turn, at] of [[5, 17, 55, 0.3, 0], [9, 55, 101, 0.1, 0.17]]) {
    const cut = Array.from({ length: n + 1 }, (_, i) => turn + ((i % n + 0.5 * (hash(i % n, n) - 0.5)) / n + (i === n ? 1 : 0)) * TAU);
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [cut[i], cut[i + 1]];
      const mid = (a0 + a1) / 2;
      const raw = [bend(a0, r0), bend(a0, (r0 + r1) / 2), bend(a0, r1), bend(mid, r1 * (0.97 + 0.12 * hash(i, 80))), bend(a1, r1), bend(a1, (r0 + r1) / 2), bend(a1, r0), bend(mid, r0)];
      const cx = raw.reduce((t, p) => t + p[0], 0) / raw.length;
      const cy = raw.reduce((t, p) => t + p[1], 0) / raw.length;
      list.push({ raw, cx, cy, at: at + 0.06 * hash(i, n + 1), high: (n === 5 ? 15 : 21) + 9 * hash(i, n + 2), rest: hash(i, n + 3) < 0.6 ? 5 + 6 * hash(i, n + 4) : 0, lean: r1, tone: i % 3, end: hash(i, n + 5) });
    }
  }
  return list.sort((p, q) => p.cy - q.cy);
})();
// Cracks that run on past the plates.
const farCracks = Array.from({ length: 10 }, (_, i) => {
  const a = ((i + 0.7 * hash(i, 71)) / 10) * TAU;
  const [x, y] = bend(a, 96);
  return { pts: vein(x, y, Math.atan2(y, x), 20 + 26 * hash(i, 72), 4, i + 73, 0.75), w: 2.6 + 1.6 * hash(i, 74) };
});
// The solid between a polygon and the same one moved: both ends and a wall for each edge, all turned the same way round,
// so that no part cuts a hole in another.
function prism(g, base, top) {
  const add = (pts) => {
    let area = 0;
    pts.forEach(([x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; area += x * v - u * y; });
    poly(g, area < 0 ? pts : [...pts].reverse());
  };
  add(base);
  add(top);
  base.forEach((p, i) => { const j = (i + 1) % base.length; add([p, base[j], top[j], top[i]]); });
}
// a: 0..1 while it breaks; glow: 1 full of light, 0 drained; q: 0..1 while the cracks close.
function paintSlam(g, a, glow, q) {
  const run = out(a * 2.2);
  const shown = plates.map((p) => {
    const u = clamp((a - p.at) / 0.62);
    const shut = clamp(q * 1.9 - (p.lean > 60 ? 0.1 : 0.55) - 0.35 * p.end); // the outer plates close first
    const h = (p.high * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.8 + p.rest * u) * (1 - clamp(q * 1.8));
    // The edge away from the middle comes up most. ring(k, grow): the plate at k of its height, grown by grow.
    const ring = (k, grow) => p.raw.map(([x, y]) => {
      const dx = x - p.cx;
      const dy = y - p.cy;
      const d = Math.hypot(dx, dy) || 1;
      const outer = clamp((Math.hypot(x, y / FLAT) / p.lean - 0.35) / 0.65);
      return [x + (dx / d) * grow, y + (dy / d) * grow - h * k * (0.25 + 0.95 * outer)];
    });
    return { p, u, h, shut, ring };
  }).filter(({ u, shut }) => u > 0 && shut < 1);
  const cracks = farCracks.map((c) => [cut(c.pts, clamp((a - 0.3) * 3) * (1 - clamp(q * 1.6)) || 0.001), (u) => c.w * (1 - 0.6 * q) * (1 - u) ** 0.7]);
  const hole = 25 * Math.min(1, run * 1.5) * (1 - q) ** 0.6;
  // Under the plates: a lit lip, the dark, and her light in it.
  fill(g, '#5d6350', () => { for (const { ring, shut } of shown) poly(g, ring(0, 1.5 * (1 - shut)).map(([x, y]) => [x, y + 2 * (1 - shut)])); for (const [pts, h] of cracks) ribbon(g, pts.map(([x, y]) => [x, y + 1.8]), h); });
  fill(g, '#070806', () => { for (const { ring, shut } of shown) poly(g, ring(0, 1.5 * (1 - shut))); for (const c of cracks) ribbon(g, ...c); });
  fill(g, '#070806', () => blot(g, 0, 0, hole, 2, 1.12, 0.84, 0.2, 1.5));
  if (glow > 0.03) {
    const lit = shown.filter(({ p }) => glow > (p.lean > 60 ? 0.3 + 0.4 * p.end : 0.12)); // it drains from the rim to the middle
    fill(g, FLESH[2], () => { for (const { ring } of lit) poly(g, ring(0, -1.2)); for (const [pts, h] of cracks) if (glow > 0.7) ribbon(g, cut(pts, 0.7), (u) => h(u) * 0.55); });
    fill(g, VEIN, () => { for (const { ring, p } of lit) if (p.lean < 60 || glow > 0.8) poly(g, ring(0, -2.6)); });
    fill(g, FLESH[2], () => blot(g, 0, 0, hole * 0.9 * Math.min(1, glow * 1.5), 2, 1.12, 0.84, 0.2));
    fill(g, VEIN, () => blot(g, 1, -1, hole * 0.62 * glow, 4, 1.1, 0.84, 0.25));
    if (glow === 1) fill(g, BONE, () => blot(g, 1, -2, hole * 0.4 * (1 - clamp(a * 1.4)), 5, 1.1, 0.84, 0.25));
  }
  for (const { p, h, shut, ring } of shown) {
    const inset = -(3.4 + 1.8 * p.end) * (1 - shut);
    const up = h >= 1.2;
    const faces = up ? [['#2f3229', '#4a4e40', '#737964'], ['#2b2e26', '#444839', '#6a705c'], ['#33372d', '#505546', '#7b816b']][p.tone] : ['#1b1d17', ['#292c24', '#262922', '#2c2f27'][p.tone], '#353930']; // flat again, it has the floor's colours
    if (up) {
      fill(g, INK, () => prism(g, ring(0, inset), ring(1, inset)));
      fill(g, faces[0], () => prism(g, ring(0.1, inset - 1.9), ring(1, inset - 1.9)));
    }
    const k = up ? 1.9 : 0;
    fill(g, faces[2], () => poly(g, ring(1, inset - k)));
    fill(g, faces[1], () => poly(g, ring(1, inset - k - 2 * (1 - shut)).map(([x, y]) => [x + 0.6, y + 0.9])));
  }
}
// The chunks of floor that fly: 0..3 lumps, 4..6 long shards.
const SHARDS = 7;
function paintShard(g, i) {
  if (i < 4) {
    const r = 6.5 + 2.6 * i;
    const at = (k, dx, dy) => [0, 1, 2, 3, 4].map((j) => { const b = ((j + 0.6 * hash(j, i + 90)) / 5) * TAU; return [dx + Math.cos(b) * k, dy + Math.sin(b) * k * 0.85]; });
    fill(g, INK, () => poly(g, at(r + 2, 0, 0)));
    fill(g, '#2f3229', () => poly(g, at(r, 0, 0)));
    fill(g, '#565b4b', () => poly(g, at(r * 0.84, -r * 0.1, -r * 0.14)));
    fill(g, '#858b73', () => poly(g, at(r * 0.45, -r * 0.24, -r * 0.34)));
    return;
  }
  const L = 24 + 7 * (i - 4);
  const pts = [[-L * 0.5, 0], [-L * 0.15, -1], [L * 0.2, -0.5], [L * 0.5, 1.5]];
  const h = (u) => (4.2 + 0.7 * (i - 4)) * Math.min(1, u * 5 + 0.35) * (1 - u) ** 0.65 + 0.1;
  fill(g, INK, () => ribbon(g, pts, (u) => h(u) + 1.8 * (1 - 0.4 * u)));
  fill(g, '#3a3e33', () => ribbon(g, pts, h));
  fill(g, '#858b73', () => ribbon(g, pts, (u, j, side) => (side > 0 ? -h(u) * 0.1 : h(u))));
}
const SHARD_COUNT = 15;
const SHARD_LIFE = 0.95;
// Where piece i is t seconds after the blow: a throw from the broken rim and its fall. It tips on the way; it never spins.
function shardAt(i, t, seed) {
  const s = seed % 89;
  const T = 0.46 + 0.36 * hash(i, s + 1);
  const u = (t - 0.05 * hash(i, s + 7)) / T;
  if (u <= 0 || u >= 1.12) return null;
  const a = ((i + 0.8 * hash(i, s)) / SHARD_COUNT) * TAU;
  const v = Math.min(1, u);
  const go = 34 + 62 * hash(i, s + 2);
  const d = 44 + go * v;
  const high = 34 + 56 * hash(i, s + 3);
  const long = i % 3 === 2;
  const x = Math.cos(a) * d;
  const y = Math.sin(a) * d * FLAT - high * 4 * v * (1 - v);
  const slope = Math.atan2(Math.sin(a) * FLAT * go - high * 4 * (1 - 2 * v), Math.cos(a) * go);
  return { x, y, look: long ? 4 + ((i + s) % 3) : (i + s) % 4, rot: long ? slope : (hash(i, s + 5) - 0.5) * 1.4 * v, k: u > 1 ? 1 - (u - 1) / 0.12 : 0.8 + 0.35 * hash(i, s + 6), sy: u > 1 ? 0.6 : 1 };
}

// ---- Her death. Times in real seconds: the victory screen comes at 1.5.
export const BOSS_DEATH = { burst: 0.42, fall: 0.62, life: BOSS_DEATH_LIFE };
const STAIN = ['#16061a', '#3d1139', '#6a1f5c'];
const POOL_R = 112;
const POOL_DROP = 9;
const poolDrops = Array.from({ length: 13 }, (_, i) => ({ a: ((i + 0.7 * hash(i, 41)) / 13) * TAU, d: 122 + 46 * hash(i, 42), r: 3 + 6 * hash(i, 43) ** 1.5, at: 0.32 + 0.4 * hash(i, 44) }));
const paintPool = (g) => {
  fill(g, STAIN[0], () => blot(g, 0, 0, POOL_R, 2.4, 1.18, 0.5, 0.2, 2.6));
  fill(g, STAIN[1], () => blot(g, 0, 0, POOL_R, 2.4, 1.18, 0.5, 0.2));
};
const paintPoolShine = (g) => fill(g, STAIN[2], () => blot(g, 0, 0, POOL_R * 0.62, 4.1, 1.25, 0.44, 0.3));
const paintPoolDrop = (g) => {
  fill(g, STAIN[0], () => drop(g, 0, 0, 0, POOL_DROP, POOL_DROP, 1.6));
  fill(g, STAIN[1], () => drop(g, 0, 0, 0, POOL_DROP, POOL_DROP));
};
// The eye bursts: jets of her blood and of its white, in uneven bunches, that turn to drops and fall.
const GUSH_LIFE = 0.75;
const jets = Array.from({ length: 26 }, (_, i) => {
  const lead = i < 5;
  const bunch = i % 5;
  const a = [-2.5, -1.35, -0.35, 0.75, 2.6][bunch] + (lead ? 0 : (hash(i, 52) - 0.5) * 0.95);
  return { a, d: lead ? 118 + 40 * hash(i, 53) : 48 + 74 * hash(i, 53), r: lead ? 8 + 2.5 * hash(i, 54) : 2.4 + 4.4 * hash(i, 54), land: lead ? 0.86 + 0.12 * hash(i, 55) : 0.55 + 0.4 * hash(i, 55), white: i % 4 === 3 };
});
// A jet is one of these drops, in two sizes, so that the outline of a small one is not a hair; its tail shortens in steps.
const JET_R = [4.5, 9.5];
const JET_TAILS = [10, 7, 4.5, 2.5, 1]; // tail lengths, in radii
function paintJet(g, size, tail, white) {
  const r = JET_R[size];
  const L = r * JET_TAILS[tail];
  fill(g, INK, () => drop(g, 0, 0, 0, r, L, 1.9));
  fill(g, white ? BONE_SHADE : FLESH[1], () => drop(g, 0, 0, 0, r, L));
  fill(g, white ? BONE : FLESH[2], () => drop(g, 0, 0, 0, r * (white ? 0.8 : 0.9), L, 0, 1));
  if (!white) fill(g, VEIN, () => drop(g, 0, 0, 0, r * 0.42, L, 0, 1));
}
// The first instant: the white swells out of the socket in one torn mass that leans up, and the jets pull it apart.
const MASS_FRAMES = 7;
const MASS_TIME = 7 / 18; // share of GUSH_LIFE
function paintMass(g, p) {
  const k = p < 0.12 ? 0.86 + 2.4 * p : 1.15 - (p - 0.12) / 0.24;
  if (k <= 0.05) return;
  const mass = (r, x, y, seed, grow) => blot(g, x, y, r * k, seed, 1.12, 0.94, 0.1 + 0.3 * p, grow);
  fill(g, INK, () => mass(41, 3, -4, 1.3, 2.6));
  fill(g, FLESH[1], () => mass(41, 3, -4, 1.3, 0));
  fill(g, FLESH[2], () => mass(35, 5, -8, 1.9, 0));
  fill(g, BONE_SHADE, () => mass(28, 4, -7, 2.6, 0));
  fill(g, BONE, () => mass(23, 6, -10, 3.3, 0));
  lines(g, WINE, [0.4, 1.5, 2.7, 3.9, 5.2].map((c, i) => [vein(5 + Math.cos(c) * 25 * k, -8 + Math.sin(c) * 23 * k, c + Math.PI + 0.3, 15 * k, 3, i + 97, 0.7), (u) => 1.9 * k * (1 - u) + 0.2]));
}
// The empty socket, round 0, 0, for an eye of radius 1 x 26 units: torn flesh and the dark.
function paintSocket(g) {
  fill(g, INK, () => blot(g, 0, 0, 33, 6, 1, 1, 0.1, 2.2));
  fill(g, FLESH[2], () => blot(g, 0, 0, 33, 6, 1, 1, 0.1)); // what is left of the lid
  fill(g, INK, () => blot(g, 0, 0.5, 25.5, 6, 1, 1, 0.16, 1.6));
  fill(g, FLESH[0], () => blot(g, 0, 0.5, 25.5, 6, 1, 1, 0.16));
  fill(g, '#1d0820', () => blot(g, 1, 2.5, 20.5, 8, 1, 1, 0.16));
  const list = [];
  for (let i = 0; i < 7; i++) { const a = ((i + 0.6 * hash(i, 61)) / 7) * TAU; list.push([vein(Math.cos(a) * 22, Math.sin(a) * 22, a + Math.PI + 0.3, 9 + 8 * hash(i, 62), 3, i + 63, 0.7), (u) => 1.8 * (1 - u) + 0.2]); }
  lines(g, FLESH[2], list);
}

// ---- Images and drawing.
const LEN = 700; // BOSS.attacks.sweep.len and width; the drawing is stretched if an effect brings others
const HALF = 17;
const gazePaint = (f) => (g) => paintGaze(g, LEN, HALF, f, 0);
const shutPaint = (f) => (g) => paintGaze(g, LEN, HALF, 0, (f + 1) / SHUT_FRAMES);
const chargePaint = (f) => (g) => paintCharge(g, (f + 1) / CHARGE_FRAMES);
const bandPaint = (f) => (g) => paintBand(g, LEN, HALF, (f + 1) / BAND_FRAMES);
const discPaint = (f) => (g) => paintDisc(g, (f + 1) / DISC_FRAMES);
const slamPaint = (f) => (g) => {
  const { riseFrames: R, drainFrames: D, dryFrames: Y } = SLAM;
  if (f < R) paintSlam(g, (f + 1) / R, 1, 0);
  else if (f < R + D) paintSlam(g, 1, 1 - (f - R + 1) / D, 0);
  else paintSlam(g, 1, 0, (f - R - D + 0.5) / Y);
};
const shardPaint = (i) => (g) => paintShard(g, i);
const jetPaint = (size, tail, white) => (g) => paintJet(g, size, tail, white);
const massPaint = (f) => (g) => paintMass(g, ((f + 0.5) / MASS_FRAMES) * MASS_TIME);
const IMAGES = [];
const each = (n, name, paint) => { for (let f = 0; f < n; f++) IMAGES.push([`${name}:${f}`, paint(f)]); };
each(BAND_FRAMES, 'band', bandPaint);
IMAGES.push(sheet.image);
each(CHARGE_FRAMES, 'charge', chargePaint);
each(GAZE_FRAMES, 'gaze', gazePaint);
each(SHUT_FRAMES, 'shut', shutPaint);
each(DISC_FRAMES, 'disc', discPaint);
each(SLAM.riseFrames + SLAM.drainFrames + SLAM.dryFrames, 'slam', slamPaint);
each(SHARDS, 'shard', shardPaint);
each(MASS_FRAMES, 'mass', massPaint);
for (const white of [false, true]) for (const size of JET_R.keys()) for (const tail of JET_TAILS.keys()) IMAGES.push([`jet:${size}:${tail}:${white}`, jetPaint(size, tail, white)]);
IMAGES.push(['pool', paintPool], ['poolShine', paintPoolShine], ['poolDrop', paintPoolDrop], ['socket', paintSocket]);
addImages(IMAGES);

function place(ctx, key, zd, x, y, ang, kx, ky, paint) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  ctx.setTransform(c * kx, s * kx, -s * ky, c * ky, x, y);
  drawCell(ctx, key, zd, 1, paint);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
// How far an aimed warning is: aim, 0 to 1 while it still follows the hero; k, 0 to 1 from the lock to the blow; flash, 1 to 0
// right after the lock. A warning that never followed (no fx.follow) is locked from its start and does not flash.
const FLASH = 0.16;
export function warnStage(fx) {
  const follow = fx.follow ?? 0;
  if (fx.t < follow) return { aim: fx.t / follow, k: 0, flash: 0 };
  return { aim: 1, k: clamp((fx.t - follow) / (fx.life - follow)), flash: follow > 0 ? clamp(1 - (fx.t - follow) / FLASH) : 0 };
}
const frameOf = (k, n) => Math.min(n - 1, Math.max(0, Math.floor(k * n)));

// fx: a 'sweepWarn' effect. x, y: her eye on the canvas. The band and the wedge are the exact area.
export function drawSweepWarn(ctx, fx, x, y, zd, still = false) {
  const { aim, k, flash } = warnStage(fx);
  const L = fx.len * zd;
  if (aim < 1) {
    drawSweepAim(ctx, fx, x, y, zd, aim);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, L, fx.angle, fx.angle + fx.dir * (Math.PI / 2), fx.dir < 0);
  ctx.closePath();
  ctx.globalAlpha = 0.09; // weaker than the band, so the band still reads as the danger
  ctx.fillStyle = BONE;
  ctx.fill();
  ctx.globalAlpha = 0.3 + 0.25 * k;
  ctx.strokeStyle = WARN;
  ctx.lineCap = 'butt';
  ctx.lineWidth = fx.width * zd;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(fx.angle) * L, y + Math.sin(fx.angle) * L);
  ctx.stroke();
  ctx.restore();
  const s = fx.len / LEN;
  const ca = Math.cos(fx.angle) * s;
  const sa = Math.sin(fx.angle) * s;
  const run = still ? 1 : k * 1.15;
  const far = 110 * s * zd; // no slice reaches farther from its start
  // A piece laid at x, y of the wedge along `a`, in the wedge's own turn (fx.dir -1 mirrors it).
  const lay = (i, px, py, a, kx, ky) => {
    const c = Math.cos(a);
    const n = Math.sin(a);
    const d = fx.dir;
    const u = x + (ca * px - sa * d * py) * zd;
    const v = y + (sa * px + ca * d * py) * zd;
    if (u < -far || v < -far || u > ctx.canvas.width + far || v > ctx.canvas.height + far) return;
    ctx.setTransform((ca * c - sa * d * n) * kx, (sa * c + ca * d * n) * kx, (-ca * n - sa * d * c) * ky, (-sa * n + ca * d * c) * ky, u, v);
    sheet.draw(ctx, i, zd);
  };
  for (const slices of creep) {
    for (const q of slices) {
      if (run >= q.to) {
        lay(q.i, q.x, q.y, q.ang, 1, 1);
        continue;
      }
      const u = (run - q.from) / (q.to - q.from);
      if (u > 0.1) lay(0, q.x, q.y, q.ang, (q.len * u) / TIP, q.thick / 3);
      break;
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const f = frameOf(k * 1.1, BAND_FRAMES);
  place(ctx, `band:${f}`, zd, x, y, fx.angle, s, fx.width / (HALF * 2), bandPaint(f));
  if (flash > 0) sightLine(ctx, fx, x, y, zd, fx.width * flash, BONE);
}

// A spike along the gaze's line, `wide` units at her eye and closing to a point at its end.
function sightLine(ctx, fx, x, y, zd, wide, color) {
  const c = Math.cos(fx.angle) * zd;
  const s = Math.sin(fx.angle) * zd;
  const h = wide / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - s * h, y + c * h);
  ctx.lineTo(x + c * fx.len, y + s * fx.len);
  ctx.lineTo(x + s * h, y - c * h);
  ctx.closePath();
  ctx.fill();
}
// While the gaze still goes after the hero there is no danger yet: only a thin line that closes in on him, and barbs on the
// side it will turn to.
function drawSweepAim(ctx, fx, x, y, zd, aim) {
  ctx.save();
  sightLine(ctx, fx, x, y, zd, 9 + 3 * aim, INK);
  sightLine(ctx, fx, x, y, zd, 4.5 + 3 * aim, WARN_HI);
  const c = Math.cos(fx.angle) * zd;
  const s = Math.sin(fx.angle) * zd;
  for (const [color, grow] of [[INK, 1.6], [WARN_HI, 0]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let d = 90; d < fx.len - 40; d += 74) {
      for (const [i, [u, v]] of [[d - grow, -grow], [d + 15 + grow, -grow], [d + 24 + 2 * grow, 13 + 9 * aim + 2 * grow]].entries()) {
        const w = v * fx.dir;
        const px = x + c * u - s * w;
        const py = y + s * u + c * w;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
}

// The same effect over her body: the light gathering in her eye.
export function drawCharge(ctx, fx, x, y, zd) {
  const f = frameOf(fx.t / fx.life, CHARGE_FRAMES);
  place(ctx, `charge:${f}`, zd, x, y, fx.angle, 1, fx.dir, chargePaint(f));
}

// fx: a 'sweep' effect: the gaze at its place in the turn.
const OPEN = 0.07;
export function drawSweep(ctx, fx, x, y, zd, still = false) {
  const ang = fx.angle0 + fx.dir * (Math.PI / 2) * clamp(fx.t / fx.life);
  const go = out(fx.t / OPEN);
  const f = still ? 0 : Math.floor(fx.t * GAZE_FPS) % GAZE_FRAMES;
  place(ctx, `gaze:${f}`, zd, x, y, ang, (fx.len / LEN) * (0.25 + 0.75 * go), (fx.width / (HALF * 2)) * fx.dir * (0.8 + 0.2 * go), gazePaint(f));
}
// d: a finished sweep, kept by fxworld.js { angle, dir, len, width, t, life }.
export function drawSweepEnd(ctx, d, x, y, zd) {
  const f = frameOf(d.t / d.life, SHUT_FRAMES);
  place(ctx, `shut:${f}`, zd, x, y, d.angle, d.len / LEN, (d.width / (HALF * 2)) * d.dir, shutPaint(f));
}

// fx: a 'slamWarn' effect. The filled disc is the exact area.
export function drawSlamWarn(ctx, fx, x, y, zd, still = false) {
  const { aim, k, flash } = warnStage(fx);
  if (aim < 1) {
    drawSlamAim(ctx, fx, x, y, zd, aim, still);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, fx.r * zd, 0, TAU);
  ctx.globalAlpha = 0.22 + 0.25 * k;
  ctx.fillStyle = WARN;
  ctx.fill();
  ctx.globalAlpha = 0.9;
  const f = frameOf(k, DISC_FRAMES);
  const s = fx.r / DISC;
  place(ctx, `disc:${f}`, zd, x, y, 0, s, s, discPaint(f));
  if (flash > 0) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 9 * flash * zd;
    ctx.beginPath();
    ctx.arc(x, y, (fx.r - 4 * flash) * zd, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
// While the disc still goes after the hero it is hollow: four claws turn round him and close into the whole rim at the lock.
const AIM_CLAWS = 4;
function drawSlamAim(ctx, fx, x, y, zd, aim, still) {
  const R = fx.r * zd;
  const turn = still ? 0 : (1 - aim) ** 2 * 1.8;
  const span = (TAU / AIM_CLAWS) * (0.42 + 0.56 * aim);
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = WARN;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
  for (const [color, grow] of [[INK, 1.6 * zd], [WARN_HI, 0]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < AIM_CLAWS; i++) {
      const from = turn + (i / AIM_CLAWS) * TAU + 0.6;
      const at = (u, r) => [x + Math.cos(from + span * u) * r, y + Math.sin(from + span * u) * r];
      for (let j = 0; j <= 10; j++) { // the outer edge is the exact area
        const [px, py] = at(j / 10, R);
        if (j === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let j = 10; j >= 0; j--) ctx.lineTo(...at(j / 10, R - 11 * zd * Math.sin(Math.PI * (j / 10) ** 0.6) - grow));
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
}

// d: a 'slam' decal { seed, still, t, life }. The floor part goes under everyone, the pieces over them.
export function drawSlamFloor(ctx, d, x, y, zd) {
  const { rise, riseFrames: R, drain, drainFrames: D, dry, dryFrames: Y } = SLAM;
  const t = d.still ? Math.max(rise, d.t) : d.t;
  const left = d.life - d.t;
  const f = left < dry ? R + D + frameOf(1 - left / dry, Y) : t < rise ? frameOf(t / rise, R) : R + frameOf((t - rise) / drain, D);
  place(ctx, `slam:${f}`, zd, x, y, 0, d.seed % 2 ? -1 : 1, 1, slamPaint(f));
}
export function drawSlamAir(ctx, d, x, y, zd) {
  if (d.still || d.t >= SHARD_LIFE) return;
  for (let i = 0; i < SHARD_COUNT; i++) {
    const s = shardAt(i, d.t, d.seed);
    if (s) place(ctx, `shard:${s.look}`, zd, x + s.x * zd, y + s.y * zd, s.rot, s.k, s.k * s.sy, shardPaint(s.look));
  }
}

// d: her death { x, y, facing, t }. x, y: the middle of the puddle, on the ground line.
export function drawDeathPool(ctx, d, x, y, zd) {
  const D = BOSS_DEATH;
  if (d.t < D.burst) return;
  const left = D.life - d.t;
  const a = (d.t - D.burst) / 1.1;
  const dry = clamp(1 - left / 1.2);
  const r = out(a * 1.1) * (1 - dry) ** 0.55;
  if (r < 0.02) return;
  for (const p of poolDrops) {
    const k = (p.r / POOL_DROP) * (1 - clamp(dry * 1.5));
    if (a > p.at && k > 0.05) place(ctx, 'poolDrop', zd, x + Math.cos(p.a) * p.d * zd, y + Math.sin(p.a) * p.d * 0.5 * zd, p.a, k, k, paintPoolDrop);
  }
  place(ctx, 'pool', zd, x, y, 0, r, r, paintPool); // over the drops, which join it where it reaches them
  const shine = r * (1 - clamp(dry * 1.4));
  if (shine > 0.02) place(ctx, 'poolShine', zd, x + 9 * zd, y - 5 * zd, 0, shine, shine, paintPoolShine);
}
export function drawGush(ctx, d, x, y, zd) {
  const p = (d.t - BOSS_DEATH.burst) / GUSH_LIFE;
  if (p < 0 || p >= 1 || d.still) return;
  for (const j of jets) {
    if (p >= j.land) continue;
    const u = p / j.land;
    const go = 8 + (j.d - 8) * out(u);
    const r = j.r * (1 - 0.7 * u ** 4);
    const long = Math.min(go, j.r * 9 * (1 - u) ** 1.2 + j.r) / r;
    const tail = JET_TAILS.findIndex((v, i) => i === JET_TAILS.length - 1 || long > (v + JET_TAILS[i + 1]) / 2);
    const size = j.r > 6 ? 1 : 0;
    const ang = Math.atan2(Math.sin(j.a) * j.d * (1 - u) + 60 * u, Math.cos(j.a) * j.d * (1 - u) + 0.01);
    const k = r / JET_R[size];
    place(ctx, `jet:${size}:${tail}:${j.white}`, zd, x + Math.cos(j.a) * go * d.facing * zd, y + (Math.sin(j.a) * go + 52 * u * u) * zd, d.facing < 0 ? Math.PI - ang : ang, k, k * d.facing, jetPaint(size, tail, j.white));
  }
  if (p < MASS_TIME) {
    const f = frameOf(p / MASS_TIME, MASS_FRAMES);
    place(ctx, `mass:${f}`, zd, x, y, 0, d.facing, 1, massPaint(f));
  }
}
// The socket in place of the eye, inside the puppet's own matrix (its viewBox units): r is the eye's radius there.
export function drawSocket(ctx, x, y, r, zd) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 26 / zd, r / 26 / zd);
  drawCell(ctx, 'socket', zd, 1, paintSocket);
  ctx.restore();
}
