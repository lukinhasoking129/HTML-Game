// The logo's entrance, once per visit, the first time the title opens: the letters fly in like cut paper, lock with a thump,
// and the eye in the A opens, looks both ways and stares back. It ends on the very picture of assets/logo.svg.
import { sound } from './dom.js';

const FIRST = 0.25;  // s: the first letter leaves
const STEP = 0.035;  // s between letters
const FLY = 0.34;    // s a letter is in the air
const LOCK = FIRST + 9 * STEP + FLY + 0.03;
const EYE = LOCK + 0.12;
export const END = EYE + 1.4;
const EYE_AT = [-79, 211]; // where the lids meet, in logo.svg units

// logo.svg draws every outline, then every shadow, then every face; then the holes of A, B, B, A, A and R; then the eye, pupil last.
export const PATHS = 51;
const HOLES = [0, 1, 1, 6, 6, 9];
export const letterOf = (path) => (path < 30 ? path % 10 : HOLES[path - 30] ?? null); // null: the eye

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
const overshoot = (x) => { const k = clamp01(x) - 1; return 1 + 2.9 * k ** 3 + 1.9 * k * k; };
const landing = (letter) => FIRST + letter * STEP + FLY * 0.65; // it touches its place, then overshoots

export function letterPose(t, letter) {
  const u = clamp01((t - FIRST - letter * STEP) / FLY);
  const away = 1 - overshoot(u);
  const a = letter * 2.4 + 0.6;
  return { shown: u > 0, dx: Math.cos(a) * 420 * away, dy: (Math.sin(a) * 200 + 330) * away, turn: (letter % 2 ? 150 : -150) * away };
}

export function eyePose(t) {
  const o = t - EYE;
  const blink = Math.min(1, Math.abs(o - 1.2) / 0.08);
  return { shown: o > 0, open: overshoot(o / 0.2) * blink, look: -7 * ease((o - 0.3) / 0.09) + 13 * ease((o - 0.58) / 0.09) - 6 * ease((o - 0.88) / 0.09) };
}

const thump = (t) => (t > LOCK && t < END ? 5.5 * Math.exp(-9 * (t - LOCK)) * Math.sin(45 * (t - LOCK)) : 0);

let played = false;

// Plays over img, which keeps its place and comes back at the end; if the file cannot be read, img simply stays.
export async function playLogoIntro(img) {
  if (played) return;
  img.style.opacity = '0';
  let svg = null;
  try {
    const text = await (await fetch(img.src)).text();
    svg = document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
  } catch {
    // The still logo below.
  }
  const paths = svg ? [...svg.querySelectorAll('path')] : [];
  img.style.opacity = '';
  if (paths.length !== PATHS || !img.isConnected) return;

  svg.setAttribute('class', 'ag-logo ag-logo-intro');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', img.alt);
  const whole = document.createElementNS(svg.namespaceURI, 'g');
  const eye = document.createElementNS(svg.namespaceURI, 'g');
  whole.append(...paths.slice(0, 36), eye);
  eye.append(...paths.slice(36));
  svg.replaceChildren(whole);
  img.replaceWith(svg);
  const centre = paths.slice(0, 10).map((p) => { const b = p.getBBox(); return [b.x + b.width / 2, b.y + b.height / 2]; });

  const cues = [
    ...centre.map((_, letter) => ({ at: landing(letter), id: 'click', rate: 0.6 - 0.025 * letter })),
    { at: LOCK, id: 'title' },
    { at: EYE, id: 'eyeOpen', rate: 1.25 },
  ];
  const draw = (t) => {
    whole.setAttribute('transform', `translate(0 ${thump(t)})`);
    const poses = centre.map((_, letter) => letterPose(t, letter));
    paths.slice(0, 36).forEach((p, i) => {
      const { shown, dx, dy, turn } = poses[letterOf(i)];
      p.setAttribute('visibility', shown ? 'visible' : 'hidden');
      p.setAttribute('transform', `translate(${dx} ${dy}) rotate(${turn} ${centre[letterOf(i)].join(' ')})`);
    });
    const { shown, open, look } = eyePose(t);
    const [x, y] = EYE_AT;
    eye.setAttribute('visibility', shown ? 'visible' : 'hidden');
    eye.setAttribute('transform', `translate(${x} ${y}) scale(1 ${Math.max(open, 0.001)}) translate(${-x} ${-y})`);
    paths.at(-1).setAttribute('transform', `translate(${look} 0)`);
  };

  let t = 0;
  let last = null;
  const frame = (now) => {
    if (!svg.isConnected) return; // the title closed
    played = true;
    t += last == null ? 0 : Math.min((now - last) / 1000, 0.05); // a slow first frame must not swallow the flight
    last = now;
    while (cues[0]?.at <= t) {
      const { id, rate } = cues.shift();
      sound(id, rate);
    }
    if (t >= END) return svg.replaceWith(img);
    draw(t);
    requestAnimationFrame(frame);
  };
  draw(0);
  requestAnimationFrame(frame);
}
