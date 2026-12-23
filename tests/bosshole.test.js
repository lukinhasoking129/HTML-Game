import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawBossPuppet } from '../src/render/draw.js';
import { bossPuppetPose } from '../src/render/bosspose.js';

const IDENTITY = [1, 0, 0, 1, 0, 0];

// The Matriarch rig with the real parts file and no images.
const info = JSON.parse(readFileSync(new URL('../assets/parts/enemy-matriarch.json', import.meta.url), 'utf8'));
const rig = { name: 'enemy-matriarch', type: 'matriarch', viewBox: info.viewBox, ground: info.ground, parts: info.parts, byId: Object.fromEntries(info.parts.map((p) => [p.id, p])) };
rig.root = rig.byId[info.root];
const puppets = { boss: rig, cache: { part: (r, id) => ({ id, width: 40, height: 60 }) } };
const SPRITE = { width: 200, height: 300 };

// Records the order of fills, clips, pieces (drawImage) and each path's points.
function fakeCtx() {
  const c = {
    m: [...IDENTITY], stack: [], ev: [], path: [], ellipses: 0,
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    beginPath() { c.path = []; },
    moveTo(x, y) { c.path.push([x, y]); },
    lineTo(x, y) { c.path.push([x, y]); },
    closePath() {},
    arc() { c.ellipses++; },
    fill() { c.ev.push(['fill', c.path.map((p) => [...p])]); },
    stroke() {},
    clip() { c.ev.push(['clip', c.path.map((p) => [...p])]); },
    rect() { c.ev.push(['rect']); },
    save() { c.stack.push([...c.m]); },
    restore() { c.m = c.stack.pop(); },
    drawImage() { c.ev.push(['img']); },
    translate() {}, rotate() {}, scale() {}, // the rig's own transforms are not checked here
  };
  return c;
}

const frame = (sink) => {
  const ctx = fakeCtx();
  const pose = bossPuppetPose(0, { stage: 'burrowSink', stageT: 0.5, stageDur: 0.5 });
  pose.sink = sink;
  drawBossPuppet(ctx, puppets, pose, 100, 200, 1, SPRITE, 60, 1, false);
  return ctx;
};
const kinds = (ctx, k) => ctx.ev.filter((e) => e[0] === k);

test('with sink 0 there is no clip, no hole and no lip', () => {
  const ctx = frame(0);
  assert.equal(kinds(ctx, 'clip').length, 0);
  assert.equal(kinds(ctx, 'fill').length, 0);
  assert.equal(ctx.ellipses, 0);
  assert.deepEqual(ctx.m, IDENTITY);
});

test('sinking: the clip is a curved mouth (more than 10 points), the hole is filled before the pieces, the lip after', () => {
  const ctx = frame(0.5);
  const [clip] = kinds(ctx, 'clip');
  assert.ok(clip, 'a clip was made');
  assert.ok(clip[1].length > 10, `mouth points ${clip[1].length}`);
  assert.equal(kinds(ctx, 'rect').length, 0);
  const imgs = ctx.ev.map((e, i) => (e[0] === 'img' ? i : -1)).filter((i) => i >= 0);
  const fills = ctx.ev.map((e, i) => (e[0] === 'fill' ? i : -1)).filter((i) => i >= 0);
  assert.ok(fills.length >= 2, 'the hole and the lip are filled');
  assert.ok(fills[0] < imgs[0], 'the hole is behind the pieces');
  assert.ok(fills[fills.length - 1] > imgs[imgs.length - 1], 'the lip is in front of the pieces');
  assert.deepEqual(ctx.m, IDENTITY);
  assert.equal(ctx.stack.length, 0);
});

test('the ragged edge is the same point for point on two frames in a row (cached per rig)', () => {
  const a = frame(0.5);
  const b = frame(0.5);
  const holeA = kinds(a, 'fill')[0][1];
  const holeB = kinds(b, 'fill')[0][1];
  assert.equal(holeA.length, 24);
  assert.deepEqual(holeA, holeB);
});
