// The Bone Harpoon on its tentacle and the Brood Eyes on the hunt, in the cut-paper style. What keeps its shape is painted
// once and stamped. Positions in screen px, zd: screen px per world unit.
import { addRibbon as ribbon, baked, thorn } from './weaponfx.js';

const INK = '#010101';
const VOID = '#0a1b2c'; // the dark inside the hood
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b';
const BONE_DARK = '#949968';
const BONE_TRAIL = '#6d7150';
const TEAL = '#078095';
const TEAL_DARK = '#085a6c';
const GLOW = '#3fc4c0';
const WINE = '#8f3e48';
const BLOOD = '#b0213a';
const TAU = Math.PI * 2;
const clamp = (v) => Math.min(1, Math.max(0, v));

function fill(ctx, color, shape) {
  ctx.beginPath();
  shape();
  ctx.fillStyle = color;
  ctx.fill();
}
const poly = (ctx, points, zd, x = 0, y = 0, c = 1, s = 0) => {
  points.forEach(([a, b], i) => {
    const px = x + (a * c - b * s) * zd;
    const py = y + (a * s + b * c) * zd;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
};

// Stamps a drawing at (0, 0) of the ctx, painted once per frame and zoom. box: what it covers, in units; k: extra scale.
function stamp(ctx, key, zd, [x0, y0, x1, y1], paint, { frame = 0, frames = 1, k = 1 } = {}) {
  const w = Math.ceil((x1 - x0) * zd);
  const h = Math.ceil((y1 - y0) * zd);
  const sheet = baked(key, zd, w * frames, h, (g) => {
    for (let f = 0; f < frames; f++) {
      g.save();
      g.translate(w * f - x0 * zd, -y0 * zd);
      paint(g, f);
      g.restore();
    }
  });
  if (sheet) ctx.drawImage(sheet, w * frame, 0, w, h, x0 * zd * k, y0 * zd * k, w * k, h * k);
  else paint(ctx, frame);
}

// Bone Harpoon: carved out of one long bone, its point at 0 along +x, in units. The barbs are a saw, uneven on the two
// sides, and the far end keeps the two knuckles of the bone.
const HEAD_INK = [[4, 0.4], [-9, -5.8], [-26, -17], [-22, -6.6], [-29, -6], [-45, -17.4], [-39.6, -5.4], [-62, -4.8], [-68, -10], [-76, -7], [-75, -0.4], [-77, 6], [-70, 10], [-63, 5], [-50, 5.6], [-56, 14.6], [-37, 6.4], [-31, 6.6], [-35.6, 18.6], [-17, 8.6], [-8, 5.6]];
const HEAD_BONE = [[0, 0.3], [-10, -3.8], [-21, -11.4], [-17.6, -3.8], [-30, -3], [-39.6, -11.4], [-35, -2.6], [-62.6, -2.4], [-68.6, -7.4], [-73.4, -5.4], [-72.6, -0.4], [-74, 4.6], [-70, 7.2], [-63, 2.6], [-45, 3], [-49, 9], [-35, 3.6], [-26.6, 3.8], [-30.4, 13.2], [-16, 6], [-8, 3.4]];
const HEAD_SHADE = [[-3, 0.8], [-36, 0.4], [-62, 0.4], [-73, 2], [-74, 4.6], [-70, 7.2], [-63, 2.6], [-45, 3], [-49, 9], [-35, 3.6], [-26.6, 3.8], [-30.4, 13.2], [-16, 6], [-8, 3.4]];
const HEAD_CUTS = [[[-10, -0.8], [-24, -1.8], [-34, -1], [-24, -0.2]]]; // the groove carved down its middle

// Leviathan Hooks: a grapnel of two bones that curve out and back, one much bigger, round a short spike. Each hook is
// its middle line and its width at the root; each has a small barb inside its point.
const HOOKS = [
  { line: [[-27, 0], [-17, 9], [-11, 21], [-14, 33], [-25, 41], [-40, 43], [-53, 38]], w: 12, barb: [[-33, 39], [-35, 30], [-45, 38]] },
  { line: [[-27, 0], [-19, -8], [-15, -17], [-19, -26], [-29, -31], [-41, -30]], w: 10, barb: [[-25, -27], [-28, -20], [-35, -28]] },
];
const SHANK = [[2, 0], [-14, -4], [-26, -6], [-48, -3.4], [-56, -6.4], [-61, -3], [-60, 0.4], [-61, 4], [-55, 6.6], [-48, 3.4], [-26, 6], [-13, 4]];
const SHANK_SHADE = [[-2, 0.6], [-26, 1], [-48, 0.6], [-60, 1.4], [-61, 4], [-55, 6.6], [-48, 3.4], [-26, 6], [-13, 4]];

// Blood on the point, once it has run something through.
const HEAD_BLOOD = [[0, 0.3], [-10, -3.8], [-15.5, -7.6], [-12, -2], [-20, -0.4], [-12.6, 1.4], [-15.4, 5.8], [-8, 3.4]];

// The rope from (hx, hy) to (bx, by): its points, waving while it flies and slack on the way back.
function ropePoints(h, bx, by, hx, hy, zd, still) {
  const d = Math.hypot(bx - hx, by - hy) || 1;
  const nx = -(by - hy) / d;
  const ny = (bx - hx) / d;
  const slack = (h.back ? 13 : 8) * zd * Math.min(1, d / (150 * zd));
  const n = Math.max(6, Math.min(26, Math.round(d / (11 * zd))));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const w = Math.sin(u * 9 - (still ? 0 : h.t * 16)) * Math.sin(Math.PI * u) * slack;
    pts.push([hx + (bx - hx) * u + nx * w, hy + (by - hy) * u + ny * w]);
  }
  return pts;
}

// A step of `gap` px along pts: calls each(x, y, angle, u) at every step.
function along(pts, gap, from, each) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let next = from;
  let done = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    while (len > 0 && next <= done + len) {
      const k = (next - done) / len;
      each(ax + (bx - ax) * k, ay + (by - ay) * k, Math.atan2(by - ay, bx - ax), next / total);
      next += gap;
    }
    done += len;
  }
}

