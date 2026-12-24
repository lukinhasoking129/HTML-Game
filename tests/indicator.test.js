import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offscreenArrow } from '../src/render/indicator.js';

const view = { w: 1000, h: 600, zoom: 1 };
const cam = { x: 0, y: 0 };
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('A target on screen gives no arrow', () => {
  assert.equal(offscreenArrow({ x: 0, y: 0 }, cam, view), null);
  assert.equal(offscreenArrow({ x: 499, y: -299 }, cam, view), null, 'just inside the top right');
});

test('Off the right: the arrow sits 40 px from the right edge and points right', () => {
  const a = offscreenArrow({ x: 600, y: 0 }, cam, view);
  assert.ok(near(a.x, 960) && near(a.y, 300), `at ${a.x}, ${a.y}`);
  assert.ok(near(a.angle, 0), `angle ${a.angle}`);
});

test('Off the left: 40 px from the left edge, pointing left', () => {
  const a = offscreenArrow({ x: -600, y: 0 }, cam, view);
  assert.ok(near(a.x, 40) && near(a.y, 300), `at ${a.x}, ${a.y}`);
  assert.ok(near(Math.abs(a.angle), Math.PI), `angle ${a.angle}`);
});

test('Off the top: 40 px from the top edge, pointing up', () => {
  const a = offscreenArrow({ x: 0, y: -400 }, cam, view);
  assert.ok(near(a.x, 500) && near(a.y, 40), `at ${a.x}, ${a.y}`);
  assert.ok(near(a.angle, -Math.PI / 2), `angle ${a.angle}`);
});

test('Off the bottom: 40 px from the bottom edge, pointing down', () => {
  const a = offscreenArrow({ x: 0, y: 400 }, cam, view);
  assert.ok(near(a.x, 500) && near(a.y, 560), `at ${a.x}, ${a.y}`);
  assert.ok(near(a.angle, Math.PI / 2), `angle ${a.angle}`);
});

test('Diagonals: the arrow is 40 px inside the nearest edge and turned to the target', () => {
  const dr = offscreenArrow({ x: 1000, y: 1000 }, cam, view);
  assert.ok(near(dr.angle, Math.PI / 4), `angle ${dr.angle}`);
  assert.ok(near(dr.x, 760) && near(dr.y, 560), `at ${dr.x}, ${dr.y}`);

  const ul = offscreenArrow({ x: -1000, y: -1000 }, cam, view);
  assert.ok(near(ul.angle, -3 * Math.PI / 4), `angle ${ul.angle}`);
  assert.ok(near(ul.x, 240) && near(ul.y, 40), `at ${ul.x}, ${ul.y}`);
});

test('The camera centre and the zoom are taken into account', () => {
  const zoomed = { w: 1000, h: 600, zoom: 2 };
  assert.equal(offscreenArrow({ x: 200, y: 0 }, cam, zoomed), null, '200 units at zoom 2 is 400 px: on screen');
  const a = offscreenArrow({ x: 300, y: 0 }, { x: 300, y: 0 }, zoomed);
  assert.equal(a, null, 'the camera on the target is on screen');
  const b = offscreenArrow({ x: 300, y: 0 }, cam, zoomed);
  assert.ok(near(b.x, 960), `at ${b.x}`);
});

test('The margin is a parameter, 40 by default', () => {
  const a = offscreenArrow({ x: 600, y: 0 }, cam, view, 10);
  assert.ok(near(a.x, 990), `at ${a.x}`);
});

test('With a pad, a target whose body still reaches the view gives no arrow', () => {
  assert.equal(offscreenArrow({ x: 0, y: -405 }, cam, view, 40, 112), null, 'centre 105 above the top, body still in view');
  assert.ok(offscreenArrow({ x: 0, y: -405 }, cam, view, 40, 0) !== null, 'with no pad the same point gets an arrow');
  assert.ok(offscreenArrow({ x: 0, y: -420 }, cam, view, 40, 112) !== null, 'past the pad: arrow');
});

test('A bigger top margin moves the arrow down only at the top edge', () => {
  const up = offscreenArrow({ x: 0, y: -400 }, cam, view, 40, 0, 150);
  assert.ok(near(up.x, 500) && near(up.y, 150), `at ${up.x}, ${up.y}`);
  const down = offscreenArrow({ x: 0, y: 400 }, cam, view, 40, 0, 150);
  assert.ok(near(down.y, 560), `at ${down.y}`);
});
