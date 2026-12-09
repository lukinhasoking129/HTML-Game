export const computeZoom = (w, h) => Math.min(1.5, Math.max(0.75, Math.min(w, h) / 1080));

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
