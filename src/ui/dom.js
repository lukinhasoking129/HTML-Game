// Small DOM helpers shared by the UI screens. Text always goes in through textContent.

export function make(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

// Interface sounds: main.js plugs the audio engine in here; the default is silence.
let uiSound = () => {};
export function setUiSound(fn) {
  uiSound = fn;
}

export function sound(id, rate) {
  uiSound(id, rate);
}

export function button(cls, label, onClick) {
  const b = make('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', (e) => {
    uiSound('click');
    onClick(e);
  });
  // Only keyboard focus makes a sound; a mouse click already sounded.
  b.addEventListener('focus', () => {
    if (b.matches(':focus-visible')) uiSound('focus');
  });
  return b;
}

// Seconds to m:ss.
export function formatTime(seconds) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
