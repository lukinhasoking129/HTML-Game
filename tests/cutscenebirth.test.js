import { test } from 'node:test';
import assert from 'node:assert/strict';
import { birthOrigin, fitBackdropBox, projectToStage } from '../src/render/cutscenebirth.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} != ${b}`);

test('fitBackdropBox: a 16:9 capture fills the whole 1280 x 720 stage', () => {
  const box = fitBackdropBox(1920, 1080);
  near(box.x, 0);
  near(box.y, 0);
  near(box.w, 1280);
  near(box.h, 720);
});

test('fitBackdropBox: a portrait capture (1080 x 1920) still covers the whole width, cropped above and below', () => {
  const box = fitBackdropBox(1080, 1920);
  near(box.x, 0);
  near(box.w, 1280, `w ${box.w}`);
  near(box.h, 1280 * (1920 / 1080), `h ${box.h}`);
  near(box.y, (720 - box.h) / 2, `y ${box.y}`);
});

test('fitBackdropBox: a very wide capture (3440 x 1080) covers the 545 tall picture, cropped at the sides', () => {
  const box = fitBackdropBox(3440, 1080);
  near(box.h, 545, `h ${box.h}`);
  near(box.w, 545 * (3440 / 1080), `w ${box.w}`);
  near(box.x, (1280 - box.w) / 2, `x ${box.x}`);
  near(box.w / box.h, 3440 / 1080, 'proportion');
});

test('projectToStage: the camera centre maps to the centre of the box, for any box, zoom and size', () => {
  const cases = [
    { box: { x: 0, y: 0, w: 1280, h: 720 }, zd: 1, cw: 1920, ch: 1080 },
    { box: { x: 437.5, y: 0, w: 405, h: 720 }, zd: 1.6, cw: 1080, ch: 1920 },
    { box: { x: 0, y: 200, w: 1280, h: 300 }, zd: 0.7, cw: 3440, ch: 1080 },
  ];
  for (const { box, zd, cw, ch } of cases) {
    const p = projectToStage(300, 500, 300, 500, zd, cw, ch, box);
    near(p.x, box.x + box.w / 2, `x for ${JSON.stringify(box)}`);
    near(p.y, box.y + box.h / 2, `y for ${JSON.stringify(box)}`);
  }
});

test('projectToStage: one world unit to the right moves the stage point by zoom * box.w / cw', () => {
  const box = { x: 437.5, y: 0, w: 405, h: 720 };
  const zd = 1.6;
  const cw = 1080;
  const ch = 1920;
  const p0 = projectToStage(300, 500, 300, 500, zd, cw, ch, box);
  const p1 = projectToStage(301, 500, 300, 500, zd, cw, ch, box);
  near(p1.x - p0.x, (zd * box.w) / cw, `step ${p1.x - p0.x}`);
  near(p1.y - p0.y, 0, 'no vertical move');
});

test('birthOrigin: on a 1920 x 1080 capture the design is used as drawn (scale 1, push about 1)', () => {
  const o = birthOrigin(180, -40, 0, 0, 1, 1920, 1080);
  assert.ok(Math.abs(o.x - (640 + 120)) < 1e-9, `x ${o.x}`);
  assert.ok(Math.abs(o.y - (360 - 40 * (2 / 3))) < 1e-9, `y ${o.y}`);
  assert.ok(Math.abs(o.scale - 1) < 1e-9, `scale ${o.scale}`);
  assert.ok(Math.abs(o.push - 1) < 0.05, `push ${o.push}`);
});

test('birthOrigin: a portrait phone is drawn bigger (the picture covers the width), so the camera does not push in', () => {
  const phone = birthOrigin(0, 0, 0, 0, 0.6 * 3, 1170, 2532);
  assert.ok(phone.scale > 1, `scale ${phone.scale}`);
  assert.equal(phone.push, 0);
});
