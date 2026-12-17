// Claw Swipe effect: 3 curved bone talons in the game's cut-paper style (black outline that thickens and thins,
// tips that taper to a point), each with a short darker trail behind it. Arcs wider than ~180° (Rending Talons,
// 360°) are split into groups of 3 talons, one per 120°. The caller sets globalAlpha (fades over fx.life).
const BONE = '#f1ffd4';
const BONE_SHADE = '#c7cc9b'; // inner half of each talon (bone shadow of the art sheet)
const TRAIL = '#949968'; // darker bone, the short trail
const INK = '#010101';
// [talon, inner half, trail]
const BONE_TALON = [BONE, BONE_SHADE, TRAIL];
const WINE_TALON = ['#c02a45', '#85132a', '#5c1036'];
const STEPS = 14; // points per edge of a talon
const TALONS = [
  // radius and width as fractions of the range; head/tail trim of the talon's share of the arc
  { r: 0.56, w: 0.13, head: 0.1, tail: 0.06 },
  { r: 0.77, w: 0.16, head: 0.0, tail: 0.0 },
  { r: 0.98, w: 0.13, head: 0.05, tail: 0.12 },
];

// Talon profile along u in 0..1: 0 at both tips, widest at u ~0.65 (towards the head).
const profile = (u) => Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, u)), 1.6));

// One tapered blade along a circle arc from angle a0 (tail) to a1 (head), drawn straight into the path.
// halfW: half width at the widest point; extra: outline thickness added on both sides (wobbles per vertex);
// off: centre line pushed by off x half width (-1 = inner edge); hook: the head curls inward by this fraction.
function blade(ctx, cx, cy, r, a0, a1, halfW, extra, off, hook) {
  ctx.beginPath();
  for (let side = 1; side >= -1; side -= 2) {
    for (let j = 0; j <= STEPS; j++) {
      const k = side > 0 ? j : STEPS - j;
      const u = k / STEPS;
      const p = profile(u);
      const wob = extra * (1 + 0.35 * Math.sin(k * 2.3 + side)) * Math.pow(p, 0.3);
      const rc = r * (1 - hook * u * u * u) + off * halfW * p;
      const rr = rc + side * (halfW * p + wob);
      const a = a0 + (a1 - a0) * u;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      if (side > 0 && j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
}

// fx: { angle, arcRad, range, t, life }; x, y: screen px of the centre; zd: px per world unit; wine: the unlocked colour.
export function drawClawSwipe(ctx, fx, x, y, zd, wine = false) {
  const [fill, shade, trail] = wine ? WINE_TALON : BONE_TALON;
  const R = fx.range * zd;
  const ink = 1.9 * zd; // the hero's outline as measured at zd = 1 (2.9% of 64 px)
  const p = Math.min(1, fx.t / fx.life);
  const groups = Math.max(1, Math.round(fx.arcRad / ((2 * Math.PI) / 3)));
  const share = fx.arcRad / groups;
  const start = fx.angle - fx.arcRad / 2;
  for (let g = 0; g < groups; g++) {
    const g0 = start + share * g;
    for (let i = 0; i < TALONS.length; i++) {
      const T = TALONS[i];
      const r = T.r * R;
      const halfW = (T.w * R) / 2;
      const s = g0 + share * (0.04 + T.tail);
      const e = g0 + share * (0.96 - T.head);
      const span = e - s;
      // The tail pulls towards the head while the trail behind it shrinks: the talons pass and are gone.
      const tail = s + span * (0.3 + 0.45 * p);
      const trail0 = s + span * 0.6 * p;
      const ext = (1.8 * ink) / r; // the black runs a little past both tips
      ctx.fillStyle = trail;
      blade(ctx, x, y, r, trail0, tail + span * 0.08, halfW * 0.7, 0, 0, 0);
      ctx.fillStyle = INK;
      blade(ctx, x, y, r, tail - ext, e + ext, halfW, ink, 0, 0.06);
      ctx.fillStyle = fill;
      blade(ctx, x, y, r, tail, e, halfW, 0, 0, 0.06);
      ctx.fillStyle = shade;
      blade(ctx, x, y, r, tail, e, halfW * 0.5, 0, -1, 0.06);
    }
  }
}
