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

const DEG = Math.PI / 180;
const IDENTITY = { sx: 1, sy: 1, rot: 0, ox: 0, oy: 0 };

// t: seconds of render time. phase: per-enemy offset in radians (0..2π). Pure, deterministic, no Math.random.
export function enemyPose(type, t, phase) {
  const w = (hz) => 2 * Math.PI * hz * t;
  if (type === 'crawler') {
    // Trembling: a sum of sines at different rates, normalised to -1..1.
    const j = (Math.sin(w(14) + phase) + 0.6 * Math.sin(w(11.3) + 1.7 * phase) + 0.3 * Math.sin(w(17.9) + 0.4 * phase)) / 1.9;
    const k = (Math.sin(w(13.1) + 2.3 * phase) + 0.5 * Math.sin(w(19.7) + phase)) / 1.5;
    return { sx: 1, sy: 1, rot: 3 * DEG * j, ox: 0.8 * k, oy: 0 };
  }
  if (type === 'flyer') {
    return { sx: 1, sy: 1 + 0.12 * Math.sin(w(6) + phase), rot: 0, ox: 0, oy: 0 };
  }
  if (type === 'brute') {
    // Heavy step at 1.2 Hz; the squash happens twice per cycle (2.4 Hz), 0 to 3 %.
    const step = 0.5 - 0.5 * Math.cos(w(2.4) + phase);
    return { sx: 1 + 0.03 * step, sy: 1 - 0.03 * step, rot: 4 * DEG * Math.sin(w(1.2) + phase), ox: 0, oy: 0 };
  }
  if (type === 'spitter') {
    return { sx: 1, sy: 1 + 0.03 * Math.sin(w(0.8) + phase), rot: 0, ox: 0, oy: 0 };
  }
  return { ...IDENTITY };
}
