// How each kind of foe dies, in the cut-paper style: the crawler splatters, the flyer sheds torn wing, the brute breaks
// the floor and the spitter bursts into acid. Each death is one decal of kind 'death': its floor part lasts the decal's
// life and its air part a moment. Both end by shape (drops land, stains shrink), never by fading. Pure functions of the
// death's own time, in world units.
import { litImage } from './lit.js';
import { addRibbon as ribbon, clamp, hash } from './weaponfx.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b';
const TAU = Math.PI * 2;
const DRY = 1.3; // seconds the stain takes to shrink away at the end
const DRY_FRAMES = 10;
// reach: units from the middle that a drawing can cover. rise: seconds the floor part takes to form. air: seconds of the
// air part. looks: different drawings of the kind. turn: the drawing points away from the hero. feet: how far under the
// foe's middle the floor breaks.
export const DEATHS = {
  crawler: { reach: 66, rise: 0.42, riseFrames: 14, air: 0.42, airFrames: 16, looks: 3, turn: true },
  flyer: { reach: 50, rise: 0.36, riseFrames: 12, air: 0.36, airFrames: 14, looks: 3, turn: true },
  brute: { reach: 118, rise: 0.75, riseFrames: 22, air: 0.62, airFrames: 20, looks: 2, feet: 34 },
  spitter: { reach: 66, rise: 1.7, riseFrames: 26, air: 0.46, airFrames: 17, looks: 3 },
};
// [rim, stain, wet patch] on the floor: darker than the living foe, so a stain is never taken for one.
const STAIN = {
  crawler: ['#1d0510', '#470d29', '#64122d'],
  flyer: ['#180b03', '#452209', '#66430c'],
  brute: ['#10051a', '#3f1456', '#5f1f92'],
  spitter: ['#0b0f04', '#2b3a10', '#47661a'],
};
// [shade, body, light] in the air: the foe's own tones.
const WET = {
  crawler: ['#85132a', '#b0213a', '#d9617c'],
  flyer: ['#704a0b', '#9c6c10', '#d9a53a'],
  brute: ['#561a86', '#7b2fb0', '#a968dc'],
  spitter: ['#537814', '#7a9f1c', '#b9dc4a'],
};
const STONE = ['#33362c', '#474b3d', '#5e6351']; // [side, face, lit edge] of a broken slab

export const out = (u) => 1 - (1 - clamp(u)) ** 2.2; // fast, then slows
export function poly(g, pts) {
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}
export function fill(g, color, path) {
  g.beginPath();
  path();
  g.fillStyle = color;
  g.fill();
}
// A drop: a round facetted head at x, y flying along a, and a tail `tail` units long behind it.
export function drop(g, x, y, a, r, tail, grow = 0, side = 0) {
  if (r + grow <= 0.3) return;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const R = r + grow;
  const pts = [];
  for (let j = -3; j <= 3; j++) {
    const b = j * 0.62;
    const k = side && j * side > 0 ? 0.15 : 1; // side: only one half of the drop, for its lit or shaded flank
    pts.push([Math.cos(b) * R * (j ? 1 : 1.12), Math.sin(b) * R * k]);
  }
  const t = tail + grow * 1.8;
  pts.push([-R * 0.9 - t * 0.35, (side > 0 ? 0.1 : 0.42) * R], [-R - t, 0], [-R * 0.9 - t * 0.35, (side < 0 ? -0.1 : -0.42) * R]);
  poly(g, pts.map(([u, v]) => [x + c * u - s * v, y + s * u + c * v]));
}
// A torn stain: lobes of uneven size round x, y. sx, sy stretch it; rag 0..1 how deep the lobes cut in.
export function blot(g, x, y, r, seed, sx, sy, rag, grow = 0) {
  if (r <= 0.4) return;
  const n = 26;
  const pts = [];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU;
    const k = 1 + rag * (0.55 * Math.sin(3 * a + seed * 2.1) + 0.45 * Math.sin(5 * a + seed * 4.7) + 0.3 * Math.sin(8 * a + seed));
    const q = r * Math.max(0.2, k) + grow;
    pts.push([x + Math.cos(a) * q * sx, y + Math.sin(a) * q * sy]);
  }
  poly(g, pts);
}
function sliver(g, x, y, a, len, w, color) {
  if (len < 1) return;
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (const [k, col] of [[1.1, INK], [0, color]]) {
    fill(g, col, () => poly(g, [[-0.5, 0], [-0.1, -0.5], [0.2, -0.42], [0.5, 0], [0.12, 0.5], [-0.2, 0.36]].map(([u, v]) => {
      const p = u * (len + 3 * k);
      const q = v * (w + 2 * k);
      return [x + c * p - s * q, y + s * p + c * q];
    })));
  }
}

