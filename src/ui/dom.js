// Small DOM helpers shared by the UI screens. Text always goes in through textContent.

export function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function button(cls, label, onClick) {
  const b = make('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

// Seconds to m:ss.
export function formatTime(seconds) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
