// The hero's weapon effects in the cut-paper style: a black outline that thickens and thins, flat tones, sharp tips.
// Each is a pure function of the effect's own time, and ends by shape (it thins and breaks apart), never by fading.
// Coordinates in px; zd: px per world unit; still: reduced motion. Only looks: areas and times belong to the weapons.
import { IMPACT_LIFE } from '../fx/fxworld.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b';
const BONE_DARK = '#949968';
const BONE_TRAIL = '#6d7150';
const GLOW = '#3fc4c0';
const TEAL = '#078095';
const TEAL_DARK = '#085a6c';
const BLOOD_LIGHT = '#c24a5c';
const BLOOD = '#b0213a';
const BLOOD_DARK = '#85132a';
const BLOOD_DEEP = '#5c1036';
const TAU = Math.PI * 2;

export const clamp = (v) => Math.min(1, Math.max(0, v));
export const hash = (i, s) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// Adds a ribbon along pts ([x, y] list) to the current path. half(u, i, side) is the half width in px at u in 0..1.
export function addRibbon(ctx, pts, half) {
  const n = pts.length - 1;
  for (let side = 1; side >= -1; side -= 2) {
    for (let j = 0; j <= n; j++) {
      const i = side > 0 ? j : n - j;
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n, i + 1)];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const h = half(i / n, i, side) * side;
      const px = pts[i][0] - ((b[1] - a[1]) / d) * h;
      const py = pts[i][1] + ((b[0] - a[0]) / d) * h;
      if (side > 0 && j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}
function ribbon(ctx, pts, half, color) {
  ctx.beginPath();
  addRibbon(ctx, pts, half);
  ctx.fillStyle = color;
  ctx.fill();
}
// Many ribbons in one fill: list of [pts, half]. One colour, one call to the canvas.
function ribbons(ctx, list, color, extra = 0) {
  ctx.beginPath();
  for (const [pts, half] of list) addRibbon(ctx, pts, extra ? (u, i, side) => half(u, i, side) + extra * (1 - 0.5 * u) : half);
  ctx.fillStyle = color;
  ctx.fill();
}

// A sliver: 6-point lens at x, y turned to ang. len and w are the full length and width.
function sliver(ctx, x, y, ang, len, w, color) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const pts = [[-0.5, 0], [-0.1, -0.5], [0.2, -0.42], [0.5, 0], [0.12, 0.5], [-0.2, 0.36]];
  ctx.beginPath();
  for (const [u, v] of pts) ctx.lineTo(x + c * u * len - s * v * w, y + s * u * len + c * v * w);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}
function inkSliver(ctx, x, y, ang, len, w, ink, color, core) {
  if (len <= 0 || w <= 0) return;
  sliver(ctx, x, y, ang, len + 3.4 * ink, w + 2 * ink, INK);
  sliver(ctx, x, y, ang, len, w, color);
  if (core) sliver(ctx, x, y, ang, len * 0.62, w * 0.42, core);
}

// A bone thorn: wide at its base (x, y), curving to a point len away. bend: how much it hooks, in radians.
export function thorn(ctx, x, y, ang, len, w, ink, bend, color, shade) {
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    pts.push([x + Math.cos(ang + bend * u) * len * u, y + Math.sin(ang + bend * u) * len * u]);
  }
  const h = (u) => (w / 2) * (1 - u) ** 0.8;
  ribbon(ctx, pts, (u) => h(u) + ink * (1 - 0.6 * u), INK);
  ribbon(ctx, pts, h, color);
  ribbon(ctx, pts, (u, i, side) => (side > 0 ? h(u) : -h(u) * 0.1), shade);
}

// A star of n points; every other vertex falls to `inner` of the radius. rad(i) scales point i.
function star(ctx, x, y, n, r, inner, turn, rad, color, grow = 0) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = turn + (i / (n * 2)) * TAU;
    const q = i % 2 === 0 ? r * rad(i / 2) + grow * 1.6 : r * inner + grow;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

// Small drawings that repeat many times a frame are painted once and kept as images, for one zoom at a time. Without a
// document (the tests) there is no image, and the caller paints straight onto the canvas.
const bakes = new Map();
let bakesZd = 0;
export function baked(key, zd, w, h, paint) {
  if (typeof document === 'undefined') return null;
  if (zd !== bakesZd || bakes.size > 200) {
    bakes.clear();
    bakesZd = zd;
  }
  let c = bakes.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = Math.ceil(w);
    c.height = Math.ceil(h);
    paint(c.getContext('2d'));
    bakes.set(key, c);
  }
  return c;
}