// Where the drops of a splatter go: { a, d, r, land }. The air part flies them there and the floor part shows each one
// from the moment it lands. They fan out along +x, away from the blow, with a few that go the other way.
function splatter(type, look) {
  const s = look * 13 + 3;
  const list = [];
  const add = (i, a, d, r) => list.push({ a, d, r, land: 0.42 + 0.5 * (d / 60) });
  if (type === 'spitter') {
    // Jets in three uneven bunches: evenly spread they read as a flower.
    for (let i = 0; i < 12; i++) {
      const bunch = i % 3;
      const lead = i < 3;
      add(i, (bunch / 3) * TAU + 0.9 * hash(bunch, s) + (lead ? 0 : (hash(i, s + 3) - 0.5) * 1.7), lead ? 42 + 14 * hash(i, s + 1) : 22 + 26 * hash(i, s + 1), lead ? 3.1 + 1.3 * hash(i, s + 2) : 1.1 + 1.8 * hash(i, s + 2));
    }
  } else if (type === 'brute') {
    for (let i = 0; i < 7; i++) add(i, ((i + 0.6 * hash(i, s)) / 7) * TAU, 40 + 40 * hash(i, s + 1), 3 + 5 * hash(i, s + 2));
  } else {
    const big = type === 'crawler';
    const n = big ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n - 0.5;
      add(i, f * 2.1 + (hash(i, s) - 0.5) * 0.3, (big ? 24 : 18) + (big ? 34 : 22) * hash(i, s + 1) * (1 - 0.7 * Math.abs(f)), (big ? 1.8 : 1.4) + (big ? 3.8 : 2.2) * hash(i, s + 2) ** 1.4);
    }
    for (let i = 0; i < (big ? 3 : 1); i++) add(n + i, Math.PI + (i - 1) * 0.8 + hash(i, s + 4) - 0.5, 14 + 10 * hash(i, s + 5), 1.4 + 1.4 * hash(i, s + 6));
  }
  return list;
}

// The stain under a splatter. a: 0..1 while it forms, q: 0..1 while it dries up.
function stain(g, type, look, a, q, r, stretch) {
  const tones = STAIN[type];
  const seed = look * 3.3 + 1;
  const list = splatter(type, look);
  const size = r * out(a * 2.6) * (1 - q) ** 0.6;
  const rag = (type === 'spitter' ? 0.3 : 0.2) + 0.35 * q;
  const at = (dr, i, grow, k = 1) => {
    if (a < dr.land) return;
    const pop = 1 + 0.45 * Math.max(0, 1 - (a - dr.land) / 0.12);
    const left = clamp((1 - q * (1.3 + hash(i, look + 7))) * 1.2);
    if (left > 0) drop(g, Math.cos(dr.a) * dr.d, Math.sin(dr.a) * dr.d, dr.a, dr.r * left * pop * k, dr.r * (type === 'spitter' ? 0.2 : 0.7) * left * k, grow * Math.min(1, left * 2));
  };
  const cx = type === 'crawler' || type === 'flyer' ? r * 0.35 : 0;
  fill(g, tones[0], () => { blot(g, cx, 0, size, seed, stretch, 0.86, rag, 1.5 * (1 - q)); list.forEach((dr, i) => at(dr, i, 1.2)); });
  fill(g, tones[1], () => { blot(g, cx, 0, size, seed, stretch, 0.86, rag); list.forEach((dr, i) => at(dr, i, 0)); });
  const wet = (1 - clamp(q * 1.6)) * size; // the wet patch dries first; it has its own edge and is off centre
  fill(g, tones[2], () => { blot(g, cx + r * 0.16, -r * 0.13, wet * 0.6, seed + 2, stretch * 1.05, 0.72, 0.3); });
}

