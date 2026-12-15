// Paper-puppet rendering of an enemy. The pieces listed in assets/parts/<name>.json are drawn with the poses from
// puppetpose.js. Each walk frame is baked once per size, on canvas, and then drawn like a sprite.
import { puppetPose, PUPPET_PERIOD } from './puppetpose.js';

export const FRAMES = 10; // frames in one walk cycle; each one is baked once
const FRAME_SIDE = 0.15; // extra frame width on each side, as a fraction of the sprite width
const FRAME_TOP = 0.1; // extra frame height on top, as a fraction of the sprite height

const frac = (x) => x - Math.floor(x);

// Which walk frame (0..n-1) to draw at time t, for an enemy with offset phase (radians). Repeats every period.
// The small epsilon keeps frame i exactly at t = i / n × period, where the bake puts it.
export function frameIndex(t, phase, period, n) {
  const u = frac((t + (phase / (2 * Math.PI)) * period) / period);
  return Math.floor(u * n + 1e-6) % n;
}

// Loads a rig: the piece list and the piece images. The enemy type comes from the name (enemy-crawler -> crawler).
export async function loadRig(name) {
  const base = 'assets/parts/';
  const res = await fetch(base + name + '.json');
  if (!res.ok) throw new Error('Could not load ' + base + name + '.json');
  const info = await res.json();
  const parts = await Promise.all(
    info.parts.map(async (p) => {
      const img = new Image();
      img.src = base + p.file;
      await img.decode();
      return { ...p, img };
    }),
  );
  return {
    name,
    type: name.replace(/^enemy-/, ''),
    viewBox: info.viewBox,
    parts,
    byId: Object.fromEntries(parts.map((p) => [p.id, p])),
    root: parts.find((p) => p.parent === null),
  };
}

// Turns around a pivot, then moves: the same step as one part of a sprite. A zero pose leaves the matrix alone.
function pivot(ctx, at, q) {
  if (!q || (!q.rot && !q.dx && !q.dy)) return;
  ctx.translate(at[0] + q.dx, at[1] + q.dy);
  ctx.rotate(q.rot);
  ctx.translate(-at[0], -at[1]);
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Keeps the shape, paints it white: the same technique as the white flash in sprites.js.
function whiten(c) {
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  return c;
}

function copyOf(c) {
  const d = Object.assign(canvasOf(c.width, c.height), { spriteW: c.spriteW, spriteH: c.spriteH, padX: c.padX, padTop: c.padTop });
  d.getContext('2d').drawImage(c, 0, 0);
  return d;
}

// rigs: Map of loaded rigs by name (as loadSprites returns a Map for sprites). frame and part take a rig or its name.
export function createPuppetCache(rigs, dpr) {
  // rig -> Map(height in device px -> { frames: [], parts: Map(id -> canvas) }); the white versions have their own map.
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
      s = { frames: [], parts: new Map() };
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

  // The whole puppet at one walk frame. Sprite units map to px like drawImage(img, 0, 0, w, h) does.
  // Swinging legs reach past the sprite's box, so the frame gets room on both sides and on top.
  // The margins are even left and right and none at the bottom, so drawImage(-w / 2, -h) still lands on the feet.
  const bakeFrame = (rig, i, hPx, wPx) => {
    const mx = Math.ceil(wPx * FRAME_SIDE);
    const mt = Math.ceil(hPx * FRAME_TOP);
    const c = canvasOf(wPx + 2 * mx, hPx + mt);
    const ctx = c.getContext('2d');
    const [vx, vy, vw, vh] = rig.viewBox;
    ctx.setTransform(wPx / vw, 0, 0, hPx / vh, (-vx * wPx) / vw + mx, (-vy * hPx) / vh + mt);
    const pose = puppetPose(rig.type, (i / FRAMES) * PUPPET_PERIOD[rig.type], 0,
      { moving: true, windup: false, hurtT: 0, reducedMotion: false });
    ctx.save();
    pivot(ctx, rig.root.pivot, pose.body);
    for (const p of rig.parts) {
      ctx.save();
      if (p.parent) pivot(ctx, rig.byId[p.parent].pivot, pose.parts[p.parent]);
      pivot(ctx, p.pivot, pose.parts[p.id]);
      ctx.drawImage(plainPart(rig, p, hPx, wPx), vx, vy, vw, vh);
      ctx.restore();
    }
    ctx.restore();
    Object.assign(c, { spriteW: wPx, spriteH: hPx, padX: mx, padTop: mt });
    return c;
  };

  // The canvas of walk frame i (0..FRAMES-1). Baked on first use and kept.
  const frameOf = (rig, i, worldHeight, zoom, white) => {
    const { hPx, wPx } = sizeOf(rig, worldHeight, zoom);
    const s = slot(white ? flash : plain, rig, hPx);
    let c = s.frames[i];
    if (!c) {
      c = white ? whiten(copyOf(frameOf(rig, i, worldHeight, zoom, false))) : bakeFrame(rig, i, hPx, wPx);
      s.frames[i] = c;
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
    frame: (rigRef, i, worldHeight, zoom, white = false) => frameOf(rigOf(rigRef), i, worldHeight, zoom, white),
    part: (rigRef, id, worldHeight, zoom, white = false) => partOf(rigOf(rigRef), id, worldHeight, zoom, white),
    clear() {
      plain.clear();
      flash.clear();
    },
  };
}
