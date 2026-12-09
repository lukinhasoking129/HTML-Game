// Draws one frame: floor, gems, actors sorted by y, effects, hero health bar. Browser only.
import { ENEMIES } from '../data/enemies.js';
import { heroPose } from './pose.js';

const FLOOR_TILE = 256; // world units
const HERO_EYE_X = 0.4; // fraction of the sprite width where the eye (pivot) sits
const actors = []; // reused each frame
const blink = { next: -1, until: -1, last: 0 };

const randomGap = () => 3 + Math.random() * 2;

// Blink for 120 ms every 3 to 5 s. Render-only state, so it lives here and not in the world.
function heroBlinking(t) {
  if (t < blink.last) blink.next = blink.until = -1; // a new run or the title restarted animT
  blink.last = t;
  if (blink.next < 0) blink.next = t + randomGap();
  if (t >= blink.next) {
    blink.until = t + 0.12;
    blink.next = t + randomGap();
  }
  return t < blink.until;
}

export function drawFrame(ctx, world, cam, view, cache, t) {
  const zd = view.zoom * (view.dpr || 1); // device pixels per world unit
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const toX = (x) => (x - cam.x) * zd + cw / 2;
  const toY = (y) => (y - cam.y) * zd + ch / 2;
  const p = world.player;

  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Floor: a 256-unit tile used as a repeating pattern, shifted by the camera.
  const tile = cache.get('floor', FLOOR_TILE, view.zoom);
  const ox = (((-cam.x * zd + cw / 2) % tile.width) + tile.width) % tile.width;
  const oy = (((-cam.y * zd + ch / 2) % tile.height) + tile.height) % tile.height;
  const pattern = ctx.createPattern(tile, 'repeat');
  pattern.setTransform(new DOMMatrix([1, 0, 0, 1, ox, oy]));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, cw, ch);

  // 2. Gems, centred and never mirrored.
  const gemName = (value) => (value >= 20 ? 'gem-large' : value >= 5 ? 'gem-medium' : 'gem-small');
  for (const g of world.gems.items) {
    const c = cache.get(gemName(g.value), cache.worldSize(gemName(g.value)).h, view.zoom);
    ctx.drawImage(c, Math.round(toX(g.x) - c.width / 2), Math.round(toY(g.y) - c.height / 2));
  }

  // 3. Hero and enemies, back to front by y.
  actors.length = 0;
  for (const e of world.enemies.items) actors.push(e);
  actors.push(p);
  actors.sort((a, b) => a.y - b.y);

  const heroPoseNow = heroPose(p.animT, p.moving);
  const blinking = heroBlinking(t);

  for (const a of actors) {
    if (a !== p) {
      const name = ENEMIES[a.type].sprite;
      const c = cache.get(name, cache.worldSize(name).h, view.zoom, a.flash > 0);
      ctx.save();
      ctx.translate(Math.round(toX(a.x)), Math.round(toY(a.y)));
      if (a.facing === -1) ctx.scale(-1, 1);
      ctx.drawImage(c, -c.width / 2, -c.height / 2);
      ctx.restore();
      continue;
    }

    // Hero: pivot at the eye, on the ground (bottom of the sprite).
    const name = blinking ? 'hero-blink' : 'hero';
    const size = cache.worldSize('hero');
    const c = cache.get(name, size.h, view.zoom);
    const pivotX = toX(p.x - size.w / 2 + HERO_EYE_X * size.w);
    const pivotY = toY(p.y + size.h / 2);
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(heroPoseNow.rot * p.facing);
    ctx.scale(heroPoseNow.sx * p.facing, heroPoseNow.sy);
    ctx.translate(0, heroPoseNow.oy * zd);
    ctx.drawImage(c, -HERO_EYE_X * c.width, -c.height);
    ctx.restore();
  }

  // 4. Effects: they fade from alpha 1 to 0 over their lifetime.
  for (const fx of world.effects) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - fx.t / fx.life);
    ctx.lineCap = 'round';
    if (fx.kind === 'claw') {
      // Crescent: the band between 0.55 and 1.0 of range, centred on the facing side.
      const mid = fx.dir > 0 ? 0 : Math.PI;
      const a0 = mid - fx.arcRad / 2;
      const a1 = mid + fx.arcRad / 2;
      const R = fx.range * zd;
      ctx.translate(toX(fx.x), toY(fx.y));
      ctx.beginPath();
      ctx.arc(0, 0, R, a0, a1);
      ctx.arc(0, 0, 0.55 * R, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = '#f1ffd4';
      ctx.fill();
      ctx.strokeStyle = '#010101';
      ctx.lineWidth = 2 * zd;
      ctx.stroke();
    } else if (fx.kind === 'beam') {
      const x1 = toX(fx.x1), y1 = toY(fx.y1), x2 = toX(fx.x2), y2 = toY(fx.y2);
      const strokes = [
        ['#010101', (fx.width + 4) * zd],
        ['#3fc4c0', fx.width * zd],
        ['#f1ffd4', fx.width * 0.35 * zd],
      ];
      for (const [color, w] of strokes) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 5. Hero health bar, 36 units below the hero's centre.
  const barX = toX(p.x - 20);
  const barY = toY(p.y + 36);
  ctx.fillStyle = '#010101';
  ctx.fillRect(barX, barY, 40 * zd, 5 * zd);
  ctx.fillStyle = '#b0213a';
  ctx.fillRect(barX, barY, 40 * zd * Math.max(0, p.hp / world.heroStats.maxHp), 5 * zd);
}
