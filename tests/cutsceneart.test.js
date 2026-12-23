import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CUTSCENES } from '../src/data/cutscenes.js';
import { layersOf } from '../src/game/cutscene.js';
import { parseViewBox, rasterize, maxZoom } from '../src/render/cutsceneart.js';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-80.0 -80.0 1440.0 880.0" width="1440" height="880"></svg>';

test('parseViewBox reads the viewBox of an SVG text', () => {
  assert.deepEqual(parseViewBox(SVG), { x: -80, y: -80, w: 1440, h: 880 });
});

test('parseViewBox rejects an SVG with no viewBox', () => {
  assert.throws(() => parseViewBox('<svg width="10"></svg>'), /viewBox/);
});

// Canvas stand-ins: each makeCanvas call logs its size, and every drawImage goes to one shared log.
function makeCanvasFactory() {
  const sizes = [];
  const draws = [];
  const makeCanvas = (w, h) => {
    sizes.push({ w, h });
    const canvas = { width: w, height: h, getContext: () => ({ drawImage: (img, ...args) => draws.push({ img, args }) }) };
    return canvas;
  };
  return { makeCanvas, sizes, draws };
}

test('rasterize caps the longest side at 4096 px', () => {
  const loaded = new Map([['big', { img: { id: 'big' }, x: 0, y: 0, w: 4000, h: 2000 }]]);
  const { makeCanvas, sizes } = makeCanvasFactory();
  const out = rasterize(loaded, ['big'], () => 1.5, makeCanvas);
  assert.equal(sizes[0].w, 4096);
  assert.equal(sizes[0].h, 2048);
  assert.equal(out.get('big').w, 4000);
  assert.equal(out.get('big').x, 0);
});

test('rasterize keeps a small layer at the asked size', () => {
  const loaded = new Map([['small', { img: { id: 's' }, x: 0, y: 0, w: 100, h: 50 }]]);
  const { makeCanvas, sizes } = makeCanvasFactory();
  rasterize(loaded, ['small'], () => 1.5, makeCanvas);
  assert.deepEqual(sizes[0], { w: 150, h: 75 });
});

test('rasterize calls drawImage once per layer', () => {
  const loaded = new Map([
    ['a', { img: { id: 'a' }, x: 0, y: 0, w: 100, h: 100 }],
    ['b', { img: { id: 'b' }, x: 0, y: 0, w: 200, h: 100 }],
    ['c', { img: { id: 'c' }, x: 0, y: 0, w: 300, h: 100 }],
  ]);
  const { makeCanvas, draws } = makeCanvasFactory();
  const out = rasterize(loaded, ['a', 'b', 'c'], () => 1, makeCanvas);
  assert.equal(draws.length, 3);
  assert.deepEqual(draws.map((d) => d.img.id), ['a', 'b', 'c']);
  assert.equal(out.size, 3);
});

test('rasterize leaves out a name that was not loaded', () => {
  const loaded = new Map([['a', { img: { id: 'a' }, x: 0, y: 0, w: 100, h: 100 }]]);
  const { makeCanvas, draws } = makeCanvasFactory();
  const out = rasterize(loaded, ['a', 'nope'], () => 1, makeCanvas);
  assert.equal(out.has('nope'), false);
  assert.equal(draws.length, 1);
});

test('maxZoom takes the biggest camera zoom times layer scale of that layer over the scene', () => {
  const shots = [
    {
      camera: { from: { x: 0, y: 0, zoom: 1 }, to: { x: 0, y: 0, zoom: 1.5 } },
      layers: [
        { src: 'a', depth: 1, from: { scale: 1 }, to: { scale: 1.2 } }, // (1 + 0.5 * 1) * 1.2 = 1.8
        { src: 'b', depth: 0.5, dx: 0, dy: 0, alpha: 1, scale: 1 }, // (1 + 0.5 * 0.5) * 1 = 1.25
      ],
    },
    {
      camera: { from: { x: 0, y: 0, zoom: 1.2 }, to: { x: 0, y: 0, zoom: 1.2 } },
      layers: [{ src: 'c', depth: 2 }], // (1 + 0.2 * 2) = 1.4
    },
  ];
  for (const [src, want] of [['a', 1.8], ['b', 1.25], ['c', 1.4]]) assert.ok(Math.abs(maxZoom(shots, src) - want) < 1e-9, `${src}: ${maxZoom(shots, src)}`);
});

test('rasterize sizes each layer by its own factor and never goes past 1.75 px per unit', () => {
  const box = { x: 0, y: 0, w: 100, h: 100 };
  const loaded = new Map([['far', { img: {}, ...box }], ['near', { img: {}, ...box }]]);
  const { makeCanvas, sizes } = makeCanvasFactory();
  rasterize(loaded, ['far', 'near'], (src) => (src === 'far' ? 1 : 6), makeCanvas);
  assert.deepEqual(sizes, [{ w: 100, h: 100 }, { w: 175, h: 175 }]);
});

// Full HD at dpr 1. Before the limits, the Hard ending took 412 MB.
test('no scene keeps more than 200 MB of layers on a 1920 px wide canvas', () => {
  for (const [id, { shots }] of Object.entries(CUTSCENES)) {
    const names = layersOf(id);
    const loaded = new Map(names.map((src) => [src, { img: {}, ...parseViewBox(readFileSync(new URL(`../assets/cutscenes/${src}.svg`, import.meta.url), 'utf8')) }]));
    const { makeCanvas, sizes } = makeCanvasFactory();
    rasterize(loaded, names, (src) => 1.5 * maxZoom(shots, src), makeCanvas);
    const mb = sizes.reduce((sum, s) => sum + s.w * s.h * 4, 0) / 1048576;
    assert.ok(mb < 200, `${id}: ${mb.toFixed(0)} MB`);
  }
});
