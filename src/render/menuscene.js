// The menu's living backdrop: the abyss of the opening scene, with the Watcher on his ledge and the mother-eye below. The eye
// follows the pointer, blinks, and sleeps on the opening screen; the mode the player is on changes the light and the crowd.
// The cutscene layers are painted once onto one image per group, so a frame costs about ten images.
import { createRng } from '../core/rng.js';
import { getGrain, GRAIN_SIZE } from './cutscene.js';

const INK = '#010101';
const RED = '#b0213a'; // Hard, the same red light as its ending
const EYE = { x: 645, y: 540 }; // the mother-eye's centre, stage units
const FLOOR = 706; // stage y kept at the bottom of the picture: every wall reaches it
const MARGIN = 24; // stage units painted past the picture's edges, for the sway and the zoom
const MAX_PX = 1e6; // canvas px: like the scenes, the picture is soft enough for CSS to scale it up on a big screen
const BLINK = { every: 5.3, time: 0.26 };
const MOTES = 26;
const TAU = Math.PI * 2;

// Back to front. sway: how far the group moves with the pointer, in stage units; the nearer, the more.
const GROUPS = [
  { id: 'back', sway: 2, src: ['intro-sky', 'intro-wall-deep', 'intro-wall-far'] },
  { id: 'hordeFar', sway: 4, src: ['horde-far'] },
  { id: 'eye', sway: 5, src: ['matriarch-eye'] },
  { id: 'shut', sway: 5, src: ['matriarch-shut'] },
  { id: 'lids', sway: 5, src: ['matriarch-lid-top', 'matriarch-lid-bottom'] },
  { id: 'glow', sway: 5, src: ['matriarch-glow'] },
  { id: 'air', sway: 6, src: ['intro-light', 'intro-fog'] },
  { id: 'redAir', sway: 6, src: ['hard-light', 'intro-fog'] },
  { id: 'mid', sway: 8, src: ['intro-wall-mid', 'watcher-silhouette'] },
  { id: 'hordeNear', sway: 10, src: ['horde-near'] },
  { id: 'near', sway: 14, src: ['intro-wall-near'] },
];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (u) => { const v = clamp(u); return v * v * (3 - 2 * v); };

// How the stage sits in a w x h picture: scale (px per stage unit), the stage point at its top left, and the y where the
// picture ends. Wide screens leave the left side dark for the buttons and put the eye right of the middle; upright ones
// keep the eye and the Watcher in the top two thirds, with plain dark under them.
export function menuFit(w, h) {
  const tall = w < h * 1.1;
  const short = tall && h > w * 1.65 && h < w * 1.95; // a short phone: its buttons take over half of the height
  const floor = tall ? Math.round(h * (short ? 0.6 : 0.66)) : h;
  const scale = tall ? Math.min(w / 460, floor / 480) : 1.2 * Math.max(w / 1280, h / 720);
  const cx = tall ? 685 : 644 - (0.144 * w) / scale;
  return { scale, x0: Math.max(cx - w / 2 / scale, -56), y0: FLOOR - floor / scale, floor };
}

// The size the menu's canvas gets on a w x h screen, in device px.
export function menuScale(w, h) {
  return Math.min(1, Math.sqrt(MAX_PX / (w * h)));
}

// 0 while the eye is open, 1 while it is shut; now and then it blinks twice.
export function blinkAt(t) {
  const n = Math.floor(t / BLINK.every);
  const at = t - n * BLINK.every;
  const one = (from) => smooth(1 - Math.abs(((at - from) / BLINK.time) * 2 - 1));
  return Math.max(one(BLINK.every - 1), n % 3 === 1 ? one(BLINK.every - 0.62) : 0);
}

// Specks of dust in the shaft of light: [x, y, size, speed, phase], stage units.
const DUST = (() => {
  const rng = createRng(19);
  return Array.from({ length: MOTES }, () => [rng.range(470, 830), rng.range(0, 1), rng.range(1, 2.6), rng.range(5, 14), rng.range(0, TAU)]);
})();

