import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawCutscene, stageFit } from '../src/render/cutscene.js';

const IDENTITY = [1, 0, 0, 1, 0, 0];

// A context that follows setTransform and logs drawImage calls, fillRect calls, filled paths and arcs.
function fakeCtx() {
  const c = {
    m: [...IDENTITY], images: [], rects: [], paths: [], path: [], arcs: 0, clips: [], box: null, depth: 0,
    globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: null,
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    drawImage(img, x, y, w, h) { c.images.push({ id: img.id, x, y, w, h, alpha: c.globalAlpha }); },
    fillRect(x, y, w, h) { c.rects.push({ x, y, w, h, fill: c.fillStyle, alpha: c.globalAlpha, mode: c.globalCompositeOperation }); },
    beginPath() { c.path = []; },
    rect(x, y, w, h) { c.box = { x, y, w, h }; },
    clip() { c.clips.push(c.box); },
    save() { c.depth++; },
    restore() { c.depth--; },
    moveTo(x, y) { c.path.push([x, y]); },
    lineTo(x, y) { c.path.push([x, y]); },
    closePath() {},
    arc() { c.arcs++; },
    fill() { c.paths.push(c.path); },
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  return c;
}

// Art Map as rasterize() gives it: stage boxes, with stand-in canvases named by src.
const art = new Map([
  ['far', { canvas: { id: 'far' }, x: 0, y: 0, w: 1280, h: 720 }],
  ['near', { canvas: { id: 'near' }, x: -80, y: -80, w: 1440, h: 880 }],
]);

const CAM = { x: 640, y: 360, zoom: 1 };
const state = (over = {}) => ({
  done: false, camera: CAM, layers: [], eyes: null, caption: '', chars: 0, captionAlpha: 0,
  ink: 0, fade: 0, shake: 0, logo: 0, ...over,
});
const LAYER_FAR = { src: 'far', depth: 0.2, dx: 0, dy: 0, alpha: 1, scale: 1 };
const LAYER_NEAR = { src: 'near', depth: 1, dx: 0, dy: 0, alpha: 0.5, scale: 1 };
const draw = (ctx, s, w = 375, h = 812, t = 1.3, reduced = false) => drawCutscene(ctx, art, s, w, h, t, reduced);

// Ray casting: is (x, y) inside the polygon?
function inside(poly, x, y) {
  let inn = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inn = !inn;
  }
  return inn;
}

test('stageFit: 16:9 gives scale 1 and a bar of about 87.7 px', () => {
  const { scale, bar } = stageFit(1280, 720);
  assert.equal(scale, 1);
  assert.ok(Math.abs(bar - 87.7) < 0.1, `bar ${bar}`);
});

test('stageFit: 1920 x 1080 gives scale 1.5', () => {
  assert.equal(stageFit(1920, 1080).scale, 1.5);
});

test('stageFit: a phone portrait screen shows the whole stage width, with the 2.35:1 picture between the bars', () => {
  const { scale, bar } = stageFit(375, 812);
  assert.ok(Math.abs(scale - 375 / 1280) < 1e-12, `scale ${scale}`);
  assert.ok(Math.abs(812 - 2 * bar - 375 / 2.35) < 1e-9, `bar ${bar}`);
});

test('the frame ends with the identity matrix, alpha 1 and source-over', () => {
  const ctx = fakeCtx();
  draw(ctx, state({ layers: [LAYER_FAR, LAYER_NEAR], eyes: { count: 3, x: 640, y: 360, spread: 180, alpha: 0.5 }, ink: 0.5, fade: 0.2, shake: 2 }));
  assert.deepEqual(ctx.m, IDENTITY);
  assert.equal(ctx.globalAlpha, 1);
  assert.equal(ctx.globalCompositeOperation, 'source-over');
});

test('the two letterbox bars are drawn at the top and the bottom with the stage bar height', () => {
  const ctx = fakeCtx();
  const w = 1280;
  const h = 720;
  const { bar } = stageFit(w, h);
  draw(ctx, state(), w, h);
  assert.ok(ctx.rects.some((r) => r.x === 0 && r.y === 0 && r.w === w && r.h === bar), 'top bar missing');
  assert.ok(ctx.rects.some((r) => r.x === 0 && r.y === h - bar && r.w === w && r.h === bar), 'bottom bar missing');
});

test('a layer with no raster is skipped without an error', () => {
  const ctx = fakeCtx();
  draw(ctx, state({ layers: [{ ...LAYER_FAR, src: 'missing' }, LAYER_NEAR] }));
  assert.deepEqual(ctx.images.map((i) => i.id), ['near']);
});

test('a layer at depth 0 does not move when the camera moves', () => {
  const layer = { src: 'near', depth: 0, dx: 0, dy: 0, alpha: 1, scale: 1 };
  const a = fakeCtx();
  draw(a, state({ layers: [layer], camera: { x: 640, y: 360, zoom: 1 } }));
  const b = fakeCtx();
  draw(b, state({ layers: [layer], camera: { x: 200, y: 500, zoom: 1.6 } }));
  assert.equal(a.images.length, 1);
  assert.deepEqual(b.images[0], a.images[0]);
});