// The drops in the air: long tongues that leave the body, tear off and turn into round drops where they land.
function spray(g, type, look, p, from = 5, long = 5.5) {
  const tones = WET[type];
  const list = splatter(type, look).filter((d) => p < d.land);
  const each = (grow, k, side) => {
    for (const dr of list) {
      const u = p / dr.land;
      const d = from + (dr.d - from) * out(u);
      const r = (dr.r + 1.2) * k * (0.75 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.1)));
      const tail = Math.min(d - from + 3, (dr.r + 3) * long * (1 - u) ** 1.3 + dr.r);
      drop(g, Math.cos(dr.a) * d, Math.sin(dr.a) * d, dr.a, r, tail, grow, side);
    }
  };
  fill(g, INK, () => each(1.5, 1));
  fill(g, tones[0], () => each(0, 1));
  fill(g, tones[1], () => each(0, 0.92, 1));
  fill(g, tones[2], () => each(0, 0.42, 1));
}
// The first instant: the body comes apart in a ragged clot that the drops tear to bits.
function clot(g, type, look, p, r, stretch, cx) {
  const k = p < 0.3 ? 0.75 + 0.9 * p : 1 - ((p - 0.3) / 0.25);
  if (k <= 0.05) return;
  const tones = WET[type];
  const seed = look * 2.7 + 2;
  const rag = 0.22 + 0.5 * p;
  fill(g, INK, () => blot(g, cx, 0, r * k, seed, stretch, 0.9, rag, 1.7));
  fill(g, tones[0], () => blot(g, cx, 0, r * k, seed, stretch, 0.9, rag));
  fill(g, tones[1], () => blot(g, cx + r * 0.08, -r * 0.1, r * k * 0.76, seed, stretch, 0.86, rag));
  fill(g, tones[2], () => blot(g, cx + r * 0.2, -r * 0.24, r * k * 0.34, seed + 1, stretch * 1.2, 0.6, 0.3));
}

