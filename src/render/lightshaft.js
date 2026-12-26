// Shafts of light that fall through holes far above, pinned to the world, and the dust that sinks through them. The world is
// seen at a slant, so a shaft stands on the floor: it meets it in an oval pool, and all that is drawn above the pool is in the
// air. It lights what has its feet in the pool (lightAt), not what passes behind it, and only what goes through stirs its dust. render/atmosphere.js draws them on the
// floor and says once a frame which part of the world is in view. Browser only, but for the pure functions the tests use.

// About two in three cells of this size have a shaft.
const SHAFT_CELL = [980, 760];
const SHAFT_CHANCE = 0.68;
const SHAFT_TALL = 620; // world units from the top of a shaft, where it is lost in the dark, to the near edge of its pool
const SHAFT_FOOT = 63; // units from there up to the middle of the pool
const POOL_DEEP = 62; // half the pool from front to back; half its width is half of SHAFT_WIDE
const POOL_ALPHA = 0.11; // of the oval itself, over the light of the shaft
const SHAFT_LIGHT = [120, 205, 200];
const SHAFT_WIDE = 330; // across its pool
const SHAFT_PERIOD = 14; // seconds of its slow sway
const SHAFT_SHEETS = [[1, 0.075, 0], [0.62, 0.085, 0.05], [0.29, 0.1, -0.03]]; // its bands: [share of the width, alpha, how far off the middle]
const LEAN_MOST = 0.32 * SHAFT_TALL; // how far to the right of its pool a top can be

// Specks of dust, like bits of paper that turn over as they fall.
const DUST_COUNT = 22; // in each shaft
const DUST_COLOR = '#b9e4dc';
const DUST_ALPHA = 0.72; // of the brightest: under a crystal's or a shot's, which must stand out
const DUST_SIZE = [4.5, 9]; // units across
const DUST_SINK = [26, 48]; // seconds from the top of the shaft to the floor
const DUST_TONES = 4; // steps of alpha: one fill for each, as a fill for each speck cost 2 ms a frame
const DUST_FAR = 70; // units a speck is carried off at most
const GUST_BAND = 70; // units each side of a ring that its wind reaches

