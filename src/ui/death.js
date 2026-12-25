// The hero's death and the start of a run: the line that says what killed him, if any, over the scene. Enter, Space, Escape,
// a click or a tap skips it once skipAfter seconds have passed; the movement keys never do, because the player holds them.
import { make } from './dom.js';
import { DEATH_SKIP_AFTER } from '../game/herodeath.js';

const SKIP_KEYS = new Set(['Enter', 'NumpadEnter', 'Space', 'Escape']);

let layer = null;
let elapsed = 0;
let skipNow = null;
let stopListening = null;

export function mount(root, { cause = null, skipAfter = DEATH_SKIP_AFTER, onDone }) {
  unmount();
  elapsed = 0;
  layer = make('div', 'ag-layer ag-death');
  if (cause) {
    const line = make('p', 'ag-death-cause', cause);
    line.setAttribute('role', 'status');
    layer.append(line);
  }
  root.append(layer);

  const skip = () => {
    if (!layer || elapsed < skipAfter) return;
    unmount();
    onDone();
  };
  const onKey = (e) => {
    if (!SKIP_KEYS.has(e.code)) return;
    e.preventDefault(); // the same press must not click Retry
    if (!e.repeat) skip();
  };
  document.addEventListener('keydown', onKey);
  layer.addEventListener('click', skip); // not pointerdown: the end of that tap would land on the game over buttons
  stopListening = () => document.removeEventListener('keydown', onKey);
  skipNow = skip;
}

// A pad button (A, B or Start) during the scene.
export function press() {
  skipNow?.();
}

// t: real seconds since the scene began.
export function update(t) {
  elapsed = t;
}

export function unmount() {
  stopListening?.();
  stopListening = null;
  skipNow = null;
  layer?.remove();
  layer = null;
}
