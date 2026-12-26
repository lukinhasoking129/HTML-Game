// The arena's air: stains on the floor, low mist, darkness away from the hero, shadows under the feet and the light that
// eyes, shots and blows throw on the floor. All of it lies under the actors: a cut-out figure never glows itself, so it
// keeps its flat colours and its black outline. It is all painted on one small canvas, a quarter of the screen's size, which
// then goes over the floor in a single draw: on a weak graphics chip each full-screen layer costs, and so does each image.
// The shafts of light and their dust are in render/lightshaft.js; the dust alone is drawn at full size, as its specks are
// smaller than the pixels of that canvas. Everything on the floor stirs the mist and the dust.
// Browser only.
import { ENEMIES } from '../data/enemies.js';
import { HERO } from '../data/balance.js';
import { noiseTile } from '../core/noise.js';
import { ELITES } from './elitefx.js';
import { addGust, addGustLine, drawDust, drawShafts, forgetShafts, image, lightAt, lookForShafts, step, stillAir } from './lightshaft.js';

const SMALL = 4; // the small canvas has one pixel for this many of the screen's, along each side
const TILE = 256; // px of the stain and mist images
const STAIN_WORLD = 1500; // world units one stain image covers: much more than a floor tile, so the floor stops repeating
const MIST_WORLD = 1000;
const MIST_STRETCH = 2.3; // it lies in long flat wisps, not in round clouds
const MIST_WARP = 0.16; // how far another noise drags it about, as a share of the tile
const MIST_DRIFT = [13, 5]; // units per second
const STAINS = [ // [colour, seed, where a stain starts, alpha]: hard edges, like pieces of darker paper
  [[9, 10, 14], 11, 0.52, 0.34],
  [[62, 16, 34], 29, 0.6, 0.2],
  [[24, 58, 60], 47, 0.62, 0.16],
];
const MIST = [150, 176, 168];
const MIST_ALPHA = 0.13;
const DARK = '4, 5, 9'; // the colour of the dark away from the hero
const SHADOW_ALPHA = 0.27; // of each of the two boxes a shadow is made of

const MIST_HOLE = 190; // units across the clearing the hero opens in the mist, half of it

const HERO_LIGHT = '#3fc4c0';
const SHOT_LIGHT = '#9cc22a';
const BLOOD_LIGHT = '#d8283f';
const BOSS_LIGHT = '#e070c0';
const BONE_LIGHT = '#f1ffd4';

// Fills an image from color(i) -> [r, g, b, alpha 0..1], i counting the pixels.
function paintPixels(g, w, h, color) {
  const data = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const [r, gr, b, a] = color(i);
    data.data.set([r, gr, b, a * 255], i * 4);
  }
  // The pixels go through a second canvas: one that was written pixel by pixel stays in slow memory, and drawing from it
  // cost over 100 ms.
  const raw = document.createElement('canvas');
  raw.width = w;
  raw.height = h;
  raw.getContext('2d').putImageData(data, 0, 0);
  g.drawImage(raw, 0, 0);
}

const stainImage = () => image('stain', TILE, TILE, (g, w, h) => {
  const maps = STAINS.map(([, seed]) => noiseTile(TILE, 5, 4, seed));
  paintPixels(g, w, h, (i) => {
    let out = [0, 0, 0, 0];
    STAINS.forEach(([rgb, , from, alpha], n) => {
      const a = step(from, from + 0.035, maps[n][i]) * alpha;
      if (a > out[3]) out = [...rgb, a];
    });
    return out;
  });
});

const mistImage = () => image('mist', TILE, TILE, (g, w, h) => {
  const map = noiseTile(TILE, 4, 4, 83);
  const dragX = noiseTile(TILE, 3, 2, 131);
  const dragY = noiseTile(TILE, 3, 2, 157);
  const wrap = (v) => ((Math.round(v) % TILE) + TILE) % TILE;
  paintPixels(g, w, h, (i) => {
    const x = wrap((i % TILE) + (dragX[i] - 0.5) * 2 * MIST_WARP * TILE);
    const y = wrap(Math.floor(i / TILE) + (dragY[i] - 0.5) * 2 * MIST_WARP * TILE);
    const ridge = 1 - Math.abs(map[y * TILE + x] - 0.5) * 2; // the middle of the noise makes veins of mist instead of lumps
    return [...MIST, step(0.8, 1, ridge) * MIST_ALPHA];
  });
});

