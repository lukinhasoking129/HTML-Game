// Paper-puppet rendering of an enemy. The pieces listed in assets/parts/<name>.json are drawn with the poses from
// puppetpose.js. Each walk frame and each wind-up frame is baked once per size, on canvas, and then drawn like a sprite.
import { puppetPose, PUPPET_PERIOD } from './puppetpose.js';
import { loadImage } from './sprites.js';
import { ELITES, paintCrown } from './elitefx.js';

export const FRAMES = 10; // frames in one walk cycle; each one is baked once
export const WINDUP_FRAMES = 4; // frames of a shot's wind-up, from calm (0) to full (1); each one is baked once
const FRAME_SIDE = 0.15; // extra frame width on each side, as a fraction of the sprite width
const FRAME_TOP = 0.1; // extra frame height on top, as a fraction of the sprite height
const FRAME_BOTTOM = 0.1; // extra frame height below, for tails and blades that swing under the feet
const CROWN_SIDE = 0.3; // the same three for an elite, whose crown and rim reach further out
const CROWN_TOP = 0.6;
const CROWN_BOTTOM = 0.16;

const frac = (x) => x - Math.floor(x);

// Which walk frame (0..n-1) to draw at time t, for an enemy with offset phase (radians). Repeats every period.
// The small epsilon keeps frame i exactly at t = i / n × period, where the bake puts it.
export function frameIndex(t, phase, period, n) {
  const u = frac((t + (phase / (2 * Math.PI)) * period) / period);
  return Math.floor(u * n + 1e-6) % n;
}

export const WINDUP_FLASH = 0.4; // share of a wind-up that the foe is white

// Whether a foe is white at progress p of its wind-up: one flash as it starts, and then the swelling tells the rest.
// Once a shot, never a flicker: over three flashes a second can harm a photosensitive player.
export const windupWhite = (p) => p < WINDUP_FLASH;

// How far a shot's wind-up has got, 0..1: the wind-up is the last `windup` seconds before the shot (shotT runs to `every`).
export function windupProgress(shotT, every, windup) {
  return Math.min(1, Math.max(0, (shotT - (every - windup)) / windup));
}

// Loads a rig: the piece list and the piece images. The enemy type comes from the name (enemy-crawler -> crawler).
// info.root names the piece the body turns around; it is not always the first piece without a parent (legs have none).
// swap (optional) recolours every piece, the blink, the passives and the accessories the same way (see loadImage in sprites.js).
export async function loadRig(name, swap = null) {
  const base = 'assets/parts/';
  const res = await fetch(base + name + '.json');
  if (!res.ok) throw new Error('Could not load ' + base + name + '.json');
  const info = await res.json();
  const load = (list) => Promise.all(list.map(async (p) => ({ ...p, img: await loadImage(base + p.file, swap) })));
  const parts = await load(info.parts);
  const byId = Object.fromEntries(parts.map((p) => [p.id, p]));
  if (!byId[info.root]) throw new Error('No root piece ' + info.root + ' in ' + name);
  const rig = {
    name,
    type: name.replace(/^enemy-/, ''),
    viewBox: info.viewBox,
    ground: info.ground, // the Matriarch only: the line her sunk body is cut at
    parts,
    byId,
    root: byId[info.root],
  };
  if (info.blink) { // the closed-eye head (the hero only): drawn in place of the head while it blinks
    rig.blink = await loadImage(base + info.blink, swap);
  }
  if (info.passives) { // the hero's passive pieces: each set is drawn only while its passive is owned (activePassives)
    rig.passives = await load(info.passives);
  }
  if (info.accessories) { // the hero's accessories: drawn only while equipped (see draw.js heroExtras)
    rig.accessories = await load(info.accessories);
  }
  return rig;
}

// The elite look of the foes: the same pieces in stronger colours, with a crown and the colour of the rim round them.
export async function loadEliteRigs(names) {
  const list = await Promise.all(names.map(async (name) => {
    const type = name.replace(/^enemy-/, '');
    const { swap, flame, ink, without = [] } = ELITES[type];
    const rig = await loadRig(name, swap);
    const parts = rig.parts.filter((p) => !without.includes(p.id));
    return { ...rig, parts, crown: (g) => paintCrown(g, type), rim: { color: flame[0], ink } };
  }));
  return new Map(list.map((rig) => [rig.type, rig]));
}

