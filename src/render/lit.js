// Things in a shaft of light. Each image has brighter versions, one for each step of light, painted once and kept: adding
// light onto a crowd on every frame, or painting the hero anew, cost more than all the rest of the frame. Their colours are
// multiplied, so black stays black and the outlines are not lost. Browser only.
export const LIGHT_STEPS = 5;
const GAIN = 0.62; // how much brighter the full light makes things
const PAINT_MOST = 3; // new images a frame: until its own is ready, a thing takes the one of the nearest darker step

// The hero's are in two flat tones with a cut edge between them, as the light comes from his upper right.
const LIT = [66, 88, 82]; // toward the light: the higher, the brighter his colours get
const DIM = [30, 42, 41]; // the rest of him
const EDGE = [0.5, 0.52];

const kept = new WeakMap(); // image -> its lit versions
const heroKept = new WeakMap();
let left = PAINT_MOST;

// light: 0..1 -> 0 (none) to LIGHT_STEPS.
export const lightStep = (light) => Math.max(0, Math.min(LIGHT_STEPS, Math.round(light * LIGHT_STEPS)));

export function newLitFrame() {
  left = PAINT_MOST;
}

function versions(map, c) {
  let all = map.get(c);
  if (!all) map.set(c, all = []);
  return all;
}

function copy(c) {
  const out = document.createElement('canvas');
  out.width = c.width;
  out.height = c.height;
  const { spriteW, spriteH, padX, padTop, padBottom } = c; // a puppet's frame carries its box
  Object.assign(out, { spriteW, spriteH, padX, padTop, padBottom });
  out.getContext('2d').drawImage(c, 0, 0);
  return out;
}

// The image c in that light, 0..1.
export function litImage(c, light) {
  const step = lightStep(light);
  if (step === 0 || typeof document === 'undefined') return c;
  const all = versions(kept, c);
  if (all[step]) return all[step];
  if (left > 0) {
    left--;
    return paintLit(c, step);
  }
  for (let k = step - 1; k > 0; k--) if (all[k]) return all[k];
  return c;
}

// Paints c in that step of light, unless it was; returns it.
export function paintLit(c, step) {
  const all = versions(kept, c);
  if (!all[step]) {
    const out = copy(c);
    const g = out.getContext('2d');
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (GAIN * step) / LIGHT_STEPS;
    g.drawImage(c, 0, 0);
    all[step] = out;
  }
  return all[step];
}

// The piece c of the hero in that step of light. facing: -1 when he is drawn mirrored.
export function litPiece(c, step, facing = 1) {
  if (!c || step <= 0) return c;
  const all = versions(heroKept, c);
  const key = step * 2 + (facing < 0 ? 1 : 0);
  return all[key] ??= paintPiece(c, step / LIGHT_STEPS, facing);
}

function paintPiece(c, k, facing) {
  const out = copy(c);
  const g = out.getContext('2d');
  const { width: w, height: h } = c;
  const rgb = (tone) => `rgb(${tone.map((v) => Math.round(v * k)).join(', ')})`;
  // Every piece has the box of the whole puppet, so the edge runs straight across all of them.
  const tones = g.createLinearGradient(w * (0.5 + 0.22 * facing), h * 0.1, w * (0.5 - 0.22 * facing), h);
  tones.addColorStop(EDGE[0], rgb(LIT));
  tones.addColorStop(EDGE[1], rgb(DIM));
  g.globalCompositeOperation = 'color-dodge';
  g.fillStyle = tones;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(c, 0, 0);
  return out;
}