const darkImage = () => image('dark', TILE, TILE, (g, w, h) => {
  const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (const [at, a] of [[0, 0], [0.16, 0], [0.34, 0.17], [0.52, 0.36], [0.72, 0.55], [1, 0.66]]) grad.addColorStop(at, `rgba(${DARK}, ${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
});

const shadowImage = () => image('shadow', 96, 48, (g) => {
  g.scale(1, 0.5);
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [at, a] of [[0, 0.5], [0.6, 0.46], [0.82, 0.24], [1, 0]]) grad.addColorStop(at, `rgba(0, 0, 0, ${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
});

const glowImage = (color) => image('glow' + color, 64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)).join(', ');
  for (const [at, a] of [[0, 1], [0.25, 0.62], [0.5, 0.26], [0.75, 0.07], [1, 0]]) grad.addColorStop(at, `rgba(${rgb}, ${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
});

// The hero's wake and the light on him, brought to time t: { world, t, dt, x, y, power 0..1, light 0..1 }. It trails a little behind him.
export function trackWake(w, world, t, light) {
  const p = world.player;
  if (w.world !== world) return Object.assign(w, { world, t, dt: 0, x: p.x, y: p.y, power: 0, light });
  const dt = Math.max(0, Math.min(0.1, t - w.t));
  const near = (rate) => 1 - Math.exp(-rate * dt);
  w.t = t;
  w.dt = dt;
  w.x += (p.x - w.x) * near(6);
  w.y += (p.y - w.y) * near(6);
  w.power += ((p.moving ? 1 : 0) - w.power) * near(p.moving ? 6 : 1.8); // it rises at once and settles slowly
  w.light += (light - w.light) * near(9);
  return w;
}

const wake = { world: null, t: 0, dt: 0, x: 0, y: 0, power: 0, light: 0 };

// The wind that all that moves makes in the dust this frame. blasts: the bombs' waves (fx.blasts).
function stir(world, blasts) {
  const p = world.player;
  stillAir();
  addGust(wake.x, wake.y, 120, 62 * wake.power, wake.y + FEET);
  for (const e of world.enemies.items) {
    if (e.buried) continue;
    if (e.boss) addGust(e.x, e.y, 270, 60, e.y + BOSS_GROUND);
    else addGust(e.x, e.y, e.radius * 2 + 18, (8 + e.radius) * Math.min(1, Math.hypot(e.vx, e.vy) / 60), floorOf(e));
  }
  for (const s of world.shots.items) addGust(s.x, s.y, 52, 34, s.y + SHOT_LIFT);
  for (const s of world.orbit.shards) addGust(s.x, s.y, 46, 26, s.y + FEET);
  const ring = (x, y, r, push) => addGust(x, y, 0, push, y, Math.max(1, r));
  for (const n of world.novas) if (n.t >= 0) ring(n.x, n.y + FEET, n.radius * Math.min(1, n.t / n.grow), 60);
  for (const b of blasts) if (!b.still) ring(b.x, b.y, 1400 * (1 - (1 - b.t / b.life) ** 1.7), 70);
  for (const fx of world.effects) {
    if (fx.kind === 'claw') addGust(p.x + Math.cos(fx.angle) * fx.range * 0.6, p.y + Math.sin(fx.angle) * fx.range * 0.6, fx.range * 0.9, 50, p.y + FEET + Math.sin(fx.angle) * fx.range * 0.6);
    else if (fx.kind === 'lash') addGust(p.x, p.y, fx.length, 50, p.y + FEET);
    else if (fx.kind === 'beam') addGustLine(p.x, p.y, fx.x2, fx.y2, 55, 40, FEET);
    else if (fx.type === 'sweep') addGustLine(fx.x, fx.y, fx.x + Math.cos(fx.angle) * fx.len, fx.y + Math.sin(fx.angle) * fx.len, 80, 60, FEET);
    else if (fx.type === 'slamRing') ring(fx.x, fx.y, (fx.rMax * fx.t) / fx.life, 70);
  }
}

// Opens the mist over whatever moves in it: g has only the mist on it so far. sx, sy: world to its px; k: px per world unit.
function openMist(g, world, sx, sy, k, w, h) {
  const hole = (x, y, r, a) => light(g, HERO_LIGHT, sx(x), sy(y), r * k, r * 0.7 * k, a);
  g.globalCompositeOperation = 'destination-out';
  hole(wake.x, wake.y + FEET, MIST_HOLE, 0.35 + 0.65 * wake.power);
  for (const e of world.enemies.items) {
    if (e.buried) continue;
    if (e.boss) hole(e.x, e.y + BOSS_GROUND * 0.6, 420, 0.9);
    else if (e.radius >= 25) hole(e.x, e.y + e.radius, e.radius * 4.5, 0.75);
    else { // a box each, as with their shadows: they are many
      const x = sx(e.x);
      const y = sy(e.y + e.radius);
      const r = e.radius * 1.9 * k;
      if (x + r < 0 || x - r > w || y + r < 0 || y - r > h) continue;
      g.globalAlpha = 0.4;
      g.fillRect(x - r, y - r * 0.6, 2 * r, 1.2 * r);
    }
  }
  for (const s of world.shots.items) hole(s.x, s.y + 10, 60, 0.6);
  for (const ring of world.novas) if (ring.t >= 0) hole(ring.x, ring.y, ring.radius * (0.3 + 1.1 * Math.min(1, ring.t / ring.grow)), 0.8);
  for (const fx of world.effects) if (fx.type === 'slamRing') hole(fx.x, fx.y, 100 + (fx.rMax * 1.2 * fx.t) / fx.life, 0.9);
  g.globalAlpha = 1;
}

const patterns = new Map(); // image -> its pattern, kept: a new one per frame costs

// Paints one image over the whole canvas as a repeating pattern pinned to the world. size: world units it covers; stretch: how much wider.
function cover(ctx, c, size, x, y, zd, cw, ch, stretch = 1) {
  const k = (size * zd) / c.width;
  let pattern = patterns.get(c);
  if (!pattern) patterns.set(c, pattern = ctx.createPattern(c, 'repeat'));
  pattern.setTransform(new DOMMatrix([k * stretch, 0, 0, k, x, y]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, cw, ch);
}

// One light on the floor. rx, ry: its reach in px; angle: which way rx points.
function light(ctx, color, x, y, rx, ry, alpha, angle = 0) {
  ctx.globalAlpha = alpha;
  if (angle === 0) {
    ctx.drawImage(glowImage(color), x - rx, y - ry, 2 * rx, 2 * ry);
    return;
  }
  const cs = Math.cos(angle);
  const sn = Math.sin(angle);
  ctx.setTransform(cs, sn, -sn, cs, x, y);
  ctx.drawImage(glowImage(color), -rx, -ry, 2 * rx, 2 * ry);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const FEET = HERO.height / 2;
const fade = (fx) => Math.max(0, 1 - fx.t / fx.life);

// The light the hero, his blows, the shots, the elites, the bigger crystals and the Matriarch throw on the floor.
function floorLight(ctx, world, toX, toY, zd, cw, ch, scene) {
  const p = world.player;
  const off = (x, y, r) => x + r < 0 || x - r > cw || y + r < 0 || y - r > ch;
  ctx.globalCompositeOperation = 'lighter';
  if (!scene) light(ctx, HERO_LIGHT, toX(p.x), toY(p.y + FEET), 190 * zd, 130 * zd, 0.2);
  for (const pool of world.pools.items) {
    const x = toX(pool.x);
    const y = toY(pool.y);
    const r = pool.radius * 1.9 * zd;
    if (!off(x, y, r)) light(ctx, BLOOD_LIGHT, x, y, r, r * 0.85, 0.3);
  }
  for (const g of world.gems.items) {
    if (g.value < 5) continue; // the small ones are many, and shine enough on the dark floor
    const x = toX(g.x);
    const y = toY(g.y);
    const large = g.value >= 20;
    const r = (large ? 40 : 26) * zd;
    if (!off(x, y, r)) light(ctx, large ? HERO_LIGHT : BONE_LIGHT, x, y + 4 * zd, r, r * 0.8, 0.34);
  }
  for (const e of world.enemies.items) {
    if (e.buried || !(e.elite || e.boss)) continue;
    const x = toX(e.x);
    const y = toY(e.y + (ENEMIES[e.type].height * e.scale) / 2);
    const r = (e.boss ? 330 : e.radius * 3 + 50) * zd;
    if (!off(x, y, r)) light(ctx, e.boss ? BOSS_LIGHT : ELITES[e.type]?.flame[0] ?? BLOOD_LIGHT, x, y, r, r * 0.6, e.boss ? 0.3 : 0.42);
  }
  for (const s of world.shots.items) {
    const x = toX(s.x);
    const y = toY(s.y);
    if (!off(x, y, 46 * zd)) light(ctx, SHOT_LIGHT, x, y + 10 * zd, 46 * zd, 34 * zd, 0.4);
  }
  for (const fx of world.effects) {
    if (fx.kind === 'beam') {
      const x1 = p.x + HERO.eyeOffsetX * p.facing;
      const y1 = p.y + HERO.eyeOffsetY;
      const len = Math.hypot(fx.x2 - x1, fx.y2 - y1);
      light(ctx, BONE_LIGHT, toX((x1 + fx.x2) / 2), toY((y1 + fx.y2) / 2), len * 0.62 * zd, 60 * zd, 0.3 * fade(fx), Math.atan2(fx.y2 - y1, fx.x2 - x1));
    } else if (fx.type === 'sweep') {
      const reach = Math.min(fx.len, 1600) / 2;
      light(ctx, BOSS_LIGHT, toX(fx.x + Math.cos(fx.angle) * reach), toY(fx.y + Math.sin(fx.angle) * reach), reach * 1.25 * zd, 130 * zd, 0.5, fx.angle);
    }
  }
  for (const b of world.brood) {
    const x = toX(b.x);
    const y = toY(b.y);
    if (!off(x, y, 40 * zd)) light(ctx, BONE_LIGHT, x, y + 8 * zd, 40 * zd, 28 * zd, 0.3);
  }
  for (const ring of world.novas) {
    if (ring.t < 0) continue;
    const u = Math.min(1, ring.t / ring.grow);
    const r = ring.radius * (0.4 + 0.9 * u) * zd;
    light(ctx, BLOOD_LIGHT, toX(ring.x), toY(ring.y), r, r, 0.4 * (1 - 0.7 * u));
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

export const SHOT_LIFT = 14; // units between a shot and the floor under it
// Where on the floor a foe stands, or flies over.
export const floorOf = (e) => e.y + ((ENEMIES[e.type].height ?? 40) * e.scale) / 2 + (e.type === 'flyer' ? FLYER_LIFT : -3);

const BIG_SHADOW = 70; // units across
const FLYER_LIFT = 15; // units between a flyer and its shadow: it is in the air
export const BOSS_GROUND = 128; // units from the Matriarch's centre down to where her tentacles touch the floor

// A dark patch under each foe out of the light, so it stands on the floor instead of floating over it. A small one is two
// plain boxes, a long flat one and a short tall one: enlarging the small canvas rounds them into a soft oval. An oval or an
// image for each of a crowd of 300 looked the same and cost over 3 ms. Only the big ones, which are few, are a real oval:
// there the corners of the boxes would show.
function shadows(ctx, world, toX, toY, zd, cw, ch) {
  ctx.fillStyle = `rgba(0, 0, 0, ${SHADOW_ALPHA})`;
  const put = (x, y, w) => {
    const px = toX(x);
    const py = toY(y);
    const half = (w / 2) * zd;
    if (px + half < 0 || px - half > cw || py + half < 0 || py - half > ch) return;
    if (w > BIG_SHADOW) {
      ctx.drawImage(shadowImage(), px - half * 1.15, py - half * 0.46, 2.3 * half, half * 0.92);
      return;
    }
    ctx.fillRect(px - half, py - half * 0.2, 2 * half, half * 0.4);
    ctx.fillRect(px - half * 0.68, py - half * 0.4, 1.36 * half, half * 0.8);
  };
  for (const e of world.enemies.items) {
    if (e.buried) continue;
    const y = shadowY(e);
    if (e.boss || lightAt(e.x, y) < IN_LIGHT) put(e.x, y, shadowWidth(e));
  }
}

const shadowY = (e) => (e.boss ? e.y + BOSS_GROUND : floorOf(e));
const shadowWidth = (e) => (e.boss ? 330 : e.radius * (e.type === 'flyer' ? 1.8 : 2.6));

// On the bright floor of a shaft a shadow is easy to see, so there it is drawn sharp, on the canvas itself and on every
// frame: with the rest, painted every other frame, it trembled behind the one who walks. It stays under his feet, and the
// more light he is in, the longer it reaches to the side away from the shaft. The hero's is always one of these.
const IN_LIGHT = 0.03;
function litShadows(ctx, world, toX, toY, zd, cw, ch, scene) {
  const put = (x, y, w, light) => {
    const long = (w / 2) * (1 + 0.45 * light) * zd;
    const px = toX(x - w * 0.24 * light);
    const py = toY(y - w * 0.05 * (1 - light * 0.4));
    if (px + long < 0 || px - long > cw || py + long < 0 || py - long > ch) return;
    ctx.fillStyle = `rgba(4, 14, 16, ${(0.36 + 0.16 * light).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(px, py, long, w * 0.17 * (1 + 0.15 * light) * zd, -0.06 * light, 0, 2 * Math.PI);
    ctx.fill();
  };
  for (const e of world.enemies.items) {
    if (e.buried || e.boss) continue;
    const y = shadowY(e);
    const light = lightAt(e.x, y);
    if (light >= IN_LIGHT) put(e.x, y, shadowWidth(e), light);
  }
  if (!scene) put(world.player.x - 5 * world.player.facing, world.player.y + FEET - 3, 52, wake.light);
}

const EDGE = 32; // px of the screen it covers past each side, so it can slide with the camera until it is painted again
const air = { canvas: null, world: null, x: 0, y: 0, zd: 0, scene: false, fresh: false }; // x, y: where the world's origin was on the screen

function paint(world, toX, toY, zd, cw, ch, t, still, scene) {
  const w = Math.ceil((cw + 2 * EDGE) / SMALL);
  const h = Math.ceil((ch + 2 * EDGE) / SMALL);
  if (!air.canvas || air.canvas.width !== w || air.canvas.height !== h) {
    air.canvas = document.createElement('canvas');
    air.canvas.width = w;
    air.canvas.height = h;
    patterns.clear();
  }
  const g = air.canvas.getContext('2d');
  const sx = (x) => (toX(x) + EDGE) / SMALL;
  const sy = (y) => (toY(y) + EDGE) / SMALL;
  const k = zd / SMALL;
  const go = still ? 0 : t;
  g.clearRect(0, 0, w, h);
  cover(g, mistImage(), MIST_WORLD, sx(MIST_DRIFT[0] * go), sy(MIST_DRIFT[1] * go), k, w, h, MIST_STRETCH);
  if (!scene) {
    openMist(g, world, sx, sy, k, w, h);
    g.globalCompositeOperation = 'destination-over'; // so the stains go in now, under it
  }
  cover(g, stainImage(), STAIN_WORLD, sx(0), sy(0), k, w, h);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(darkImage(), sx(world.player.x) - w, sy(world.player.y) - h, 2 * w, 2 * h);
  drawShafts(g, sx, sy, k);
  floorLight(g, world, sx, sy, k, w, h, scene);
  shadows(g, world, sx, sy, k, w, h);
  Object.assign(air, { world, x: toX(0), y: toY(0), zd, scene, fresh: true });
}

// Puts it all over the floor and the blood, under everything that matters in the fight. toX, toY: world to canvas px;
// t: seconds, for the drift of the mist (none with still); scene: he is not on the floor (he dies, or comes into the run).
// blasts: the bombs' waves. Returns the light a shaft throws on him, 0..1; lightAt gives it for anything else until the next frame.
// It is painted every other frame, and slides with the camera on the one between: in the dark, a shadow two units late is not seen (litShadows has the rest).
export function drawAtmosphere(ctx, world, toX, toY, zd, cw, ch, t, { still = false, scene = false, blasts = [] } = {}) {
  const pad = EDGE / zd;
  lookForShafts(-toX(0) / zd - pad, -toY(0) / zd - pad, (cw - toX(0)) / zd + pad, (ch - toY(0)) / zd + pad, still ? 0 : t);
  trackWake(wake, world, t, lightAt(world.player.x, world.player.y + FEET));
  if (still) wake.power = 0;
  if (scene) wake.light = 0;
  if (still || scene) stillAir();
  else stir(world, blasts);
  let dx = toX(0) - air.x;
  let dy = toY(0) - air.y;
  const usable = air.fresh && air.world === world && air.zd === zd && air.scene === scene && Math.abs(dx) < EDGE && Math.abs(dy) < EDGE
    && air.canvas.width === Math.ceil((cw + 2 * EDGE) / SMALL) && air.canvas.height === Math.ceil((ch + 2 * EDGE) / SMALL);
  if (usable) air.fresh = false;
  else {
    paint(world, toX, toY, zd, cw, ch, t, still, scene);
    dx = 0;
    dy = 0;
  }
  ctx.drawImage(air.canvas, dx - EDGE, dy - EDGE, air.canvas.width * SMALL, air.canvas.height * SMALL);
  litShadows(ctx, world, toX, toY, zd, cw, ch, scene);
  drawDust(ctx, toX, toY, zd, cw, ch, wake.dt, still);
  return wake.light;
}

// The atmosphere is off: nothing is lit. Returns the light on the hero, as drawAtmosphere does.
export function noAtmosphere() {
  forgetShafts();
  return 0;
}

// How much of a foe drawn in front of the hero is let through, 1 (solid) to 0.42: a Brute that covers him turns into tracing paper.
export function coverAlpha(e, p) {
  const h = (ENEMIES[e.type].height ?? 0) * e.scale;
  if (e.boss || h < 80) return 1; // the small ones cannot hide him
  const dx = Math.abs(e.x - p.x) / (h * 0.5);
  const dy = Math.abs(e.y - p.y) / (h * 0.62);
  return 1 - 0.58 * (1 - step(0.7, 1.05, Math.max(dx, dy)));
}
