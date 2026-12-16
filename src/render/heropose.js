// Pose of the hero (The Watcher) as a paper puppet. Pure: no canvas and no Math.random, runs in Node.
// heroPuppetPose(t, state) -> { body: { dx, dy, rot }, parts: { [part id]: { dx, dy, rot } } }
//   t: seconds of hero animation;
//   state = { moving, swipeT, hurtT, reducedMotion }:
//     swipeT: seconds since the Claw Swipe fired (0 to 0.25 = swipe in progress; negative or >= 0.25 = no swipe);
//     hurtT: seconds left of the hit taken (0.15 right after the hit, 0 without a hit).
// Units: dx/dy in the hero's viewBox (100 high = 64 px in the game); rot in radians, positive = clockwise on screen.
// Everything is in the sprite's frame facing right: whoever draws it mirrors it with the facing.
// Applying it: the body turns around the root part's pivot (cloak) and moves the whole puppet. Each part first follows
// its parent's pose (turning around the parent's pivot), then turns around its own pivot. Each step is
// translate(pivot + d) · rotate(rot) · translate(-pivot). A zero pose is the sprite as drawn.
const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const frac = (x) => x - Math.floor(x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

// Breathing = 2 s; full step = 0.5 s (4 steps per period). Every frequency is a whole multiple of 1/HERO_PERIOD.
export const HERO_PERIOD = 2;
export const HERO_HURT_TIME = 0.15;
export const SWIPE_TIME = 0.25; // the claw swipe
const WALK_CYCLE = 0.5;

export const HERO_PARTS = ['lining', 'foot_l', 'foot_mid', 'foot_r', 'cloak', 'arm', 'claw', 'head'];
// The feet take alternate steps, a third of a cycle apart (same side and step values as hero.json).
export const HERO_FEET = { foot_l: { side: -1, step: 0 }, foot_mid: { side: 0, step: 1 / 3 }, foot_r: { side: 1, step: 2 / 3 } };

// Foot that lifts at fraction `air` of the cycle: rises 0..1..0 in the air and sweeps -1 -> 1 in the air (forward);
// on the ground it sweeps 1 -> -1 while planted, and the body passes over it.
function step(s, air) {
  if (s < air) {
    const u = s / air;
    return { lift: Math.sin(Math.PI * u), sweep: -Math.cos(Math.PI * u) };
  }
  return { lift: 0, sweep: 1 - (2 * (s - air)) / (1 - air) };
}

// Swipe profile, u = 0..1: -1 = arm fully drawn back, +0.8 = arm fully forward; 0 at the start and the end.
// 0..0.4 draws back (0.1 s); 0.4..0.75 sweeps forward (~0.09 s); 0.75..1 returns to rest.
function swipeProfile(u) {
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.4) return -ease(u / 0.4);
  if (u < 0.75) return -1 + 1.8 * ease((u - 0.4) / 0.35);
  return 0.8 * (1 - ease((u - 0.75) / 0.25));
}

