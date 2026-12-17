// Menu focus for keyboard and gamepad: moves between the usable controls under a screen, wrapping at the ends.
// Controls are buttons, sliders (range inputs), checkboxes and rows marked tabindex="0".

// A control can take focus when it is enabled and rendered (display:none gives no client rects).
function usable(b) {
  return !b.disabled && (b.getClientRects ? b.getClientRects().length > 0 : true);
}

function isControl(c) {
  const tag = c.tagName?.toUpperCase();
  return tag === 'BUTTON' || (tag === 'INPUT' && (c.type === 'range' || c.type === 'checkbox')) || c.getAttribute?.('tabindex') === '0';
}

// Depth-first walk, so controls inside panels and rows are found.
function controlsIn(el, out = []) {
  for (const c of Array.from(el.children ?? [])) {
    if (isControl(c)) {
      if (usable(c)) out.push(c);
    } else {
      controlsIn(c, out);
    }
  }
  return out;
}

// Left and right on a focused slider: moves its value by `step` (0 to 100 for these sliders) and sends the same
// input event a mouse drag sends. Returns false when the focused element is not a slider, so the caller moves focus.
export function nudgeRange(el, dir, step = 5) {
  if (el?.type !== 'range') return false;
  const next = Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + (dir === 'prev' ? -step : step)));
  el.value = String(next);
  el.dispatchEvent(new Event('input'));
  return true;
}

// dir: 'prev' or 'next'. With nothing focused, next takes the first control and prev the last.
export function moveFocus(root, dir) {
  const list = controlsIn(root);
  if (list.length === 0) return null;
  const i = list.indexOf(document.activeElement);
  const step = dir === 'prev' ? -1 : 1;
  const at = i === -1 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length;
  list[at].focus();
  return list[at];
}
