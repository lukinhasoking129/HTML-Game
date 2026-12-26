// Square root of the area ratio to 1920x1080: 1 at Full HD, and a phone in either orientation gets the same scale.
export const computeZoom = (w, h) => Math.min(1.5, Math.max(0.6, Math.sqrt((w * h) / (1920 * 1080))));

// XP gems are drawn larger than their art, most of all where the view is zoomed out (a phone, a small window).
export const gemGrowth = (zoom) => 1.25 + 1.3 * Math.min(0.4, Math.max(0, 1 - zoom));

export const createCamera = () => ({ x: 0, y: 0 });

// Exponential smoothing: frame-rate independent approach to the target.
export function followCamera(cam, tx, ty, dt, k = 10) {
  const a = 1 - Math.exp(-k * dt);
  cam.x += (tx - cam.x) * a;
  cam.y += (ty - cam.y) * a;
}

// World-space rectangle visible on screen, centred on the camera.
export function visibleRect(cam, viewW, viewH, zoom) {
  const hw = viewW / (2 * zoom);
  const hh = viewH / (2 * zoom);
  return { x0: cam.x - hw, y0: cam.y - hh, x1: cam.x + hw, y1: cam.y + hh };
}