// The brute's broken floor. Cracks run out unevenly from where he fell and tie together in crooked rings, so the floor
// comes up in slabs and does not read as a star.
function crackNet(look) {
  const s = look * 17 + 5;
  const n = 8;
  const arms = [];
  for (let i = 0; i < n; i++) {
    let a = ((i + 0.55 * hash(i, s)) / n) * TAU;
    const len = 52 + 52 * hash(i, s + 1);
    const pts = [[Math.cos(a) * 12, Math.sin(a) * 10]];
    for (let j = 1; j <= 6; j++) {
      a += (hash(i * 9 + j, s + 2) - 0.5) * 0.5;
      const d = 12 + ((len - 12) * j) / 6;
      pts.push([Math.cos(a) * d, Math.sin(a) * d * 0.84]);
    }
    arms.push(pts);
  }
  const list = arms.map((pts, i) => ({ pts, w: 3.1 + 1.6 * hash(i, s + 3), from: 0 }));
  // Rings between neighbours, some missing; twigs near the ends.
  for (let i = 0; i < n; i++) {
    const next = arms[(i + 1) % n];
    const j = 2 + Math.floor(2 * hash(i, s + 4));
    if (hash(i, s + 5) < 0.72) {
      const a = arms[i][j];
      const b = next[2 + ((j + i) % 2)];
      const mid = [(a[0] + b[0]) * 0.54 + (hash(i, s + 6) - 0.5) * 8, (a[1] + b[1]) * 0.54 + (hash(i, s + 7) - 0.5) * 8];
      list.push({ pts: [a, mid, b], w: 1.9, from: 0.45, ring: true });
    }
    const b = arms[i][4];
    const a = Math.atan2(b[1], b[0]) + (i % 2 ? 0.75 : -0.75);
    list.push({ pts: [b, [b[0] + Math.cos(a) * 9, b[1] + Math.sin(a) * 8], [b[0] + Math.cos(a * 1.05) * 20, b[1] + Math.sin(a * 1.05) * 15]], w: 1.5, from: 0.6 });
  }
  return list;
}
// Slabs tilted up round the hole: a lit face over its dark side.
function slabs(g, look, lift) {
  if (lift <= 0.02) return;
  const s = look * 11 + 9;
  for (let i = 0; i < 7; i++) {
    const a = ((i + 0.5 * hash(i, s)) / 7) * TAU;
    const d = 22 + 15 * hash(i, s + 1);
    const w = (6 + 12 * hash(i, s + 2)) * (0.5 + 0.5 * lift);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d * 0.84;
    const shape = [];
    for (let j = 0; j < 5; j++) {
      const b = a + ((j + 0.5 * hash(i * 7 + j, s)) / 5) * TAU;
      shape.push([x + Math.cos(b) * w, y + Math.sin(b) * w * 0.68]);
    }
    const up = 6 * lift;
    const moved = (dy, k = 1) => shape.map(([px, py]) => [x + (px - x) * k, y + (py - y) * k + dy]);
    fill(g, INK, () => { poly(g, moved(1, 1.16)); poly(g, moved(-up, 1.16)); });
    fill(g, STONE[0], () => poly(g, moved(0)));
    fill(g, STONE[2], () => poly(g, moved(-up)));
    fill(g, STONE[1], () => poly(g, moved(-up + 1.1, 0.88)));
  }
}
function bruteFloor(g, look, a, q) {
  const net = crackNet(look);
  const run = out(a * 4.5); // the cracks are there almost at once
  const lines = [];
  for (const c of net) {
    const shown = clamp((run - c.from) / (1 - c.from)) * (1 - clamp(q * (c.ring ? 1.9 : 1.15)));
    if (shown < 0.05) continue;
    const n = (c.pts.length - 1) * shown;
    const m = Math.floor(n);
    const pts = c.pts.slice(0, m + 1);
    if (m < c.pts.length - 1) pts.push([c.pts[m][0] + (c.pts[m + 1][0] - c.pts[m][0]) * (n - m), c.pts[m][1] + (c.pts[m + 1][1] - c.pts[m][1]) * (n - m)]);
    if (pts.length < 2) continue;
    const w = c.w * (1 - 0.75 * q);
    lines.push([pts, c.ring ? (u) => w * (0.35 + 0.65 * Math.sin(Math.PI * u)) : (u, i, side) => w * (1 - u) ** 0.7 * (0.75 + 0.5 * hash(i * 2 + side, look))]);
  }
  fill(g, '#6f755f', () => { for (const [pts, h] of lines) ribbon(g, pts.map(([x, y]) => [x + 0.6, y + 1.7]), h); }); // the lit lip: a dark crack alone is lost on this floor
  fill(g, '#070806', () => { for (const [pts, h] of lines) ribbon(g, pts, h); });
  // The hole and his blood, which then runs out along the cracks.
  const hole = 21 * Math.min(1, run * 1.2) * (1 - q) ** 0.6;
  const tones = STAIN.brute;
  const seep = clamp((a - 0.18) / 0.7) * (1 - clamp(q * 1.6));
  fill(g, tones[0], () => blot(g, 0, 0, hole, look + 1, 1.15, 0.86, 0.22, 2));
  fill(g, tones[1], () => {
    blot(g, 0, 0, hole, look + 1, 1.15, 0.86, 0.22);
    for (const [pts, h] of lines.slice(0, 8)) {
      const m = Math.max(2, Math.ceil(pts.length * (0.25 + 0.5 * seep)));
      if (seep > 0.05) ribbon(g, pts.slice(0, m), (u) => h(0, 0, 1) * 0.75 * (1 - u) ** 0.5);
    }
  });
  fill(g, tones[2], () => blot(g, 3, -2.5, hole * 0.58 * (1 - clamp(q * 1.5)), look + 3, 1.2, 0.75, 0.3));
  slabs(g, look, Math.min(1, run * 1.3) * (1 - clamp(q * 1.4)));
  for (const [i, d] of splatter('brute', look).entries()) {
    if (a < d.land || q > 0.85) continue;
    const k = 1 - clamp(q * (1.1 + 0.5 * hash(i, look)));
    const [x, y] = [Math.cos(d.a) * d.d, Math.sin(d.a) * d.d * 0.84];
    fill(g, tones[0], () => drop(g, x, y, d.a, d.r * 0.8 * k, d.r * k, 1.2 * k));
    fill(g, tones[1], () => drop(g, x, y, d.a, d.r * 0.8 * k, d.r * k));
  }
}
// Chunks of floor thrown straight up, that fall back.
function chunks(g, look, p) {
  const s = look * 7 + 21;
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.6 * hash(i, s)) / 9) * TAU;
    const T = 0.62 + 0.38 * hash(i, s + 1);
    const u = p / T;
    if (u >= 1) continue;
    const d = 16 + (24 + 34 * hash(i, s + 2)) * u;
    const h = (34 + 40 * hash(i, s + 3)) * 4 * u * (1 - u);
    const r = (4 + 5.5 * hash(i, s + 4)) * (u > 0.8 ? (1 - u) / 0.2 : 1);
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d * 0.84 - h;
    const spin = (hash(i, s + 5) - 0.5) * 9 * p;
    const shape = [0, 1, 2, 3, 4].map((j) => {
      const b = spin + ((j + 0.6 * hash(i * 5 + j, s)) / 5) * TAU;
      return [Math.cos(b), Math.sin(b)];
    });
    const at = (k, dx, dy) => shape.map(([c, v]) => [x + dx + c * k, y + dy + v * k]);
    fill(g, INK, () => poly(g, at(r + 1.7, 0, 0)));
    fill(g, STONE[1], () => poly(g, at(r, 0, 0)));
    fill(g, STONE[2], () => poly(g, at(r * 0.6, -r * 0.18, -r * 0.22)));
  }
}

