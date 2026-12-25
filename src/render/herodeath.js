// Draws the hero's start of a run, which is his death backwards, and his death over the frozen scene (game/herodeath.js has its times): the scene darkens, what killed him and he
// himself stay lit, the arms of his mantle close, he sinks into ink that covers the screen, and the abyss blinks.
import { ENEMIES } from '../data/enemies.js';
import { blot, drop, fill, out, poly } from './deathfx.js';
import { drawAbyssEye, drawArms, eyeAt, LEVEL, REVIVE } from './rewardfx.js';
import { hash } from './weaponfx.js';

const INK = '#010101';
const BONE = '#f1ffd4';
const RIM = '#078095';
const VEIL = '4, 9, 16';
const VEIL_ALPHA = 0.52;
const FEET = 30; // units from the hero's middle down to the middle of the pool
const POOL = 62; // the pool's radius in units, before it takes the screen
const EYE = 1.7; // the abyss's eye is this much bigger than the one of a level gained
const DEPTH = 104; // units he goes down: his height and the arms over him

// s: the state from deathScene or riseScene, and red: the abyss's eye is red (Hard). x, y: the hero's middle on the canvas; zd: px per unit.
// killer() paints what killed him; small: the burst goes behind it, which it would hide otherwise.
// hero(dy, shut) paints him dy px lower, with his eye shut or open.
export function drawHeroDeath(ctx, s, { x, y, zd, cw, ch, killer, small, hero }) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (s.black) {
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, cw, ch);
  } else {
    ctx.fillStyle = `rgba(${VEIL}, ${VEIL_ALPHA * s.veil})`;
    ctx.fillRect(0, 0, cw, ch);
    if (small) drawBlow(ctx, s, x, y, zd);
    killer();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!small) drawBlow(ctx, s, x, y, zd);
    drawInk(ctx, s, x, y + FEET * zd, zd, cw, ch);
    if (s.fling > 0) drawSplash(ctx, s.fling, x, y + FEET * zd, zd);
    if (s.sink < 1) drawSinking(ctx, s, x, y, zd, cw, hero);
    if (s.dark > 0) {
      ctx.fillStyle = `rgba(1, 1, 1, ${s.dark})`;
      ctx.fillRect(0, 0, cw, ch);
    }
  }
  if (s.eye !== null) drawAbyssEye(ctx, eyeAt(s.eye * LEVEL.life), x, y, Math.min(zd * EYE, cw / 190), { red: s.red }); // whole on an upright phone too
}

// The game over's eye: it opens on what killed him, held in its pupil, and blinks now and then. t: seconds on that screen.
const GLANCE = { late: 0.15, open: 0.45, every: 4.6, blink: 0.24, iris: 1.22, pupil: 1.62 };
const EYE_BOX = { w: 184, h: 84 }; // units the canvas holds
export function drawKillerEye(canvas, { death, t, red, still, dpr, cache, puppets }) {
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (w === 0 || h === 0) return;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const k = Math.min(w / EYE_BOX.w, h / EYE_BOX.h);
  let open = 1;
  if (!still) {
    open = out((t - GLANCE.late) / GLANCE.open);
    const beat = (t % GLANCE.every) - (GLANCE.every - GLANCE.blink);
    if (beat > 0) open = Math.abs(1 - (2 * beat) / GLANCE.blink);
  }
  const type = death?.by === 'shot' ? 'spitter' : death?.foe?.type;
  const inPupil = type && ((pupil) => {
    ctx.save();
    ctx.beginPath();
    poly(ctx, pupil);
    ctx.clip();
    const tall = type === 'matriarch' ? 47 : type === 'brute' ? 42 : 34;
    const sway = still ? 0 : Math.sin(t * 1.3);
    const rig = death.foe?.elite ? puppets?.elites?.get(type) : null;
    const c = rig ? puppets.cache.frame(rig, 0, tall, k / dpr, false, true) : cache.get(ENEMIES[type].sprite, tall, k / dpr);
    ctx.drawImage(c, -c.width / k / 2 + sway * 1.2, -c.height / k / 2 + 1 + Math.abs(sway) * 0.6, c.width / k, c.height / k);
    ctx.restore();
  });
  drawAbyssEye(ctx, { open }, w / 2, h * 0.53, k, { red, iris: GLANCE.iris, pupil: GLANCE.pupil, inPupil });
}

