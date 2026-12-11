// Menu focus for keyboard and gamepad: moves between the usable buttons under a screen, wrapping at the ends.

// A button can take focus when it is enabled and rendered (display:none gives no client rects).
function usable(b) {
  return !b.disabled && (b.getClientRects ? b.getClientRects().length > 0 : true);
}

// Depth-first walk, so buttons inside panels and rows are found.
function buttonsIn(el, out = []) {
  for (const c of Array.from(el.children ?? [])) {
    if (c.tagName?.toUpperCase() === 'BUTTON') {
      if (usable(c)) out.push(c);
    } else {
      buttonsIn(c, out);
    }
  }
  return out;
}

// dir: 'prev' or 'next'. With nothing focused, next takes the first button and prev the last.
export function moveFocus(root, dir) {
  const list = buttonsIn(root);
  if (list.length === 0) return null;
  const i = list.indexOf(document.activeElement);
  const step = dir === 'prev' ? -1 : 1;
  const at = i === -1 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length;
  list[at].focus();
  return list[at];
}
