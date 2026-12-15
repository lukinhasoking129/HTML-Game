// Pure hero animation: breathing when idle, hopping when moving. No canvas, so Node can test it.
const BREATH_PERIOD = 1.2; // seconds
const HOP_PERIOD = 0.32; // seconds per bounce
const LEAN = (6 * Math.PI) / 180; // radians, leaned toward the facing side (renderer multiplies by facing)

// t: seconds of hero animation. Writes scale (sx, sy), rotation in radians and vertical offset in world units into out.
// out is reused by the renderer each frame; the default keeps one-off calls simple.
export function heroPose(t, moving, out = {}) {
  if (!moving) {
    const b = Math.sin((t * 2 * Math.PI) / BREATH_PERIOD);
    out.sx = 1 - 0.015 * b;
    out.sy = 1 + 0.03 * b;
    out.rot = 0;
    out.oy = 0;
    return out;
  }
  const k = (((t % HOP_PERIOD) + HOP_PERIOD) % HOP_PERIOD) / HOP_PERIOD;
  const height = Math.sin(Math.PI * k); // 0 on the ground, 1 at the top of the hop
  const landing = 1 - height; // 1 at touchdown, squashes the sprite
  out.sx = 1 + 0.06 * landing;
  out.sy = 1 - 0.08 * landing;
  out.rot = LEAN;
  out.oy = -6 * height;
  return out;
}

const DEG = Math.PI / 180;

function set(out, sx, sy, rot, ox, oy) {
  out.sx = sx;
  out.sy = sy;
  out.rot = rot;
  out.ox = ox;
  out.oy = oy;
  return out;
}

// t: seconds of render time. phase: per-enemy offset in radians (0..2π). Pure, deterministic, no Math.random.
// Writes the pose into out (same fields as heroPose plus ox) and returns it.
export function enemyPose(type, t, phase, out = {}) {
  const w = (hz) => 2 * Math.PI * hz * t;
  if (type === 'crawler') {
    // Trembling: a sum of sines at different rates, normalised to -1..1.
    const j = (Math.sin(w(14) + phase) + 0.6 * Math.sin(w(11.3) + 1.7 * phase) + 0.3 * Math.sin(w(17.9) + 0.4 * phase)) / 1.9;
    const k = (Math.sin(w(13.1) + 2.3 * phase) + 0.5 * Math.sin(w(19.7) + phase)) / 1.5;
    return set(out, 1, 1, 3 * DEG * j, 0.8 * k, 0);
  }
  if (type === 'flyer') {
    return set(out, 1, 1 + 0.12 * Math.sin(w(6) + phase), 0, 0, 0);
  }
  if (type === 'brute') {
    // Heavy step at 1.2 Hz; the squash happens twice per cycle (2.4 Hz), 0 to 3 %.
    const step = 0.5 - 0.5 * Math.cos(w(2.4) + phase);
    return set(out, 1 + 0.03 * step, 1 - 0.03 * step, 4 * DEG * Math.sin(w(1.2) + phase), 0, 0);
  }
  if (type === 'spitter') {
    return set(out, 1, 1 + 0.03 * Math.sin(w(0.8) + phase), 0, 0, 0);
  }
  return set(out, 1, 1, 0, 0, 0);
}
