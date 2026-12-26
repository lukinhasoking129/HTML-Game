// What makes a chest easy to find: gold rays on the floor, a shaft of light and a pointer that show over a crowd, and an
// arrow with the chest beside it on the edge of the screen while it is out of view.
const TAU = Math.PI * 2;
const INK = '#010101';
const GOLD = ['#b06a14', '#f0a830', '#ffd86a']; // [shade, body, light]
const FLAT = 0.6; // the floor is seen at a slant
const RAYS = 12;

const poly = (ctx, points) => {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
};

// Under the chest: a soft light and a slow wheel of pointed rays, long and short in turn. The wheel stands still with
// reduced motion. (x, y) is the chest in screen px, size its drawn height.
export function drawChestRays(ctx, x, y, size, t, still = false) {
  const r = size * 1.75;
  ctx.save();
  ctx.translate(x, y + size * 0.3);
  ctx.scale(1, FLAT);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, 'rgba(255, 216, 106, 0.55)');
  g.addColorStop(0.5, 'rgba(240, 168, 48, 0.22)');
  g.addColorStop(1, 'rgba(240, 168, 48, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.rotate(still ? 0.2 : t * 0.35);
  for (const [color, wide] of [[GOLD[0], 0.1], [GOLD[1], 0.055]]) {
    ctx.beginPath();
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * TAU;
      const far = r * (i % 2 ? 0.66 : 0.98) * (still ? 1 : 1 + 0.06 * Math.sin(t * 2.2 + i * 1.9));
      const near = size * 0.5;
      ctx.moveTo(Math.cos(a - wide) * near, Math.sin(a - wide) * near);
      ctx.lineTo(Math.cos(a) * far * (wide > 0.06 ? 1 : 0.9), Math.sin(a) * far * (wide > 0.06 ? 1 : 0.9));
      ctx.lineTo(Math.cos(a + wide) * near, Math.sin(a + wide) * near);
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

// Over the crowd: a shaft of light that rises from the chest, and a gold pointer that nods above it.
export function drawChestMark(ctx, x, y, size, t, still = false) {
  const tall = size * 4.6;
  const half = size * 0.42;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(0, 0, 0, -tall);
  g.addColorStop(0, 'rgba(240, 168, 48, 0.36)');
  g.addColorStop(0.45, 'rgba(240, 168, 48, 0.2)');
  g.addColorStop(1, 'rgba(240, 168, 48, 0)');
  ctx.fillStyle = g;
  for (const k of [1, 0.45]) {
    poly(ctx, [[-half * k, 0], [half * k, 0], [half * 1.35 * k, -tall], [-half * 1.35 * k, -tall]]);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.translate(0, -size * (0.8 + (still ? 0 : 0.12 * Math.sin(t * 4.2))));
  const s = size * 0.3;
  poly(ctx, [[-s * 1.45, -s * 1.75], [s * 0.1, -s * 1.2], [s * 1.5, -s * 1.85], [s * 0.05, s * 1.1]]);
  ctx.fillStyle = INK;
  ctx.fill();
  poly(ctx, [[-s * 0.95, -s * 1.22], [s * 0.1, -s * 0.8], [s * 1, -s * 1.3], [s * 0.05, s * 0.5]]);
  ctx.fillStyle = GOLD[1];
  ctx.fill();
  poly(ctx, [[-s * 0.95, -s * 1.22], [s * 0.1, -s * 0.8], [s * 0.05, s * 0.5]]);
  ctx.fillStyle = GOLD[2];
  ctx.fill();
  ctx.restore();
}

// On the edge of the screen: a gold arrow toward a chest out of view, with the chest (image) behind it. a: from offscreenArrow,
// in CSS px; len: the length of the arrow in screen px.
export function drawChestArrow(ctx, a, image, dpr, len) {
  const x = a.x * dpr;
  const y = a.y * dpr;
  const h = len * 1.15;
  const w = (image.width / image.height) * h;
  ctx.save();
  ctx.translate(x - Math.cos(a.angle) * len * 1.15, y - Math.sin(a.angle) * len * 1.15);
  ctx.drawImage(image, -w / 2, -h / 2, w, h);
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a.angle);
  poly(ctx, [[len / 2, 0], [-len / 2, -len * 0.45], [-len * 0.2, 0], [-len / 2, len * 0.45]]);
  ctx.fillStyle = GOLD[1];
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3 * dpr;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}
