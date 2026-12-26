// Pose of The Matriarch as a paper puppet, per boss stage. Pure: no canvas, no Math.random, no DOM; runs in Node.
// bossPuppetPose(t, state) -> { body: {dx,dy,rot}, sink, parts: { [part id]: {dx,dy,rot,sx,sy} } }
//   t: seconds (global clock). state = { stage, stageT, stageDur, prevStage, emerging, moving, hurtT, hurtSide, reducedMotion }:
//     stage: 'pause' | 'sweepWarn' | 'sweep' | 'broodPrep' | 'slamWarn' | 'slamRing' | 'burrowSink' | 'burrowWarn'
//            (no stage = still, all-zero pose);
//     stageT: seconds since the stage began; stageDur: its length (ai.dur in the boss AI);
//     prevStage: the stage before the pause (the pause undoes what the attack left);
//     emerging: true on the slamRing that follows burrowWarn (she rises out of the ground);
//     hurtT: seconds left of the hit (HURT_TIME right after it); hurtSide: -1 hit from the left of the sprite, 1 from the right.
//   sink: fraction of the body below the ground line (0 = out, 1 = buried). The drawer clips everything below the ground
//   line when sink > 0; the body already drops by body.dy (sink × ALTURA).
// Units: dx/dy in viewBox units; rot in radians, positive = clockwise; sx/sy = scale around the pivot.
// The sprite faces right (the drawer mirrors it with the facing). Nothing here changes time, area or damage.
// Applying: body turns around the root pivot (bulb); each part first follows its parent's pose, then its own:
// translate(pivot + d) · rotate(rot) · scale(sx, sy) · translate(-pivot).
const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const frac = (x) => x - Math.floor(x);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = (x) => { const u = clamp(x); return u * u * (3 - 2 * u); }; // eases 0..1

export const PUPPET_PERIOD = 3.2; // pose(t) = pose(t + PERIOD) with any state
export const HURT_TIME = 0.15;
// Art height: ground line (281.35, in enemy-matriarch.json) minus the art's top (-42.73, measured from the art).
// The JSON has the ground but not the top, so this stays a constant.
export const ALTURA = 324.07;
// Nominal stage lengths, used only when stageDur is missing.
export const DUR = { pause: 1.2, sweepWarn: 1.3, sweep: 1.2, broodPrep: 0.7, slamWarn: 1.45, slamRing: 0.35, burrowSink: 0.5, burrowWarn: 1.45 };
export const PARTS = ['back_l', 'back_r', 'crown', 'sickle', 'bulb', 'front_l', 'front_mid', 'front_r', 'eye'];
// Tentacles on the ground: side, group (step 0 or 0.5, alternating from left to right) and reach.
const LEGS = { back_l: [-1, 0, 0.8], front_l: [-1, 0.5, 1], front_mid: [0, 0, 1], front_r: [1, 0.5, 1], back_r: [1, 0, 0.8] };
const FRONT = ['front_l', 'front_mid', 'front_r'];
const CYCLE = 1.6; // one full step of both groups
const SLAM_DOWN = 0.1; // the sickle falls in 0.1 s
// Sickle: rises with the base of the tentacle (dy) and turns only a little, so it does not hide behind the crown; falls turning outwards.
const RAISE = { rot: 8 * DEG, dy: -30 }, DROP = { rot: -24 * DEG, dy: 5 };
const EMERGE = 0.28; // the shortest slamRing (the faster attack cycles): the rise fits any cycle

// Tentacle that lifts in the fraction `air` of the cycle: rises 0..1..0; sweeps -1 -> 1 in the air and 1 -> -1 on the ground.
function step(s, air) {
  if (s < air) { const u = s / air; return { ergue: Math.sin(Math.PI * u), varre: -Math.cos(Math.PI * u) }; }
  return { ergue: 0, varre: 1 - (2 * (s - air)) / (1 - air) };
}