// Gaze Beam: shoots out of the eye, holds with a torn living edge and vein twigs, then breaks into splinters.
const BEAM_GROW = 0.04;
const BEAM_BREAK = 0.5; // share of the life at which it breaks
export function drawBeam(ctx, fx, x1, y1, x2, y2, zd, still = false) {
  const ink = 1.9 * zd;
  const W = fx.width * zd;
  const L = Math.hypot(x2 - x1, y2 - y1);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const seed = Math.round(fx.x2 + fx.y2 * 3);
  const at = (d, off) => [x1 + c * d - s * off, y1 + s * d + c * off];
  const p = fx.t / fx.life;
  const q = clamp((p - BEAM_BREAK) / (1 - BEAM_BREAK));
  if (q > 0) {
    const n = Math.max(5, Math.round(L / zd / 38));
    for (let i = 0; i < n; i++) {
      const h = hash(i, seed);
      const d = ((i + 0.5 + q * 0.5) / n) * L;
      const [x, y] = at(d, still ? 0 : (h - 0.5) * W * 1.6 * q);
      const k = 1 - q;
      const len = (L / n) * (0.6 + 0.6 * h) * (1 - 0.5 * q);
      inkSliver(ctx, x, y, ang + (h - 0.5) * 0.35 * q, len, Math.min(W * (0.6 + 0.6 * h), len * 0.2) * k, ink * k, GLOW, BONE); // always a thin splinter
    }
    return;
  }
  const head = L * (1 - (1 - clamp(fx.t / BEAM_GROW)) ** 2);
  const frame = still ? 0 : Math.floor(fx.t * 30); // the edge is redrawn 30 times a second, like hand-made frames
  // Twigs first, so they grow from under the ray.
  const twigs = Math.round(L / zd / 45);
  const twigList = [];
  const taper = (u) => 2.6 * zd * (1 - u);
  for (let i = 0; i < twigs; i++) {
    const d = ((i + 0.6 + 0.5 * hash(i, seed)) / twigs) * L;
    if (d > head * 0.92) continue;
    const side = i % 2 ? 1 : -1;
    const len = (13 + 12 * hash(i, seed + 5)) * zd * clamp((fx.t - 0.02) / 0.05);
    const pts = [at(d, side * W * 0.3), at(d + len * 0.5, side * (W * 0.5 + len * 0.25)), at(d + len * 0.7, side * (W * 0.5 + len * 0.7)), at(d + len * 1.3, side * (W * 0.5 + len * 0.85))];
    twigList.push([pts, taper]);
  }
  ribbons(ctx, twigList, INK, ink);
  ribbons(ctx, twigList, GLOW);
  const n = Math.max(6, Math.round(L / zd / 20));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(at((head * i) / n, 0));
  const prof = (u) => (u < 0.1 ? 0.5 + 5 * u : u > 0.8 ? Math.max(0, (1 - u) / 0.2) ** 0.7 : 1);
  const jag = (i, side) => 0.7 + 0.75 * hash(i * 2 + side, seed + frame * 17);
  const edge = (u, i, side) => (W / 2) * prof(u) * jag(i, side);
  ribbon(ctx, pts, (u, i, side) => edge(u, i, side) + ink * (u === 1 ? 0 : 1), INK);
  ribbon(ctx, pts, edge, TEAL);
  ribbon(ctx, pts, (u, i, side) => (W / 2) * 0.7 * prof(u) * (0.9 + 0.2 * hash(i + side, seed + frame)), GLOW);
  ribbon(ctx, pts, (u) => (W / 2) * 0.34 * prof(u), BONE);
  // The flash at the eye is a slit, like the pupil: tall and thin.
  const f = 1 - 0.5 * clamp(p / BEAM_BREAK);
  const slit = (i) => (i % 2 === 0 ? 0.55 : 1);
  star(ctx, x1, y1, 4, W * 1.6 * f, 0.26, ang, slit, INK, ink);
  star(ctx, x1, y1, 4, W * 1.6 * f, 0.26, ang, slit, GLOW);
  star(ctx, x1, y1, 4, W * 1.0 * f, 0.26, ang, slit, BONE);
}

