// How to play: three short lines, the first one names the controls of the device in use. "Got it" starts the run.
import { make, button } from './dom.js';

let layer = null;

const MOVE = {
  keyboard: 'WASD / Arrows to move.',
  gamepad: 'Left stick to move.',
  touch: 'Drag on the left side to move.',
};

export function mount(root, { device = 'keyboard', onDone }) {
  unmount();
  const panel = make('div', 'ag-panel');
  panel.append(
    make('p', 'ag-howto-line', MOVE[device] ?? MOVE.keyboard),
    make('p', 'ag-howto-line', 'Your weapons fire on their own.'),
    make('p', 'ag-howto-line', 'Pick up crystals to level up, then choose a card.'),
  );
  const got = button('ag-btn', 'Got it', onDone);
  layer = make('div', 'ag-layer');
  layer.append(make('h1', 'ag-h2', 'How to play'), panel, make('div', 'ag-stack'));
  layer.lastChild.append(got);
  root.append(layer);
  got.focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
