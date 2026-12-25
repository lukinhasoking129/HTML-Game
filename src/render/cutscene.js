// Draws one cutscene frame from the state cutsceneAt gives: stage layers with camera and parallax, horde eyes, vignette, film grain,
// ink wipe, fade and letterbox. Positions are in stage units (1280 x 720). Ends with the identity matrix, alpha 1 and source-over.
import { createRng } from '../core/rng.js';
import { drawBurst, drawFlash } from './cutsceneburst.js';
import { fitBackdropBox, holdCamera } from './cutscenebirth.js';

const INK = '#010101';
const STAGE_W = 1280;
const STAGE_H = 720;
const CX = STAGE_W / 2;
const CY = STAGE_H / 2;
const EYE_COLOR = '#e8553a';
const EYE_COUNT = 60; // the most pairs the state can ask for
const EYE_DEPTH = 0.9; // the horde sits a little behind the stage plane
const EYE_R = 5; // stage units
const EYE_GAP = 10; // from a pair's centre to each eye, stage units
const EYE_SEED = 7;
const INK_POINTS = 28;
const INK_SEED = 11;
export const GRAIN_SIZE = 128;
const GRAIN_ALPHA = 0.2;
const TINT = '#b0213a'; // the red light of the Hard ending
const TAU = 2 * Math.PI;

// Fixed horde layout, made once: an angle and a distance factor for each pair.
const EYES = (() => {
  const rng = createRng(EYE_SEED);
  return Array.from({ length: EYE_COUNT }, () => ({ angle: rng.range(0, TAU), far: rng.range(0.8, 1.2) }));
})();

// Fixed ragged edge of the ink wipe: one radius factor per point.
const INK_FACTORS = (() => {
  const rng = createRng(INK_SEED);
  return Array.from({ length: INK_POINTS }, () => rng.range(0.8, 1));
})();

// Stage placement: the camera centre and the scale used at a given depth. Depth 0 ignores the camera.
function placement(cam, depth, scale) {
  return {
    cx: CX + (cam.x - CX) * depth,
    cy: CY + (cam.y - CY) * depth,
    k: scale * (1 + (cam.zoom - 1) * depth),
  };
}

// Pairs of small glowing eyes around a stage point; spread is their distance from it, in stage units.
function drawEyes(ctx, eyes, cam, scale, w, h) {
  const n = Math.min(eyes.count, EYE_COUNT);
  if (!(n > 0)) return;
  const { cx, cy, k } = placement(cam, EYE_DEPTH, scale);
  const ox = w / 2 + (eyes.x - cx) * k;
  const oy = h / 2 + (eyes.y - cy) * k;
  const r = EYE_R * k;
  const gap = EYE_GAP * k;
  ctx.globalAlpha = eyes.alpha;
  ctx.fillStyle = EYE_COLOR;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const { angle, far } = EYES[i];
    const d = eyes.spread * far * k;
    const px = ox + Math.cos(angle) * d;
    const py = oy + Math.sin(angle) * d;
    ctx.moveTo(px - gap + r, py);
    ctx.arc(px - gap, py, r, 0, TAU);
    ctx.moveTo(px + gap + r, py);
    ctx.arc(px + gap, py, r, 0, TAU);
  }
  ctx.fill();
}

// Grain: one 128 x 128 noise tile, made the first time it is needed; none without a DOM (tests).
let grainTile = null;
export function getGrain() {
  if (grainTile || typeof document === 'undefined') return grainTile;
  const canvas = document.createElement('canvas');
  canvas.width = GRAIN_SIZE;
  canvas.height = GRAIN_SIZE;
  const tctx = canvas.getContext('2d');
  const img = tctx.createImageData(GRAIN_SIZE, GRAIN_SIZE);
  const rng = createRng(3);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i + 3] = Math.floor(rng.next() * 256); // black specks of random strength
  }
  tctx.putImageData(img, 0, 0);
  grainTile = canvas;
  return grainTile;
}

// Stage fit for a w x h device-px canvas: scale (device px per stage unit) and letterbox bar height in device px.
export function stageFit(w, h) {
  // The whole stage width always shows (a phone in portrait gets the widescreen picture with tall bars), so no title is cut.
  const scale = w / STAGE_W;
  const bar = Math.max(0.08 * h, (h - w / 2.35) / 2); // the 2.35:1 picture; never thinner than 8%, so the caption has room
  return { scale, bar };
}