// The passive pieces to draw for the hero's passive levels: levels 1-2 use set 1, 3-4 set 3, 5 set 5 (each set replaces the last).
export function activePassives(rig, levels) {
  if (!rig.passives) return [];
  return rig.passives.filter((p) => {
    const lv = levels[p.id] ?? 0;
    return lv > 0 && p.level === (lv >= 5 ? 5 : lv >= 3 ? 3 : 1);
  });
}

// Turns around a pivot, then moves, then scales around the same pivot (only the Matriarch's bulb and eye scale).
// A zero pose leaves the matrix alone.
function pivot(ctx, at, q) {
  const scaled = (q?.sx ?? 1) !== 1 || (q?.sy ?? 1) !== 1;
  if (!q || (!scaled && !q.rot && !q.dx && !q.dy)) return;
  ctx.translate(at[0] + q.dx, at[1] + q.dy);
  ctx.rotate(q.rot);
  if (scaled) ctx.scale(q.sx ?? 1, q.sy ?? 1);
  ctx.translate(-at[0], -at[1]);
}

// A piece follows every ancestor's pose, the highest first (each around its own pivot); the caller then adds its own pose.
function followParents(ctx, rig, pose, p) {
  if (!p.parent) return;
  const parent = rig.byId[p.parent];
  followParents(ctx, rig, pose, parent);
  pivot(ctx, parent.pivot, pose.parts[parent.id]);
}

