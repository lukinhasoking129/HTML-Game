// Pause screen: Resume, Settings and Quit. Esc and P are handled in main.js.
import { make, button } from './dom.js';

let layer = null;

export function mount(root, { onResume, onSettings, onQuit }) {
  unmount();
  const resume = button('ag-btn', 'Resume', onResume);
  layer = make('div', 'ag-layer');
  layer.append(
    make('h1', 'ag-h1', 'Paused'),
    make('div', 'ag-stack'),
  );
  layer.lastChild.append(resume, button('ag-btn', 'Settings', onSettings), button('ag-btn', 'Quit', onQuit));
  root.append(layer);
  resume.focus();
}

export function unmount() {
  layer?.remove();
  layer = null;
}
