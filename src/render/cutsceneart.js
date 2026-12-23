// Cutscene art: reads each layer SVG's viewBox, loads it as an image, and rasterizes it once at the pixel size it is shown at.
import { loadImage } from './sprites.js';

const MAX_SIDE = 4096; // no raster canvas gets a side longer than this
const MAX_PX_PER_UNIT = 1.75; // a layer is at most this sharp: at full close-up sharpness one scene took over 400 MB

// The viewBox of an SVG text as stage units: { x, y, w, h }.
export function parseViewBox(svgText) {
  const m = /viewBox\s*=\s*["']([^"']+)["']/.exec(svgText);
  if (!m) throw new Error('SVG without viewBox');
  const [x, y, w, h] = m[1].trim().split(/[\s,]+/).map(Number);
  if (![x, y, w, h].every(Number.isFinite) || !(w > 0) || !(h > 0)) throw new Error('Bad viewBox: ' + m[1]);
  return { x, y, w, h };
}

// Loads each named layer (assets/cutscenes/<src>.svg): Map<src, { img, x, y, w, h }>.
export async function loadLayers(names) {
  const loaded = await Promise.all(names.map(async (src) => {
    const url = `assets/cutscenes/${src}.svg`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Could not load ' + url);
    const box = parseViewBox(await res.text());
    return { img: await loadImage(url), ...box };
  }));
  return new Map(names.map((src, i) => [src, loaded[i]]));
}

// Draws each loaded layer once onto its own canvas at pxPerUnit(src) device px per stage unit, within the two limits above.
// Map<src, { canvas, x, y, w, h }>; layers missing from `loaded` are left out.
export function rasterize(loaded, names, pxPerUnit, makeCanvas) {
  const out = new Map();
  for (const src of names) {
    const L = loaded.get(src);
    if (!L) continue;
    const k = Math.min(pxPerUnit(src), MAX_PX_PER_UNIT, MAX_SIDE / Math.max(L.w, L.h));
    const w = Math.max(1, Math.round(L.w * k));
    const h = Math.max(1, Math.round(L.h * k));
    const canvas = makeCanvas(w, h);
    canvas.getContext('2d').drawImage(L.img, 0, 0, w, h);
    out.set(src, { canvas, x: L.x, y: L.y, w: L.w, h: L.h });
  }
  return out;
}

// The biggest on-screen factor the layer src reaches in a scene, so its raster is sharp at its closest point.
export function maxZoom(shots, src) {
  let max = 0;
  for (const shot of shots) {
    const zooms = [shot.camera.from.zoom, shot.camera.to.zoom];
    for (const layer of shot.layers ?? []) {
      if (layer.src !== src) continue;
      const scales = [layer.from?.scale ?? 1, layer.to?.scale ?? 1];
      for (const z of zooms) {
        for (const s of scales) max = Math.max(max, (1 + (z - 1) * layer.depth) * s);
      }
    }
  }
  return max > 0 ? max : 1;
}
