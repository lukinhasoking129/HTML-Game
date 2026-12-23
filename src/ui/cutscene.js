// Cutscene screen: the caption, the logo and a Skip button over the game canvas. Any key, click or tap skips it once the first 0.5 s have passed.
// The caption types out letter by letter in the bottom band (bar px, CSS); a screen reader gets the whole sentence once, from a hidden live span.
import { make } from './dom.js';

const SKIP_AFTER = 0.5; // seconds: input before this is ignored, so the press that opened the scene does not skip it
const CANCEL_KEYS = new Set(['Enter', 'NumpadEnter', 'Space', 'Escape']); // their default action is cancelled, as on the opening screen

let layer = null;
let logo = null;
let caption = null;
let live = null; // screen-reader text: the whole sentence, set once per caption
let stopListening = null;
let skipNow = null; // set while the scene is up; cleared on unmount so onDone cannot run after the scene closes
let lastCaption = null;
let elapsed = 0;

export function mount(root, { onDone }) {
  unmount();
  elapsed = 0;
  lastCaption = null;

  logo = make('img', 'ag-cutscene-logo');
  logo.src = 'assets/logo.svg';
  logo.alt = 'Abyss Gazer';
  logo.style.opacity = '0';
  caption = make('p', 'ag-cutscene-caption');
  caption.setAttribute('aria-hidden', 'true'); // the sentence is read through `live`, not letter by letter
  const skipButton = make('button', 'ag-btn ag-cutscene-skip', 'Skip');
  skipButton.type = 'button';
  live = make('span', 'ag-sr-only');
  live.setAttribute('aria-live', 'polite');

  layer = make('div', 'ag-layer ag-cutscene');
  layer.append(logo, caption, skipButton, live);
  root.append(layer);

  // A pointerdown on the Skip button reaches the document too; the flag makes the second call a no-op.
  let finished = false;
  const skip = () => {
    if (finished || elapsed < SKIP_AFTER) return;
    finished = true;
    unmount();
    onDone();
  };
  const onKey = (e) => {
    if (CANCEL_KEYS.has(e.code)) e.preventDefault();
    skip();
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', skip);
  skipButton.addEventListener('click', skip);
  stopListening = () => {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerdown', skip);
  };
  skipNow = skip;
}

// A pad button (A, B or Start) during the scene.
export function press() {
  skipNow?.();
}

// The current frame: state comes from cutsceneAt, t is the scene time in seconds, bar the letterbox height in CSS px.
export function update(state, t, { bar } = {}) {
  elapsed = t;
  if (!layer) return;
  const text = state.caption ?? '';
  if (text !== lastCaption) {
    live.textContent = text;
    lastCaption = text;
  }
  caption.textContent = state.caption ? state.caption.slice(0, state.chars) : '';
  caption.style.opacity = state.captionAlpha;
  logo.style.opacity = state.logo;
  // The caption band sits right under the picture: as tall as the bar, at most 120 px (tall portrait bars).
  if (bar != null) {
    const band = Math.min(bar, 120);
    caption.style.height = `${band}px`;
    caption.style.bottom = `${bar - band}px`;
  }
}

export function unmount() {
  stopListening?.();
  stopListening = null;
  skipNow = null;
  layer?.remove();
  layer = null;
  logo = null;
  caption = null;
  live = null;
}