// Bubbles of the acid: each swells and pops at its own time while the pool forms.
function bubbles(g, look, a) {
  const s = look * 5 + 31;
  for (let i = 0; i < 9; i++) {
    const t0 = 0.12 + 0.72 * hash(i, s);
    const u = (a - t0) / 0.2;
    if (u <= 0 || u >= 1.25) continue;
    const b = hash(i, s + 1) * TAU;
    const d = 13 * Math.sqrt(hash(i, s + 2));
    const x = Math.cos(b) * d * 1.1;
    const y = Math.sin(b) * d * 0.85;
    const r = 3.2 + 3.6 * hash(i, s + 3);
    if (u < 1) {
      const k = r * (0.4 + 0.6 * u);
      fill(g, STAIN.spitter[0], () => blot(g, x, y, k + 1.1, i, 1, 1, 0.05));
      fill(g, WET.spitter[0], () => blot(g, x, y, k, i, 1, 1, 0.05));
      fill(g, WET.spitter[2], () => blot(g, x - k * 0.25, y - k * 0.35, k * 0.42, i, 1.3, 0.7, 0.05));
    } else { // popped: three flecks
      for (let j = 0; j < 3; j++) {
        const c = b + (j / 3) * TAU;
        fill(g, WET.spitter[1], () => drop(g, x + Math.cos(c) * (r + 2), y + Math.sin(c) * (r + 2), c, 0.9, 2));
      }
    }
  }
}
// The spitter's skin: torn strips that curl as they fly.
function strips(g, look, p) {
  const s = look * 9 + 41;
  const k = 1 - clamp((p - 0.45) / 0.55);
  if (k <= 0.03) return;
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.6 * hash(i, s)) / 4) * TAU;
    const d = 9 + 30 * out(p * 1.2);
    const len = 15 + 6 * hash(i, s + 1);
    const curl = (i % 2 ? 1 : -1) * (0.7 + 3.4 * p);
    const pts = [];
    let b = a + 1.2;
    let x = Math.cos(a) * d - Math.cos(b) * len * 0.4;
    let y = Math.sin(a) * d - Math.sin(b) * len * 0.4;
    for (let j = 0; j <= 7; j++) {
      pts.push([x, y]);
      b += curl / 7;
      x += (Math.cos(b) * len) / 7;
      y += (Math.sin(b) * len) / 7;
    }
    const h = (u) => 3.4 * k * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * u)) ** 0.7;
    fill(g, INK, () => ribbon(g, pts, (u) => h(u) + 1.4 * k));
    fill(g, '#3a5410', () => ribbon(g, pts, h));
    fill(g, '#537814', () => ribbon(g, pts, (u, j, side) => (side > 0 ? h(u) : -h(u) * 0.2)));
  }
}
// Bone splinters thrown out with the rest.
function bones(g, look, p, n, dist, len) {
  const s = look * 3 + 51;
  for (let i = 0; i < n; i++) {
    const a = DEATH_FAN * ((i + 0.5) / n - 0.5) + (hash(i, s) - 0.5) * 0.7;
    const d = 8 + dist * (0.6 + 0.5 * hash(i, s + 1)) * out(p);
    const k = 1 - clamp((p - 0.5) / 0.5) ** 1.5;
    sliver(g, Math.cos(a) * d, Math.sin(a) * d, a + (hash(i, s + 2) - 0.5) * 1.2, len * k, len * 0.36 * k, i % 2 ? BONE_SHADE : BONE);
  }
}
const DEATH_FAN = 2.6;