// The part the hit shakes, by side: left = sickle, right = back tentacle, middle = crown.
const HURT_PART = (side) => (side < 0 ? 'sickle' : side > 0 ? 'back_r' : 'crown');

export function bossPuppetPose(t, state = {}) {
  const { stage = null, stageT = 0, prevStage = null, emerging = false, moving = false, hurtT = 0, hurtSide = 0, reducedMotion = false } = state;
  const pose = { body: { dx: 0, dy: 0, rot: 0 }, sink: 0, parts: {} };
  for (const n of PARTS) pose.parts[n] = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  const P = pose.parts;
  const m = reducedMotion ? 0.35 : 1;
  const dur = state.stageDur > 0 ? state.stageDur : DUR[stage] ?? 1;
  const T = Math.max(0, stageT), u = clamp(T / dur);

  // pause: walk (or breathe) and undo what the last attack left
  if (stage === 'pause') {
    const fade = sm(T / 0.3) * (1 - sm((T - (dur - 0.2)) / 0.2)); // starts and ends at zero, so the next stage starts still
    if (moving) walk(P, t, fade * m);
    else {
      const b = 0.5 - 0.5 * Math.cos((TAU * t) / PUPPET_PERIOD); // breathes slowly: the bulb rises and falls ~1 unit
      P.bulb.dy = 1.0 * m * b * fade;
      P.crown.rot = 0.6 * DEG * m * b * fade;
    }
    if (prevStage === 'sweep') raiseBulb(P, 1 - sm(T / 0.35), 0, m);
    if (prevStage === 'broodPrep') brood(P, 1 - sm(T / 0.4), m);
    if (prevStage === 'slamRing') { const r = 1 - sm(T / 0.6); P.sickle.rot = DROP.rot * r; P.sickle.dy = DROP.dy * r; }
  }

  // sweep: the bulb rises and the eye grows in the warning; the beam shakes
  // After a sweep the bulb is still up, so the second warning starts there instead of dropping and rising again.
  if (stage === 'sweepWarn') raiseBulb(P, prevStage === 'sweep' ? 1 : sm(u), 0, m);
  if (stage === 'sweep') {
    const trem = sm(T / 0.12) * (1 - sm((T - (dur - 0.12)) / 0.12));
    raiseBulb(P, 1, trem, m, t);
  }

  // brood: the bulb swells and the front tentacles open (the pause after it deflates them)
  if (stage === 'broodPrep') brood(P, sm(u), m);

  // slam: the sickle rises slowly in the warning and falls fast on the blow; the body hits the ground
  if (stage === 'slamWarn') {
    const e = sm(u);
    P.sickle.rot = RAISE.rot * e * m;
    P.sickle.dy = RAISE.dy * e * m;
    P.bulb.dy = -2 * e * m; P.bulb.rot = -1.5 * DEG * e * m;
    P.crown.rot = -2 * DEG * e * m;
    for (const n of FRONT) P[n].dy = 2 * e * m; // they plant on the ground
  }
  if (stage === 'slamRing') {
    const q = sm(T / SLAM_DOWN);
    const fromRot = emerging ? 0 : RAISE.rot * m, fromDy = emerging ? 0 : RAISE.dy * m;
    P.sickle.rot = fromRot + (DROP.rot - fromRot) * q;
    P.sickle.dy = fromDy + (DROP.dy - fromDy) * q;
    // the body hits: a jolt down that is over before 0.26 s
    const imp = Math.sin(Math.PI * clamp((T - 0.08) / 0.18));
    pose.body.dy += 5 * imp * m;
    P.crown.rot += 3 * DEG * imp * m * Math.sin(TAU * 2.5 * (T - 0.08));
    const pre = emerging ? 0 : 1 - q; // what the warning left (bulb raised) is undone by the blow
    P.bulb.dy += -2 * pre * m; P.bulb.rot += -1.5 * DEG * pre * m;
    P.crown.rot += -2 * DEG * pre * m;
    for (const n of FRONT) P[n].dy += 2 * pre * m;
    if (emerging) emerge(P, pose, u * dur / EMERGE);
  }

  // burrow: sinks below the ground line, crown last; sunk = out of sight
  if (stage === 'burrowSink') {
    const s = sm(u);
    pose.sink = s;
    pose.body.dy = s * ALTURA;
    if (!reducedMotion) { P.crown.dy = -0.05 * ALTURA * Math.sin(Math.PI * u); P.crown.rot = 4 * DEG * Math.sin(TAU * 3 * u) * Math.sin(Math.PI * u); }
    for (const n of Object.keys(LEGS)) P[n].rot = -LEGS[n][0] * 12 * DEG * Math.sin(Math.PI * u) * m; // the tips curl in
  }
  if (stage === 'burrowWarn') { pose.sink = 1; pose.body.dy = ALTURA; }

  // hit taken: recoils a little and the nearest part shakes
  const k = clamp(hurtT / HURT_TIME);
  if (k > 0) {
    pose.body.dx -= 2.5 * k * m;
    pose.body.rot -= 1.5 * DEG * k * m;
    if (!reducedMotion) P[HURT_PART(hurtSide)].rot += 9 * DEG * k * Math.sin(TAU * 40 * hurtT + 0.5);
  }
  return pose;
}

