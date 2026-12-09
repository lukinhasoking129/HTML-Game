// Pure hero animation: breathing when idle, hopping when moving. No canvas, so Node can test it.
const BREATH_PERIOD = 1.2; // seconds
const HOP_PERIOD = 0.32; // seconds per bounce
const LEAN = (6 * Math.PI) / 180; // radians, leaned toward the facing side (renderer multiplies by facing)

// t: seconds of hero animation. Returns scale (sx, sy), rotation in radians and vertical offset in world units.
export function heroPose(t, moving) {
  if (!moving) {
    const b = Math.sin((t * 2 * Math.PI) / BREATH_PERIOD);
    return { sx: 1 - 0.015 * b, sy: 1 + 0.03 * b, rot: 0, oy: 0 };
  }
  const k = (((t % HOP_PERIOD) + HOP_PERIOD) % HOP_PERIOD) / HOP_PERIOD;
  const height = Math.sin(Math.PI * k); // 0 on the ground, 1 at the top of the hop
  const landing = 1 - height; // 1 at touchdown, squashes the sprite
  return { sx: 1 + 0.06 * landing, sy: 1 - 0.08 * landing, rot: LEAN, oy: -6 * height };
}