test('a layer at depth 1 does move when the camera moves (sanity check for the test above)', () => {
  const a = fakeCtx();
  draw(a, state({ layers: [LAYER_NEAR], camera: { x: 640, y: 360, zoom: 1 } }));
  const b = fakeCtx();
  draw(b, state({ layers: [LAYER_NEAR], camera: { x: 200, y: 360, zoom: 1 } }));
  assert.notEqual(b.images[0].x, a.images[0].x);
});

test('ink 1 covers the four corners of the frame', () => {
  for (const [w, h] of [[375, 812], [1280, 720]]) {
    const ctx = fakeCtx();
    draw(ctx, state({ ink: 1 }), w, h);
    const poly = ctx.paths.find((p) => p.length === 28);
    assert.ok(poly, 'ink polygon not found');
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
      assert.ok(inside(poly, x, y), `corner (${x}, ${y}) of ${w}x${h} is outside the ink`);
    }
  }
});

test('eyes: count 0 draws no circle, and count 5 draws 10 (two per pair)', () => {
  const none = fakeCtx();
  draw(none, state({ eyes: { count: 0, x: 640, y: 360, spread: 360, alpha: 1 } }));
  assert.equal(none.arcs, 0);
  const five = fakeCtx();
  draw(five, state({ eyes: { count: 5, x: 640, y: 360, spread: 360, alpha: 1 } }));
  assert.equal(five.arcs, 10);
});

test('fade draws a black rectangle with the fade as alpha', () => {
  const ctx = fakeCtx();
  draw(ctx, state({ fade: 0.4 }), 1280, 720);
  assert.ok(ctx.rects.some((r) => r.w === 1280 && r.h === 720 && r.fill === '#010101' && r.alpha === 0.4));
});

test('stageFit: a very wide screen still keeps a bar of 8% for the caption', () => {
  const { bar } = stageFit(2560, 1080);
  assert.ok(Math.abs(bar - 0.08 * 1080) < 1e-9, `bar ${bar}`);
});

test('only the picture between the bars is drawn, and the clip is undone at the end', () => {
  const ctx = fakeCtx();
  draw(ctx, state({ layers: [LAYER_FAR] }), 1280, 720);
  const { bar } = stageFit(1280, 720);
  assert.deepEqual(ctx.clips, [{ x: 0, y: bar, w: 1280, h: 720 - 2 * bar }]);
  assert.equal(ctx.depth, 0);
});

test('an invisible layer is not drawn at all', () => {
  const ctx = fakeCtx();
  draw(ctx, state({ layers: [{ ...LAYER_FAR, alpha: 0 }] }));
  assert.equal(ctx.images.length, 0);
});

test('tint recolours the picture with the color blend, and tint 0 does not', () => {
  const red = fakeCtx();
  draw(red, state({ tint: 0.7 }));
  assert.deepEqual(red.rects.filter((r) => r.mode === 'color').map((r) => r.alpha), [0.7]);
  const none = fakeCtx();
  draw(none, state({ tint: 0 }));
  assert.equal(none.rects.filter((r) => r.mode === 'color').length, 0);
});


