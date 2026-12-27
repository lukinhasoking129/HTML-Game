import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { keysToVector, createKeyboard } from '../src/core/input.js';

test('KeyD gives (1,0)', () => {
  assert.deepEqual(keysToVector(new Set(['KeyD'])), { x: 1, y: 0 });
});

test('diagonal W+D has length 1', () => {
  const v = keysToVector(new Set(['KeyW', 'KeyD']));
  assert.ok(Math.abs(Math.hypot(v.x, v.y) - 1) <= 1e-9);
});

test('opposite keys cancel to (0,0)', () => {
  assert.deepEqual(keysToVector(new Set(['KeyA', 'KeyD'])), { x: 0, y: 0 });
});

test('ArrowLeft gives (-1,0)', () => {
  assert.deepEqual(keysToVector(new Set(['ArrowLeft'])), { x: -1, y: 0 });
});

test('consume returns true once per press', () => {
  const listeners = {};
  const target = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
  };
  const kb = createKeyboard(target);
  listeners.keydown({ code: 'KeyP', repeat: false });
  assert.equal(kb.consume('KeyP'), true);
  assert.equal(kb.consume('KeyP'), false);
  kb.dispose();
});

test('a repeated keydown (held key) is not a new press', () => {
  const listeners = {};
  const target = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
  };
  const kb = createKeyboard(target);
  listeners.blur(); // focus left: the held key is no longer in down
  listeners.keydown({ code: 'Escape', repeat: true });
  assert.equal(kb.consume('Escape'), false);
  kb.dispose();
});

// On a page that holds the game in a frame, an arrow the game does not claim scrolls that page.
test('arrows and Space are kept from scrolling the page only while the game asks for them', () => {
  const listeners = {};
  const target = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
  };
  let playing = true;
  const kb = createKeyboard(target, () => playing);
  const kept = (code, repeat = false) => {
    let prevented = false;
    listeners.keydown({ code, repeat, preventDefault: () => { prevented = true; } });
    return prevented;
  };
  for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']) assert.equal(kept(code), true, code);
  assert.equal(kept('ArrowDown', true), true, 'held down');
  for (const code of ['KeyW', 'F5', 'F11', 'Tab', 'Escape']) assert.equal(kept(code), false, code);
  playing = false; // a menu: the arrows move sliders and scroll lists
  assert.equal(kept('ArrowDown'), false);
  kb.dispose();
});

// ---- Gamepad and touch ----

// Minimal DOM stand-in: focusnav.js only uses children, tagName, disabled, getClientRects, focus and document.activeElement.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.disabled = false;
    this.shown = true;
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  getClientRects() {
    return this.shown ? [{}] : [];
  }
  focus() {
    globalThis.document.activeElement = this;
  }
}

globalThis.document = { activeElement: null, createElement: (tag) => new FakeEl(tag) };

const { readPad, pollPad, createRepeat, repeatFire } = await import('../src/core/gamepad.js');
const { joystickVector, inJoystickZone } = await import('../src/core/touch.js');
const { moveFocus } = await import('../src/ui/focusnav.js');

beforeEach(() => {
  document.activeElement = null;
});

const NONE = { x: 0, y: 0, a: false, b: false, start: false, up: false, down: false, left: false, right: false };

// A pad in the Standard Gamepad layout: 17 buttons, `pressed` lists the indexes held down.
function pad({ axes = [], pressed = [] } = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) }));
  return { axes, buttons };
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

// Swaps navigator for a stub while fn runs, then puts the real one back.
function withGamepads(getGamepads, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads }, configurable: true, writable: true });
  try {
    fn();
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had);
    else delete globalThis.navigator;
  }
}

test('readPad(null) is all zero and false (controller unplugged mid-run)', () => {
  assert.deepEqual(readPad(null), NONE);
});

test('a pad with no axes or buttons reads as still', () => {
  assert.deepEqual(readPad({}), NONE);
  assert.deepEqual(readPad({ axes: [NaN, 'x'], buttons: [] }), NONE);
});

test('a stick inside the dead zone reads as nothing', () => {
  assert.deepEqual(readPad(pad({ axes: [0.15, -0.1] })), NONE);
});

test('a stick past the dead zone is rescaled so full tilt still reaches 1', () => {
  near(readPad(pad({ axes: [0.6, 0] })).x, 0.5);
  near(readPad(pad({ axes: [1, 0] })).x, 1);
  near(readPad(pad({ axes: [-1, 0] })).x, -1);
});

test('stick up is up and stick down is down (y grows downward)', () => {
  const up = readPad(pad({ axes: [0, -0.5] }));
  assert.equal(up.up, true);
  assert.equal(up.down, false);
  const down = readPad(pad({ axes: [0, 0.5] }));
  assert.equal(down.down, true);
  assert.equal(down.up, false);
});

test('D-pad sets the direction and the matching flags', () => {
  const left = readPad(pad({ pressed: [14] }));
  assert.equal(left.x, -1);
  assert.equal(left.y, 0);
  assert.equal(left.left, true);
  assert.equal(left.right, false);
  const down = readPad(pad({ pressed: [13] }));
  assert.equal(down.y, 1);
  assert.equal(down.down, true);
});

test('the stick wins over the D-pad when the stick is tilted', () => {
  const r = readPad(pad({ axes: [0.5, 0], pressed: [14] }));
  near(r.x, 0.375);
  assert.equal(r.left, false);
  assert.equal(r.right, true);
});

test('buttons: A is 0, B is 1, Start is 9', () => {
  const held = readPad(pad({ pressed: [0, 1, 9] }));
  assert.deepEqual([held.a, held.b, held.start], [true, true, true]);
  const other = readPad(pad({ pressed: [2, 3, 8] }));
  assert.deepEqual([other.a, other.b, other.start], [false, false, false]);
});

