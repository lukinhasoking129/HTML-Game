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

// Pure: may the joystick start here? Anywhere on the w x h area except the blocked rectangles (HUD buttons).
// x, y and the blocked rectangles share one origin, the top-left of the area.
export function inJoystickZone(x, y, w, h, blocked = []) {
  if (x < 0 || y < 0 || x > w || y > h) return false;
  return !blocked.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
}