export function heroPuppetPose(t, state = {}) {
  const { moving = false, swipeT = -1, hurtT = 0, reducedMotion = false } = state;
  const pose = { body: { dx: 0, dy: 0, rot: 0 }, parts: {} };
  for (const n of HERO_PARTS) pose.parts[n] = { dx: 0, dy: 0, rot: 0 };
  const P = pose.parts;
  const m = reducedMotion ? 0.35 : 1;
  const breath = 0.5 - 0.5 * Math.cos((TAU * t) / HERO_PERIOD); // 0..1..0 every 2 s

  if (!moving) {
    P.cloak.dy = -0.5 * m * breath;               // the chest rises a little
    P.head.dy = -0.3 * m * breath;                // and the head follows a bit later (above the cloak)
    P.head.rot = 1 * DEG * m * Math.sin(TAU * (t / HERO_PERIOD - 0.12));
    P.cloak.rot = 0.6 * DEG * m * Math.sin(TAU * (t / HERO_PERIOD - 0.05));
    P.arm.rot = 1.2 * DEG * m * breath;
    P.claw.rot = 1.5 * DEG * m * Math.sin(TAU * (t / HERO_PERIOD - 0.2));
    for (const [n, f] of Object.entries(HERO_FEET)) P[n].rot = 1.2 * DEG * m * Math.sin(TAU * (t / HERO_PERIOD + f.step)); // tips sway
  } else {
    const w = (TAU * t) / WALK_CYCLE; // one step cycle per 0.5 s
    for (const [n, f] of Object.entries(HERO_FEET)) {
      const { lift, sweep } = step(frac(t / WALK_CYCLE + f.step), 0.3);
      P[n] = { rot: (-f.side * 16 + (f.side === 0 ? 10 : 0)) * DEG * lift * m, dx: 4 * sweep * m, dy: -6.5 * lift * m };
    }
    // No bounce: the body neither rises nor drops. It leans forward a little, and the cloak hem swings
    // (the lining moves with it, as its child); the head and the arm come late.
    P.cloak.rot = (2 * DEG + 3.6 * DEG * Math.sin(w - 0.9)) * m;
    P.cloak.dx = 0.8 * Math.sin(w - 0.9) * m;
    P.cloak.dy = -0.4 * Math.abs(Math.sin(w / 2)) * m;
    P.head.rot = 3.4 * DEG * Math.sin(w - 1.9) * m;
    P.head.dy = 0.3 * Math.sin(w - 1.9) * m;
    P.arm.rot = 4 * DEG * Math.sin(w - 1.4) * m;
    P.claw.rot = 5 * DEG * Math.sin(w - 2.1) * m;
  }

  // Claw Swipe: the arm draws back and the claw sweeps forward in 0.25 s. The claw (the arm's child) turns around the
  // wrist a bit more than the arm, and the body leans into the swipe.
  const u = swipeT / SWIPE_TIME;
  if (swipeT >= 0 && u < 1) {
    const s = swipeProfile(u), ms = reducedMotion ? 0.4 : 1;
    P.arm.rot += 34 * DEG * s * ms;
    P.arm.dx += 4.5 * s * ms;
    P.arm.dy += -1.2 * Math.max(0, -s) * ms;    // drawing back lifts the elbow
    P.claw.rot += 44 * DEG * s * ms;
    P.cloak.rot += 3 * DEG * s * ms;
    P.cloak.dx += 1.2 * s * ms;
    P.head.rot += 2 * DEG * s * ms;
  }

  const k = clamp01(hurtT / HERO_HURT_TIME); // 1 at the hit, 0 when it ends
  if (k > 0) {
    pose.body.dx -= 3.2 * k * m;
    pose.body.rot -= 3 * DEG * k * m;
    if (!reducedMotion) {
      const shake = Math.sin(TAU * 40 * hurtT + 0.5) * k;
      P.head.rot += 8 * DEG * shake;
      P.claw.rot += 10 * DEG * shake;
      P.cloak.rot += 2 * DEG * shake;
    }
  }
  return pose;
}

// Pose of a passive's tentacle tip (its entry in hero.json): it repeats the step of its parent foot, `delay` (a fraction
// of the cycle) later, and turns around its own pivot. It does not follow the foot.
export function tipPose(t, state = {}, tip) {
  const { moving = false, reducedMotion = false } = state;
  const m = reducedMotion ? 0.35 : 1;
  const phase = HERO_FEET[tip.parent].step - (tip.delay ?? 0);
  if (!moving) return { dx: 0, dy: 0, rot: 1.2 * DEG * m * Math.sin(TAU * (t / HERO_PERIOD + phase)) };
  const { lift, sweep } = step(frac(t / WALK_CYCLE + phase), 0.3);
  return { dx: 4 * sweep * m, dy: -6.5 * lift * m, rot: (-tip.side * 16 + (tip.side === 0 ? 10 : 0)) * DEG * lift * m };
}
