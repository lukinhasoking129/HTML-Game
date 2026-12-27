const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];

const SCROLL_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']); // the browser scrolls with these

const any = (down, codes) => codes.some((c) => down.has(c)) ? 1 : 0;

// Pure: movement vector from held keys. y grows downward (W/ArrowUp = -1). Length is at most 1.
export function keysToVector(down) {
  let x = any(down, RIGHT) - any(down, LEFT);
  let y = any(down, DOWN) - any(down, UP);
  const len = Math.hypot(x, y);
  if (len > 0) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

// Browser only: call createKeyboard in the page, not at import time.
// claims(code) says whether the game takes a scroll key now; otherwise a page that holds the game in a frame scrolls under it.
export function createKeyboard(target = window, claims = () => false) {
  const down = new Set();
  const pressed = new Set(); // presses not yet consumed

  const onDown = (e) => {
    if (SCROLL_KEYS.has(e.code) && claims(e.code)) e.preventDefault();
    if (!down.has(e.code) && !e.repeat) pressed.add(e.code); // held keys repeat: not a new press
    down.add(e.code);
  };
  const onUp = (e) => down.delete(e.code);
  const onBlur = () => down.clear(); // avoid stuck keys when focus leaves the page

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);

  return {
    down,
    vector: () => keysToVector(down),
    consume(code) {
      if (!pressed.has(code)) return false;
      pressed.delete(code);
      return true;
    },
    dispose() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}