test('pollPad returns the first connected pad, skipping empty slots', () => {
  const p = pad({ axes: [0.9, 0] });
  withGamepads(() => [null, p, null], () => assert.equal(pollPad(), p));
});

test('pollPad returns null when no pad is connected', () => {
  withGamepads(() => [null, null], () => assert.equal(pollPad(), null));
});

test('pollPad returns null when the browser has no gamepad API', () => {
  withGamepads(undefined, () => assert.equal(pollPad(), null));
});

// Runs a list of [held, dt] steps through repeatFire and returns what fired.
function fires(state, steps) {
  return steps.map(([held, dt]) => repeatFire(state, held, dt));
}

test('repeat fires on press, waits 0.35 s, then fires every 0.12 s while held', () => {
  const s = createRepeat();
  // clock: press at 0, then 0.3 (t=0.3), 0.4 (t=0.4), 0.45, 0.55
  const got = fires(s, [
    [true, 0],
    [true, 0.3],
    [true, 0.1],
    [true, 0.05],
    [true, 0.1],
  ]);
  assert.deepEqual(got, [true, false, true, false, true]);
});

test('releasing resets the repeat: the next press fires at once', () => {
  const s = createRepeat();
  assert.deepEqual(fires(s, [[true, 0], [true, 0.4], [false, 0], [true, 0]]), [true, true, false, true]);
});

test('a long stall fires once and does not burst catch-up repeats', () => {
  const s = createRepeat();
  // press, then a 1 s stall: one fire, then the next one only 0.12 s after it
  assert.deepEqual(fires(s, [[true, 0], [true, 1], [true, 0], [true, 0.05], [true, 0.1]]), [
    true,
    true,
    false,
    false,
    true,
  ]);
});

test('joystickVector: the centre and a push inside the dead zone are zero', () => {
  assert.deepEqual(joystickVector({ x: 100, y: 100 }, { x: 100, y: 100 }), { x: 0, y: 0 });
  // 5 px of a 60 px radius is 0.083, inside the 0.15 dead zone
  assert.deepEqual(joystickVector({ x: 0, y: 0 }, { x: 5, y: 0 }), { x: 0, y: 0 });
});

test('joystickVector: displacement over the radius, length capped at 1', () => {
  const half = joystickVector({ x: 0, y: 0 }, { x: 30, y: 0 });
  near(half.x, 0.5);
  assert.equal(half.y, 0);
  assert.deepEqual(joystickVector({ x: 0, y: 0 }, { x: 120, y: 0 }), { x: 1, y: 0 });
  const diag = joystickVector({ x: 0, y: 0 }, { x: -100, y: 100 });
  near(Math.hypot(diag.x, diag.y), 1);
  assert.ok(diag.x < 0 && diag.y > 0);
});

test('inJoystickZone: the whole screen in portrait (375x812) and landscape (812x375)', () => {
  assert.equal(inJoystickZone(187, 5, 375, 812), true); // top middle
  assert.equal(inJoystickZone(187, 800, 375, 812), true); // bottom middle
  assert.equal(inJoystickZone(406, 5, 812, 375), true); // right half in landscape now starts a push too
  assert.equal(inJoystickZone(700, 300, 812, 375), true);
});

test('inJoystickZone: outside the area is not a zone', () => {
  assert.equal(inJoystickZone(-1, 5, 375, 812), false);
  assert.equal(inJoystickZone(376, 5, 375, 812), false);
  assert.equal(inJoystickZone(5, 813, 375, 812), false);
});

test('inJoystickZone: a point on a blocked rectangle (the pause button) is not a zone', () => {
  const pause = [{ x: 317, y: 8, w: 50, h: 50 }]; // top-right corner of 375x812
  assert.equal(inJoystickZone(342, 33, 375, 812, pause), false);
  assert.equal(inJoystickZone(317, 8, 375, 812, pause), false); // its top-left corner
  assert.equal(inJoystickZone(316, 8, 375, 812, pause), true); // one px left of it
  assert.equal(inJoystickZone(342, 33, 375, 812), true); // no blocked list: the same point is a zone
});

// States: 'ok', 'off' (disabled), 'hidden' (display none). Buttons sit one panel down, so the walk must go deeper.
function menu(...states) {
  const root = new FakeEl('div');
  const panel = new FakeEl('div');
  for (const s of states) {
    const b = new FakeEl('button');
    b.disabled = s === 'off';
    b.shown = s !== 'hidden';
    panel.append(b);
  }
  root.append(panel);
  return { root, buttons: panel.children };
}

test('moveFocus next and prev wrap and skip disabled and hidden buttons', () => {
  const { root, buttons } = menu('ok', 'off', 'ok', 'hidden', 'ok');
  assert.equal(moveFocus(root, 'next'), buttons[0]); // nothing focused: first usable
  assert.equal(moveFocus(root, 'next'), buttons[2]);
  assert.equal(moveFocus(root, 'next'), buttons[4]);
  assert.equal(moveFocus(root, 'next'), buttons[0]); // wraps to the start
  assert.equal(moveFocus(root, 'prev'), buttons[4]); // wraps to the end
  assert.equal(moveFocus(root, 'prev'), buttons[2]);
});

test('moveFocus with nothing focused: prev starts from the last button', () => {
  const { root, buttons } = menu('ok', 'ok', 'ok');
  assert.equal(moveFocus(root, 'prev'), buttons[2]);
});

test('moveFocus returns null when no button is usable', () => {
  const { root } = menu('off', 'hidden');
  assert.equal(moveFocus(root, 'next'), null);
});