// Draws the pieces in drawing order, each turned as its pose says: the body around the root's pivot; then each piece
// follows all its ancestors' poses (highest first), then turns around its own pivot. piece(p) gives the canvas
// drawn over the viewBox, so the matrix must map the viewBox. Shared by the baked frames and the live hero.
// extras (optional): the passive pieces to draw (from activePassives). An extra with after null is drawn first; with after X,
// right after the hero piece X, in list order. An extra with replaces (the claw) takes that piece's place. An extra with a pivot
// turns only with tipOf(extra), around its own pivot; one with a parent and no pivot follows the parent's chain and pose;
// one with no parent turns with the body only. piece(extra, true) gives its canvas, drawn over its own viewBox if it has one.
export function drawRig(ctx, rig, pose, piece, extras = null, tipOf = null) {
  const [vx, vy, vw, vh] = rig.viewBox;
  const list = extras ?? [];
  const swapped = new Set(list.filter((x) => x.replaces).map((x) => x.replaces));
  const drawExtra = (x) => {
    ctx.save();
    if (x.pivot) pivot(ctx, x.pivot, tipOf?.(x));
    else followParents(ctx, rig, pose, x);
    const [bx, by, bw, bh] = x.viewBox || rig.viewBox;
    const c = piece(x, true);
    if (c) ctx.drawImage(c, bx, by, bw, bh);
    ctx.restore();
  };
  ctx.save();
  pivot(ctx, rig.root.pivot, pose.body);
  for (const x of list) if (!x.after) drawExtra(x);
  for (const p of rig.parts) {
    if (!swapped.has(p.id)) {
      ctx.save();
      followParents(ctx, rig, pose, p);
      pivot(ctx, p.pivot, pose.parts[p.id]);
      const c = piece(p);
      if (c) ctx.drawImage(c, vx, vy, vw, vh);
      ctx.restore();
    }
    for (const x of list) if (x.after === p.id) drawExtra(x);
  }
  ctx.restore();
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Keeps the shape, paints it in one colour: the same technique as the white flash in sprites.js.
const whiten = (c) => tint(c, '#ffffff');
function tint(c, color) {
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  return c;
}

function copyOf(c) {
  const d = Object.assign(canvasOf(c.width, c.height), { spriteW: c.spriteW, spriteH: c.spriteH, padX: c.padX, padTop: c.padTop, padBottom: c.padBottom });
  d.getContext('2d').drawImage(c, 0, 0);
  return d;
}

// rigs: Map of loaded rigs by name (as loadSprites returns a Map for sprites). frame, windup and part take a rig or its name.
export function createPuppetCache(rigs, dpr) {
  // rig -> Map(height in device px -> { frames: [], windups: [], parts: Map(id -> canvas) }); the white versions have their own map.
  const plain = new Map();
  const flash = new Map();
  const rigOf = (r) => (typeof r === 'string' ? rigs.get(r) : r);

  const slot = (store, rig, hPx) => {
    let byHeight = store.get(rig);
    if (!byHeight) {
      byHeight = new Map();
      store.set(rig, byHeight);
    }
    let s = byHeight.get(hPx);
    if (!s) {
      s = { frames: [], calm: [], windups: [], parts: new Map() };
      byHeight.set(hPx, s);
    }
    return s;
  };

  // Same size as the sprite cache gives: height in device px, width from the viewBox. Drawn with drawImage(-w / 2, -h).
  const sizeOf = (rig, worldHeight, zoom) => {
    const hPx = Math.max(1, Math.round(worldHeight * zoom * dpr));
    const [, , vw, vh] = rig.viewBox;
    return { hPx, wPx: Math.max(1, Math.round(hPx * (vw / vh))) };
  };

  // One piece, drawn over the whole viewBox at the sprite's size (plain colours).
  const plainPart = (rig, p, hPx, wPx) => {
    const s = slot(plain, rig, hPx);
    let c = s.parts.get(p.id);
    if (!c) {
      c = canvasOf(wPx, hPx);
      c.getContext('2d').drawImage(p.img, 0, 0, wPx, hPx);
      s.parts.set(p.id, c);
    }
    return c;
  };

  // One passive piece at the hero's scale: px per viewBox unit = hPx / the hero's viewBox height, over its own viewBox if it has one.
  const passivePart = (rig, p, hPx) => {
    const s = slot(plain, rig, hPx);
    let c = s.parts.get(p.file);
    if (!c) {
      const [, , bw, bh] = p.viewBox || rig.viewBox;
      const k = hPx / rig.viewBox[3];
      c = canvasOf(Math.max(1, Math.round(bw * k)), Math.max(1, Math.round(bh * k)));
      c.getContext('2d').drawImage(p.img, 0, 0, c.width, c.height);
      s.parts.set(p.file, c);
    }
    return c;
  };

  // The whole puppet in one pose. Sprite units map to px like drawImage(img, 0, 0, w, h) does.
  // Swinging limbs reach past the sprite's box, so the frame gets room on every side.
  // The side margins are even, so the feet stay at the centre; draw the frame from (-w / 2, padBottom - h).
  const bakeFrame = (rig, pose, hPx, wPx) => {
    const mx = Math.ceil(wPx * (rig.crown ? CROWN_SIDE : FRAME_SIDE));
    const mt = Math.ceil(hPx * (rig.crown ? CROWN_TOP : FRAME_TOP));
    const mb = Math.ceil(hPx * (rig.crown ? CROWN_BOTTOM : FRAME_BOTTOM));
    const c = canvasOf(wPx + 2 * mx, hPx + mt + mb);
    const ctx = c.getContext('2d');
    const [vx, vy, vw, vh] = rig.viewBox;
    ctx.setTransform(wPx / vw, 0, 0, hPx / vh, (-vx * wPx) / vw + mx, (-vy * hPx) / vh + mt);
    if (rig.crown) { // behind the body, and it moves with the root piece
      ctx.save();
      pivot(ctx, rig.root.pivot, pose.body);
      pivot(ctx, rig.root.pivot, pose.parts[rig.root.id]);
      rig.crown(ctx);
      ctx.restore();
    }
    drawRig(ctx, rig, pose, (p) => plainPart(rig, p, hPx, wPx));
    Object.assign(c, { spriteW: wPx, spriteH: hPx, padX: mx, padTop: mt, padBottom: mb });
    return c;
  };

  // The rim round an elite's frame: its silhouette spread in the flame's colour, with a black edge; thicker above than
  // below. The same size as the frame, so it is drawn at the same place, behind it.
  const rims = new WeakMap();
  const rimOf = (rig, shown) => {
    const frame = shown.plain ?? shown; // the white flash has the same silhouette
    let c = rims.get(frame);
    if (!c) {
      const k = frame.spriteH / rig.viewBox[3];
      const { color, ink } = rig.rim;
      c = copyOf(frame);
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      for (const [tone, r, lift] of [['#010101', ink * 0.95, ink * 1], [color, ink * 0.5, ink * 0.9]]) {
        const shape = tint(copyOf(frame), tone);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          g.drawImage(shape, Math.cos(a) * r * k, (Math.sin(a) * r - lift) * k);
        }
      }
      rims.set(frame, c);
    }
    return c;
  };

  // The canvas of frame i of `list` ('frames', 'calm' or 'windups') at this size. Baked from pose() on first use and kept.
  const bakedIn = (list, rig, worldHeight, zoom, white, i, pose) => {
    const { hPx, wPx } = sizeOf(rig, worldHeight, zoom);
    const s = slot(white ? flash : plain, rig, hPx);
    let c = s[list][i];
    if (!c) {
      if (white) {
        const from = bakedIn(list, rig, worldHeight, zoom, false, i, pose);
        c = Object.assign(whiten(copyOf(from)), { plain: from });
      } else {
        c = bakeFrame(rig, pose(), hPx, wPx);
      }
      s[list][i] = c;
    }
    return c;
  };

  // The canvas of one piece (for the pieces that fly off when the enemy dies). Baked on first use and kept.
  const partOf = (rig, id, worldHeight, zoom, white) => {
    const p = rig.byId[id];
    if (!p) throw new Error('No piece ' + id + ' in ' + rig.name);
    const { hPx, wPx } = sizeOf(rig, worldHeight, zoom);
    const s = slot(white ? flash : plain, rig, hPx);
    let c = s.parts.get(id);
    if (!c) {
      c = white ? whiten(copyOf(partOf(rig, id, worldHeight, zoom, false))) : plainPart(rig, p, hPx, wPx);
      s.parts.set(id, c);
    }
    return c;
  };

  return {
    // Walk frame i (0..FRAMES-1): the pose at the time the frame stands for. With reduced motion the puppet still
    // walks, with smaller swings, from its own set of frames.
    frame: (rigRef, i, worldHeight, zoom, white = false, reducedMotion = false) => {
      const rig = rigOf(rigRef);
      const walk = () => puppetPose(rig.type, (i / FRAMES) * PUPPET_PERIOD[rig.type], 0,
        { moving: true, windup: false, hurtT: 0, reducedMotion });
      return bakedIn(reducedMotion ? 'calm' : 'frames', rig, worldHeight, zoom, white, i, walk);
    },
    // Wind-up frame for progress 0..1 (see windupProgress): the still pose with the wind-up at that step.
    windup: (rigRef, progress, worldHeight, zoom, white = false) => {
      const rig = rigOf(rigRef);
      const j = Math.round(Math.min(1, Math.max(0, progress)) * (WINDUP_FRAMES - 1));
      const winding = () => puppetPose(rig.type, 0, 0,
        { moving: false, windup: j / (WINDUP_FRAMES - 1), hurtT: 0, reducedMotion: false });
      return bakedIn('windups', rig, worldHeight, zoom, white, j, winding);
    },
    rim: (rigRef, frame) => rimOf(rigOf(rigRef), frame),
    part: (rigRef, id, worldHeight, zoom, white = false) => partOf(rigOf(rigRef), id, worldHeight, zoom, white),
    // A passive piece of the hero (an entry of rig.passives), baked once at the sprite's size.
    passive: (rigRef, p, worldHeight, zoom) => {
      const rig = rigOf(rigRef);
      return passivePart(rig, p, sizeOf(rig, worldHeight, zoom).hPx);
    },
    // The closed-eye head of the hero (rig.blink), at the same size as its pieces.
    blink: (rigRef, worldHeight, zoom) => {
      const rig = rigOf(rigRef);
      const { hPx, wPx } = sizeOf(rig, worldHeight, zoom);
      return plainPart(rig, { id: 'blink', img: rig.blink }, hPx, wPx);
    },
    clear() {
      plain.clear();
      flash.clear();
    },
  };
}
