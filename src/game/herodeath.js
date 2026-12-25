// The hero's death and his coming into a run, which is the same scene backwards: the blow lands, the picture freezes on him
// and on what killed him, and the abyss takes him; a new run starts with the abyss giving him back.
// Pure logic: no DOM, no canvas. render/herodeath.js draws what deathScene and riseScene return.

// Seconds since the death. The blow finishes landing first (see SETTLE); then nothing moves until `freeze`.
export const DEATH = { veil: 0.35, freeze: 1.6, shut: 1.85, sunk: 2.55, swallow: 2.1, black: 2.75, eye: 2.65, eyeEnd: 3.5, end: 3.6 };
export const DEATH_STILL = { fade: 2.3, end: 2.5 }; // reduced motion: the frozen picture only darkens
export const DEATH_SKIP_AFTER = 1; // the keys still held or hammered from the fight must not skip it
export const DEATH_BEATS = [0.75, 1.3]; // heartbeats in the silence of the freeze

// Seconds of game time that still pass after the hit, so the freeze shows the blow and not the moment before it:
// the Matriarch is still under the floor when her burrow hits, and her sickle is still up when the slam does.
const SETTLE = { burrow: 0.3, slam: 0.15 };
const SETTLE_SPEED = 0.6; // and they pass in slow motion

// Seconds of the start of a run: the abyss blinks in the dark, its ink draws back into a pool, he comes up out of it and
// flings the arms of his mantle open. A Retry starts at `retry` and runs faster, so dying often costs no waiting.
export const RISE = { eye: 0.1, eyeEnd: 1.05, ink: 0.95, pool: 1.5, up: 1.3, out: 1.9, fling: 1.95, pull: 2.1, dry: 2.05, end: 2.7, retry: 0.95, retrySpeed: 2 };
export const RISE_ZOOM = 2.4; // the camera starts this much closer, and draws back to the game's distance after the arms open
export const RISE_STILL = 0.8; // reduced motion: the arena only comes out of the dark
export const RISE_SKIP_AFTER = 0.3;

const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => { const u = clamp(v); return u * u * (3 - 2 * u); };

// Game seconds in the real step dt that ends at t.
export function settleTime(death, t, dt) {
  const total = SETTLE[death?.by] ?? 0;
  const at = (s) => Math.min(total, Math.max(0, s) * SETTLE_SPEED);
  return at(t) - at(t - dt);
}

// Lets the blow finish: only what is drawn moves. Nobody is hurt and no attack goes to its next stage.
export function settleDeath(world, dt) {
  for (const e of world.enemies.items) e.flash = 0; // a white flash would stay on for the whole freeze
  if (dt <= 0) return;
  for (let i = world.effects.length - 1; i >= 0; i--) {
    const fx = world.effects[i];
    fx.t += dt;
    if (fx.t >= fx.life) world.effects.splice(i, 1);
  }
  const ai = world.boss?.ai;
  if (ai) ai.t = Math.max(1e-3, ai.t - dt);
}

// What to show t seconds after the death, everything from 0 to 1:
// veil: how dark the rest of the scene is; push: how far the picture has moved in; arms: how far his mantle has closed
// over him; sink: how deep he is; swallow: how much of the screen the ink covers; black: the scene is all covered;
// eye: how far the abyss's blink has gone, or null; dark: the plain fade of reduced motion; pool: how big the ink under him is;
// fling: how far his arms have flung open; shut: his own eye is closed; blow: the burst of the hit behind him;
// pull: how far the camera has drawn back at the start of a run.
const NOTHING = { veil: 0, push: 0, arms: 0, sink: 0, swallow: 0, black: false, eye: null, dark: 0, pool: 0, fling: 0, shut: false, blow: 0, pull: 0, done: false };
export function deathScene(t, still = false) {
  const D = DEATH;
  const veil = ease(t / D.veil);
  if (still) {
    const dark = clamp((t - D.freeze) / (DEATH_STILL.fade - D.freeze));
    return { ...NOTHING, veil, blow: 1, black: dark >= 1, dark, done: t >= DEATH_STILL.end };
  }
  const arms = clamp((t - D.freeze) / (D.shut - D.freeze));
  return {
    ...NOTHING,
    veil,
    push: 1 - (1 - clamp(t / D.freeze)) ** 3,
    arms,
    pool: 1 - (1 - arms) ** 2,
    shut: arms >= 1,
    blow: (0.6 + 0.4 * veil) * (1 - arms),
    sink: clamp((t - D.shut) / (D.sunk - D.shut)) ** 1.6,
    swallow: clamp((t - D.swallow) / (D.black - D.swallow)) ** 2.2,
    black: t >= D.black,
    eye: t >= D.eye && t < D.eyeEnd ? (t - D.eye) / (D.eyeEnd - D.eye) : null,
    done: t >= D.end,
  };
}

// The scene time of the start, `real` seconds after it began.
export const riseTime = (real, retry) => (retry ? RISE.retry + real * RISE.retrySpeed : real);

// The same picture at time t of the start of a run.
export function riseScene(t, still = false) {
  const R = RISE;
  if (still) return { ...NOTHING, dark: 1 - clamp(t / RISE_STILL), done: t >= RISE_STILL };
  const between = (a, b) => clamp((t - a) / (b - a));
  return {
    ...NOTHING,
    black: t < R.ink,
    eye: t >= R.eye && t < R.eyeEnd ? between(R.eye, R.eyeEnd) : null,
    swallow: (1 - between(R.ink, R.pool)) ** 2.2,
    veil: 1 - ease(between(R.fling, R.pull + 0.1)),
    pull: ease(between(R.pull, R.end)),
    pool: 1 - ease(between(R.dry, R.end)),
    sink: (1 - between(R.up, R.out)) ** 1.6,
    arms: 1,
    fling: between(R.fling, R.end),
    shut: t < R.fling,
    done: t >= R.end,
  };
}