function drawTentacleRope(ctx, pts, zd) {
  const half = (u) => (6.4 - 3 * u) * zd;
  fill(ctx, INK, () => ribbon(ctx, pts, (u) => half(u) + 1.7 * zd));
  fill(ctx, TEAL_DARK, () => ribbon(ctx, pts, half));
  fill(ctx, TEAL, () => ribbon(ctx, pts, (u, i, side) => half(u) * (side > 0 ? 0.95 : 0.1)));
  // A row of suckers on its dark side.
  along(pts, 11 * zd, 6 * zd, (x, y, a, u) => {
    const w = half(u) / zd;
    ctx.save();
    ctx.translate(x + Math.sin(a) * w * 0.5 * zd, y - Math.cos(a) * w * 0.5 * zd);
    stamp(ctx, 'sucker', zd, [-4, -4, 4, 4], (g) => paintSucker(g, zd), { k: w / 6.4 });
    ctx.restore();
  });
}
function paintSucker(ctx, zd) {
  fill(ctx, BONE_SHADE, () => ball(ctx, 0, 0, 2.7, 2.7, 1, zd));
  fill(ctx, TEAL_DARK, () => ball(ctx, 0, 0, 1.2, 1.2, 1, zd));
}

// The chain of the evolution: a spine torn out whole, one vertebra after the other.
const VERTEBRA_INK = [[-7, -4.6], [-2.6, -5.4], [-5, -12.6], [2.6, -7.4], [6.6, -5], [6.6, 5], [2, 6], [-3.6, 11], [-3, 5.4], [-7, 4.6]];
const VERTEBRA = [[-5, -2.8], [-0.6, -3.8], [-1.8, -8.4], [2, -5.2], [4.8, -3.2], [4.8, 3.2], [1.2, 4], [-1.6, 7.2], [-1, 3.6], [-5, 2.8]];
const VERTEBRA_SHADE = [[-5, 0.2], [4.8, 0.4], [4.8, 3.2], [1.2, 4], [-1.6, 7.2], [-1, 3.6], [-5, 2.8]];
function paintVertebra(ctx, zd) {
  fill(ctx, INK, () => poly(ctx, VERTEBRA_INK, zd));
  fill(ctx, BONE, () => poly(ctx, VERTEBRA, zd));
  fill(ctx, BONE_SHADE, () => poly(ctx, VERTEBRA_SHADE, zd));
}
function drawSpineRope(ctx, pts, zd) {
  fill(ctx, INK, () => ribbon(ctx, pts, () => 3.2 * zd));
  fill(ctx, TEAL, () => ribbon(ctx, pts, () => 1.7 * zd));
  along(pts, 11.5 * zd, 9 * zd, (x, y, a, u) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    stamp(ctx, 'vertebra', zd, [-10, -15, 10, 14], (g) => paintVertebra(g, zd), { k: 0.72 + 0.5 * u });
    ctx.restore();
  });
}