// A scrap of the flyer's wing: a torn web between two bone fingers. Unit: world units, about 16 across.
function paintScrap(g, look, down) {
  const s = look * 6 + 61;
  const r = 9.5 + 3 * hash(1, s);
  const web = [[-r * 0.9, -r * 0.35], [-r * 0.1, -r * 0.62], [r * 0.95, -r * 0.3], [r * 0.6, r * 0.02], [r * 0.72, r * 0.5], [r * 0.22, r * 0.2], [-r * 0.05, r * 0.72], [-r * 0.3, r * 0.18], [-r * 0.72, r * 0.35]]
    .map(([x, y], i) => [x + (hash(i, s + 2) - 0.5) * 2.4, y + (hash(i, s + 3) - 0.5) * 2.4]);
  const grown = web.map(([x, y]) => { const d = Math.hypot(x, y) || 1; return [x + (x / d) * 1.7, y + (y / d) * 1.7]; });
  fill(g, INK, () => poly(g, grown));
  // On the floor it goes dull at once, so it is never taken for a living flyer.
  const [web1, web2, bone] = down ? ['#4e3410', '#38200a', '#77795a'] : look % 2 ? ['#704a0b', '#4e260a', BONE] : ['#9c6c10', '#704a0b', BONE];
  fill(g, web1, () => poly(g, web));
  fill(g, web2, () => poly(g, [web[3], web[4], web[5], web[6], web[7], [0, -r * 0.1]]));
  const finger = [web[0], [(web[0][0] + web[2][0]) / 2, web[1][1] - 0.8], web[2]];
  if (look < 3) {
    fill(g, INK, () => ribbon(g, finger, (u) => 2.3 * (1 - 0.6 * u)));
    fill(g, bone, () => ribbon(g, finger, (u) => 1.25 * (1 - 0.7 * u)));
  }
}
export const SCRAP_LIFE = 1.9; // from the kill until the last one has curled up
// Where scrap i of a death is at time t: thrown up, then it falls like a leaf, side to side, and lies on the floor until
// it curls up. down: it is lying.
function scrapAt(d, i, t) {
  const s = d.seed % 97;
  const a = d.ang + ((i + 0.5) / d.scraps - 0.5) * 3.6 + (hash(i, s) - 0.5) * 0.6;
  const dist = 16 + 26 * hash(i, s + 1);
  const T = 0.7 + 0.45 * hash(i, s + 2);
  const lie = d.still || t >= T;
  const u = lie ? 1 : t / T;
  const go = out(u * 1.8);
  const sway = Math.sin(u * 7 + i * 2);
  const calm = Math.sin(Math.PI * u) ** 0.6 || 0;
  const curl = clamp((t - (SCRAP_LIFE - 0.7) + 0.35 * hash(i, s + 3)) / 0.35);
  return {
    x: Math.cos(a) * dist * go + sway * 9 * calm,
    y: Math.sin(a) * dist * go - 34 * Math.sin(Math.PI * u ** 0.6) * (0.7 + 0.5 * hash(i, s + 4)) + 10 * u,
    rot: (hash(i, s + 5) - 0.5) * 5 + sway * 0.4 * calm,
    sy: (lie ? 0.8 : 0.35 + 0.65 * Math.abs(Math.cos(u * 6 + i))) * (1 - curl),
    sx: 1 - 0.5 * curl,
    down: lie,
    look: (i + s) % 4,
  };
}

function paintFloor(g, type, look, a, q) {
  if (type === 'brute') {
    bruteFloor(g, look, a, q);
    // His blood flies low, under his fallen pieces: over them it reads as tears by the eye.
    if (q === 0) spray(g, type, look, (a * DEATHS.brute.rise) / DEATHS.brute.air, 20, 2.4);
    return undefined;
  }
  if (type === 'spitter') {
    stain(g, type, look, Math.min(1, a * 3.7), q, 19 + 3 * out(a), 1.2); // it goes on eating the floor
    if (q === 0) bubbles(g, look, a);
    return undefined;
  }
  return stain(g, type, look, a, q, type === 'crawler' ? 14 : 8, 1.3);
}
function paintAir(g, type, look, p) {
  if (type === 'crawler') {
    spray(g, type, look, p);
    clot(g, type, look, p, 13, 1.25, 4);
    bones(g, look, p, 3, 42, 11);
  } else if (type === 'flyer') {
    spray(g, type, look, p);
    clot(g, type, look, p, 8, 1.2, 2);
    bones(g, look, p, 2, 30, 9);
  } else if (type === 'brute') {
    chunks(g, look, p);
  } else {
    strips(g, look, p);
    spray(g, type, look, p, 8);
    clot(g, type, look, p, 19, 1, 0);
  }
}

