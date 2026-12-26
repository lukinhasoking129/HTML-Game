import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, EARTH_COLORS } from '../src/fx/fxworld.js';
import { drawDecals, drawParticles, dustScale, setSpriteCanvasFactory } from '../src/render/draw.js';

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

test('a rise breaks the floor under her and shakes harder than a sink', () => {
  const down = createFx(3);
  fxEvents(down, [burrow], fakeWorld);
  const up = createFx(3);
  fxEvents(up, [emerge], fakeWorld);
  const broken = up.decals.filter((d) => d.kind === 'slam');
  assert.equal(broken.length, 1);
  assert.equal(broken[0].x, emerge.x);
  assert.ok(broken[0].y > emerge.y, 'in front of her, where her body does not hide it');
  assert.ok(up.trauma > down.trauma, `${up.trauma} vs ${down.trauma}`);
  assert.equal(up.trauma, 0.45);
  const ring = puffs(up);
  assert.equal(ring.length, 14, 'a ring of 14 dust clouds');
  // It closes round her: no gap wider than a cloud and a half, seen from its middle.
  const middle = ring.reduce((sum, p) => sum + p.y, 0) / ring.length;
  const around = ring.map((p) => Math.atan2((p.y - middle) / 56, (p.x - emerge.x) / 158)).sort((a, b) => a - b);
  around.push(around[0] + 2 * Math.PI);
  for (let i = 1; i < around.length; i++) assert.ok(around[i] - around[i - 1] < 0.8, `gap ${around[i] - around[i - 1]}`);
  assert.ok(ring.filter((p) => p.back).length >= 4, 'the far side is drawn behind her');
});

test('reduced motion: no earth and no shake, but broken floor and still dust', () => {
  const fx = createFx(3);
  fxEvents(fx, [burrow, emerge], fakeWorld, { reducedMotion: true });
  assert.equal(earth(fx).length, 0);
  assert.equal(fx.trauma, 0);
  assert.equal(cracks(fx).length, 1, 'the cracks of the sink stay');
  const broken = fx.decals.filter((d) => d.kind === 'slam');
  assert.equal(broken.length, 1, 'the broken floor of the rise stays');
  assert.equal(broken[0].still, true);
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
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    scale(x, y) { c.m = [c.m[0] * x, c.m[1] * x, c.m[2] * y, c.m[3] * y, c.m[4], c.m[5]]; },
    createRadialGradient() { return { addColorStop() {} }; },
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
    arc() {},
    stroke() { c.strokes += 1; },
    drawImage() { c.draws += 1; },
    fillRect() {},
    getContext() { return c; },
  };
  return c;
}
const id = (v) => v;

test('a cloud bursts out, then shrinks to nothing; a still one keeps its size', () => {
  assert.ok(dustScale(0, 0.35) < 0.5);
  assert.ok(dustScale(0.35, 0.35) > 1);
  assert.ok(dustScale(1, 0.35) < 1e-9);
  assert.equal(dustScale(0.8, 0), 1);
});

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
