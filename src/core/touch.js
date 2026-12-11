// Floating joystick maths, kept apart from the DOM so node can test it.

// Pure: the push vector from where the finger landed. Length is at most 1; inside the dead zone it is 0.
export function joystickVector(origin, point, radius = 60, deadzone = 0.15) {
  let x = (point.x - origin.x) / radius;
  let y = (point.y - origin.y) / radius;
  const len = Math.hypot(x, y);
  if (len < deadzone) return { x: 0, y: 0 };
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

// Pure: may the joystick start here? Portrait (taller than wide): anywhere. Landscape: left half only.
// y is not needed by the rule; it stays in the signature so callers pass the full point.
export function inJoystickZone(x, y, w, h) {
  return h > w || x < w / 2;
}