export function createMenuScene(makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })) {
  let key = '';
  let todo = []; // [group, source] pairs still to paint
  let images = new Map(); // group id -> { canvas, x, y, w, h } in stage units
  let next = new Map(); // the same for a new canvas size, while it is painted; the old images stay on until then
  // What the picture shows now; each value runs after its goal.
  const now = { x: 0, y: 0, shown: 0, awake: 0, endless: 0, bossRush: 0, hard: 0 };

  // Where a group's image goes: the box round its layers, cut to what the picture can show.
  function open(group, art, fit, w) {
    const boxes = group.src.map((s) => art.get(s));
    const x = Math.max(Math.min(...boxes.map((b) => b.x)), fit.x0 - MARGIN);
    const y = Math.max(Math.min(...boxes.map((b) => b.y)), fit.y0 - MARGIN);
    const right = Math.min(Math.max(...boxes.map((b) => b.x + b.w)), fit.x0 + w / fit.scale + MARGIN);
    const bottom = Math.min(Math.max(...boxes.map((b) => b.y + b.h)), FLOOR + MARGIN);
    if (right <= x || bottom <= y) return null; // all of it is outside the picture
    return { canvas: makeCanvas(Math.ceil((right - x) * fit.scale), Math.ceil((bottom - y) * fit.scale)), x, y, w: right - x, h: bottom - y };
  }

  return {
    now,

    // Paints one layer; call it every frame. Returns true once the picture is ready for this size.
    step(ctx, art, w, h) {
      if (!art) return false;
      if (key !== `${w}x${h}`) {
        key = `${w}x${h}`;
        next = new Map();
        todo = GROUPS.flatMap((g) => g.src.map((s) => [g, s]));
      }
      if (todo.length === 0) return true;
      const [group, src] = todo.shift();
      const fit = menuFit(w, h);
      if (!next.has(group.id)) next.set(group.id, open(group, art, fit, w));
      const im = next.get(group.id);
      if (im) {
        const layer = art.get(src);
        im.canvas.getContext('2d').drawImage(layer.img, (layer.x - im.x) * fit.scale, (layer.y - im.y) * fit.scale, layer.w * fit.scale, layer.h * fit.scale);
        ctx.drawImage(im.canvas, 0, 0, 8, 8); // makes the browser do the work now, under the frame drawn next
      }
      if (todo.length > 0) return false;
      images = next;
      return true;
    },

    // look: where the pointer is, -1 to 1 from the middle, or null without one; mood: the mode in focus; dt in seconds.
    update(dt, t, { look = null, mood = null, hard = false, awake = true, still = false } = {}) {
      const run = (id, goal, speed) => { now[id] += (goal - now[id]) * (still ? 1 : 1 - Math.exp(-speed * dt)); };
      // Without a pointer the eye wanders by itself.
      const goal = still ? { x: 0, y: 0 } : look ?? { x: 0.7 * Math.sin(t * 0.43) + 0.3 * Math.sin(t * 1.1), y: 0.5 * Math.sin(t * 0.31) };
      run('x', clamp(goal.x, -1, 1), 5);
      run('y', clamp(goal.y, -1, 1), 5);
      run('shown', images.size > 0 ? 1 : 0, 4); // the picture comes up from black
      run('awake', awake ? 1 : 0, 3);
      run('endless', mood === 'endless' ? 1 : 0, 4);
      run('bossRush', mood === 'bossRush' ? 1 : 0, 4);
      run('hard', hard ? 1 : 0, 4);
    },

    draw(ctx, w, h, t, still = false) {
      const { scale, x0, y0, floor } = menuFit(w, h);
      const zoom = 1 + 0.07 * now.bossRush;
      const ex = (EYE.x - x0) * scale;
      const ey = (EYE.y - y0) * scale;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, w, h);
      if (images.size === 0) return;
      ctx.setTransform(zoom, 0, 0, zoom, ex * (1 - zoom), ey * (1 - zoom));

      const put = (id, alpha = 1, dx = 0, dy = 0) => {
        const im = images.get(id);
        if (!im || alpha <= 0.004) return;
        const sway = GROUPS.find((g) => g.id === id).sway;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(im.canvas, (im.x - x0 + dx - now.x * sway) * scale, (im.y - y0 + dy - now.y * sway * 0.3) * scale, im.w * scale, im.h * scale);
      };
      const shut = Math.max(1 - now.awake, still ? 0 : blinkAt(t));
      const pulse = still ? 0.8 : 0.8 + 0.2 * Math.sin(t * 1.4);
      const crawl = still ? 0 : 3 * Math.sin(t * 2.1);
      put('back');
      put('hordeFar', now.endless, 0, still ? 0 : 60 * (1 - now.endless) + crawl);
      put('eye', 1, now.x * 15, now.y * 9); // the ball turns behind the lids, against the sway
      put('shut', shut);
      put('lids');
      put('glow', (1 - shut) * (pulse + 0.8 * now.bossRush));
      put('air', 1 - now.hard);
      put('redAir', now.hard);
      if (!still) {
        ctx.fillStyle = now.hard > 0.5 ? '#ee9aa0' : '#a8f0e2';
        for (const [x, at, size, speed, phase] of DUST) {
          const u = (at + (t * speed) / 420) % 1; // up from the eye to the crack, slowly
          ctx.globalAlpha = 0.5 * Math.sin(u * Math.PI) * (0.6 + 0.4 * Math.sin(t * 1.7 + phase));
          ctx.fillRect((x + 12 * Math.sin(t * 0.6 + phase) - now.x * 7 - x0) * scale, (560 - 430 * u - y0) * scale, size * scale, size * scale);
        }
      }
      put('mid');
      put('hordeNear', now.endless, 0, still ? 0 : 110 * (1 - now.endless) - crawl);
      put('near');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;

      if (now.hard > 0.01) { // recolours the picture and keeps its lights and darks
        ctx.globalAlpha = 0.6 * now.hard;
        ctx.globalCompositeOperation = 'color';
        ctx.fillStyle = RED;
        ctx.fillRect(0, 0, w, floor);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      const grain = getGrain();
      if (grain) {
        const frame = still ? 0 : Math.floor(t * 12);
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = ctx.createPattern(grain, 'repeat');
        ctx.setTransform(1, 0, 0, 1, (frame * 37) % GRAIN_SIZE, (frame * 61) % GRAIN_SIZE);
        ctx.fillRect(-GRAIN_SIZE, -GRAIN_SIZE, w + 2 * GRAIN_SIZE, floor + 2 * GRAIN_SIZE);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
      }

      // The dark the buttons sit on: from the left on a wide screen, from below on an upright one.
      const wide = floor === h;
      const shade = wide ? ctx.createLinearGradient(0, 0, w * 0.62, 0) : ctx.createLinearGradient(0, floor, 0, floor - h * 0.2);
      shade.addColorStop(0, 'rgba(1, 1, 1, 1)');
      shade.addColorStop(wide ? 0.55 : 0.3, `rgba(1, 1, 1, ${wide ? 0.62 : 0.8})`);
      shade.addColorStop(1, 'rgba(1, 1, 1, 0)');
      ctx.fillStyle = shade;
      if (wide) ctx.fillRect(0, 0, w * 0.62, h);
      else ctx.fillRect(0, floor - h * 0.2, w, h - floor + h * 0.2);
      if (now.shown < 0.99) {
        ctx.fillStyle = `rgba(1, 1, 1, ${1 - now.shown})`;
        ctx.fillRect(0, 0, w, h);
      }
    },
  };
}
