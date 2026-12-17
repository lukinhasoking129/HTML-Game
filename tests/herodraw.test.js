import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawHeroPuppet, drawHeroPreview, createHeroTimers, trackHeroTimers } from '../src/render/draw.js';
import { drawRig, activePassives } from '../src/render/puppet.js';
import { heroPuppetPose, tipPose, HERO_PARTS, HERO_HURT_TIME, SWIPE_TIME } from '../src/render/heropose.js';

const IDENTITY = [1, 0, 0, 1, 0, 0];
const ORDER = ['lining', 'foot_l', 'foot_mid', 'foot_r', 'cloak', 'arm', 'claw', 'head']; // hero.json drawing order

// The hero rig as loadRig builds it, with the real parts file and no images.
const info = JSON.parse(readFileSync(new URL('../assets/parts/hero.json', import.meta.url), 'utf8'));
const rig = { name: 'hero', type: 'hero', viewBox: info.viewBox, parts: info.parts, passives: info.passives, byId: Object.fromEntries(info.parts.map((p) => [p.id, p])) };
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
  return { hero: rig, cache: { part: (r, id) => pieces[id], blink: () => blinkCanvas, passive: (r, p) => ({ id: 'passive:' + p.file }) } };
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

test('the Wardrobe preview sizes its canvas, draws the hero and ends with the identity matrix', () => {
  const ctx = fakeCtx();
  ctx.clearRect = () => {};
  const canvas = { clientWidth: 70, clientHeight: 50, width: 0, height: 0, getContext: () => ctx };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => ({ width: 40, height: 60 }) };
  drawHeroPreview(canvas, fakePuppets(), cache, 0.3, false, 1);
  assert.equal(canvas.width, 70);
  assert.equal(canvas.height, 50);
  assert.deepEqual(ctx.log.map((x) => x.id), ORDER);
  assert.deepEqual(ctx.m, IDENTITY);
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

// The passive pieces: the fake cache names each one by its file.
const PASSIVE = (file) => 'passive:' + file;
const BLADE = 'hero/passives/sharpBone-1-blade.svg';
const SWIRL_BACK = 'hero/passives/abyssalPull-1-swirl_back.svg';
const SWIRL_FRONT = 'hero/passives/abyssalPull-1-swirl_front.svg';
const TIP_L = 'hero/passives/quickTendrils-1-tip_l_out.svg';
const WALK = { moving: true };
const WALK_POSE = heroPuppetPose(0.3, WALK);
const tipOf = (x) => tipPose(0.3, WALK, x);

test('with no passives the hero is drawn in the same order as before', () => {
  assert.deepEqual(activePassives(rig, {}), []);
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), WALK_POSE, 100, 200, 1, 60, 1, false, activePassives(rig, {}));
  assert.deepEqual(ctx.log.map((x) => x.id), ORDER);
});

test('a passive level picks its set: levels 1-2 use set 1, 3-4 use set 3, 5 uses set 5', () => {
  const sets = (n) => activePassives(rig, { sharpBone: n }).map((p) => p.level);
  assert.deepEqual(sets(2), [1]);
  assert.deepEqual(sets(4), [3]);
  assert.deepEqual(sets(5), [5]);
  assert.deepEqual(sets(0), []);
});

test('Sharp Bone: the claw is not drawn, and the blade comes right after the arm, in the claw\'s matrix', () => {
  const plain = fakeCtx();
  drawHeroPuppet(plain, fakePuppets(), WALK_POSE, 100, 200, 1, 60, 1, false, []);
  const clawM = plain.log.find((x) => x.id === 'claw').m;
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), WALK_POSE, 100, 200, 1, 60, 1, false, activePassives(rig, { sharpBone: 1 }), tipOf);
  const ids = ctx.log.map((x) => x.id);
  assert.ok(!ids.includes('claw'), 'the claw is still drawn');
  assert.equal(ids.indexOf(PASSIVE(BLADE)), ids.indexOf('arm') + 1, 'the blade is not right after the arm');
  assert.deepEqual(ctx.log[ids.indexOf(PASSIVE(BLADE))].m, clawM);
});

test('swirl_back is the first thing drawn, and swirl_front comes right after foot_r', () => {
  const ctx = fakeCtx();
  drawHeroPuppet(ctx, fakePuppets(), WALK_POSE, 100, 200, 1, 60, 1, false, activePassives(rig, { abyssalPull: 1 }), tipOf);
  const ids = ctx.log.map((x) => x.id);
  assert.equal(ids[0], PASSIVE(SWIRL_BACK));
  assert.equal(ids.indexOf(PASSIVE(SWIRL_FRONT)), ids.indexOf('foot_r') + 1);
});

