import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawHeroPuppet, createHeroTimers, trackHeroTimers } from '../src/render/draw.js';
import { drawRig } from '../src/render/puppet.js';
import { heroPuppetPose, HERO_PARTS, HERO_HURT_TIME, SWIPE_TIME } from '../src/render/heropose.js';

const IDENTITY = [1, 0, 0, 1, 0, 0];
const ORDER = ['lining', 'foot_l', 'foot_mid', 'foot_r', 'cloak', 'arm', 'claw', 'head']; // hero.json drawing order

// The hero rig as loadRig builds it, with the real parts file and no images.
const info = JSON.parse(readFileSync(new URL('../assets/parts/hero.json', import.meta.url), 'utf8'));
const rig = { name: 'hero', type: 'hero', viewBox: info.viewBox, parts: info.parts, byId: Object.fromEntries(info.parts.map((p) => [p.id, p])) };
rig.root = rig.byId[info.root];

// A context that follows the matrix like a canvas (translate, rotate, save and restore) and logs each draw call with it.
function fakeCtx() {
  const c = {
    m: [...IDENTITY], stack: [], log: [],
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    translate(x, y) { c.mul([1, 0, 0, 1, x, y]); },
    rotate(r) { c.mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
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

// Each piece is a canvas stand-in named by its id; the closed-eye head is its own canvas.
function fakePuppets() {
  const canvas = (id) => ({ id, width: 40, height: 60 });
  const pieces = Object.fromEntries(info.parts.map((p) => [p.id, canvas(p.id)]));
  const blinkCanvas = canvas('head_blink');
  return { hero: rig, cache: { part: (r, id) => pieces[id], blink: () => blinkCanvas } };
}

const STILL_POSE = { body: { dx: 0, dy: 0, rot: 0 }, parts: Object.fromEntries(HERO_PARTS.map((n) => [n, { dx: 0, dy: 0, rot: 0 }])) };

// A context that logs each turn (rotate) and each piece (drawImage) in order, to read the chain of turns.
function eventCtx() {
  const ev = [];
  return { ev, setTransform() {}, translate() {}, save() {}, restore() {},
    rotate: (r) => ev.push(['rot', r]), drawImage: (img) => ev.push(['img', img.id]) };
}

test('hero.json names the closed-eye head, and the puppet draws it', () => {
  assert.equal(info.blink, 'hero/head_blink.svg');
});

test('drawing the hero puppet draws its 8 pieces in the drawing order of hero.json', () => {
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), heroPuppetPose(0.3, { moving: true }), 100, 200, 1, 60, 1, false);
  assert.deepEqual(ctx.log.map((x) => x.id), ORDER);
});

test('drawing the hero puppet ends with the identity matrix', () => {
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), heroPuppetPose(0.3, { swipeT: 0.1, hurtT: 0.1 }), 100, 200, -1, 60, 1.5, true);
  assert.deepEqual(ctx.m, IDENTITY);
});

test('a zero pose leaves every piece on the same matrix, and facing left mirrors it', () => {
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), STILL_POSE, 100, 200, -1, 60, 1, false);
  const [first] = ctx.log;
  assert.notDeepEqual(first.m, IDENTITY);
  assert.ok(first.m[0] < 0, 'facing -1 does not mirror the hero');
  for (const x of ctx.log) assert.deepEqual(x.m, first.m, `${x.id} is turned by a zero pose`);
});

test('while blinking, the closed-eye head is drawn in the head\'s place', () => {
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), heroPuppetPose(0.3, {}), 100, 200, 1, 60, 1, true);
  assert.deepEqual(ctx.log.map((x) => x.id), [...ORDER.slice(0, -1), 'head_blink']);
});

test('the claw (grandchild of the cloak) turns around the cloak, then the arm, then itself', () => {
  const pose = { body: { dx: 0, dy: 0, rot: 0 }, parts: { ...STILL_POSE.parts, cloak: { dx: 0, dy: 0, rot: 0.1 }, arm: { dx: 0, dy: 0, rot: 0.2 }, claw: { dx: 0, dy: 0, rot: 0.3 } } };
  const ctx = eventCtx();
  drawRig(ctx, rig, pose, (p) => ({ id: p.id }));
  const from = ctx.ev.findIndex((e) => e[0] === 'img' && e[1] === 'arm');
  const to = ctx.ev.findIndex((e) => e[0] === 'img' && e[1] === 'claw');
  assert.deepEqual(ctx.ev.slice(from + 1, to).filter((e) => e[0] === 'rot').map((e) => e[1]), [0.1, 0.2, 0.3]);
});

test('the swipe runs 0.25 s from the claw effect, even after the effect is gone at 0.18 s', () => {
  const world = { effects: [{ kind: 'claw', t: 0 }], player: { hp: 100 } };
  const s = createHeroTimers();
  const out = {};
  trackHeroTimers(s, world, 1.0, out);
  assert.equal(out.swipeT, 0);
  trackHeroTimers(s, world, 1.1, out);
  assert.ok(Math.abs(out.swipeT - 0.1) < 1e-9);
  world.effects.length = 0; // removed by the game at 0.18 s
  trackHeroTimers(s, world, 1.2, out);
  assert.ok(Math.abs(out.swipeT - 0.2) < 1e-9, `swipeT ${out.swipeT} after the effect is gone`);
  trackHeroTimers(s, world, 1.0 + SWIPE_TIME - 0.01, out);
  assert.ok(out.swipeT > 0 && out.swipeT < SWIPE_TIME);
  trackHeroTimers(s, world, 1.0 + SWIPE_TIME + 0.01, out);
  assert.equal(out.swipeT, -1, 'no swipe after 0.25 s');
});

test('a hp drop starts the hit pose, which counts down in render time', () => {
  const world = { effects: [], player: { hp: 100 } };
  const s = createHeroTimers();
  const out = {};
  trackHeroTimers(s, world, 2.0, out);
  assert.equal(out.hurtT, 0);
  world.player.hp = 90;
  trackHeroTimers(s, world, 2.0, out);
  assert.equal(out.hurtT, HERO_HURT_TIME);
  trackHeroTimers(s, world, 2.05, out);
  assert.ok(Math.abs(out.hurtT - (HERO_HURT_TIME - 0.05)) < 1e-9);
  trackHeroTimers(s, world, 2.2, out);
  assert.equal(out.hurtT, 0);
});

test('a heal does not start the hit pose, and a new run does not either', () => {
  const world = { effects: [], player: { hp: 90 } };
  const s = createHeroTimers();
  const out = {};
  trackHeroTimers(s, world, 3.0, out);
  world.player.hp = 100; // heal
  trackHeroTimers(s, world, 3.1, out);
  assert.equal(out.hurtT, 0, 'a heal hit');
  const next = { effects: [], player: { hp: 50 } }; // a new run starts below the old hp
  trackHeroTimers(s, next, 3.2, out);
  assert.equal(out.hurtT, 0, 'a new run hit');
});
