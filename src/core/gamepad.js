// Gamepad reading. Pure except pollPad, which only reads navigator.getGamepads().

// Standard Gamepad mapping: A 0, B 1, Start 9, D-pad up/down/left/right 12-15.
const DPAD = { up: 12, down: 13, left: 14, right: 15 };

const pressed = (pad, i) => pad.buttons?.[i]?.pressed === true;

// Axis value, or 0 when the browser gives something that is not a finite number.
function axis(pad, i) {
  const v = pad.axes?.[i];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

// Inside the dead zone it is 0; outside, rescaled so a full tilt still reaches 1.
function rescale(v, deadzone) {
  const m = Math.abs(v);
  if (m < deadzone) return 0;
  return Math.sign(v) * Math.min(1, (m - deadzone) / (1 - deadzone));
}

// Pure: one frame of a pad. `null` (unplugged) reads as nothing pressed and no movement.
export function readPad(pad, deadzone = 0.2) {
  if (!pad) return { x: 0, y: 0, a: false, b: false, start: false, up: false, down: false, left: false, right: false };
  const ax = rescale(axis(pad, 0), deadzone);
  const ay = rescale(axis(pad, 1), deadzone);
  const dx = Number(pressed(pad, DPAD.right)) - Number(pressed(pad, DPAD.left));
  const dy = Number(pressed(pad, DPAD.down)) - Number(pressed(pad, DPAD.up));
  // The stick wins when it is tilted; otherwise the D-pad moves.
  const x = ax !== 0 ? ax : dx;
  const y = ay !== 0 ? ay : dy;
  return {
    x,
    y,
    a: pressed(pad, 0),
    b: pressed(pad, 1),
    start: pressed(pad, 9),
    up: y < 0,
    down: y > 0,
    left: x < 0,
    right: x > 0,
  };
}

// The first connected pad, or null. Browsers list empty slots as null.
export function pollPad() {
  const pads = globalThis.navigator?.getGamepads?.() ?? [];
  for (const p of pads) if (p) return p;
  return null;
}

const REPEAT_FIRST = 0.35; // seconds held before the second step
const REPEAT_EVERY = 0.12; // seconds between steps after that

export function createRepeat() {
  return { t: 0, next: 0, wasHeld: false };
}

// Menu key repeat: fires on press, again after 0.35 s, then every 0.12 s while held.
// Fires at most once per call, and the next step counts from the last fire, so a stall does not burst.
export function repeatFire(state, held, dt) {
  if (!held) {
    state.wasHeld = false;
    return false;
  }
  if (!state.wasHeld) {
    state.wasHeld = true;
    state.t = 0;
    state.next = REPEAT_FIRST;
    return true;
  }
  state.t += dt;
  if (state.t < state.next) return false;
  state.next = state.t + REPEAT_EVERY;
  return true;
}
