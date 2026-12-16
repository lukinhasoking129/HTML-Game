// Pose of each paper puppet (crawler, flyer, brute, spitter). Pure: no DOM, no Math.random, runs in Node.
// puppetPose(type, t, phase, state) -> { body: { dx, dy, rot }, parts: { [part id]: { dx, dy, rot } } }
//   t: seconds; phase: the enemy's offset in radians (0..2π);
//   state = { moving, windup, hurtT, reducedMotion }:
//     windup: false/0 = no wind-up; a number 0..1 = how much of the 0.3 s wind-up has passed; true = all of it;
//     hurtT: seconds left of the hit (HURT_TIME right after the hit, 0 without a hit).
// Units: dx/dy in the enemy's viewBox units; rot in radians, positive = clockwise on screen.
// Everything is in the sprite's frame facing right: whoever draws it mirrors it with the facing.
// Applying it: the body turns around the root part's pivot and moves the whole puppet. Each part first follows its
// parent's pose (turning around the parent's pivot), then turns around its own pivot. Each step is
// translate(pivot + d) · rotate(rot) · translate(-pivot). A zero pose is the sprite as drawn.
const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const frac = (x) => x - Math.floor(x);

// Each pose repeats after PUPPET_PERIOD[type] seconds, for any state (all frequencies are whole multiples of 1/period).
export const PUPPET_PERIOD = { crawler: 1.28, flyer: 1 / 3, brute: 2.4, spitter: 1 };
export const HURT_TIME = 0.15;

const PARTS = {
  crawler: ['spikes', 'leg_l_low', 'leg_l_mid', 'leg_l_high', 'leg_r_low', 'leg_r_mid', 'leg_r_high', 'shell', 'head'],
  flyer: ['tail', 'wing_l', 'wing_r', 'torso'],
  brute: ['leg_mid', 'leg_l', 'leg_r', 'trunk', 'arm_l', 'arm_r'],
  spitter: ['leg_back', 'leg_l', 'leg_r', 'spout', 'sac', 'head'],
};

// The part that gets shaken on a hit: the most exposed one. Hits also recoil the body backwards and tilt it.
// recoil is in viewBox units (a fraction of the height), amp in radians.
const HURT = {
  crawler: { recoil: 0.04 * 55, shake: 'head', amp: 10 * DEG },
  flyer: { recoil: 0.04 * 60, shake: 'wing_r', amp: 14 * DEG },
  brute: { recoil: 0.025 * 180, shake: 'arm_r', amp: 6 * DEG }, // heavy: recoils less
  spitter: { recoil: 0.04 * 70, shake: 'spout', amp: 12 * DEG },
};

// The body's push and turn from a hit, written into out (the caller reuses it). A hit moves only the body, so a puppet
// drawn as a baked frame needs nothing else from the pose.
export function hurtBody(type, hurtT, reducedMotion, out) {
  const k = Math.max(0, Math.min(1, hurtT / HURT_TIME)); // 1 at the hit, 0 when it ends
  const m = reducedMotion ? 0.35 : 1;
  out.dx = k > 0 ? -HURT[type].recoil * k * m : 0;
  out.dy = 0;
  out.rot = k > 0 ? -3 * DEG * k * m : 0;
  return out;
}

export function puppetPose(type, t, phase = 0, state = {}) {
  const { moving = false, windup = false, hurtT = 0, reducedMotion = false } = state;
  const pose = { body: { dx: 0, dy: 0, rot: 0 }, parts: {} };
  const names = PARTS[type];
  if (!names) return pose;
  for (const n of names) pose.parts[n] = { dx: 0, dy: 0, rot: 0 };
  const tt = t + (phase / TAU) * PUPPET_PERIOD[type];
  const m = reducedMotion ? 0.35 : 1;
  const w = windup === true ? 1 : Math.max(0, Math.min(1, +windup || 0));
  POSES[type](pose.parts, tt, moving, m, w);
  hurtBody(type, hurtT, reducedMotion, pose.body);

  const k = Math.max(0, Math.min(1, hurtT / HURT_TIME)); // 1 at the hit, 0 when it ends
  if (k > 0 && !reducedMotion) {
    const h = HURT[type];
    pose.parts[h.shake].rot += h.amp * k * Math.sin(TAU * 40 * hurtT + 0.5);
  }
  return pose;
}

// A leg (or tail) lifts in the fraction `air` of the cycle: rises 0..1..0 in the air and sweeps -1 -> 1 in the air
// (forward); on the ground it sweeps 1 -> -1 while planted, and the body passes over it.
function step(s, air) {
  if (s < air) {
    const u = s / air;
    return { lift: Math.sin(Math.PI * u), sweep: -Math.cos(Math.PI * u) };
  }
  return { lift: 0, sweep: 1 - (2 * (s - air)) / (1 - air) };
}

