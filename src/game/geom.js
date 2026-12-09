// Geometry helpers for combat. Pure logic: no DOM, no canvas.

// True if circle (x, y, r) touches the sector from (ox, oy) with direction (dirX, dirY),
// full opening arcRad and reach `range`. dir must be a unit vector.
export function inArc(ox, oy, dirX, dirY, arcRad, range, x, y, r) {
  const dx = x - ox;
  const dy = y - oy;
  const d = Math.hypot(dx, dy);
  if (d > range + r) return false;
  if (d <= r) return true; // the circle covers the origin
  const cos = (dx * dirX + dy * dirY) / d;
  const ang = Math.acos(Math.min(1, Math.max(-1, cos)));
  // The circle subtends asin(r/d) as seen from the origin, so widen the arc by that much.
  const margin = Math.asin(Math.min(1, r / d));
  return ang <= arcRad / 2 + margin;
}

// Unit direction from (ox, oy) toward (x, y); the facing when they overlap exactly, so no NaN.
export function awayFrom(ox, oy, x, y, facing) {
  const dx = x - ox;
  const dy = y - oy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: facing, y: 0 };
  return { x: dx / d, y: dy / d };
}

// True if circle (cx, cy, r) is within halfWidth + r of the segment (x1,y1)-(x2,y2).
export function segmentHitsCircle(x1, y1, x2, y2, halfWidth, cx, cy, r) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((cx - x1) * vx + (cy - y1) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = x1 + vx * t - cx;
  const py = y1 + vy * t - cy;
  const reach = halfWidth + r;
  return px * px + py * py <= reach * reach;
}