export const step = (a, b, v) => {
  const u = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

// Whether a cell of the world has a shaft, and where its pool lies, always the same: null, or { x, y, lean, turn }.
export function shaftAt(i, j) {
  const r = (k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  if (r(0) > SHAFT_CHANCE) return null;
  return { x: (i + 0.2 + 0.6 * r(1)) * SHAFT_CELL[0], y: (j + 0.2 + 0.6 * r(2)) * SHAFT_CELL[1], lean: 0.16 + 0.12 * r(3), turn: r(4) * 6.28 };
}

const sway = (s, t) => Math.sin((t / SHAFT_PERIOD) * 2 * Math.PI + s.turn);
const leanAt = (s, t) => s.lean + 0.02 * sway(s, t);

const poolX = (s, t) => s.x + SHAFT_FOOT * leanAt(s, t);
const poolY = (s) => s.y - SHAFT_FOOT;

// How brightly shaft s lights a point of the floor, 0..1: only its pool is lit, and softly at the rim.
export function shaftLight(s, x, y, t) {
  const dy = (y - poolY(s)) / POOL_DEEP;
  if (Math.abs(dy) > 1.1) return 0;
  return 1 - step(0.62, 1.08, Math.hypot((x - poolX(s, t)) / (SHAFT_WIDE / 2), dy));
}

const inView = []; // the shafts in view: { s, key, drift: where its specks have been carried, x and y by turns }
let seen = new Map(); // key -> the same, kept while in view
let now = 0;

// Finds the shafts that a part of the world reaches, at time t. A shaft that leaves the view forgets how its dust was stirred.
export function lookForShafts(left, top, right, bottom, t) {
  const [W, H] = SHAFT_CELL;
  const kept = new Map();
  now = t;
  inView.length = 0;
  for (let j = Math.floor(top / H) - 1; j <= (bottom + SHAFT_TALL) / H; j++) {
    for (let i = Math.floor((left - SHAFT_WIDE) / W) - 1; i <= (right + SHAFT_WIDE) / W; i++) {
      const key = `${i},${j}`;
      let one = seen.get(key);
      if (!one) {
        const s = shaftAt(i, j);
        one = { s, i, j, drift: s && new Float32Array(2 * DUST_COUNT) };
      }
      kept.set(key, one);
      const { s } = one;
      if (s && s.y >= top && s.y - SHAFT_TALL <= bottom && s.x + SHAFT_WIDE / 2 + LEAN_MOST >= left && s.x - SHAFT_WIDE / 2 <= right) inView.push(one);
    }
  }
  seen = kept;
}

// No shafts: the atmosphere is off, or he is in a scene.
export function forgetShafts() {
  inView.length = 0;
}

// The light on a point of the floor now, 0..1: for a thing, the point it stands on, or hangs over.
export function lightAt(x, y) {
  let most = 0;
  for (const { s } of inView) most = Math.max(most, shaftLight(s, x, y, now));
  return most;
}

const images = new Map(); // painted on first use and kept: they do not depend on the zoom

export function image(key, w, h, paint) {
  let c = images.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    paint(c.getContext('2d'), w, h);
    images.set(key, c);
  }
  return c;
}

// One band of a shaft: it widens on its way down and ends in a pool on the floor, with cut edges; only the top melts into the dark.
function band(g, w, h, rgb, [wide, alpha, off]) {
  const half = (w / 2) * wide;
  const rim = 17 * (0.6 + 0.4 * wide); // how far the pool bulges toward us
  const foot = h - 18;
  const cx = w / 2 + off * w;
  const grad = g.createLinearGradient(0, 0, 0, foot);
  for (const [at, a] of [[0, 0], [0.35, 0.3], [0.8, 0.8], [1, 1]]) grad.addColorStop(at, `rgba(${rgb.join(', ')}, ${a * alpha})`);
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(cx - half * 0.3, 0);
  g.lineTo(cx + half * 0.34, 0);
  for (let i = 0; i <= 8; i++) { // the near rim of the pool, cut with a few corners
    const a = (i / 8) * Math.PI;
    g.lineTo(cx + Math.cos(a) * half, foot + Math.sin(a) * rim * (i % 2 ? 0.9 : 1));
  }
  g.closePath();
  g.fill();
}

// Three bands, one inside the other. One image, so a shaft is one draw.
const shaftImage = () => image('shaft', 96, 176, (g, w, h) => {
  g.globalCompositeOperation = 'lighter';
  for (const sheet of SHAFT_SHEETS) band(g, w, h, SHAFT_LIGHT, sheet);
  // The pool, whole: its far half shows through the light in front of it, so one sees where the shaft stands.
  g.fillStyle = `rgba(${SHAFT_LIGHT.join(', ')}, ${POOL_ALPHA})`;
  for (const k of [1, 0.68]) {
    g.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 2 * Math.PI;
      const r = k * (i % 2 ? 0.95 : 1);
      g.lineTo(w / 2 + Math.cos(a) * r * (w / 2), h - 18 + Math.sin(a) * r * 17.5);
    }
    g.fill();
  }
});

// The same shape, to cut the light on a big body with.
const beamImage = () => image('beam', 96, 176, (g, w, h) => {
  band(g, w, h, [255, 255, 255], [1, 0.6, 0]);
  band(g, w, h, [255, 255, 255], [0.62, 1, 0.05]);
});