// Each frame is painted once and kept as an image cut to what it shows, for one zoom at a time. prepareDeaths paints
// them ahead, a few at a time; one that is not ready yet is painted when it is needed.
const cells = new Map();
let cellsZd = 0;
// The box [x0, y0, x1, y1] that a painting covers: every shape here is a polygon, so its corners tell.
function boundsOf(paint) {
  const box = [0, 0, 0, 0];
  const corner = (x, y) => {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  };
  paint({ moveTo: corner, lineTo: corner, beginPath() {}, closePath() {}, fill() {} });
  return box;
}
function cell(key, zd, paint) {
  if (zd !== cellsZd) {
    cells.clear();
    cellsZd = zd;
  }
  let c = cells.get(key);
  if (!c) {
    const [x0, y0, x1, y1] = boundsOf(paint);
    c = { img: document.createElement('canvas'), x: Math.floor(x0 * zd) - 1, y: Math.floor(y0 * zd) - 1 };
    c.img.width = Math.ceil(x1 * zd) + 1 - c.x;
    c.img.height = Math.ceil(y1 * zd) + 1 - c.y;
    const g = c.img.getContext('2d');
    g.translate(-c.x, -c.y);
    g.scale(zd, zd);
    paint(g);
    cells.set(key, c);
  }
  return c;
}
// Draws one frame round 0, 0, k times its size; paint(g) paints it in world units. Without a document (the tests) it
// is painted straight onto the canvas.
export function drawCell(ctx, key, zd, k, paint, light = 0) {
  if (typeof document === 'undefined') {
    ctx.scale(zd * k, zd * k);
    paint(ctx);
    return;
  }
  const c = cell(key, zd, paint);
  ctx.drawImage(litImage(c.img, light), c.x * k, c.y * k, c.img.width * k, c.img.height * k);
}
// Many small paintings kept on one image, so the browser draws them in one batch: parts is a list of paint(g), each round
// its own 0, 0. The result draws part i there, at the canvas's own scale of zd px per unit.
export function makeSheet(key, parts, wide = 420) {
  const at = [];
  let x = 0;
  let y = 0;
  let row = 0;
  for (const [i, b] of parts.map((paint, i) => [i, boundsOf(paint).map((v, j) => (j < 2 ? Math.floor(v) - 2 : Math.ceil(v) + 2))]).sort(([, a], [, b]) => b[3] - b[1] - a[3] + a[1])) {
    const w = b[2] - b[0];
    if (x + w > wide) { x = 0; y += row; row = 0; }
    at[i] = { x, y, w, h: b[3] - b[1], dx: b[0], dy: b[1] };
    x += w;
    row = Math.max(row, b[3] - b[1]);
  }
  const paint = (g) => parts.forEach((part, i) => {
    const { x: u, y: v, dx, dy } = at[i];
    const move = (f) => (a, b) => g[f](a + u - dx, b + v - dy);
    part({ beginPath: () => g.beginPath(), closePath: () => g.closePath(), fill: () => g.fill(), moveTo: move('moveTo'), lineTo: move('lineTo'), set fillStyle(c) { g.fillStyle = c; } });
  });
  const draw = (ctx, i, zd) => {
    if (typeof document === 'undefined') {
      ctx.scale(zd, zd);
      parts[i](ctx);
      return;
    }
    const c = cell(key, zd, paint);
    const p = at[i];
    ctx.drawImage(c.img, p.x * zd - c.x, p.y * zd - c.y, p.w * zd, p.h * zd, p.dx * zd, p.dy * zd, p.w * zd, p.h * zd);
  };
  return { image: [key, paint], draw };
}
const floorPaint = (type, look, frame) => (g) => {
  const n = DEATHS[type].riseFrames;
  if (frame < n) paintFloor(g, type, look, (frame + 1) / n, 0);
  else paintFloor(g, type, look, 1, (frame - n + 0.5) / DRY_FRAMES);
};
const airPaint = (type, look, frame) => (g) => paintAir(g, type, look, (frame + 0.5) / DEATHS[type].airFrames);
const scrapPaint = (look, down) => (g) => paintScrap(g, look, down);

