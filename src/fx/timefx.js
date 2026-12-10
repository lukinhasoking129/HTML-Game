// Hit-stop and slow motion timers, counted in real seconds. Pure logic: no DOM, no canvas.

const EPS = 1e-9; // float dust left after subtracting frame times, so 18 steps of 1/60 end the slow-mo
const HIT_DUR = 0.12;
const HIT_COOLDOWN = 0.2;
const SLOW_DUR = 0.3;
const SLOW_SCALE = 0.25;

export function createTimeFx() {
  return { hit: 0, hitDur: 0, slow: 0, slowDur: 0, cool: 0 };
}

// Hit-stop: time eases back from 0 to 1 over s seconds (ease-out: scale = 1 - (1 - u)^2, so it
// loses s / 3 of game time and arrives at full speed with no jolt). Repeated calls do not add up,
// and a new one is ignored for s + 0.2 s, so a crowd cannot freeze the game for long.
export function hitstop(tf, s = HIT_DUR) {
  if (tf.cool > EPS) return;
  tf.hit = s;
  tf.hitDur = s;
  tf.cool = s + HIT_COOLDOWN; // cool >= hit always, so a new hit-stop never overlaps the old one
}

// Slow motion: time eases from 1 down to SLOW_SCALE over s real seconds. A call while it runs
// keeps the ramp where it is and only extends it to the longer remaining time.
export function slowmo(tf, s = SLOW_DUR) {
  const active = tf.slow > EPS;
  const elapsed = active ? tf.slowDur - tf.slow : 0;
  tf.slow = Math.max(active ? tf.slow : 0, s);
  tf.slowDur = elapsed + tf.slow;
}

// EPS: slow-mo with less than 1e-9 s left counts as over (float dust, not real time).
export function isSlow(tf) {
  return tf.slow > EPS;
}

function smoothstep(u) {
  return u * u * (3 - 2 * u);
}

// Time scale for this real frame: the lower of hit-stop and slow motion.
// Hit-stop reads its progress before this frame's realDt is used up (so the first frame is 0)
// and eases out (1 - (1 - u)^2); slow motion reads it after, so its first frame is already a bit
// below 1. Cooldown runs in real time.
export function tickTime(tf, realDt) {
  tf.cool = Math.max(0, tf.cool - realDt);

  let hitScale = 1;
  if (tf.hit > EPS) {
    const u = (tf.hitDur - tf.hit) / tf.hitDur;
    hitScale = 1 - (1 - u) * (1 - u);
    tf.hit -= realDt;
  }

  let slowScale = 1;
  if (tf.slow > EPS) {
    tf.slow -= realDt;
    const u = Math.min(1, (tf.slowDur - tf.slow) / tf.slowDur);
    slowScale = 1 - (1 - SLOW_SCALE) * smoothstep(u);
  }

  return Math.min(hitScale, slowScale);
}
