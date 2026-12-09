// Title screen: logo, Play button and the controls hint. The world behind it stays idle.
import { make, button } from './dom.js';

let layer = null;

export function mount(root, { onPlay }) {
  unmount();
  const play = button('ag-btn ag-btn-big', 'Play', onPlay);
  const top = make('div', 'ag-title-top');
  top.append(
    make('h1', 'ag-h1', 'Abyss Gazer'),
    make('p', 'ag-tagline', 'Survive the abyss. Stare back.'),
  );
  const bottom = make('div', 'ag-title-bottom');
  bottom.append(play, make('p', 'ag-hint', 'WASD / Arrows to move · Esc to pause'));
  layer = make('div', 'ag-layer ag-title');
  layer.append(top, make('div'), bottom); // the empty middle row keeps the hero visible

  root.append(layer);
  play.focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
