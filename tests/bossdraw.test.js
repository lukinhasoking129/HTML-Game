import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawBossPuppet, createBossTimers, trackBossTimers } from '../src/render/draw.js';
import { drawRig } from '../src/render/puppet.js';
import { bossPuppetPose, HURT_TIME } from '../src/render/bosspose.js';

const IDENTITY = [1, 0, 0, 1, 0, 0];

// The Matriarch rig as loadRig builds it, with the real parts file and no images.
const info = JSON.parse(readFileSync(new URL('../assets/parts/enemy-matriarch.json', import.meta.url), 'utf8'));
const rig = { name: 'enemy-matriarch', type: 'matriarch', viewBox: info.viewBox, ground: info.ground, parts: info.parts, byId: Object.fromEntries(info.parts.map((p) => [p.id, p])) };
rig.root = rig.byId[info.root];

// A context that follows the matrix like a canvas (translate, rotate, scale, save and restore), logs each draw call
// with it, and counts clips.
function fakeCtx() {
  const c = {
    m: [...IDENTITY], stack: [], log: [], clips: 0, rects: [], lines: 0,
    moveTo() {}, closePath() {}, fill() {}, stroke() {}, arc() {},
    lineTo() { c.lines++; },
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    translate(x, y) { c.mul([1, 0, 0, 1, x, y]); },
    rotate(r) { c.mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
    scale(sx, sy) { c.mul([sx, 0, 0, sy, 0, 0]); },
    beginPath() {},
    rect(x, y, w, h) { c.rects.push([x, y, w, h]); },
    clip() { c.clips++; },
    save() { c.stack.push([...c.m]); },
    restore() { c.m = c.stack.pop(); },
    drawImage(img) { c.log.push({ id: img.id, m: [...c.m] }); },
    mul(b) {
      const m = c.m;
      c.m = [m[0] * b[0] + m[2] * b[1], m[1] * b[0] + m[3] * b[1], m[0] * b[2] + m[2] * b[3], m[1] * b[2] + m[3] * b[3],
        m[0] * b[4] + m[2] * b[5] + m[4], m[1] * b[4] + m[3] * b[5] + m[5]];
    },
  };
  return c;
}

// Each piece is a canvas stand-in named by its id.
const puppets = { boss: rig, cache: { part: (r, id) => ({ id, width: 40, height: 60 }) } };
const SPRITE = { width: 200, height: 300 }; // the sprite canvas at this size: the box her pieces fill

// Applies a matrix to a point.
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

test('drawing the Matriarch puppet ends with the identity matrix', () => {
  const ctx = fakeCtx();
  drawBossPuppet(ctx, puppets, bossPuppetPose(0.4, { stage: 'slamWarn', stageT: 0.5, stageDur: 1.1 }), 100, 200, -1, SPRITE, 60, 1, true);
  assert.deepEqual(ctx.m, IDENTITY);
  assert.equal(ctx.stack.length, 0);
});

test('a zero pose fills the sprite box: viewBox corners on its corners, feet on the bottom, mirrored by facing', () => {
  const [vx, vy, vw, vh] = rig.viewBox;
  const right = fakeCtx();
  drawBossPuppet(right, puppets, bossPuppetPose(0, {}), 100, 200, 1, SPRITE, 60, 1, false);
  const left = fakeCtx();
  drawBossPuppet(left, puppets, bossPuppetPose(0, {}), 100, 200, -1, SPRITE, 60, 1, false);
  const [m] = right.log.map((x) => x.m);
  const [ml] = left.log.map((x) => x.m);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  let [px, py] = apply(m, vx, vy);
  near(px, 100 - 100); near(py, 200 - 150); // top left of the box
  [px, py] = apply(m, vx + vw, vy + vh);
  near(px, 100 + 100); near(py, 200 + 150); // bottom right: the feet on y + height / 2
  [px] = apply(ml, vx, vy);
  near(px, 100 + 100); // facing left: the top left corner of the viewBox is on the right side
});

test('sunk, everything below the ground line is clipped away, and save and restore balance', () => {
  const ctx = fakeCtx();
  const pose = bossPuppetPose(0, { stage: 'burrowSink', stageT: 0.5, stageDur: 0.5 });
  assert.ok(pose.sink > 0);
  drawBossPuppet(ctx, puppets, pose, 100, 200, 1, SPRITE, 60, 1, false);
  assert.equal(ctx.clips, 1);
  assert.equal(ctx.rects.length, 0, 'the clip is a curved mouth, not a straight ground line');
  assert.ok(ctx.lines > 10, `the mouth has ${ctx.lines} points`);
  assert.equal(ctx.stack.length, 0, 'save and restore do not balance');
  assert.deepEqual(ctx.m, IDENTITY);
});

test('out of the ground she is not clipped', () => {
  const ctx = fakeCtx();
  drawBossPuppet(ctx, puppets, bossPuppetPose(0, {}), 100, 200, 1, SPRITE, 60, 1, false);
  assert.equal(ctx.clips, 0);
});

// A world with her in it; the test sets her stage and clock before each frame.
function bossWorld() {
  return { boss: { hp: 100, maxHp: 100, facing: 1, x: 0, y: 0, ai: { stage: 'pause', t: 0.5, dur: 1 } }, player: { x: 50, y: 0 } };
}
function setStage(world, stage) {
  Object.assign(world.boss.ai, { stage, t: 0.5, dur: 1 });
}

test('emerging is on only for the slamRing that follows burrowWarn', () => {
  const world = bossWorld();
  const s = createBossTimers();
  const out = {};
  let t = 0;
  const frame = (stage) => {
    setStage(world, stage);
    t += 0.01;
    return trackBossTimers(s, world, t, out).emerging;
  };
  assert.equal(frame('burrowWarn'), false);
  assert.equal(frame('slamRing'), true, 'the slamRing after burrowWarn must emerge');
  assert.equal(frame('slamRing'), true, 'still the same slamRing');
  assert.equal(frame('pause'), false);
  assert.equal(frame('sweep'), false);
  assert.equal(frame('slamRing'), false, 'a slamRing after a sweep does not emerge');
});

test('a hit (a hp drop) starts the hurt timer, which counts down in render time', () => {
  const world = bossWorld();
  const s = createBossTimers();
  const out = {};
  trackBossTimers(s, world, 2.0, out);
  assert.equal(out.hurtT, 0);
  world.boss.hp = 90;
  trackBossTimers(s, world, 2.0, out);
  assert.equal(out.hurtT, HURT_TIME);
  assert.equal(out.hurtSide, 1, 'the hero is to the right, and she faces right');
  trackBossTimers(s, world, 2.05, out);
  assert.ok(Math.abs(out.hurtT - (HURT_TIME - 0.05)) < 1e-9);
  trackBossTimers(s, world, 2.2, out);
  assert.equal(out.hurtT, 0);
});

test('stage time and the stage length come from her AI; a new world starts the timers over', () => {
  const world = bossWorld();
  const s = createBossTimers();
  const out = {};
  setStage(world, 'sweep');
  world.boss.ai.t = 0.25;
  trackBossTimers(s, world, 1.0, out);
  assert.ok(Math.abs(out.stageT - 0.75) < 1e-9);
  assert.equal(out.stageDur, 1);
  assert.equal(out.prevStage, null);
  const next = bossWorld();
  next.boss.hp = 40; // a new world does not count as a hit
  trackBossTimers(s, next, 1.1, out);
  assert.equal(out.hurtT, 0);
  assert.equal(out.prevStage, null, 'the new world forgets the stage before');
});

test('scale 1 leaves the matrix alone, and any other scale changes it', () => {
  const plain = { body: { dx: 0, dy: 0, rot: 0 }, parts: Object.fromEntries(info.parts.map((p) => [p.id, { dx: 0, dy: 0, rot: 0 }])) };
  const unit = { body: plain.body, parts: { ...plain.parts, eye: { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 } } };
  const grown = { body: plain.body, parts: { ...plain.parts, eye: { dx: 0, dy: 0, rot: 0, sx: 2, sy: 1 } } };
  const logOf = (pose) => {
    const ctx = fakeCtx();
    drawRig(ctx, rig, pose, (p) => ({ id: p.id }));
    return ctx.log;
  };
  const a = logOf(plain);
  const b = logOf(unit);
  assert.deepEqual(b, a, 'scale 1 changed a matrix');
  const c = logOf(grown);
  const eyeA = a.find((x) => x.id === 'eye').m;
  const eyeC = c.find((x) => x.id === 'eye').m;
  assert.notDeepEqual(eyeC, eyeA, 'scale 2 did not change the eye');
});
