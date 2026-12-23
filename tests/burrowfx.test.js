import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, EARTH_COLORS } from '../src/fx/fxworld.js';
import { drawDecals, drawParticles, setSpriteCanvasFactory } from '../src/render/draw.js';

const fakeWorld = { player: { x: 0, y: 0 } };
const burrow = { type: 'bossBurrow', x: 50, y: 60 };
const emerge = { type: 'bossEmerge', x: 50, y: 60 };

const earth = (fx) => fx.particles.filter((p) => EARTH_COLORS.includes(p.color));
const puffs = (fx) => fx.particles.filter((p) => p.puff);
const cracks = (fx) => fx.decals.filter((d) => d.kind === 'crack');

test('a sink makes cracks, earth, dust and a small shake', () => {
  const fx = createFx(3);
  fxEvents(fx, [burrow], fakeWorld);
  assert.equal(cracks(fx).length, 1);
  const lines = cracks(fx)[0].lines;
  assert.ok(lines.length >= 7 && lines.length <= 9, `cracks ${lines.length}`);
  assert.equal(earth(fx).length, 18);
  assert.ok(puffs(fx).length >= 10 && puffs(fx).length <= 14, `dust ${puffs(fx).length}`);
  assert.equal(fx.trauma, 0.25);
});

test('a rise throws more earth than a sink and shakes harder', () => {
  const down = createFx(3);
  fxEvents(down, [burrow], fakeWorld);
  const up = createFx(3);
  fxEvents(up, [emerge], fakeWorld);
  assert.ok(earth(up).length > earth(down).length, `${earth(up).length} vs ${earth(down).length}`);
  assert.equal(earth(up).length, 27);
  assert.equal(up.trauma, 0.45);
  assert.equal(puffs(up).length, 8, 'a ring of 8 dust clouds');
});

test('reduced motion: no earth and no shake, but cracks and still dust', () => {
  const fx = createFx(3);
  fxEvents(fx, [burrow, emerge], fakeWorld, { reducedMotion: true });
  assert.equal(earth(fx).length, 0);
  assert.equal(fx.trauma, 0);
  assert.ok(cracks(fx).length === 2, 'cracks stay');
  assert.ok(puffs(fx).length > 0, 'dust stays');
  for (const p of puffs(fx)) {
    assert.ok(Math.abs(p.vx) === 0 && Math.abs(p.vy) === 0, 'no drift (-0 counts as 0)');
    assert.equal(p.grow, 0);
  }
});

test('earth falls: after it goes up, its y grows', () => {
  const fx = createFx(3);
  fxEvents(fx, [burrow], fakeWorld);
  const clods = earth(fx).slice(0, 5);
  const ys = clods.map(() => []);
  for (let step = 0; step < 6; step++) {
    updateFx(fx, 0.05, 0.05);
    clods.forEach((c, i) => ys[i].push(c.y));
  }
  for (const seq of ys) {
    const low = Math.min(...seq);
    assert.ok(seq[seq.length - 1] > low, `final y ${seq[seq.length - 1]} should be below the top ${low}`);
  }
});

test('everything is gone after its life', () => {
  const fx = createFx(3);
  fxEvents(fx, [burrow, emerge], fakeWorld);
  for (let i = 0; i < 90; i++) updateFx(fx, 0.05, 0.05); // 4.5 s
  assert.equal(fx.particles.length, 0);
  assert.equal(fx.decals.length, 0);
});

test('50 sinks and rises in a row keep the caps', () => {
  const fx = createFx(3);
  const events = [];
  for (let i = 0; i < 50; i++) events.push(burrow, emerge);
  fxEvents(fx, events, fakeWorld);
  assert.ok(fx.particles.length <= 800, `particles ${fx.particles.length}`);
  assert.ok(fx.decals.length <= 80, `decals ${fx.decals.length}`);
  assert.ok(fx.trauma <= 1);
});

// A fake canvas context that counts strokes and sprite draws, and records the last transform and alpha.
function recCtx() {
  const c = {
    m: [1, 0, 0, 1, 0, 0],
    strokes: 0,
    draws: 0,
    radii: [],
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    createRadialGradient() { return { addColorStop() {} }; },
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
    arc(x, y, r) { c.radii.push(r); },
    stroke() { c.strokes += 1; },
    drawImage() { c.draws += 1; },
    fillRect() {},
    getContext() { return c; },
  };
  return c;
}
const id = (v) => v;

test('the dust sprite is made once, however many frames draw', () => {
  let made = 0;
  setSpriteCanvasFactory(() => { made += 1; return recCtx(); });
  try {
    const fx = createFx(3);
    fxEvents(fx, [burrow], fakeWorld);
    const ctx = recCtx();
    for (let f = 0; f < 3; f++) drawParticles(ctx, fx, id, id, 1, 800, 600);
    assert.equal(made, 1);
    assert.ok(ctx.draws > 0, 'the clouds were drawn');
  } finally {
    setSpriteCanvasFactory(null);
  }
});

test('a crack strokes twice while the magenta glow lives, once after', () => {
  const fx = createFx(3);
  fxEvents(fx, [burrow], fakeWorld);
  const d = cracks(fx)[0];
  const young = recCtx();
  drawDecals(young, fx, id, id, 1);
  assert.equal(young.strokes, 2);
  d.t = 0.9;
  const old = recCtx();
  drawDecals(old, fx, id, id, 1);
  assert.equal(old.strokes, 1);
});

test('drawDecals and drawParticles end on identity, alpha 1 and source-over', () => {
  setSpriteCanvasFactory(() => recCtx());
  const fx = createFx(3);
  fxEvents(fx, [burrow, emerge], fakeWorld);
  const ctx = recCtx();
  ctx.globalCompositeOperation = 'source-over';
  drawDecals(ctx, fx, id, id, 1);
  assert.deepEqual(ctx.m, [1, 0, 0, 1, 0, 0]);
  assert.equal(ctx.globalAlpha, 1);
  assert.equal(ctx.globalCompositeOperation, 'source-over');
  drawParticles(ctx, fx, id, id, 1, 800, 600);
  assert.deepEqual(ctx.m, [1, 0, 0, 1, 0, 0]);
  assert.equal(ctx.globalAlpha, 1);
  assert.equal(ctx.globalCompositeOperation, 'source-over');
  setSpriteCanvasFactory(null);
});

test('the rise ring grows from 40 to 130, and stays at 130 with reduced motion', () => {
  const fx = createFx(3);
  fxEvents(fx, [emerge], fakeWorld);
  const ring = fx.decals.find((d) => d.kind === 'ring');
  assert.ok(ring, 'a ring decal was made');
  const start = recCtx();
  drawDecals(start, fx, id, id, 1);
  assert.ok(Math.abs(start.radii.at(-1) - 40) < 1e-9, `start ${start.radii.at(-1)}`);
  ring.t = ring.life * 0.999;
  const end = recCtx();
  drawDecals(end, fx, id, id, 1);
  assert.ok(end.radii.at(-1) > 129, `end ${end.radii.at(-1)}`);

  const still = createFx(3);
  fxEvents(still, [emerge], fakeWorld, { reducedMotion: true });
  const calm = recCtx();
  drawDecals(calm, still, id, id, 1, true);
  assert.ok(Math.abs(calm.radii.at(-1) - 130) < 1e-9, `reduced ${calm.radii.at(-1)}`);
});
