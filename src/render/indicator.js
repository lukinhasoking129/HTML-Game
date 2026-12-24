// Screen-edge arrow for a target that is off screen. Pure: works in CSS px of the view.
// Returns null when the target is on screen; otherwise the point margin px inside the view's edge on the
// ray from the view centre to the target, and the angle that turns an arrow to face the target.
// pad (CSS px) widens the on-screen box, so a big sprite counts as on screen while any of its body shows.
// top (CSS px) is the margin at the top edge, where a HUD may need more room than the other edges.
export function offscreenArrow(target, cam, view, margin = 40, pad = 0, top = margin) {
  const cx = view.w / 2;
  const cy = view.h / 2;
  const dx = (target.x - cam.x) * view.zoom;
  const dy = (target.y - cam.y) * view.zoom;
  if (Math.abs(dx) <= cx + pad && Math.abs(dy) <= cy + pad) return null;
  const kx = dx === 0 ? Infinity : (cx - margin) / Math.abs(dx);
  const ky = dy === 0 ? Infinity : (cy - (dy < 0 ? Math.min(top, cy) : margin)) / Math.abs(dy);
  const k = Math.min(kx, ky); // the nearer inset edge along the ray
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}
