// Opening screen: the logo and a prompt that pulses. The first key, click or tap calls onStart once; main.js calls press() for a pad button.
import { make } from './dom.js';

let layer = null;
let stopListening = null;
let pressStart = null; // set while the screen is up; cleared on unmount so onStart cannot run twice
const ACTIVATE_KEYS = new Set(['Enter', 'NumpadEnter', 'Space']);

// coarse = the main pointer is a touch screen, so the prompt says "Tap" instead of "Click".
export function mount(root, { onStart, coarse = false }) {
  unmount();
  const logo = make('img', 'ag-logo');
  logo.src = 'assets/logo.svg';
  logo.alt = 'Abyss Gazer';
  const heading = make('h1', 'ag-logo-h1');
  heading.append(logo);
  const prompt = make('p', 'ag-start-prompt', coarse ? 'Tap to start' : 'Click or press any key');
  prompt.setAttribute('role', 'status'); // screen readers announce the prompt when the screen appears

  layer = make('div', 'ag-layer ag-start');
  layer.append(heading, prompt);
  root.append(layer);

  const start = () => {
    unmount();
    onStart();
  };
  // Enter and Space would also press the button that has the focus once the title opens, so their default action is cancelled.
  const startKey = (e) => {
    if (ACTIVATE_KEYS.has(e.code)) e.preventDefault();
    start();
  };
  document.addEventListener('keydown', startKey);
  document.addEventListener('pointerdown', start);
  stopListening = () => {
    document.removeEventListener('keydown', startKey);
    document.removeEventListener('pointerdown', start);
  };
  pressStart = start;
}

// A pad button (A, B or Start) on this screen.
export function press() {
  pressStart?.();
}

export function unmount() {
  stopListening?.();
  stopListening = null;
  pressStart = null;
  layer?.remove();
  layer = null;
}