// Every image, [key, paint], the first frames and the commonest foes first.
const ALL = [];
for (const [type, D] of Object.entries(DEATHS)) {
  for (let look = 0; look < D.looks; look++) {
    for (let f = 0; f < D.airFrames; f++) ALL.push([`air:${type}:${look}:${f}`, airPaint(type, look, f)]);
    for (let f = 0; f < D.riseFrames + DRY_FRAMES; f++) ALL.push([`floor:${type}:${look}:${f}`, floorPaint(type, look, f)]);
  }
  if (type === 'flyer') for (let look = 0; look < 4; look++) for (const down of [false, true]) ALL.push([`scrap:${look}:${down}`, scrapPaint(look, down)]);
}
// Paints the next images that are missing, for up to `ms`, from the start of a run: painting them all at the first kills
// drops frames. Each is also drawn once on ctx, one pixel wide, because the browser only finishes an image when it is
// first shown: call it before the floor is painted over. True once there is nothing left to paint.
let ready = 0;
export const addImages = (list) => ALL.push(...list); // more [key, paint] images to paint ahead (render/shotfx.js)
export function prepareDeaths(ctx, zd, ms = 1.5) {
  if (typeof document === 'undefined') return true;
  if (zd !== cellsZd) ready = 0;
  if (ready >= ALL.length) return true;
  const end = performance.now() + ms;
  do {
    const [key, paint] = ALL[ready++];
    ctx.drawImage(cell(key, zd, paint).img, 0, 0, 1, 1);
  } while (ready < ALL.length && performance.now() < end);
  return ready >= ALL.length;
}

// They pass under the hero and the foes, even in the air: many at once would hide them.
function drawScraps(ctx, d, x, y, zd) {
  if (!d.scraps || d.t >= SCRAP_LIFE) return;
  const k = d.scale * zd;
  for (let i = 0; i < d.scraps; i++) {
    const s = scrapAt(d, i, d.t);
    if (s.sy <= 0.02) continue;
    const cs = Math.cos(s.rot) * d.scale;
    const sn = Math.sin(s.rot) * d.scale;
    ctx.setTransform(cs * s.sx, sn * s.sx, -sn * s.sy, cs * s.sy, x + s.x * k, y + s.y * k);
    drawCell(ctx, `scrap:${s.look}:${s.down}`, zd, 1, scrapPaint(s.look, s.down));
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// d: a 'death' decal { type, x, y, ang, seed, scale, still, air, scraps, life, t }. x, y: its place on the canvas; zd: px per unit.
export function drawDeathFloor(ctx, d, x, y, zd) {
  const D = DEATHS[d.type] ?? DEATHS.crawler;
  const type = DEATHS[d.type] ? d.type : 'crawler';
  const look = d.seed % D.looks;
  const dry = (d.t - (d.life - DRY)) / DRY;
  const t = d.still ? D.rise : d.t; // reduced motion: the stain is there at once
  const frame = dry >= 0 ? D.riseFrames + Math.min(DRY_FRAMES - 1, Math.floor(dry * DRY_FRAMES)) : Math.min(D.riseFrames - 1, Math.floor((t / D.rise) * D.riseFrames));
  ctx.save();
  ctx.translate(x, y + (D.feet ?? 0) * d.scale * zd);
  if (D.turn) ctx.rotate(d.ang);
  drawCell(ctx, `floor:${type}:${look}:${frame}`, zd, d.scale, floorPaint(type, look, frame));
  ctx.restore();
  drawScraps(ctx, d, x, y, zd);
}
export function drawDeathAir(ctx, d, x, y, zd) {
  if (d.still || !d.air) return;
  const D = DEATHS[d.type] ?? DEATHS.crawler;
  const type = DEATHS[d.type] ? d.type : 'crawler';
  if (d.t >= D.air) return;
  const look = d.seed % D.looks;
  ctx.save();
  ctx.translate(x, y + (D.feet ?? 0) * d.scale * zd);
  if (D.turn) ctx.rotate(d.ang);
  const frame = Math.min(D.airFrames - 1, Math.floor((d.t / D.air) * D.airFrames));
  drawCell(ctx, `air:${type}:${look}:${frame}`, zd, d.scale, airPaint(type, look, frame));
  ctx.restore();
}
// How far from its middle a death can draw, in units: what is off the screen is skipped.
export const deathReach = (d) => (DEATHS[d.type] ?? DEATHS.crawler).reach * d.scale * 1.42; // the diagonal also covers the shift to the feet
