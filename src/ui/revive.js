// The offer to come back after a death, for an ad. Declining goes on to the death scene.
import { make, button } from './dom.js';

const SETTLE_MS = 600; // the hero has just died in a fight: a key or a tap meant for it must not answer

let layer = null;

// canWatch: an ad is ready. notice: what went wrong with the last try.
export function mount(root, { canWatch = true, notice = null, onWatch, onDecline }) {
  unmount();
  const shownAt = performance.now();
  const answer = (fn) => () => { if (performance.now() - shownAt >= SETTLE_MS) fn(); };
  const watch = button('ag-btn ag-ad', 'Watch ad: revive', answer(onWatch));
  watch.disabled = !canWatch;
  const decline = button('ag-btn', 'No thanks', answer(onDecline));
  const stack = make('div', 'ag-stack');
  if (notice) {
    const line = make('p', 'ag-notice', notice);
    line.setAttribute('role', 'status');
    stack.append(line);
  }
  stack.append(watch, decline);
  layer = make('div', 'ag-layer ag-revive');
  layer.append(
    make('h2', 'ag-h2', 'One more chance'),
    make('p', 'ag-revive-text', 'Watch a short ad to come back with half your life and push the foes away. Once per run.'),
    stack,
  );
  root.append(layer);
  (canWatch ? watch : decline).focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
