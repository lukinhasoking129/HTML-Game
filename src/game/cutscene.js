import { CUTSCENES } from '../data/cutscenes.js';

// Pure timeline: cutsceneAt(id, t) says what to draw at time t (seconds) of a cutscene.
const TRANS = 0.45; // ink and fade changes between shots
const END = 0.5; // fade to black at the end of a scene
const CAP_IN = 0.3; // a caption waits this long, then types out
const CAP_OUT = 0.4; // and fades out over the last part of its shot
const CHARS_PER_S = 32;
const REST = { dx: 0, dy: 0, alpha: 1, scale: 1 };

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (k) => k * k * (3 - 2 * k);
const mix = (a, b, e) => a + (b - a) * e;

function tween(pair, e) {
  const out = {};
  for (const key of Object.keys(pair.from)) out[key] = mix(pair.from[key], pair.to[key], e);
  return out;
}

export function cutsceneLength(id) {
  return CUTSCENES[id].shots.reduce((sum, shot) => sum + shot.dur, 0);
}

export function layersOf(id) {
  return [...new Set(CUTSCENES[id].shots.flatMap((shot) => shot.layers.map((layer) => layer.src)))];
}

// f is the position in the shot (0..1); span limits the motion to part of the shot.
function layerAt(layer, f) {
  const from = { ...REST, ...layer.from };
  const to = { ...from, ...layer.to };
  const [a, b] = layer.span ?? [0, 1];
  const e = smooth(clamp01((f - a) / (b - a)));
  return { src: layer.src, depth: layer.depth, ...tween({ from, to }, e) };
}

export function cutsceneAt(id, t, reducedMotion = false) {
  const shots = CUTSCENES[id].shots;
  const total = cutsceneLength(id);
  const time = Math.min(Math.max(t, 0), total);

  // Stops on the last shot at the end, so its start is the total minus its length.
  let start = 0;
  let index = 0;
  while (index < shots.length - 1 && time >= start + shots[index].dur) {
    start += shots[index].dur;
    index++;
  }
  const shot = shots[index];
  const next = shots[index + 1];
  const local = Math.min(Math.max(time - start, 0), shot.dur);
  const f = local / shot.dur;
  const e = smooth(f);

  // Ink and fade. With reducedMotion an ink change becomes a plain fade.
  const inKind = reducedMotion && shot.in === 'ink' ? 'fade' : shot.in;
  const outKind = !next ? 'end' : reducedMotion && next.in === 'ink' ? 'fade' : next.in;
  const down = 1 - clamp01(local / TRANS);
  const up = clamp01((local - (shot.dur - TRANS)) / TRANS);
  const upEnd = clamp01((local - (shot.dur - END)) / END);
  const ink = reducedMotion ? 0 : Math.max(shot.in === 'ink' ? down : 0, next?.in === 'ink' ? up : 0);
  const fade = Math.max(inKind === 'fade' ? down : 0, outKind === 'fade' ? up : outKind === 'end' ? upEnd : 0);

  const caption = shot.caption;
  const captionAlpha = caption === null ? 0 : clamp01(Math.min(local / CAP_IN, (shot.dur - local) / CAP_OUT));
  const chars = caption === null ? 0 : Math.min(caption.length, Math.max(0, Math.floor((local - CAP_IN) * CHARS_PER_S)));

  let shake = 0;
  if (shot.shake && !reducedMotion) {
    const [at, len, amp] = shot.shake;
    if (local >= at) shake = amp * (1 - clamp01((local - at) / len));
  }

  const eyes = shot.eyes ? tween(shot.eyes, e) : null;
  if (eyes) eyes.count = Math.round(eyes.count);

  return {
    done: t >= total,
    index,
    local,
    dur: shot.dur,
    camera: tween(shot.camera, reducedMotion ? 0 : e),
    layers: shot.layers.map((layer) => layerAt(layer, f)),
    eyes,
    caption,
    chars,
    captionAlpha,
    ink,
    fade,
    shake,
    tint: shot.tint ? mix(shot.tint[0], shot.tint[1], e) : 0,
    logo: shot.logo ? mix(shot.logo[0], shot.logo[1], e) : 0,
  };
}