// Puts an image of a shaft in its place. toX, toY: world to canvas px; k: px per world unit.
function placeShaft(g, img, s, toX, toY, k) {
  // The foot stays on its pool and the top leans to the right, so it comes in at a slant.
  const tall = (SHAFT_TALL * k) / img.height;
  g.setTransform((SHAFT_WIDE * k) / img.width, 0, -leanAt(s, now) * tall, tall, toX(s.x), toY(s.y));
  g.drawImage(img, -img.width / 2, -img.height);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

export function drawShafts(g, toX, toY, k) {
  g.globalCompositeOperation = 'lighter';
  for (const { s } of inView) {
    g.globalAlpha = 0.86 + 0.14 * sway(s, now);
    placeShaft(g, shaftImage(), s, toX, toY, k);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

// The shaft that falls best on something wide, that stands from x0 to x1 on the floor at y, and how well, 0..1: or null.
export function shaftNear(x0, x1, y) {
  let best = null;
  for (const { s } of inView) {
    const x = poolX(s, now);
    if (x + SHAFT_WIDE / 2 < x0 || x - SHAFT_WIDE / 2 > x1) continue;
    const light = 1 - step(POOL_DEEP * 0.8, POOL_DEEP * 2.2, Math.abs(y - poolY(s))); // it is deep itself
    if (light > (best?.light ?? 0.04)) best = { s, light };
  }
  return best;
}

// Leaves on canvas g only what that shaft falls on, and returns how well, 0..1.
export function cutToShaft(g, x0, x1, y, toX, toY, k) {
  const near = shaftNear(x0, x1, y);
  if (!near) return 0;
  g.globalCompositeOperation = 'destination-in';
  placeShaft(g, beamImage(), near.s, toX, toY, k);
  g.globalCompositeOperation = 'source-over';
  return near.light;
}

// Speck n of the shaft of cell i, j, t seconds in, written into out: its place in the world, its size, how far it has
// turned over (-1..1, edge-on at 0) and its alpha. It stays inside the light, and is out of sight where it starts over.
export function dustAt(s, i, j, n, t, out = {}) {
  const r = (k) => { const v = Math.sin(i * 53.7 + j * 197.3 + n * 91.9 + k * 37.1) * 24634.6345; return v - Math.floor(v); };
  const at = r(0) + t / (DUST_SINK[0] + (DUST_SINK[1] - DUST_SINK[0]) * r(1));
  const down = at - Math.floor(at); // 0 at the top, 1 on the floor
  const up = (SHAFT_TALL - SHAFT_FOOT) * (1 - down);
  const half = (SHAFT_WIDE / 2) * (0.3 + 0.7 * down); // of the shaft, at this height
  const off = 0.82 * (2 * r(2) - 1) + 0.1 * Math.sin(t * (0.25 + 0.3 * r(3)) + 6.28 * r(4));
  out.x = s.x + (up + SHAFT_FOOT) * leanAt(s, t) + off * half;
  out.y = s.y - SHAFT_FOOT - up;
  out.size = DUST_SIZE[0] + (DUST_SIZE[1] - DUST_SIZE[0]) * r(5) * r(5); // most are small
  out.turn = Math.sin(t * (0.5 + 0.7 * r(6)) + 6.28 * r(7));
  out.tilt = 6.28 * r(8);
  out.alpha = DUST_ALPHA * (0.55 + 0.45 * r(9)) * step(0.12, 0.5, down) * (1 - step(0.9, 1, down)) * (1 - 0.5 * off * off);
  return out;
}

// The wind of this frame: { x, y, r, ring, push, floor }. One with no ring blows away from x, y, out to r, at the height
// it is drawn at; floor: where on the floor its maker stands. A ring blows outward along the floor from a circle of that radius.
const gusts = [];
export function stillAir() {
  gusts.length = 0;
}
export function addGust(x, y, r, push, floor, ring = 0) {
  gusts.push({ x, y, r, ring, push, floor });
}

// The gusts that reach the dust of shaft s: what goes past in front of it or behind it does not.
export function gustsIn(s, list = gusts) {
  const x = s.x;
  const deep = poolY(s);
  return list.filter((w) => {
    if (w.ring) return Math.abs(Math.hypot(x - w.x, deep - w.y) - w.ring) < SHAFT_WIDE / 2 + GUST_BAND;
    return Math.abs(w.floor - deep) < POOL_DEEP + w.r * 0.4 && w.x + w.r > x - SHAFT_WIDE / 2 && w.x - w.r < x + SHAFT_WIDE / 2 + LEAN_MOST;
  });
}

// A gust along a line, for the beams. drop: how far under it the floor is.
export function addGustLine(x1, y1, x2, y2, r, push, drop = 0) {
  const n = Math.min(40, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / r));
  for (let i = 0; i <= n; i++) addGust(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, r, push, y1 + ((y2 - y1) * i) / n + drop);
}

const blown = [0, 0]; // reused
// Where the gusts of list want to carry a speck at x, y that hangs over the floor at `floor`: [dx, dy], DUST_FAR at most.
export function windAt(x, y, floor, list, out = blown) {
  out[0] = 0;
  out[1] = 0;
  for (const w of list) {
    const dx = x - w.x;
    const dy = (w.ring ? floor : y) - w.y;
    const far = Math.hypot(dx, dy);
    let near = w.ring ? 1 - Math.abs(far - w.ring) / GUST_BAND : 1 - far / w.r;
    if (w.ring) near *= 1 - Math.min(1, (floor - y) / 260); // along the floor, it lifts less the higher up
    if (near <= 0) continue;
    const k = (near * w.push) / (far + 1);
    out[0] += dx * k;
    out[1] += (w.ring ? 0 : dy * k * 0.7) - near * w.push * 0.35; // and a little up
  }
  const far = Math.hypot(out[0], out[1]);
  if (far > DUST_FAR) {
    out[0] *= DUST_FAR / far;
    out[1] *= DUST_FAR / far;
  }
  return out;
}

const speck = {}; // reused
const tones = Array.from({ length: DUST_TONES }, () => []); // per tone, the corners of its specks: x, y, x, y...

// The dust of every shaft in view, a small tilted piece of paper each. dt: seconds since the last frame; still: it hangs
// in the air and nothing stirs it.
export function drawDust(ctx, toX, toY, zd, cw, ch, dt, still) {
  for (const list of tones) list.length = 0;
  const out = 1 - Math.exp(-13 * dt); // it is swept off at once
  const back = 1 - Math.exp(-1.5 * dt); // and drifts back
  for (const { s, i, j, drift } of inView) {
    const felt = gustsIn(s);
    const floor = poolY(s);
    for (let n = 0; n < DUST_COUNT; n++) {
      const d = dustAt(s, i, j, n, still ? 0 : now, speck);
      let ox = drift[2 * n];
      let oy = drift[2 * n + 1];
      const to = windAt(d.x + ox * 0.5, d.y + oy * 0.5, floor, felt);
      const k = Math.hypot(to[0], to[1]) > Math.hypot(ox, oy) ? out : back;
      drift[2 * n] = ox += (to[0] - ox) * k;
      drift[2 * n + 1] = oy += (to[1] - oy) * k;
      const tone = Math.round((d.alpha / DUST_ALPHA) * DUST_TONES) - 1;
      const x = toX(d.x + ox);
      const y = toY(d.y + oy);
      if (tone < 0 || x < -9 || x > cw + 9 || y < -9 || y > ch + 9) continue;
      const a = (d.size / 2) * zd;
      const b = a * (0.25 + 0.6 * Math.abs(d.turn));
      const cs = Math.cos(d.tilt + ox * 0.05); // it tumbles as it is blown about
      const sn = Math.sin(d.tilt + ox * 0.05);
      tones[tone].push(x + cs * a, y + sn * a, x - sn * b, y + cs * b, x - cs * a * 0.8, y - sn * a * 0.8, x + sn * b, y - cs * b);
    }
  }
  ctx.fillStyle = DUST_COLOR;
  tones.forEach((list, k) => {
    if (list.length === 0) return;
    ctx.globalAlpha = (DUST_ALPHA * (k + 1)) / DUST_TONES;
    ctx.beginPath();
    for (let i = 0; i < list.length; i += 8) {
      ctx.moveTo(list[i], list[i + 1]);
      for (let c = 2; c < 8; c += 2) ctx.lineTo(list[i + c], list[i + c + 1]);
      ctx.closePath();
    }
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}
