// Hit-stop and slow motion timers, counted in real seconds. Pure logic: no DOM, no canvas.

const EPS = 1e-9; // float dust left after subtracting frame times, so 18 steps of 1/60 end the slow-mo
const SLOW_SCALE = 0.25;

export function createTimeFx() {
  return { freeze: 0, slow: 0, cool: 0 };
}

// Hit-stop: freezes game time for s seconds. Repeated calls do not add up, and a new one
// is ignored for s + 0.2 s, so a crowd cannot freeze the game for long.
export function hitstop(tf, s = 0.04) {
  if (tf.cool > EPS) return;
  tf.freeze = Math.max(tf.freeze, s);
  tf.cool = s + 0.2;
}

// Slow motion: runs game time at 0.25x for s real seconds.
export function slowmo(tf, s = 0.3) {
  tf.slow = Math.max(tf.slow, s);
}

export function isSlow(tf) {
  return tf.slow > EPS;
}

// Time scale for this real frame: 0 while frozen, 0.25 in slow motion, 1 otherwise.
// Decides first, then consumes realDt from the active timer. Freeze wins over slow.
export function tickTime(tf, realDt) {
  tf.cool = Math.max(0, tf.cool - realDt); // cooldown runs in real time, even while frozen
  if (tf.freeze > EPS) {
    tf.freeze -= realDt;
    return 0;
  }
  if (tf.slow > EPS) {
    tf.slow -= realDt;
    return SLOW_SCALE;
  }
  return 1;
}