// Backdrop: a captured picture of the game, drawn at depth 1 under the script layers (Task 2 of memoria/plano.md).
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} != ${b}`);
const backdropOf = (cw, ch) => ({ canvas: { id: 'retrato', width: cw, height: ch } });

test('backdrop: null draws exactly what it drew before, with the same calls', () => {
  const layers = [LAYER_FAR, LAYER_NEAR];
  const plain = fakeCtx();
  drawCutscene(plain, art, state({ layers }), 1280, 720, 1.3, false);
  const nul = fakeCtx();
  drawCutscene(nul, art, state({ layers }), 1280, 720, 1.3, false, null);
  // The fake gradient is a new object per call, so gradients are compared by kind only.
  const kind = (r) => ({ ...r, fill: typeof r.fill === 'string' ? r.fill : 'gradient' });
  assert.deepEqual(nul.images, plain.images);
  assert.deepEqual(nul.rects.map(kind), plain.rects.map(kind));
  assert.equal(nul.arcs, plain.arcs);
});

test('backdrop: a square capture covers the stage width, centred, under the script layers', () => {
  const ctx = fakeCtx();
  drawCutscene(ctx, art, state({ layers: [LAYER_FAR] }), 1280, 720, 1.3, false, backdropOf(2, 2));
  assert.deepEqual(ctx.images.map((i) => i.id), ['retrato', 'far'], 'backdrop must come first');
  const img = ctx.images[0];
  near(img.w, 1280, `w ${img.w}`);
  near(img.h, 1280, `h ${img.h}`);
  near(img.x, 0, `x ${img.x}`);
  near(img.y, -280, `y ${img.y}`);
  assert.equal(img.alpha, 1);
});

test('backdrop: the box is worked out each frame, so a resize between two frames keeps the capture proportion', () => {
  const cap = backdropOf(1080, 1920);
  const landscape = fakeCtx();
  drawCutscene(landscape, art, state(), 1280, 720, 1, false, cap);
  const phone = fakeCtx();
  drawCutscene(phone, art, state(), 375, 812, 1, false, cap);
  for (const [ctx, w, h] of [[landscape, 1280, 720], [phone, 375, 812]]) {
    const img = ctx.images.find((i) => i.id === 'retrato');
    assert.ok(img, `no backdrop drawn at ${w}x${h}`);
    near(img.h / img.w, 1920 / 1080, `ratio at ${w}x${h}`);
    near(img.w, 1280 * stageFit(w, h).scale, `width at ${w}x${h}`);
  }
});

test('anchored layer: the design is scaled about the stage centre and moved to the anchor', () => {
  const ctx = fakeCtx();
  const layer = { src: 'far', depth: 1, dx: 100, dy: 0, alpha: 1, scale: 1, anchor: { x: 900, y: 200, s: 0.5 } };
  drawCutscene(ctx, art, state({ layers: [layer] }), 1280, 720, 1.3, false);
  const img = ctx.images[0];
  near(img.w, 640, `w ${img.w}`);
  near(img.h, 360, `h ${img.h}`);
  near(img.x + img.w / 2, 950, `centre x ${img.x + img.w / 2}`);
  near(img.y + img.h / 2, 200, `centre y ${img.y + img.h / 2}`);
});

test('clipped layer: nothing is drawn below the clip line, which follows the anchor, and the clip is undone', () => {
  const ctx = fakeCtx();
  const layer = { src: 'far', depth: 1, dx: 0, dy: 0, alpha: 1, scale: 1, clip: 450, anchor: { x: 640, y: 200, s: 0.5 } };
  drawCutscene(ctx, art, state({ layers: [layer] }), 1280, 720, 1.3, false);
  const box = ctx.clips[ctx.clips.length - 1];
  near(box.y + box.h, 200 + (450 - 360) * 0.5, `clip bottom ${box.y + box.h}`);
  assert.equal(ctx.depth, 0, 'every save has its restore');
});

test('backdrop: the camera never looks past the edge of the picture; without a picture it goes where it is told', () => {
  const camera = { x: 1100, y: 360, zoom: 1 };
  const held = fakeCtx();
  drawCutscene(held, art, state({ camera, layers: [LAYER_FAR] }), 1280, 720, 1.3, false, backdropOf(1920, 1080));
  near(held.images[0].x, 0, `backdrop x ${held.images[0].x}`);
  near(held.images[1].x, 0, `layer moves with the same camera, x ${held.images[1].x}`);
  const free = fakeCtx();
  drawCutscene(free, art, state({ camera, layers: [LAYER_FAR] }), 1280, 720, 1.3, false);
  assert.ok(free.images[0].x < 0, `x ${free.images[0].x}`);
});

test('burst: rings and spikes are drawn behind the layers marked over, then the flash on top; at k = 1 nothing is left', () => {
  const layers = [LAYER_FAR, { ...LAYER_NEAR, over: true }];
  const draw = (burst) => {
    const ctx = fakeCtx();
    const order = [];
    const image = ctx.drawImage;
    ctx.drawImage = (img, ...rest) => { order.push(img.id); image.call(ctx, img, ...rest); };
    const fill = ctx.fill;
    ctx.fill = () => { order.push('shape'); fill.call(ctx); };
    drawCutscene(ctx, art, state({ layers, burst }), 1280, 720, 1.3, false);
    return { ctx, order };
  };
  const none = draw(null);
  const hit = draw({ k: 0.05, x: 640, y: 360, s: 1 });
  const first = hit.order.indexOf('shape');
  assert.ok(first > hit.order.indexOf('far') && first < hit.order.indexOf('near'), `order ${hit.order.slice(0, 6)}`);
  assert.ok(hit.ctx.paths.length > none.ctx.paths.length + 10, 'rings, spikes and rubble');
  assert.equal(hit.ctx.rects.length, none.ctx.rects.length + 1, 'one flash');
  const over = draw({ k: 1, x: 640, y: 360, s: 1 });
  assert.equal(over.ctx.paths.length, none.ctx.paths.length);
  assert.equal(over.ctx.rects.length, none.ctx.rects.length);
  assert.equal(hit.ctx.globalAlpha, 1);
});

test('shake over the frozen picture never shows past its edge', () => {
  for (const t of [0, 0.03, 0.06, 0.09, 0.12]) {
    const ctx = fakeCtx();
    let shift = null;
    const image = ctx.drawImage;
    ctx.drawImage = (img, ...rest) => { if (img.id === 'retrato') shift = ctx.m[4]; image.call(ctx, img, ...rest); };
    drawCutscene(ctx, art, state({ shake: 30 }), 1280, 720, t, false, backdropOf(1920, 1080));
    const pic = ctx.images[0];
    assert.ok(pic.x + shift <= 1e-9, `left edge at ${pic.x + shift} (t ${t})`);
    assert.ok(pic.x + pic.w + shift >= 1280 - 1e-9, `right edge at ${pic.x + pic.w + shift} (t ${t})`);
  }
});
