import test from 'node:test';
import assert from 'node:assert/strict';
import { blinkAt, createMenuScene, menuFit, menuScale } from '../src/render/menuscene.js';

const EYE = { x: 645, y: 540 };
const SOURCES = ['intro-sky', 'intro-wall-deep', 'intro-wall-far', 'horde-far', 'matriarch-eye', 'matriarch-shut', 'matriarch-lid-top', 'matriarch-lid-bottom',
  'matriarch-glow', 'intro-light', 'intro-fog', 'hard-light', 'intro-wall-mid', 'watcher-silhouette', 'horde-near', 'intro-wall-near'];

// A canvas context that only writes down the images it draws, with their alpha.
function fakeCtx() {
  const drawn = [];
  const ctx = { globalAlpha: 1, drawn, drawImage: (img, ...at) => drawn.push({ img, alpha: ctx.globalAlpha, at }) };
  for (const m of ['setTransform', 'fillRect', 'createPattern']) ctx[m] = () => {};
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  return ctx;
}

function ready(w = 1280, h = 720) {
  const art = new Map(SOURCES.map((id) => [id, { img: id, x: 0, y: 0, w: 1280, h: 720 }]));
  const scene = createMenuScene((cw, ch) => ({ width: cw, height: ch, srcs: [], getContext() { return { drawImage: (img) => this.srcs.push(img) }; } }));
  const ctx = fakeCtx();
  let frames = 1;
  while (!scene.step(ctx, art, w, h)) assert.ok((frames += 1) < 100, 'the picture never got ready');
  return { scene, art, frames };
}

// The alpha a layer was drawn with in one frame; null when it was not drawn.
function alphaOf(scene, id, { w = 1280, h = 720, t = 0, still = true } = {}) {
  const ctx = fakeCtx();
  scene.draw(ctx, w, h, t, still);
  return ctx.drawn.find((d) => d.img.srcs?.includes(id))?.alpha ?? null;
}

test('the eye stays in view beside the buttons on wide screens and above them on upright ones', () => {
  for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1080], [812, 375], [667, 375], [1024, 768]]) {
    const { scale, x0, y0, floor } = menuFit(w, h);
    const x = (EYE.x - x0) * scale / w;
    const y = (EYE.y - y0) * scale / h;
    assert.ok(x > 0.55 && x < 0.75, `${w}x${h}: eye x ${x.toFixed(2)}`);
    assert.ok(y > 0.3 && y < 0.95, `${w}x${h}: eye y ${y.toFixed(2)}`);
    assert.equal(floor, h);
  }
  for (const [w, h] of [[375, 812], [360, 740], [375, 667], [320, 568], [768, 1024]]) {
    const { scale, x0, y0, floor } = menuFit(w, h);
    const x = (EYE.x - x0) * scale / w;
    const y = (EYE.y - y0) * scale / h;
    assert.ok(x > 0.2 && x < 0.8, `${w}x${h}: eye x ${x.toFixed(2)}`);
    assert.ok(y > 0.25 && y < 0.55, `${w}x${h}: eye y ${y.toFixed(2)}`);
    assert.ok(floor < h * 0.7);
  }
});

test('big screens get a smaller canvas, small ones their own size', () => {
  assert.equal(menuScale(1280, 720), 1);
  const k = menuScale(3840, 2160);
  assert.ok(k < 1 && 3840 * k * 2160 * k <= 1e6 + 1);
});

test('the eye is open most of the time and shuts fully in a blink', () => {
  const samples = Array.from({ length: 6000 }, (_, i) => blinkAt(i / 100));
  assert.ok(samples.every((v) => v >= 0 && v <= 1));
  assert.ok(Math.max(...samples) > 0.95);
  assert.ok(samples.filter((v) => v > 0).length / samples.length < 0.12);
});

test('the picture is painted one layer per frame, and nothing is drawn before it is ready', () => {
  const scene = createMenuScene();
  const ctx = fakeCtx();
  assert.equal(scene.step(ctx, null, 1280, 720), false);
  scene.draw(ctx, 1280, 720, 0);
  assert.equal(ctx.drawn.length, 0);
  assert.equal(ready().frames, SOURCES.length + 1); // the fog is used twice
});

test('a new size repaints, and the old picture stays on until then', () => {
  const { scene, art } = ready();
  assert.equal(scene.step(fakeCtx(), art, 375, 812), false);
  assert.notEqual(alphaOf(scene, 'intro-sky', { w: 375, h: 812 }), null);
});

test('the scene follows the mode in focus: sleeping eye, horde, red light', () => {
  const { scene } = ready();
  const set = (state) => scene.update(1 / 60, 0, { still: true, ...state });
  set({ awake: false });
  assert.equal(alphaOf(scene, 'matriarch-shut'), 1);
  set({});
  assert.equal(alphaOf(scene, 'matriarch-shut'), null);
  assert.equal(alphaOf(scene, 'horde-near'), null);
  assert.equal(alphaOf(scene, 'hard-light'), null);
  set({ mood: 'endless' });
  assert.equal(alphaOf(scene, 'horde-near'), 1);
  set({ hard: true });
  assert.equal(alphaOf(scene, 'horde-near'), null);
  assert.equal(alphaOf(scene, 'hard-light'), 1);
});

test('the eye runs after the pointer, and holds still with reduced motion', () => {
  const { scene } = ready();
  scene.update(1 / 60, 0, { look: { x: 1, y: 0 } });
  assert.ok(scene.now.x > 0 && scene.now.x < 0.2);
  for (let i = 0; i < 180; i++) scene.update(1 / 60, i / 60, { look: { x: 1, y: 0 } });
  assert.ok(scene.now.x > 0.98);
  scene.update(1 / 60, 3, { look: { x: 1, y: 0 }, still: true });
  assert.equal(scene.now.x, 0);
});