// Two long cuts in the air behind the point, on the way out.
function drawWake(ctx, h, x, y, zd, great) {
  const speed = h.back ? 0 : clamp(h.t * 9) * clamp((h.left ?? 100) / 90);
  if (speed < 0.1) return;
  const c = Math.cos(h.angle);
  const s = Math.sin(h.angle);
  fill(ctx, BONE_TRAIL, () => {
    for (const [off, from, len, w] of great ? [[-41, -46, 66, 2.6], [58, -56, 84, 3], [24, -44, 44, 2]] : [[-13, -48, 56, 1.8], [15, -58, 42, 1.5]]) {
      poly(ctx, [[from, off], [from - len * 0.3, off - w], [from - len * speed, off], [from - len * 0.3, off + w]], zd, x, y, c, s);
    }
  });
}

// (x, y): its point; (hx, hy): the hero, who holds the other end.
export function drawHarpoon(ctx, h, x, y, hx, hy, zd, still = false) {
  const great = h.great === true;
  const size = great ? 1.1 : 1.12;
  const c = Math.cos(h.angle);
  const s = Math.sin(h.angle);
  const grip = (great ? 56 : 71) * size * zd;
  const bx = x - c * grip;
  const by = y - s * grip;
  if (!still) drawWake(ctx, h, x, y, zd, great);
  const d = Math.hypot(bx - hx, by - hy);
  if (d > 6 * zd && Math.hypot(x - hx, y - hy) > d) (great ? drawSpineRope : drawTentacleRope)(ctx, ropePoints(h, bx, by, hx, hy, zd, still), zd);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(h.angle);
  const bloody = h.back || h.hit?.size > 0;
  stamp(ctx, `harpoon:${great}:${bloody}`, zd, great ? [-74, -44, 10, 56] : [-92, -24, 10, 26], (g) => paintHead(g, great, bloody, zd * size));
  ctx.restore();
}
function paintHead(ctx, great, bloody, k) {
  if (great) {
    const lines = HOOKS.map(({ line, w }) => [line.map(([a, b]) => [a * k, b * k]), (u) => (w / 2) * (1 - u) ** 0.65 * (0.8 + 0.5 * Math.sin(Math.PI * u)) * k]);
    fill(ctx, INK, () => { for (const [pts, half] of lines) ribbon(ctx, pts, (u) => half(u) + 2.4 * (1 - 0.35 * u) * k); });
    ctx.lineWidth = 4.8 * k;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 2;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    poly(ctx, SHANK, k);
    for (const { barb } of HOOKS) poly(ctx, barb, k);
    ctx.stroke();
    fill(ctx, BONE, () => { poly(ctx, SHANK, k); });
    fill(ctx, BONE, () => { for (const { barb } of HOOKS) poly(ctx, barb, k); });
    fill(ctx, BONE_SHADE, () => poly(ctx, SHANK_SHADE, k));
    for (const [pts, half] of lines) {
      fill(ctx, BONE, () => ribbon(ctx, pts, half));
      const inner = pts[3][1] > 0 ? 1 : -1; // the shade runs on the inside of the curve
      fill(ctx, BONE_SHADE, () => ribbon(ctx, pts, (u, i, side) => half(u) * (side === inner ? 1 : -0.15)));
    }
    if (bloody) {
      fill(ctx, BLOOD, () => { poly(ctx, [[2, 0], [-14, -4], [-9, -0.6], [-19, 1], [-8, 2.4]], k); });
      fill(ctx, BLOOD, () => { for (const [pts, half] of lines) ribbon(ctx, pts.slice(-3), (u) => half((pts.length - 3 + 2 * u) / (pts.length - 1)) * 1.02 * Math.min(1, u * 3)); });
    }
    // The cord of the spine ties the hooks together.
    const knot = (grow) => () => { for (const at of [-29, -36.5]) poly(ctx, [[at - 2 - grow, -7.4 - grow], [at + 3.4 + grow, -7 - grow], [at + 1.6 + grow, 7.4 + grow], [at - 3.6 - grow, 7 + grow]], k); };
    fill(ctx, INK, knot(1.5));
    fill(ctx, TEAL, knot(0));
  } else {
    fill(ctx, INK, () => poly(ctx, HEAD_INK, k));
    fill(ctx, BONE, () => poly(ctx, HEAD_BONE, k));
    fill(ctx, BONE_SHADE, () => poly(ctx, HEAD_SHADE, k));
    fill(ctx, BONE_DARK, () => HEAD_CUTS.forEach((cut) => poly(ctx, cut, k)));
    if (bloody) fill(ctx, BLOOD, () => poly(ctx, HEAD_BLOOD, k));
    // The tentacle holds it in two turns round the shaft.
    const turns = (grow) => () => { for (const at of [-53, -60.5]) poly(ctx, [[at - 2 - grow, -6 - grow], [at + 3.4 + grow, -5.6 - grow], [at + 1.6 + grow, 6 + grow], [at - 3.6 - grow, 5.6 + grow]], k); };
    fill(ctx, INK, turns(1.5));
    fill(ctx, TEAL, turns(0));
  }
}

