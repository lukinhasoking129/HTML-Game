// What makes an elite stand out beside its own body (elite_parts in tools/generate_art.py), in the cut-paper style: an ink
// flame that licks the silhouette. Places are in the viewBox units of each foe's drawing, so they follow its pieces.
import { ELITE } from '../data/enemies.js';
import { WORLD_SCALE } from './sprites.js';
import { addRibbon as ribbon, hash } from './weaponfx.js';
import { addImages, drawCell } from './deathfx.js';

const INK = '#010101';
const DEG = Math.PI / 180;

// viewBox: the plain foe's, which these places are in. flame: [edge, heart]. ink: its outline, in units.
// fire: tongues [x, y, degrees, length, width], rooted under the body.
export const ELITES = {
  crawler: {
    viewBox: [-1.03, -8.23, 66.94, 55],
    flame: ['#d81e4a', '#ff8a6a'],
    ink: 1.7,
    fire: [[9, 27, -140, 26, 13], [12, 14, -122, 36, 14], [24, 11, -103, 33, 14], [40, 11, -80, 36, 14], [51, 13, -62, 38, 14], [57, 27, -42, 26, 13]],
  },
  flyer: {
    viewBox: [-2.67, -7.84, 71.54, 60],
    flame: ['#d97a10', '#ffd66a'],
    ink: 1.7,
    fire: [[8, 19, -138, 25, 13], [13, 12, -112, 34, 14], [24, 15, -100, 28, 13], [44, 14, -80, 30, 13], [55, 13, -68, 35, 14], [62, 22, -44, 25, 13]],
  },
  spitter: {
    viewBox: [-0.22, -13.78, 55.02, 70],
    flame: ['#4f9a14', '#c9ee5a'],
    ink: 1.9,
    fire: [[10, 29, -150, 26, 13], [14, 18, -128, 35, 14], [22, 11, -104, 32, 13], [33, 11, -84, 33, 13], [37, 19, -58, 32, 13], [39, 29, -36, 24, 12]],
  },
  brute: {
    viewBox: [-11.55, -21.53, 168.14, 180],
    flame: ['#8a2be0', '#dba6ff'],
    ink: 4.9,
    fire: [[8, 84, -142, 62, 34], [18, 48, -122, 84, 37], [46, 40, -102, 70, 35], [92, 36, -80, 74, 35], [122, 44, -62, 86, 38], [136, 78, -40, 64, 34]],
  },
};

// The flame is a loop of FRAMES drawings, each painted once per zoom and kept as two images (see drawCell in deathfx.js):
// drawing its curves live costs almost 1 ms per elite.
const FRAMES = 16;
const FPS = 12;
const TAU = Math.PI * 2;
const unitOf = (type) => WORLD_SCALE * ELITE.scale[type]; // world units per unit of a foe's drawing, at an elite's size

// The tongues at f, 0..1 of the loop: [points, half width] in the foe's units. They lean back and up, stretch and shrink
// out of step. f null: reduced motion, one still drawing.
function tongues(type, f) {
  return ELITES[type].fire.map(([x, y, a, len, w], i) => {
    const beat = f === null ? 0.9 : 0.78 + 0.3 * Math.sin(f * TAU + i * 2.3);
    const L = len * beat;
    const pts = [[x, y]];
    let [px, py] = [x, y];
    for (let j = 1; j <= 7; j++) {
      const u = j / 7;
      const ang = a * DEG + (-Math.PI / 2 - a * DEG) * u * 0.8 + 0.75 * u * Math.sin((f ?? 0) * TAU - u * 3.4 + i * 1.9);
      px += (Math.cos(ang) * L) / 7;
      py += (Math.sin(ang) * L) / 7;
      pts.push([px, py]);
    }
    return [pts, (u) => (w / 2) * (1 - u) ** 0.72 * (1 + 0.18 * Math.sin(u * 7 + i))];
  });
}
// Bits that tear off the tips and rise. None with reduced motion.
function sparks(type, f, list) {
  const E = ELITES[type];
  const res = [];
  for (let i = 0; i < E.fire.length; i += 2) {
    const u = (f * 2 + hash(i, 3)) % 1;
    const [x, y] = list[i][0][7];
    const w = E.fire[i][4];
    const rise = w * 1.5 * u;
    const sway = w * 0.3 * Math.sin(u * 5 + i);
    const s = w * 0.36 * (1 - u);
    const lens = [0, 1, 2, 3, 4].map((j) => [x + sway + s * 0.25 * Math.sin(j * 0.9 + i), y - rise - s * 0.6 * j]);
    if (s > w * 0.08) res.push([lens, (q) => (s / 2) * Math.sin(Math.PI * q) ** 0.8]);
  }
  return res;
}
// One layer of one drawing, in world units from the 0, 0 of the foe's drawing: the black edge, or the two tones over it.
function paintFlame(g, type, f, edge) {
  const E = ELITES[type];
  const list = tongues(type, f);
  const UNIT = unitOf(type);
  const all = f === null ? list : list.concat(sparks(type, f, list));
  const paint = (color, half, use) => {
    g.beginPath();
    for (const [pts, h] of use) ribbon(g, pts.map(([x, y]) => [x * UNIT, y * UNIT]), (u) => half(h(u), u) * UNIT);
    g.fillStyle = color;
    g.fill();
  };
  if (edge) {
    paint(INK, (h, u) => h + E.ink * 0.7 * (1 - 0.5 * u), all);
    return;
  }
  paint(E.flame[0], (h) => h, all);
  paint(E.flame[1], (h, u) => h * 0.42 * (1 - u), list);
}
const layer = (type, frame, edge) => [`flame:${type}:${frame}:${edge}`, (g) => paintFlame(g, type, frame === null ? null : frame / FRAMES, edge)];
const IMAGES = [];
for (const type of Object.keys(ELITES)) for (let f = 0; f < FRAMES; f++) for (const edge of [true, false]) IMAGES.push(layer(type, f, edge));
addImages(IMAGES);

// The flame behind the foe. place() moves ctx to the 0, 0 of the foe's drawing, in px; rim() draws the baked rim of its
// silhouette, which goes over the black edge and under the colour. zd: px per world unit.
export function drawFlame(ctx, type, t, still, zd, place, rim) {
  const frame = still ? null : Math.floor(t * FPS) % FRAMES;
  place();
  const [edgeKey, edge] = layer(type, frame, true);
  drawCell(ctx, edgeKey, zd, 1, edge);
  rim?.();
  place();
  const [key, colour] = layer(type, frame, false);
  drawCell(ctx, key, zd, 1, colour);
}