const POSES = {
  // Tripod gait, like an insect: one tripod of legs in the air at a time, with the body rocking and the head trailing.
  // With the body still, it only breathes.
  crawler(P, t, moving, m) {
    const CYCLE = 0.32;
    const LEGS = { leg_l_low: [-1, 0], leg_l_mid: [-1, 1], leg_l_high: [-1, 0],
      leg_r_low: [1, 1], leg_r_mid: [1, 0], leg_r_high: [1, 1] }; // [side, tripod]
    const b = Math.sin((TAU * t) / 1.28);
    if (!moving) {
      P.shell.dy = -0.35 * m * (0.5 - 0.5 * b);
      P.head.rot = 1 * DEG * m * b;
      return;
    }
    const w = (TAU * t) / CYCLE;
    for (const [n, [side, tripod]] of Object.entries(LEGS)) {
      const { lift, sweep } = step(frac(t / CYCLE + 0.5 * tripod), 0.5);
      P[n] = { rot: -side * 22 * DEG * lift * m, dx: 2.2 * sweep * m, dy: -1.2 * lift * m };
    }
    P.shell = { rot: (4 * DEG + 1.5 * DEG * Math.sin(w)) * m, dx: 0, dy: -0.9 * Math.abs(Math.sin(w)) * m };
    P.head = { rot: 2 * DEG * Math.sin(w - 0.8) * m, dx: 0, dy: 0.4 * Math.abs(Math.sin(w - 0.8)) * m };
    P.spikes = { rot: -2.5 * DEG * Math.sin(w - 1.2) * m, dx: 0, dy: 0 };
  },

  // Flaps the wings around the shoulders and bobs in the air: the body rises on the downstroke; the tail sways at half
  // the rate. Hovering (still) it flaps slowly and little.
  flyer(P, t, moving, m) {
    const hz = moving ? 6 : 3;
    const amp = (moving ? 22 : 3) * DEG * m;
    const w = TAU * hz * t;
    const f = Math.sin(w) + 0.25 * Math.sin(2 * w + 0.6); // fast upstroke, fuller downstroke
    P.wing_l.rot = amp * f; // positive = the left wing's tip goes up
    P.wing_r.rot = -0.92 * amp * (Math.sin(w - 0.25) + 0.25 * Math.sin(2 * w + 0.1)); // a little later and smaller
    const bob = (moving ? 2.2 : 0.6) * m;
    P.torso.dy = bob * Math.cos(w); // wings going down (cos < 0) = body rising
    P.torso.rot = (moving ? 5 * DEG : 0) * m + 1.5 * DEG * m * Math.sin(TAU * 3 * t);
    P.tail.rot = (moving ? 10 : 3) * DEG * m * Math.sin(TAU * 3 * t - 1);
  },

  // Heavy, slow step: one leg lifts at a time (35% of the cycle in the air). The trunk sinks suddenly at each footfall
  // and rises slowly, leaning toward the leg that stayed on the ground; the arms swing and drop late.
  brute(P, t, moving, m) {
    const CYCLE = 1.2;
    const breath = 0.5 - 0.5 * Math.cos((TAU * t) / 2.4);
    if (!moving) {
      P.trunk.dy = 1.2 * m * breath;
      P.arm_l.rot = -1 * DEG * m * breath;
      P.arm_r.rot = 1 * DEG * m * breath;
      return;
    }
    const AIR = 0.35;
    for (const [n, side, phase, a] of [['leg_l', -1, 0, 1], ['leg_r', 1, 0.5, 1], ['leg_mid', 0, 0.5, 0.6]]) {
      const { lift, sweep } = step(frac(t / CYCLE + phase), AIR);
      P[n] = { rot: -side * 7 * DEG * lift * m, dx: 3.5 * sweep * a * m, dy: -10 * lift * a * m };
    }
    // h: time since the last footfall, in half cycles (the left foot lands at 0.35 of the cycle, the right at 0.85)
    const sink = (h) => (h < 0.25 ? Math.sin((Math.PI / 2) * (h / 0.25)) : 0.5 + 0.5 * Math.cos((Math.PI * (h - 0.25)) / 0.75));
    const h = frac(2 * (t / CYCLE - AIR));
    const s0 = frac(t / CYCLE);
    P.trunk.dy = 7 * sink(h) * m;
    P.trunk.rot = 3 * DEG * Math.cos(TAU * (s0 - AIR / 2)) * m; // leans toward the leg that stayed on the ground
    const lag = sink(frac(h - 0.08));
    P.arm_l = { rot: 4 * DEG * Math.sin(TAU * s0 + 1) * m, dx: 0, dy: 1.5 * lag * m };
    P.arm_r = { rot: 3 * DEG * Math.sin(TAU * s0 + 1) * m, dx: 0, dy: 1.5 * lag * m };
  },

  // Crawls on three stilt legs (one at a time) and swells: the sac rises and the spout and head move away from it.
  // Before a shot it shrinks (sinks), leans back, cocks the spout up and shakes.
  spitter(P, t, moving, m, w) {
    const CYCLE = 0.5;
    const sw = Math.max((moving ? 1 : 0.6) * (0.5 - 0.5 * Math.cos(TAU * t)), w); // swelling, once per second
    const walk = moving ? (1 - 0.7 * w) * m : 0;
    for (const [n, side, phase] of [['leg_l', -1, 0], ['leg_back', 0, 1 / 3], ['leg_r', 1, 2 / 3]]) {
      const { lift, sweep } = step(frac(t / CYCLE + phase), 0.3);
      P[n] = { rot: -side * 6 * DEG * lift * walk, dx: 2.5 * sweep * walk, dy: -3.5 * lift * walk };
    }
    const tremor = Math.sin(TAU * 20 * t);
    P.sac = {
      dx: (0.5 * tremor - 2) * w * m, // pushed backwards
      dy: (-1.2 * sw + 4 * w) * m - 0.8 * walk * Math.abs(Math.sin((Math.PI * 3 * t) / CYCLE)), // 3 footfalls per cycle
      rot: (moving ? 3 * DEG * (1 - w) : 0) * m - 12 * DEG * w * m,
    };
    P.spout = { dx: 0.8 * sw * m, dy: -0.8 * sw * m, rot: (-5 * DEG * sw - 8 * DEG * w + 2 * DEG * w * Math.sin(TAU * 20 * t + 1)) * m };
    P.head = { dx: (-0.8 * sw - 1 * w) * m, dy: (0.6 * sw + 1 * w) * m, rot: 0 };
  },
};