const RIM = 11; // corners of an eye
const ball = (ctx, x, y, rx, ry, seed, zd, rough = 0.05) => {
  for (let i = 0; i < RIM; i++) {
    const a = (-i / RIM) * TAU; // the same way round as a ribbon, or the two would cut a hole in each other
    const q = 1 + rough * Math.sin(a * 3 + seed);
    const px = (x + Math.cos(a) * q * rx) * zd;
    const py = (y + Math.sin(a) * q * ry) * zd;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
};

// The hood of a hatchling, swimming along +x, in eye radii: open in front, its tip swept back.
const HOOD = [[1.02, -0.98], [0.42, -1.4], [-0.42, -1.44], [-1.2, -1.12], [-1.9, -1.28], [-2.62, -0.98], [-2.02, -0.72], [-1.62, -0.2], [-1.72, 0.5], [-1.3, 1.02], [-0.5, 1.38], [0.36, 1.34], [0.98, 1.0], [1.26, 0.1]];
const HOOD_LIGHT = [[1.02, -0.98], [0.42, -1.4], [-0.42, -1.44], [-1.2, -1.12], [-1.9, -1.28], [-2.62, -0.98], [-1.7, -0.98], [-1.1, -0.72], [-0.6, -0.86], [0.1, -1.02]];
const SPINES = [[0.1, -1.36, -1.95, 1.15], [-0.8, -1.32, -2.3, 0.95]]; // bone spines on the evolved one's hood: root, angle, length
const ARMS = [[-0.62, 1.0, 0], [0.66, 0.86, 1.4], [0.02, 1.18, 2.6]]; // tentacles: [side, length, beat]

// 0..1: how near it is to its prey, for the mouth to open in time.
const hungry = (b) => (b.target ? 1 - (Math.hypot(b.target.x - b.x, b.target.y - b.y) - b.target.radius - 10) / 90 : 0);

// One of the brood, a hatchling of the hero: his hood, his eye in the dark and three tentacles to swim with. Its stroke is
// a loop of FRAMES, and the mouth of the evolved one has GAPES openings.
const FRAMES = 14;
const GAPES = 4;
export function drawBroodEye(ctx, b, x, y, zd, still = false) {
  const great = b.great === true;
  const r = great ? 13.5 : 11.5;
  const born = Math.min(1, 0.4 + b.t * 5);
  const seed = (b.damage * 7 + b.burst) % 5;
  const frame = still ? 0 : Math.floor((((b.t * 13 + seed) / TAU) % 1) * FRAMES);
  const gape = great ? Math.round(clamp(b.gape ?? hungry(b)) * (GAPES - 1)) : 0;
  const flip = Math.cos(b.angle) < 0 ? -1 : 1; // always upright: the lit side of the hood stays on top
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.angle);
  ctx.scale(born, flip * born);
  stamp(ctx, `brood:${great}:${gape}`, zd, [-4.4 * r, -2.9 * r, 1.8 * r, 2.4 * r], (g, f) => paintHatchling(g, great, r, (f / FRAMES) * TAU, gape / (GAPES - 1), zd), { frame, frames: FRAMES });
  // The slit is live: it stands upright on the screen, as the hero's, whatever way the body turns.
  const e = r * (great ? 0.74 : 0.88);
  const ux = Math.sin(b.angle); // the screen's down, in the turned frame
  const uy = Math.cos(b.angle) * flip;
  const px = r * 0.26 + e * 0.16;
  const w = e * 0.17;
  const l = e * 0.58;
  fill(ctx, WINE, () => poly(ctx, [[px - ux * l, -uy * l], [px + uy * w, -ux * w], [px + ux * l, uy * l], [px - uy * w, ux * w]], zd));
  ctx.restore();
}