// Walk: two groups of tentacles that alternate, the bulb sways at each footfall, the crown and sickle follow late.
function walk(P, t, a) {
  const w = (TAU * t) / CYCLE;
  for (const [n, [side, group, reach]] of Object.entries(LEGS)) {
    const { ergue, varre } = step(frac(t / CYCLE + group), 0.4);
    P[n].rot = -side * 9 * DEG * ergue * reach * a;
    P[n].dy = -9 * ergue * reach * a;
    P[n].dx = 5 * varre * reach * a;
  }
  const bob = 0.5 - 0.5 * Math.cos(2 * w); // two footfalls per cycle
  P.bulb.dy = 3 * bob * a;
  P.bulb.rot = 2.2 * DEG * Math.sin(w) * a;
  P.crown.rot = 3 * DEG * Math.sin(w - 1) * a;
  P.crown.dy = -1.2 * Math.abs(Math.sin(w - 1)) * a;
  P.sickle.rot = 3.5 * DEG * Math.sin(w - 0.6) * a;
  P.eye.dy = 0.6 * Math.sin(2 * w - 0.5) * a;
}

// Warning and beam of the sweep: r = how far the bulb is raised (0..1), trem = tremor (0..1).
function raiseBulb(P, r, trem, m, t = 0) {
  P.bulb.dy = -9 * r * m;
  P.bulb.rot = 0;
  P.eye.sx = 1 + 0.16 * r * m; P.eye.sy = 1 + 0.16 * r * m;
  P.crown.dy = -3 * r * m; P.crown.rot = 2 * DEG * r * m;
  for (const n of FRONT) P[n].dy = 3 * r * m; // the body rises: the feet stay
  if (trem > 0 && m === 1) {
    const s = Math.sin(TAU * 25 * t), c = Math.cos(TAU * 30 * t + 1);
    P.bulb.dx += 1.6 * s * trem; P.bulb.dy += 1.4 * c * trem; P.bulb.rot += 0.9 * DEG * s * trem;
    P.eye.dx += 0.8 * c * trem;
    P.crown.rot += 1.5 * DEG * Math.sin(TAU * 30 * t) * trem;
    P.sickle.rot += 1.2 * DEG * c * trem;
    for (const n of Object.keys(LEGS)) P[n].rot += 0.8 * DEG * s * trem;
  }
}