// The burst of the blow behind him: it cuts him out from whatever he stands on (over the Matriarch's eye he looked like
// its pupil). It opens with the veil and is gone when the arms have closed.
const SPIKES = 11;
function drawBlow(ctx, s, x, y, zd) {
  if (s.blow <= 0.02) return;
  const k = s.blow * zd;
  const star = (grow) => poly(ctx, Array.from({ length: SPIKES * 2 }, (_, i) => {
    const a = ((i + 0.4 * (hash(i, 41) - 0.5)) / SPIKES) * Math.PI;
    const r = (i % 2 ? 41 + 5 * hash(i, 42) : 56 + 26 * hash(i, 43)) + grow;
    return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * 0.92 * k];
  }));
  fill(ctx, INK, () => star(5));
  fill(ctx, BONE, () => star(2.4));
  fill(ctx, INK, () => star(-1));
}

// The pool opens with the arms, then grows from an oval on the floor to the whole screen.
function drawInk(ctx, s, x, y, zd, cw, ch) {
  if (s.pool <= 0 && s.swallow <= 0) return;
  const r = POOL * zd * s.pool + Math.hypot(cw, ch) * 1.1 * s.swallow;
  const flat = 0.42 + 0.58 * s.swallow;
  fill(ctx, RIM, () => blot(ctx, x, y, r, 5.2, 1.2, flat, 0.22, 2.2 * zd));
  fill(ctx, INK, () => blot(ctx, x, y, r, 5.2, 1.2, flat, 0.22));
}

// The ink he throws off when his arms fling open: uneven drops that fly low over the floor and dry up as they land.
const DROPS = 22;
function drawSplash(ctx, p, x, y, zd) {
  ctx.setTransform(zd, 0, 0, zd, x, y);
  for (const [color, grow] of [[RIM, 1.6], [INK, 0]]) {
    fill(ctx, color, () => {
      for (let i = 0; i < DROPS; i++) {
        const u = p / (0.55 + 0.45 * hash(i, 51));
        if (u >= 1) continue;
        const a = ((i + 0.8 * hash(i, 52)) / DROPS) * 2 * Math.PI;
        const far = 34 + (70 + 110 * hash(i, 53)) * out(u);
        const hop = 34 * (0.4 + hash(i, 54)) * 4 * u * (1 - u);
        const r = (3 + 6 * hash(i, 55)) * (u > 0.6 ? (1 - u) / 0.4 : 1);
        drop(ctx, Math.cos(a) * far, Math.sin(a) * far * 0.5 - hop, Math.atan2(Math.sin(a) * 0.5, Math.cos(a)), r, 16 * (1 - u), r > 0.6 ? grow : 0);
      }
    });
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// He and the arms, cut off at the near edge of the pool as they go down.
function drawSinking(ctx, s, x, y, zd, cw, hero) {
  const dy = DEPTH * zd * s.sink;
  const armsT = s.fling > 0 ? REVIVE.beat + s.fling * (REVIVE.life - 0.01 - REVIVE.beat) : Math.min(REVIVE.shut + 0.01, s.arms * REVIVE.shut);
  const arms = s.arms > 0 ? { t: armsT } : null;
  ctx.save();
  if (s.sink > 0) {
    const foot = y + FEET * zd;
    const w = POOL * 1.1 * zd;
    ctx.beginPath(); // convex, eight sides: the browser clips to one for free (see drawBossCorpse in draw.js)
    for (const [px, py] of [[x - cw, foot - 400 * zd], [x + cw, foot - 400 * zd], [x + cw, foot], [x + w * 0.7, foot + 9 * zd], [x + w * 0.3, foot + 13 * zd], [x - w * 0.3, foot + 13 * zd], [x - w * 0.7, foot + 9 * zd], [x - cw, foot]]) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.clip();
  }
  if (arms) drawArms(ctx, arms, x, y + dy, zd, false);
  hero(dy, s.shut);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (arms) drawArms(ctx, arms, x, y + dy, zd, true);
  ctx.restore();
}
