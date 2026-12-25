// The blast that closes her birth cutscene: shockwave rings over the ground, spikes of energy, flung rubble and one flash.
// Flat paper shapes on canvas. k goes 0..1; at 1 nothing is drawn. unit: device px per design unit, at her spot (cx, cy).
import { createRng } from '../core/rng.js';

const HOT = '#ff5d8f';
const MAGENTA = '#b83a9e';
const BONE = '#f1ffd4';
const ROCK = '#2a0a14';
const FLASH_END = 0.22; // the flash is gone by this part of the blast
const FLASH_PEAK = 0.6;

const out = (k) => 1 - (1 - k) ** 3;

// Jagged outlines, spikes and chips, drawn once from a fixed seed so the blast does not flicker between frames.
const rng = createRng(911);
const jag = (n, spread) => Array.from({ length: n }, () => 1 - spread + rng.next() * 2 * spread);
const RING = jag(40, 0.09);
const SPIKES = Array.from({ length: 16 }, (_, i) => ({ a: ((i + rng.next() * 0.6) / 16) * Math.PI * 2, len: 0.55 + rng.next() * 0.55, w: 0.05 + rng.next() * 0.05 }));
const CHIPS = Array.from({ length: 22 }, () => ({ a: rng.next() * Math.PI * 2, far: 0.45 + rng.next() * 0.65, size: 6 + rng.next() * 12, spin: rng.next() * 9 - 4.5 }));

function ring(ctx, cx, cy, r, thick, color, alpha) {
  if (r <= thick || alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  const n = RING.length;
  // Outer edge one way and inner edge back, so only the band between them is filled. Flattened: it runs along the ground.
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const q = r * RING[i % n];
    ctx[i === 0 ? 'moveTo' : 'lineTo'](cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.62);
  }
  for (let i = n; i >= 0; i--) {
    const a = (i / n) * Math.PI * 2;
    const q = r * RING[i % n] - thick;
    ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.62);
  }
  ctx.closePath();
  ctx.fill();
}

function shape(ctx, points, color, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => ctx[i === 0 ? 'moveTo' : 'lineTo'](x, y));
  ctx.closePath();
  ctx.fill();
}

export function drawBurst(ctx, k, cx, cy, unit) {
  if (!(k < 1)) return;
  const fade = 1 - k;
  const reach = out(k);
  // Two waves on the ground, the second a little later and thinner.
  ring(ctx, cx, cy + 60 * unit, (60 + 760 * reach) * unit, (44 * fade + 3) * unit, HOT, fade);
  const late = Math.max(0, (k - 0.14) / 0.86);
  if (late > 0) ring(ctx, cx, cy + 60 * unit, (60 + 620 * out(late)) * unit, (18 * (1 - late) + 2) * unit, BONE, 0.8 * (1 - late));
  // Spikes of energy shooting out of her and thinning away.
  const spikes = Math.max(0, 1 - k / 0.65);
  if (spikes > 0) {
    for (let i = 0; i < SPIKES.length; i++) {
      const s = SPIKES[i];
      const from = (90 + 260 * reach) * unit;
      const to = from + (90 + 330 * s.len) * unit * Math.min(1, k * 6 + 0.25);
      const w = s.w * spikes;
      const at = (a, r) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8];
      shape(ctx, [at(s.a - w, from), at(s.a, to), at(s.a + w, from)], i % 3 === 0 ? BONE : MAGENTA, spikes);
    }
  }
  // Rubble thrown out and up, falling back.
  for (const c of CHIPS) {
    const r = (80 + 520 * c.far * reach) * unit;
    const x = cx + Math.cos(c.a) * r;
    const y = cy + (60 - 260 * c.far * k * (1 - k)) * unit + Math.sin(c.a) * r * 0.55;
    const d = c.size * unit;
    const turn = c.a + c.spin * k;
    const corner = (a, q) => [x + Math.cos(turn + a) * q, y + Math.sin(turn + a) * q];
    shape(ctx, [corner(0, d), corner(2.2, d * 0.7), corner(4, d * 0.9)], ROCK, Math.min(1, fade * 2));
  }
  ctx.globalAlpha = 1;
}

export function drawFlash(ctx, k, w, h) {
  if (!(k < FLASH_END)) return;
  ctx.globalAlpha = FLASH_PEAK * (1 - k / FLASH_END);
  ctx.fillStyle = '#ffd9e8';
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}