// phase: 0..TAU of its stroke; gape: 0..1.
function paintHatchling(ctx, great, r, phase, gape, zd) {
  const seed = 2;
  const beat = Math.sin(phase); // -1 arms shut and stretched, 1 wide open
  const long = 1 - 0.09 * beat;
  const wide = 1 + 0.09 * beat;
  const arms = ARMS.map(([side, len, lag]) => {
    const pts = [];
    for (let i = 0; i <= 7; i++) {
      const u = i / 7;
      const flare = side * r * (0.6 + (0.55 + 0.75 * (0.5 + 0.5 * beat)) * Math.sin(Math.PI * 0.62 * u));
      pts.push([(-r * 0.75 - len * r * 2.7 * u * long) * zd, (flare + Math.sin(u * 5 - phase + lag) * r * 0.42 * u) * zd]);
    }
    return pts;
  });
  const half = (u) => r * 0.34 * (1 - u) ** 0.75 * zd;
  const ink = 1.9;
  const hood = (list, grow = 0) => poly(ctx, list.map(([a, c]) => [a * r * long + Math.sign(a) * grow * 0.8, c * r * wide + Math.sign(c) * grow]), zd);
  fill(ctx, INK, () => { for (const pts of arms) ribbon(ctx, pts, (u) => half(u) + ink * (1 - 0.5 * u) * zd); });
  if (great) {
    for (const [px, py, a, len] of SPINES) thorn(ctx, px * r * zd, py * r * wide * zd * 0.94, a, len * r * zd, r * 0.62 * zd, 1.6 * zd, -0.5, BONE, BONE_SHADE);
  }
  fill(ctx, INK, () => hood(HOOD, ink));
  fill(ctx, TEAL_DARK, () => { for (const pts of arms) ribbon(ctx, pts, half); });
  fill(ctx, TEAL, () => { for (const pts of arms) ribbon(ctx, pts, (u, i, side) => half(u) * (side > 0 ? 0 : 0.95)); });
  fill(ctx, TEAL_DARK, () => hood(HOOD));
  fill(ctx, TEAL, () => hood(HOOD_LIGHT));
  // The evolved one is a lamprey: a ring of fangs closes over the eye, and opens as it nears its prey.
  fill(ctx, VOID, () => ball(ctx, r * 0.24, 0, r * (0.99 + 0.12 * gape), r * (1.04 + 0.1 * gape), seed, zd));
  paintEye(ctx, r, r * (great ? 0.74 : 0.88), seed, zd);
  if (great) {
    const ring = (grow) => () => {
      for (let i = 0; i < 8; i++) {
        const a = -((i + 0.25 * Math.sin(i * 5 + seed)) / 8) * TAU;
        const wide2 = 0.2 + grow * 0.09;
        const from = 1.14 + 0.12 * gape + grow * 0.1;
        const to = [0.46, 0.64, 0.54, 0.66][i % 4] + 0.34 * gape - grow * 0.16;
        const at = (q, t) => [r * (0.24 + Math.cos(t) * q), r * Math.sin(t) * q];
        poly(ctx, [at(from, a + wide2), at(from, a - wide2), at((from + to) / 2, a - wide2 * 0.5), at(to, a + 0.12)], zd);
      }
    };
    fill(ctx, INK, ring(1));
    fill(ctx, BONE, ring(0));
  }
}

// The eye in the dark of the hood: a ring of light, the bone white and its veins. r: of the hatchling; e: of the eye.
function paintEye(ctx, r, e, seed, zd) {
  const cx = r * 0.26;
  fill(ctx, GLOW, () => ball(ctx, cx, 0, e * 0.94, e * 0.94, seed + 1, zd));
  fill(ctx, VOID, () => ball(ctx, cx, 0, e * 0.86, e * 0.86, seed + 1, zd));
  fill(ctx, BONE, () => ball(ctx, cx, 0, e * 0.76, e * 0.76, seed, zd));
  fill(ctx, WINE, () => {
    for (const [a, len] of [[2.5, 0.34], [-2.4, 0.3], [0.95, 0.24]]) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      poly(ctx, [[cx + c * e * 0.75 - s * 0.7, s * e * 0.75 + c * 0.7], [cx + c * e * (0.75 - len), s * e * (0.75 - len)], [cx + c * e * 0.75 + s * 0.7, s * e * 0.75 - c * 0.7]], zd);
    }
  });
}