// Brood: b = 0..1 swelling.
function brood(P, b, m) {
  P.bulb.sx = 1 + 0.10 * b * m; P.bulb.sy = 1 + 0.12 * b * m;
  P.bulb.dy = 2 * b * m;
  P.crown.dy = -3 * b * m;
  P.front_l.rot = 9 * DEG * b * m; P.front_l.dx = -5 * b * m;
  P.front_r.rot = -9 * DEG * b * m; P.front_r.dx = 5 * b * m;
  P.front_mid.sx = 1 + 0.07 * b * m; P.front_mid.dy = 2 * b * m;
  P.back_l.rot = 5 * DEG * b * m; P.back_r.rot = -5 * DEG * b * m;
}

// Emerge (slamRing after burrowWarn): rises out of the ground, the crown a little ahead of the rest.
function emerge(P, pose, ts) {
  const v = clamp(ts); // 0..1 of the rise
  const e = 1 - sm(v);
  pose.sink = e;
  pose.body.dy += e * ALTURA;
  P.crown.dy += -0.05 * ALTURA * Math.sin(Math.PI * v); // the crown leaves first
  for (const n of Object.keys(LEGS)) P[n].rot += LEGS[n][0] * 10 * DEG * Math.sin(Math.PI * v);
}

// Her death, t seconds of real time after it: she swells and shakes until the eye bursts, drops, and goes flat into her
// own puddle. Null once nothing is left of the body. Pieces only tip and sink: they never spin.
export const DEATH = { burst: 0.42, fall: 0.62, down: 1.05, melt: 1.2, gone: 2.3 };
export function bossDeathPose(t, still = false) {
  if (t >= DEATH.gone) return null;
  const pose = { body: { dx: 0, dy: 0, rot: 0 }, sink: 0, parts: {} };
  for (const n of PARTS) pose.parts[n] = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };
  const P = pose.parts;
  const swell = sm(t / DEATH.burst);
  const pop = t < DEATH.burst ? 0 : Math.exp(-(t - DEATH.burst) * 9); // the jolt of the burst
  const up = t < DEATH.burst ? swell : 1 - sm((t - DEATH.burst) / 0.2);
  const fall = clamp((t - DEATH.fall + 0.1) / (DEATH.down - DEATH.fall)) ** 2; // it drops faster and faster
  const melt = sm((t - DEATH.melt) / (DEATH.gone - DEATH.melt));
  const trem = still ? 0 : up * (t < DEATH.burst ? 1 : 0.4);
  const s = Math.sin(TAU * 23 * t), c = Math.cos(TAU * 29 * t);
  pose.body.dx = 2.6 * s * trem;
  P.bulb.sx = 1 + 0.1 * up + 0.12 * pop + 0.14 * fall + 0.2 * melt;
  P.bulb.sy = (1 + 0.12 * up - 0.16 * pop) * (1 - 0.34 * fall) * (1 - 0.6 * melt);
  P.bulb.dy = -16 * up + 82 * fall + 150 * melt;
  P.bulb.rot = (1.5 * s * trem + 7 * fall) * DEG;
  P.eye.sx = P.eye.sy = 1 + 0.3 * up;
  P.crown.sy = 1 / P.bulb.sy ** 0.8; // bone does not go soft
  P.crown.rot = (3 * c * trem - 5 * pop + 13 * fall) * DEG;
  P.crown.dy = -10 * up + 16 * fall;
  P.sickle.rot = (26 * up * DEG) + (-62 * fall) * DEG;
  P.sickle.dy = -8 * up + 62 * fall + 175 * melt;
  P.sickle.dx = -14 * fall;
  for (const [n, [side, , reach]] of Object.entries(LEGS)) {
    P[n].rot = side * (9 * up * (1 + 0.25 * s) - 17 * fall) * DEG * reach;
    P[n].dx = side * 20 * fall * reach;
    P[n].dy = 20 * fall + 105 * melt;
    P[n].sy = 1 - 0.2 * fall - 0.3 * melt;
  }
  return pose;
}
