// Game over and victory screen: the run's numbers, then Retry (focused) or Title.
import { make, button, formatTime } from './dom.js';

let layer = null;

function row(label, value) {
  const r = make('div', 'ag-row');
  r.append(make('span', null, label), make('span', null, value));
  return r;
}

// stats.extra: [label, value] pairs after Kills (Boss Rush adds its mode and fight time here).
export function mount(root, { stats, onRetry, onTitle, victory = false }) {
  unmount();
  const retry = button('ag-btn', 'Retry', onRetry);
  layer = make('div', 'ag-layer');
  layer.append(
    victory
      ? make('h1', 'ag-h1 ag-win', 'The Abyss Blinks')
      : make('h1', 'ag-h1 ag-lose', 'Consumed'),
    make('div', 'ag-panel'),
    make('div', 'ag-stack'),
  );
  layer.children[1].append(
    row('Time', formatTime(stats.time)),
    row('Level', String(stats.level)),
    row('Kills', String(stats.kills)),
    ...(stats.extra ?? []).map(([label, value]) => row(label, value)),
  );
  layer.lastChild.append(retry, button('ag-btn', 'Title', onTitle));
  root.append(layer);
  retry.focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