// Draws the frame at time t (seconds) on a w x h device-px canvas. art: Map<src, { canvas, x, y, w, h }> from rasterize().
// backdrop: null, or { canvas } with a captured picture of the game. It is drawn at depth 1 before the script layers, and its
// stage box is worked out again on every call from the capture size, so a resize never keeps an old box.
export function drawCutscene(ctx, art, state, w, h, t, reducedMotion, backdrop = null) {
  const { scale, bar } = stageFit(w, h);
  const box = backdrop ? fitBackdropBox(backdrop.canvas.width, backdrop.canvas.height) : null;
  const shake = reducedMotion ? 0 : state.shake;
  // Over the frozen picture the shake would show black past its edges: the camera closes in by as much as it shakes.
  const cam = box ? holdCamera({ ...state.camera, zoom: Math.max(state.camera.zoom, 1 + shake / 600) }, box) : state.camera;

  // 1. Background.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, h);

  // Only the picture between the bars is drawn: a quarter of a 16:9 screen saved on every full-screen layer.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bar, w, h - 2 * bar);
  ctx.clip();

  // 2. Shake, as a translation for the whole stage.
  const tx = shake > 0 ? Math.sin(t * 53) * shake * scale : 0;
  const ty = shake > 0 ? Math.cos(t * 41) * shake * scale : 0;
  ctx.setTransform(1, 0, 0, 1, tx, ty);

  // 3a. Frozen game picture, first, so the script layers and the eyes stay in front of it.
  if (backdrop) { // null or undefined: a scene without a picture
    const { cx, cy, k } = placement(cam, 1, scale);
    const dw = box.w * k;
    const dh = box.h * k;
    const mx = w / 2 + (box.x + box.w / 2 - cx) * k;
    const my = h / 2 + (box.y + box.h / 2 - cy) * k;
    ctx.globalAlpha = 1;
    ctx.drawImage(backdrop.canvas, mx - dw / 2, my - dh / 2, dw, dh);
  }

  // The blast goes behind the first layer marked over (her body), or on top of everything.
  let blasted = !state.burst;
  const blast = () => {
    blasted = true;
    const b = state.burst;
    const { cx, cy, k } = placement(cam, 1, scale);
    drawBurst(ctx, b.k, w / 2 + (b.x - cx) * k, h / 2 + (b.y - cy) * k, k * b.s);
  };

  // 3. Layers, in script order. A layer with no raster yet is skipped.
  for (const layer of state.layers ?? []) {
    if (layer.over && !blasted) blast();
    const r = art.get(layer.src);
    if (!r || layer.alpha <= 0) continue;
    const { cx, cy, k } = placement(cam, layer.depth, scale);
    // An anchored layer is a design around the stage centre, scaled and moved onto its anchor.
    const a = layer.anchor;
    let x = r.x + r.w / 2 + layer.dx;
    let y = r.y + r.h / 2 + layer.dy;
    let s = layer.scale;
    if (a) {
      x = a.x + (x - CX) * a.s;
      y = a.y + (y - CY) * a.s;
      s *= a.s;
    }
    const mx = w / 2 + (x - cx) * k;
    const my = h / 2 + (y - cy) * k;
    const dw = r.w * k * s;
    const dh = r.h * k * s;
    ctx.globalAlpha = layer.alpha;
    if (layer.clip !== undefined) { // nothing below this line (the ground she comes out of)
      const line = a ? a.y + (layer.clip - CY) * a.s : layer.clip;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w, -h, 3 * w, h + h / 2 + (line - cy) * k); // bottom edge: the line on screen
      ctx.clip();
      ctx.drawImage(r.canvas, mx - dw / 2, my - dh / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(r.canvas, mx - dw / 2, my - dh / 2, dw, dh);
    }
  }
  ctx.globalAlpha = 1;
  if (!blasted) blast();

  // 4. Horde eyes.
  if (state.eyes) drawEyes(ctx, state.eyes, cam, scale, w, h);

  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // Red light: recolours the picture and keeps its lights and darks.
  if (state.tint > 0) {
    ctx.globalAlpha = state.tint;
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = TINT;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  if (state.burst) drawFlash(ctx, state.burst.k, w, h);

  // 5. Vignette: transparent to 55% of the radius, 0.8 black at the edge.
  const radius = Math.hypot(w, h) / 2;
  const vig = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, radius);
  vig.addColorStop(0, 'rgba(1, 1, 1, 0)');
  vig.addColorStop(0.55, 'rgba(1, 1, 1, 0)');
  vig.addColorStop(1, 'rgba(1, 1, 1, 0.8)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // 6. Grain: the tile moves 24 times a second, and stays still with reducedMotion. Dark specks only: black stays black, and it costs far less than an overlay blend.
  const grain = getGrain();
  if (grain) {
    const frame = reducedMotion ? 0 : Math.floor(t * 24);
    const ox = (frame * 37) % GRAIN_SIZE;
    const oy = (frame * 61) % GRAIN_SIZE;
    ctx.globalAlpha = GRAIN_ALPHA;
    ctx.fillStyle = ctx.createPattern(grain, 'repeat');
    ctx.setTransform(1, 0, 0, 1, ox, oy);
    ctx.fillRect(-GRAIN_SIZE, -GRAIN_SIZE, w + 2 * GRAIN_SIZE, h + 2 * GRAIN_SIZE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }

  // 7. Ink wipe: a 28-point ragged shape from the centre, covering everything at ink 1.
  if (state.ink > 0) {
    const R = state.ink * 1.25 * Math.hypot(w, h);
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (let i = 0; i < INK_POINTS; i++) {
      const a = (i / INK_POINTS) * TAU;
      const rr = R * INK_FACTORS[i];
      const px = w / 2 + Math.cos(a) * rr;
      const py = h / 2 + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // 8. Fade to black.
  if (state.fade > 0) {
    ctx.globalAlpha = state.fade;
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  // 9. Letterbox bars.
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, bar);
  ctx.fillRect(0, h - bar, w, bar);

  // 10. Leave the context clean.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