test('a tentacle tip does not take its foot\'s pose, only its own around its pivot', () => {
  const extras = activePassives(rig, { quickTendrils: 1 });
  const tipMatrix = (pose) => {
    const ctx = fakeCtx();
    drawHeroPuppet(ctx, fakePuppets(), pose, 100, 200, 1, 60, 1, false, extras, tipOf);
    return ctx.log.find((x) => x.id === PASSIVE(TIP_L)).m;
  };
  const footMoved = { ...WALK_POSE, parts: { ...WALK_POSE.parts, foot_l: { dx: 0, dy: 0, rot: 0 } } };
  assert.notDeepEqual(WALK_POSE.parts.foot_l, footMoved.parts.foot_l);
  assert.deepEqual(tipMatrix(WALK_POSE), tipMatrix(footMoved));
});

test('the matrix is the identity again after the passives are drawn', () => {
  const ctx = fakeCtx();
  drawRig(ctx, rig, WALK_POSE, (p) => ({ id: p.id }), activePassives(rig, { sharpBone: 5, quickTendrils: 5, abyssalPull: 5 }), tipOf);
  assert.deepEqual(ctx.m, IDENTITY);
});

// The accessories: a crown after the head, and horns after the cloak; both hang from the head. The fake cache names each by its file.
const CROWN = 'passive:hero/accessories/bone-crown.svg';
const HORNS = 'passive:hero/accessories/horns.svg';
const withAccessories = {
  ...rig,
  accessories: [
    { id: 'boneCrown', file: 'hero/accessories/bone-crown.svg', parent: 'head', after: 'head' },
    { id: 'horns', file: 'hero/accessories/horns.svg', parent: 'head', after: 'cloak' },
  ],
};

// The Wardrobe preview drawn with this accessory worn, on this rig; returns the draw log.
function previewLog(accessory, hero = withAccessories) {
  const ctx = fakeCtx();
  ctx.clearRect = () => {};
  const canvas = { clientWidth: 70, clientHeight: 50, width: 0, height: 0, getContext: () => ctx };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => ({ width: 40, height: 60 }) };
  drawHeroPreview(canvas, { ...fakePuppets(), hero, accessory }, cache, 0.3, false, 1);
  return ctx.log;
}

test('the crown is drawn right after the head, in the head\'s matrix', () => {
  const log = previewLog('boneCrown');
  const ids = log.map((x) => x.id);
  assert.equal(ids.indexOf(CROWN), ids.indexOf('head') + 1);
  assert.deepEqual(log.find((x) => x.id === CROWN).m, log.find((x) => x.id === 'head').m);
});

test('horns are drawn right after the cloak, in the head\'s matrix, and the crown is not drawn', () => {
  const log = previewLog('horns');
  const ids = log.map((x) => x.id);
  assert.equal(ids.indexOf(HORNS), ids.indexOf('cloak') + 1);
  assert.deepEqual(log.find((x) => x.id === HORNS).m, log.find((x) => x.id === 'head').m);
  assert.ok(!ids.includes(CROWN));
});

test('no accessory, an id the rig does not have, or a rig without accessories draws only the hero', () => {
  assert.deepEqual(previewLog(null).map((x) => x.id), ORDER);
  assert.deepEqual(previewLog('neon').map((x) => x.id), ORDER);
  assert.deepEqual(previewLog('boneCrown', rig).map((x) => x.id), ORDER);
});

test('the Wardrobe preview leaves at least 20% of the hero height above its box, so a crown is not clipped', () => {
  const ctx = fakeCtx();
  const sets = [];
  const setTransform = ctx.setTransform;
  ctx.setTransform = (...m) => {
    sets.push(m);
    setTransform(...m);
  };
  ctx.clearRect = () => {};
  const canvas = { clientWidth: 70, clientHeight: 50, width: 0, height: 0, getContext: () => ctx };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => ({ width: 40, height: 60 }) };
  const base = fakePuppets();
  // Every piece is as tall as the hero's box at this zoom, so the transform of the hero shows where the box top is.
  const puppets = { ...base, cache: { ...base.cache, part: (r, id, worldH, zoom) => ({ id, width: 40 * zoom, height: 60 * zoom }) } };
  drawHeroPreview(canvas, puppets, cache, 0.3, false, 1);
  const [, , , sy, , f] = sets[1]; // sets[0] is the reset to identity; sets[1] is the hero
  const [, vy, , vh] = rig.viewBox;
  const boxH = sy * vh;
  const boxTop = f + vy * sy;
  assert.ok(boxTop >= 0.2 * boxH, `box top ${boxTop} is under 20% of the hero height ${boxH}`);
});