// Blood Nova: a heavy liquid wave with round lobes. It swells, thins and comes apart in drops. The front reaches
// ring.radius when the hit does.
const NOVA_FADE = 0.15;
const novaState = (ring) => ({
  g: clamp(ring.t / ring.grow),
  q: clamp((ring.t - ring.grow) / NOVA_FADE),
  seed: Math.round(ring.x + ring.y),
});
// Round drops flung outward: d(i) distance, k size.
function drops(ctx, x, y, n, seed, dist, size, ink) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.9 * hash(i, seed + 61)) / n) * TAU;
    list.push([x + Math.cos(a) * dist(i), y + Math.sin(a) * dist(i), size(i), a]);
  }
  for (const [grow, color] of [[ink, INK], [0, BLOOD]]) {
    ctx.beginPath();
    for (const [dx, dy, r, a] of list) {
      if (r < 0.4) continue;
      for (let j = 0; j < 7; j++) {
        const b = a + (j / 7) * TAU;
        const rr = (r + grow) * (j === 0 ? 1.45 : 0.92); // a small lean outward
        if (j === 0) ctx.moveTo(dx + Math.cos(b) * rr, dy + Math.sin(b) * rr);
        else ctx.lineTo(dx + Math.cos(b) * rr, dy + Math.sin(b) * rr);
      }
      ctx.closePath();
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
}

export function drawNova(ctx, ring, x, y, zd, still = false) {
  if (ring.t < 0) return;
  const { g, q, seed } = novaState(ring);
  const r = ring.radius * g * zd;
  const band = 17 * zd * Math.min(1, r / (45 * zd)) * (1 - 0.35 * g);
  const flow = still ? 0 : ring.t * 5;
  const N = 80;
  const lobe = (a) => 0.5 * Math.sin(5 * a + seed) + 0.32 * Math.sin(8 * a - flow + seed * 2) + 0.18 * Math.sin(13 * a + flow);
  const thick = (a) => Math.max(0, 1 - q * (1.5 + 1.1 * Math.sin(7 * a + seed))) * (0.8 + 0.35 * Math.sin(3 * a + seed * 3));
  const wave = (outer, inner, grow, color) => {
    ctx.beginPath();
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * TAU;
      const t = thick(a);
      const rr = r + band * t * outer * (0.55 + 0.75 * lobe(a)) + (t > 0 ? grow : 0);
      if (j === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    for (let j = N; j >= 0; j--) {
      const a = (j / N) * TAU;
      const t = thick(a);
      const rr = Math.max(0, r - band * t * inner * (0.85 - 0.35 * Math.sin(6 * a + seed)) - (t > 0 ? grow : 0));
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  wave(1, 1, 2 * zd, INK);
  wave(1, 1, 0, BLOOD_DARK);
  wave(0.75, 0.3, 0, BLOOD);
  wave(0.35, -0.12, 0, BLOOD_LIGHT);
  drops(ctx, x, y, 12, seed, (i) => r + (12 + 10 * hash(i, seed + 5) + (still ? 0 : 24 * q)) * zd, (i) => (2 + 3.4 * hash(i, seed + 6)) * zd * Math.min(1, g * 1.6) * (1 - q), 1.5 * zd);
}

// Claw Swipe: a rake with a clear way. The three cuts leave the hero's claw close together, fan out as they come down and
// end at full reach: hair-thin where they start, heavy at the point, so the eye reads where the blow came from. They
// always fall from above, whichever side he strikes. Arcs wider than 180 degrees (Rending Talons) become three rakes.
const WHITE = '#ffffff';
export function drawClaw(ctx, fx, x, y, zd, wine = false, still = false, scythe = false) {
  if (scythe) return drawScythe(ctx, fx, x, y, zd, wine, still);
  const tones = wine ? ['#5c1036', '#c02a45', '#f1b0b8'] : [BONE_DARK, BONE, WHITE];
  const R = fx.range * zd;
  const p = clamp(fx.t / fx.life);
  const groups = Math.max(1, Math.round(fx.arcRad / ((2 * Math.PI) / 3)));
  const share = fx.arcRad / groups;
  const way = groups > 1 || Math.cos(fx.angle) >= 0 ? 1 : -1;
  const cuts = [];
  for (let g = 0; g < groups; g++) {
    const mid = fx.angle - fx.arcRad / 2 + share * (g + 0.5);
    for (let i = 0; i < 3; i++) {
      const lag = still ? 0 : 0.08 * (2 - i); // the outer claw leads, the inner one follows
      const head = still ? 1 : 1 - (1 - clamp((p - lag) / 0.5)) ** 1.8;
      const tail = clamp((p - lag - 0.28) / 0.6) ** 1.3;
      if (head - tail < 0.03) continue;
      const line = (from, to) => {
        const pts = [];
        for (let j = 0; j <= 16; j++) {
          const u = from + ((to - from) * j) / 16;
          const a = mid + way * share * (u - 0.5) * (1.04 - 0.05 * i);
          const near = 0.4 + 0.05 * i;
          const far = 0.68 + 0.16 * i;
          pts.push([x + Math.cos(a) * R * (near + (far - near) * u ** 0.75), y + Math.sin(a) * R * (near + (far - near) * u ** 0.75)]);
        }
        return pts;
      };
      const w = R * [0.095, 0.13, 0.11][i] * (1.1 - 0.55 * p);
      // u runs from the start to the point: slow swell, widest at 82 %, then a sharp tip.
      const h = (u) => (w / 2) * (u < 0.82 ? 0.04 + 0.96 * (u / 0.82) ** 1.7 : Math.max(0, 1 - ((u - 0.82) / 0.18) ** 1.6));
      cuts.push([line(tail, head), h]);
    }
  }
  ribbons(ctx, cuts, INK, 1.8 * zd * (1 - 0.6 * p));
  ribbons(ctx, cuts, tones[0]);
  ribbons(ctx, cuts.map(([q, h]) => [q.slice(5), (u, i, side) => h(5 / 16 + (11 / 16) * u) * (side * way < 0 ? 0.3 : 0.95)]), tones[1]);
  ribbons(ctx, cuts.map(([q, h]) => [q.slice(9), (u, i, side) => h(9 / 16 + (7 / 16) * u) * (side * way < 0 ? -0.15 : 0.6)]), tones[2]);
}

// With Sharp Bone at level 5 the claw is a scythe, and its blow is one great crescent: its outer edge runs at full reach
// and the belly swells behind the point. Rending Talons takes it all the way round.
function drawScythe(ctx, fx, x, y, zd, wine, still) {
  const tones = wine ? ['#5c1036', '#c02a45', '#f1b0b8'] : [BONE_DARK, BONE, WHITE];
  const R = fx.range * zd;
  const p = clamp(fx.t / fx.life);
  const round = fx.arcRad > Math.PI;
  const way = round || Math.cos(fx.angle) >= 0 ? 1 : -1;
  const head = still ? 1 : 1 - (1 - clamp(p / 0.55)) ** 2;
  const tail = clamp((p - 0.3) / 0.7) ** 1.4;
  if (head - tail < 0.03) return;
  const N = round ? 40 : 22;
  const belly = R * (round ? 0.34 : 0.44) * (1 - 0.35 * p);
  // u: 0 at the tail, 1 at the point. The belly is widest at 68 % and the point is sharp.
  const swell = (u) => (u < 0.68 ? Math.sin((Math.PI / 2) * (u / 0.68)) ** 1.5 : Math.cos((Math.PI / 2) * ((u - 0.68) / 0.32)) ** 0.8);
  const at = (u, r) => {
    const a = fx.angle + way * fx.arcRad * (tail + (head - tail) * u - 0.5) * (round ? 1 : 1.06);
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  };
  // From the outer edge inward: from..to are shares of the belly; ink widens the shape by that many px.
  const crescent = (from, to, u0, color, ink = 0) => {
    ctx.beginPath();
    for (let side = 0; side < 2; side++) {
      for (let j = 0; j <= N; j++) {
        const v = (side ? N - j : j) / N;
        const u = u0 + (1 - u0) * v;
        const w = belly * swell(u) * (u0 ? Math.min(1, v * 4) : 1);
        const r = R * 0.98 - w * (side ? to : from) + (side ? -ink : ink) * (0.25 + 0.75 * swell(u));
        ctx.lineTo(...at(u, r));
      }
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  crescent(0, 1, 0, INK, 2.4 * zd * (1 - 0.5 * p));
  crescent(0, 1, 0, tones[0]);
  crescent(0, 0.62, 0.16, tones[1]);
  crescent(0.04, 0.26, 0.42, tones[2]);
}

// Bone Orbit: the cut each shard leaves in the air, a thin blade along its circle that starts just behind the shard and
// ends in a loose splinter. px, py: the hero; k: 0..1 while the shards come and go.
export function drawShardTrail(ctx, sx, sy, px, py, zd, k, count = 1) {
  const r = Math.hypot(sx - px, sy - py);
  const angle = Math.atan2(sy - py, sx - px);
  const pad = 6 * zd;
  const c = k < 1 ? null : baked(`trail:${Math.round(r)}:${count}`, zd, r + 2 * pad, r + 2 * pad, (g) => {
    g.translate(pad, r + pad);
    paintTrail(g, 0, r, zd, 1, count);
  });
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);
  if (c) ctx.drawImage(c, -pad, -r - pad);
  else paintTrail(ctx, 0, r, zd, k, count);
  ctx.restore();
}
function paintTrail(ctx, angle, r, zd, k, count) {
  const span = Math.min(1, (0.62 * TAU) / count); // six shards: shorter cuts, so they never close into a ring
  const a1 = angle - (13 * zd) / Math.max(r, 1);
  const arc = (from, to, w, ink, tones) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const a = a1 - (from + ((to - from) * i) / 8) * k * span;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const h = (u) => (w / 2) * Math.sin(Math.PI * u ** 0.45) * k;
    ribbon(ctx, pts, (u) => h(u) + ink * (1 - 0.7 * u) * (u === 0 || u === 1 ? 0.2 : 1), INK);
    tones.forEach((color, i) => ribbon(ctx, pts, (u, j, side) => (i && side < 0 ? 0 : h(u)), color));
  };
  arc(0, 0.62, 6 * zd, 1.1 * zd, [BONE_TRAIL, BONE_DARK]);
  arc(0.72, 0.95, 3 * zd, 0.9 * zd, [BONE_TRAIL]);
}

// Tentacle Lash: one of his foot tentacles shoots out from under the cloak and slips back. It must be drawn between the
// feet and the cloak of the puppet, with the feet it took hidden (lashFeet), so the hem falls over its root.
const LASH_GROW = 0.07;
const LASH_BACK = 0.6; // share of the life at which it pulls back
const lashReach = (fx) => (1 - (1 - clamp(fx.t / LASH_GROW)) ** 2) * (1 - clamp((fx.t / fx.life - LASH_BACK) / (1 - LASH_BACK)) ** 1.6);
// Feet that are out as tentacles right now: the two outer ones, and the middle one too when it lashes up and down.
export const lashFeet = (fx) => (lashReach(fx) < 0.06 ? [] : fx.vertical ? ['foot_l', 'foot_mid', 'foot_r'] : ['foot_l', 'foot_r']);
// The arms of one lash: { pts, k, belly, h }.
function lashArms(fx, bx, by, zd, still, facing) {
  const p = fx.t / fx.life;
  const grow = clamp(fx.t / LASH_GROW);
  const back = clamp((p - LASH_BACK) / (1 - LASH_BACK));
  const reach = lashReach(fx);
  if (reach < 0.06) return [];
  const hw = 0.21 * fx.width * zd * (1 - 0.2 * back);
  const body = bx - 4.5 * facing * zd; // over the middle foot
  const dirs = [0, Math.PI];
  if (fx.vertical) dirs.push(Math.PI / 2, -Math.PI / 2);
  const phase = still ? 0 : fx.t * 14;
  // As wide as his foot at the hem, then a long taper.
  const h = (u) => hw * (1 - 0.86 * u ** 1.1) * (u > 0.97 ? 0.6 : 1);
  const arms = [];
  for (const [k, turn] of dirs.entries()) {
    const ang = (fx.angle ?? 0) + turn;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    // Out of the hem: down and to the side first, like a leg, then off along the line of the hit.
    const out = Math.abs(c) > 0.25 ? Math.sign(c) : k % 2 ? -1 : 1;
    const p0 = [body + (c * 11 + (Math.abs(c) > 0.25 ? 0 : out * 5)) * zd, by + 15 * zd];
    const L = fx.length * zd;
    const p3 = [bx + c * (L - 14 * zd), by + s * (L - 14 * zd)];
    const p1 = [p0[0] + (out * (14 + 14 * Math.max(0, -s)) + c * 12) * zd, p0[1] + (17 - 5 * Math.max(0, -s)) * zd];
    const p2 = [bx + c * L * 0.5 + out * 12 * Math.max(0, -s) * zd, by + s * L * 0.5 - 4 * zd];
    const n = 20;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * reach;
      const v = 1 - u;
      const off = 7 * zd * u * Math.sin(10 * u - phase + k * 2) * (1 + back);
      pts.push([
        v ** 3 * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u ** 3 * p3[0] - s * off,
        v ** 3 * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u ** 3 * p3[1] + c * off,
      ]);
    }
    // The tip: rolled up while it flies, open when it bites, rolled again on the way back.
    const roll = -out * (1.1 + 2.6 * (1 - grow) + 2.2 * back);
    let a = Math.atan2(pts[n][1] - pts[n - 1][1], pts[n][0] - pts[n - 1][0]);
    let [tx, ty] = pts[n];
    for (let i = 0; i < 6; i++) {
      a += (roll / 6) * (0.6 + 0.15 * i);
      tx += Math.cos(a) * (4 - 0.35 * i) * zd;
      ty += Math.sin(a) * (4 - 0.35 * i) * zd;
      pts.push([tx, ty]);
    }
    arms.push({ pts, k, belly: out, h });
  }
  return arms;
}
// All the lashes alive, from the hero at bx, by. Together, so many arms cost no more fills than one.
export function drawLashes(ctx, list, bx, by, zd, still = false, facing = 1) {
  const arms = list.flatMap((fx) => lashArms(fx, bx, by, zd, still, facing));
  if (arms.length === 0) return;
  const ink = 1.6 * zd;
  ctx.globalAlpha = 0.3; // the shadow drops away from the arm: it is in the air, only the root is by the floor
  ribbons(ctx, arms.map((m) => [m.pts.map(([px, py], i) => [px, py + 15 * zd * Math.min(1, i / 8)]), m.h]), INK);
  ctx.globalAlpha = 1;
  const edge = (m) => (u, i, side) => m.h(u) + ink * (0.75 + 0.5 * hash(i * 2 + side, m.k + 4)) * (u === 1 ? 0.4 : 1);
  ribbons(ctx, arms.map((m) => [m.pts, edge(m)]), INK);
  ribbons(ctx, arms.map((m) => [m.pts, m.h]), TEAL_DARK);
  ribbons(ctx, arms.map((m) => [m.pts, (u, i, side) => (side === m.belly ? -m.h(u) * 0.2 : m.h(u) * 0.85)]), TEAL);
  // Suckers along the belly, smaller toward the tip.
  for (const [grown, color] of [[0.9 * zd, INK], [0, GLOW]]) {
    ctx.beginPath();
    for (const m of arms) {
      for (let i = 4; i < 22; i += 2) {
        const [px, py] = m.pts[i];
        const a = Math.atan2(m.pts[i + 1][1] - m.pts[i - 1][1], m.pts[i + 1][0] - m.pts[i - 1][0]);
        const w = m.h(i / (m.pts.length - 1));
        const cx = px - Math.sin(a) * m.belly * w * 0.72;
        const cy = py + Math.cos(a) * m.belly * w * 0.72;
        const r = w * 0.36 + grown;
        for (let j = 0; j < 6; j++) {
          const b = a + (j / 6) * TAU;
          const qx = cx + Math.cos(b) * r * 1.15;
          const qy = cy + Math.sin(b) * r * 0.9;
          if (j === 0) ctx.moveTo(qx, qy);
          else ctx.lineTo(qx, qy);
        }
        ctx.closePath();
      }
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
}

// Vein Pools: the floor turns to skin and a net of veins crawls over it. At every tick a clot runs along them and they
// light up. With pull > 0 (Abyssal Maw) bone teeth close in from the rim.
const VEIN_INK = '#17040f';
const VEIN_DARK = '#6a1132';
const VEIN = '#a3264a';
const VEIN_LIGHT = '#d9617c';
// Unit-radius net. Three trunks cross the disc from side to side, never as a star from the middle (that reads as a
// crab), and shed forked twigs. { pts, from, len, w }: from is the distance along the net where a vein starts.
function veinNet(seed) {
  const net = [];
  const twig = (x, y, ang, len, w, from, depth, id) => {
    const n = 4;
    const pts = [[x, y]];
    let a = ang;
    let done = 0;
    for (let j = 1; j <= n; j++) {
      a = ang + (j % 2 ? 1 : -1) * (0.25 + 0.4 * hash(id * 7 + j, seed));
      x += (Math.cos(a) * len) / n;
      y += (Math.sin(a) * len) / n;
      if (Math.hypot(x, y) > 0.99) break;
      pts.push([x, y]);
      done = j;
      if (depth < 2 && (j === 2 || (depth === 0 && j === 3))) {
        const side = (id + j) % 2 ? 1 : -1;
        twig(x, y, a + side * (0.7 + 0.3 * hash(id + j, seed + 2)), len * 0.55, w * 0.62, from + (len * j) / n, depth + 1, id * 3 + j);
      }
    }
    if (done > 0) net.push({ pts, from, len: (len * done) / n, w });
  };
  for (let i = 0; i < 3; i++) {
    const a = ((i + 0.5 * hash(i, seed + 1)) / 3) * Math.PI + (i % 2 ? Math.PI : 0);
    const off = (hash(i, seed + 3) - 0.5) * 0.7; // the trunks miss the middle by different amounts
    const n = 12;
    const pts = [];
    for (let j = 0; j <= n; j++) {
      const u = j / n;
      const along = (1 - 2 * u) * 0.96;
      const side = off * Math.sin(Math.PI * u) + (j % n ? (j % 2 ? 0.055 : -0.055) * (0.5 + hash(i * 13 + j, seed)) : 0);
      pts.push([Math.cos(a) * along - Math.sin(a) * side, Math.sin(a) * along + Math.cos(a) * side]);
    }
    net.push({ pts, from: 0, len: 1.92, w: 1 });
    for (let j = 1; j < n; j++) {
      const dir = Math.atan2(pts[j + 1][1] - pts[j - 1][1], pts[j + 1][0] - pts[j - 1][0]);
      const s = (j + i) % 2 ? 1 : -1;
      twig(pts[j][0], pts[j][1], dir + s * (0.75 + 0.35 * hash(i * 17 + j, seed + 5)), 0.36 + 0.26 * hash(i * 19 + j, seed + 6), 0.55, (1.92 * j) / n, 0, i * 20 + j);
    }
  }
  return net;
}
const nets = new Map(); // seed → net, so a pool's veins are computed once
export function drawPool(ctx, pool, x, y, zd, still = false) {
  const spread = 1 - (1 - clamp(pool.t / 0.35)) ** 2; // the veins crawl out
  const close = clamp((pool.life - pool.t) / 0.35); // and dry up thin
  if (spread <= 0.02 || close <= 0.02) return;
  const maw = pool.pull > 0;
  const R = pool.radius * zd;
  const seed = Math.round(pool.x * 0.7 + pool.y) % 997;
  let net = nets.get(seed);
  if (!net) {
    if (nets.size > 64) nets.clear();
    nets.set(seed, (net = veinNet(seed)));
  }
  const tick = pool.tick || 0.5;
  const run = (pool.t % tick) / tick; // 0..1: where the clot is along the net
  const at = still ? -1 : run * 2.3;
  const beat = Math.exp(-6 * run);
  // The skin of the floor, dark and sunken: shows the true area that hurts.
  const skin = (m, color, grow) => {
    ctx.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      const r = R * Math.min(1, spread * 2.4) * m * (0.9 + 0.1 * hash(i, seed + 20)) * (0.6 + 0.4 * close) + grow;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.95);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  skin(1, VEIN_INK, 1.4 * zd);
  skin(1, '#3a0d25', 0);
  skin(0.93, '#260818', 0);
  const list = [];
  for (const v of net) {
    const shown = clamp((spread * 2.2 - v.from) / v.len);
    if (shown < 0.08) continue;
    const m = Math.max(1, Math.ceil((v.pts.length - 1) * shown));
    const k = Math.min(1, spread * 2.4) * (0.6 + 0.4 * close); // never past the edge of the skin
    const pts = v.pts.slice(0, m + 1).map(([a, b]) => [x + a * R * k, y + b * R * 0.95 * k]);
    const w = (1 + 0.045 * pool.radius) * 0.62 * zd * v.w * (0.2 + 0.8 * close);
    const trunk = v.len > 1.5;
    list.push([pts, (u) => {
      const s = v.from + v.len * shown * u;
      const clot = Math.exp(-(((s - at) / 0.16) ** 2)); // the bulge that runs along the vein
      return w * ((trunk ? 0.6 + 0.4 * Math.sin(Math.PI * u) : 1 - 0.75 * u) + 1.0 * clot);
    }]);
  }
  ribbons(ctx, list, VEIN_INK, 0.9 * zd);
  ribbons(ctx, list, VEIN_DARK);
  ribbons(ctx, list.map(([q, h]) => [q, (u, i, side) => h(u) * (side < 0 ? 0.8 : 0.25)]), VEIN);
  if (beat > 0.12) ribbons(ctx, list.map(([q, h]) => [q, (u, i, side) => (side < 0 ? h(u) * 0.6 : -h(u) * 0.2) * Math.min(1, beat * 1.6)]), VEIN_LIGHT);
  if (!maw) return;
  // Abyssal Maw: the whole pool is the mouth; bone teeth close in from the rim and bite at each tick.
  for (let i = 0; i < 13; i++) {
    const a = ((i + 0.4 * hash(i, seed + 40)) / 13) * TAU;
    const l = (16 + 10 * hash(i, seed + 41)) * zd * spread * close * (1 + 0.3 * beat);
    const d = R * Math.min(1, spread * 2.4) * (0.6 + 0.4 * close) * 0.95;
    thorn(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.95, a + Math.PI - 0.25, l, 10 * zd * close, 1.4 * zd, 0.5, BONE, BONE_SHADE);
  }
}

// Mark on the foe that was hit, by weapon. im: { kind, ang, t, seed } from fxworld; ang points from the hero to the foe.
const IMPACT_FRAMES = 8;
const IMPACT_SEEDS = 4; // looks per weapon
const IMPACT_REACH = 48; // world units from the middle that a mark can cover
export function drawImpact(ctx, im, x, y, zd, still = false) {
  const frame = Math.min(IMPACT_FRAMES - 1, Math.floor((im.t / IMPACT_LIFE) * IMPACT_FRAMES));
  const seed = Math.abs(im.seed) % IMPACT_SEEDS;
  const half = IMPACT_REACH * zd;
  const size = Math.ceil(2 * half);
  // One sheet per weapon: a row for each look, a column for each frame.
  const sheet = baked(`hit:${im.kind}:${still}`, zd, size * IMPACT_FRAMES, size * IMPACT_SEEDS, (g) => {
    for (let s = 0; s < IMPACT_SEEDS; s++) {
      for (let f = 0; f < IMPACT_FRAMES; f++) paintImpact(g, im.kind, s, (f + 0.5) / IMPACT_FRAMES, size * (f + 0.5), size * (s + 0.5), zd, still);
    }
  });
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(im.ang);
  if (sheet) ctx.drawImage(sheet, size * frame, size * seed, size, size, -half, -half, size, size);
  else paintImpact(ctx, im.kind, seed, (frame + 0.5) / IMPACT_FRAMES, 0, 0, zd, still);
  ctx.restore();
}
// The mark of a blow that came along +x. p: 0..1 of its life.
function paintImpact(ctx, kind, seed, p, x, y, zd, still) {
  const k = p < 0.25 ? 0.6 + 1.6 * p : 1 - ((p - 0.25) / 0.75) ** 2; // pops in, then thins
  const ink = 1.7 * zd * Math.min(1, k * 1.4);
  const h = (i) => hash(i, seed * 37 + 5);
  const fly = still ? 0 : p;
  const chips = (n, spread, color, size) => {
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * spread + (h(i) - 0.5) * 0.4;
      const d = (10 + 22 * fly * (0.6 + 0.8 * h(i + 9))) * zd;
      inkSliver(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, a, size * zd * k, size * 0.42 * zd * k, ink * 0.6, color);
    }
  };
  if (kind === 'clawSwipe') {
    const a = Math.PI / 2 + (h(1) - 0.5) * 0.7;
    chips(3, 1.6, BONE, 9);
    inkSliver(ctx, x, y, a, 46 * zd * Math.min(1, k * 1.2), 9 * zd * k, ink, BONE, BONE_SHADE);
  } else if (kind === 'boneOrbit') {
    inkSliver(ctx, x, y, Math.PI / 2 + 0.4, 30 * zd * Math.min(1, k * 1.2), 7 * zd * k, ink, BONE);
    chips(2, 1.2, BONE_SHADE, 7);
  } else if (kind === 'gazeBeam') {
    const rad = (i) => (i % 2 ? 0.55 : 1);
    star(ctx, x, y, 4, 19 * zd * k, 0.3, 0.785, rad, INK, ink);
    star(ctx, x, y, 4, 19 * zd * k, 0.3, 0.785, rad, GLOW);
    star(ctx, x, y, 4, 11 * zd * k, 0.3, 0.785, rad, BONE);
  } else if (kind === 'tentacleLash') {
    const rad = (i) => 0.65 + 0.5 * h(i);
    star(ctx, x, y, 7, 18 * zd * k, 0.5, 0, rad, INK, ink);
    star(ctx, x, y, 7, 18 * zd * k, 0.5, 0, rad, BONE);
    star(ctx, x, y, 7, 11 * zd * k, 0.5, 0, rad, TEAL);
  } else if (kind === 'bloodNova') {
    chips(3, 2.4, BLOOD, 13);
  } else if (kind === 'boneHarpoon') { // run through: a long wound along the throw, and the blood that comes out behind
    chips(5, 1.1, BLOOD_LIGHT, 11);
    inkSliver(ctx, x, y, 0, 60 * zd * Math.min(1, k * 1.2), 13 * zd * k, ink, BLOOD, BONE);
  } else if (kind === 'broodEyes' || kind === 'ravenousBrood') {
    const great = kind === 'ravenousBrood';
    const size = (great ? 1.15 : 1) * zd * (0.55 + 0.6 * Math.min(1, p * 4)) * (p < 0.4 ? 1 : 1 - ((p - 0.4) / 0.6) ** 2);
    // The hatchling bursts into a splash of the hero's light, never lost in the blood of the horde; drops of its own and scraps of its hood fly off.
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.6 * h(i + 3)) / 4) * TAU + 0.4;
      const d = (17 + 13 * fly) * zd;
      thorn(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, a, 16 * size, 11 * size, ink * 0.8, i % 2 ? 0.9 : -0.9, TEAL, TEAL_DARK);
      const b = a + 0.75;
      inkSliver(ctx, x + Math.cos(b) * d * 1.35, y + Math.sin(b) * d * 1.35, b, 11 * size, 6 * size, ink * 0.6, BLOOD);
    }
    for (const [grow, m, color] of [[ink, 1, INK], [0, 1, TEAL_DARK], [0, 0.8, TEAL], [0, 0.54, GLOW], [0, 0.32 * (1 - 0.5 * p), BONE]]) {
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const q = (i % 3 ? 17 + 3 * h(i) : 20 + 17 * h(i + 11)) * m * size + (size > 0.1 * zd ? grow : 0);
        ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    if (great && p < 0.7) { // the evolved one bites first: its ring of fangs shuts on the prey
      const shut = still ? 1 : Math.min(1, p / 0.2);
      const thin = p < 0.45 ? 1 : (0.7 - p) / 0.25;
      for (let i = 0; i < 7; i++) {
        const a = ((i + 0.3 * h(i + 20)) / 7) * TAU;
        const d = (44 - 14 * shut) * zd;
        thorn(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, a + Math.PI - 0.2, (21 + 6 * h(i + 7)) * zd * thin, 13 * zd * thin, 1.6 * zd, 0.45, BONE, BONE_SHADE);
      }
    }
  }
}
