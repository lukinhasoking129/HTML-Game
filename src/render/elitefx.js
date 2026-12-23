// What makes an elite stand out, in the cut-paper style: stronger colours, a crown of bone thorns on the back and an ink
// flame that licks the silhouette. Places are in the viewBox units of each foe's drawing, so they follow its pieces.
import { ELITE } from '../data/enemies.js';
import { WORLD_SCALE } from './sprites.js';
import { addRibbon as ribbon, hash, thorn } from './weaponfx.js';
import { addImages, drawCell } from './deathfx.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b';
const DEG = Math.PI / 180;

// swap: the foe's own colours to the elite's (light, base, shade). flame: [edge, heart]. ink: its outline, in units.
// crown: thorns [x, y, degrees, length, width, hook]. fire: tongues [x, y, degrees, length, width], rooted under the body.
export const ELITES = {
  crawler: {
    viewBox: [-1.03, -8.23, 66.94, 55],
    swap: { '#b0213a': '#ea2f3f', '#85132a': '#b80f2c', '#5c1036': '#6b0830' },
    flame: ['#d81e4a', '#ff8a6a'],
    ink: 1.7,
    without: ['spikes'], // the crown takes the place of its own spikes
    crown: [[19, 18, -150, 21, 9, 0.3], [25, 15, -121, 28, 10, 0.2], [32, 13, -95, 41, 12, 0.12], [39, 14, -66, 31, 10.5, -0.2], [45, 18, -36, 20, 9, -0.3]],
    fire: [[9, 27, -140, 26, 13], [12, 14, -122, 36, 14], [24, 11, -103, 33, 14], [40, 11, -80, 36, 14], [51, 13, -62, 38, 14], [57, 27, -42, 26, 13]],
  },
  flyer: {
    viewBox: [-2.67, -7.84, 71.54, 60],
    swap: { '#9c6c10': '#e8a317', '#704a0b': '#b06a0c', '#4e260a': '#6b2f08' },
    flame: ['#d97a10', '#ffd66a'],
    ink: 1.7,
    crown: [[29, 7, -122, 17, 8, -0.3], [33, 5, -96, 27, 9.5, -0.15], [38, 7, -66, 20, 8.5, 0.3]],
    fire: [[8, 19, -138, 25, 13], [13, 12, -112, 34, 14], [24, 15, -100, 28, 13], [44, 14, -80, 30, 13], [55, 13, -68, 35, 14], [62, 22, -44, 25, 13]],
  },
  spitter: {
    viewBox: [-0.22, -13.78, 55.02, 70],
    swap: { '#537814': '#7fb80f', '#3a5410': '#4f8a10', '#263212': '#2c4a0c' },
    flame: ['#4f9a14', '#c9ee5a'],
    ink: 1.9,
    crown: [[12, 20, -172, 13, 7, 0.4], [13, 14, -146, 20, 8.5, 0.3], [18, 9, -120, 28, 10, 0.2], [25, 7, -98, 23, 9, 0.2]],
    fire: [[10, 29, -150, 26, 13], [14, 18, -128, 35, 14], [22, 11, -104, 32, 13], [33, 11, -84, 33, 13], [37, 19, -58, 32, 13], [39, 29, -36, 24, 12]],
  },
  brute: {
    viewBox: [-11.55, -21.53, 168.14, 180],
    swap: { '#7b2fb0': '#a944f0', '#561a86': '#7a20c0', '#3f1456': '#4c1272' },
    flame: ['#8a2be0', '#dba6ff'],
    ink: 4.9,
    crown: [[44, 40, -124, 46, 19, -0.3], [56, 36, -104, 64, 23, -0.2], [72, 34, -84, 76, 25, 0.2], [88, 36, -62, 58, 21, 0.3]],
    fire: [[8, 84, -142, 62, 34], [18, 48, -122, 84, 37], [46, 40, -102, 70, 35], [92, 36, -80, 74, 35], [122, 44, -62, 86, 38], [136, 78, -40, 64, 34]],
  },
};

// The crown, behind the body: wide-based thorns of uneven size, the tallest off the middle.
export function paintCrown(g, type) {
  const E = ELITES[type];
  for (const [x, y, a, len, w, hook] of E.crown) thorn(g, x, y, a * DEG, len, w, E.ink, hook, BONE, BONE_SHADE);
}

// The flame is a loop of FRAMES drawings, each painted once per zoom and kept as two images (see drawCell in deathfx.js):
// drawing its curves live costs almost 1 ms per elite.
const FRAMES = 16;
const FPS = 12;
const TAU = Math.PI * 2;
const UNIT = WORLD_SCALE * ELITE.scale; // world units per unit of a foe's drawing, at an elite's size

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
