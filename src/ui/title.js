// Title screen: logo, Play button and the controls hint. The world behind it stays idle.
import { make, button } from './dom.js';

let layer = null;

export function mount(root, { onPlay }) {
  unmount();
  const play = button('ag-btn ag-btn-big', 'Play', onPlay);
  layer = make('div', 'ag-layer');
  layer.append(
    make('h1', 'ag-h1', 'Abyss Gazer'),
    make('p', 'ag-tagline', 'Survive the abyss. Stare back.'),
    play,
    make('p', 'ag-hint', 'WASD / Arrows to move · Esc to pause'),
  );
  root.append(layer);
  play.focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
