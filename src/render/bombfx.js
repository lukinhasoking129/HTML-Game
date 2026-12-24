// The Endless bomb in the cut-paper style: the light it gives on the floor while it waits, and its blast, a flash and
// a wave of golden fire that runs from the hero to past the corners of the screen. Pure functions of their own time.
import { clamp } from './weaponfx.js';

const TAU = Math.PI * 2;
const INK = '#010101';
const FIRE = ['#b06a14', '#f0a830', '#ffd86a', '#f1ffd4']; // from the tail of the wave to its front
const POINTS = 56;
const FLASH = 0.22; // share of the life the flash lasts

// The light under the bomb: a soft gold disc that breathes, so it is found in a crowd. Still with reduced motion.
export function drawBombGlow(ctx, x, y, zd, t, still = false) {
  const r = 46 * zd * (still ? 1 : 1 + 0.14 * Math.sin(t * 6));
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(255, 216, 106, 0.6)');
  g.addColorStop(0.45, 'rgba(240, 168, 48, 0.28)');
  g.addColorStop(1, 'rgba(240, 168, 48, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// One closed line round (x, y): a torn wave, uneven but with no spikes.
function wave(ctx, x, y, r, rag, turn) {
  for (let i = 0; i < POINTS; i++) {
    const a = (i / POINTS) * TAU;
    const q = Math.max(0, r + rag * (Math.sin(5 * a + turn) + 0.6 * Math.sin(9 * a - turn * 1.7) + 0.35 * Math.sin(16 * a + turn)));
    if (i === 0) ctx.moveTo(x + q, y);
    else ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
}

function band(ctx, x, y, r, wide, rag, turn, color) {
  ctx.beginPath();
  wave(ctx, x, y, r, rag, turn);
  if (r > wide) wave(ctx, x, y, r - wide, rag * 1.6, turn + 1);
  ctx.fillStyle = color;
  ctx.fill('evenodd');
}

// b: { t, life, still }. cw, ch: the canvas, in device px. The wave gets thinner as it goes, and ends off the screen.
// With reduced motion there is no wave: one weak flash that goes away slowly.
export function drawBlast(ctx, b, x, y, zd, cw, ch) {
  const u = clamp(b.t / b.life);
  if (b.still) {
    ctx.fillStyle = `rgba(255, 216, 106, ${0.3 * (1 - u)})`;
    ctx.fillRect(0, 0, cw, ch);
    return;
  }
  const reach = Math.hypot(Math.max(x, cw - x), Math.max(y, ch - y)) + 160 * zd;
  const r = reach * (1 - (1 - u) ** 1.7);
  const wide = (150 - 90 * u) * zd;
  const turn = u * 2.2;
  band(ctx, x, y, r + 7 * zd, wide + 14 * zd, 9 * zd, turn, INK);
  band(ctx, x, y, r, wide, 9 * zd, turn, FIRE[0]);
  band(ctx, x, y, r, wide * 0.72, 9 * zd, turn, FIRE[1]);
  band(ctx, x, y, r, wide * 0.4, 8 * zd, turn, FIRE[2]);
  band(ctx, x, y, r, wide * 0.14, 7 * zd, turn, FIRE[3]);
  if (u < FLASH) {
    ctx.fillStyle = `rgba(241, 255, 212, ${0.6 * (1 - u / FLASH)})`;
    ctx.fillRect(0, 0, cw, ch);
  }
}
