import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFx, fxEvents, updateFx, stepTrail, FX_COLORS, BONE, INK_LIFE } from '../src/fx/fxworld.js';
import { drawFrame, drawHeroPreview } from '../src/render/draw.js';
import { EFFECTS } from '../src/data/cosmetics.js';

const kill = (enemyType, elite = false) => ({ type: 'kill', x: 10, y: 20, enemyType, elite });
const fakeWorld = { player: { x: 0, y: 0 } };

// ---------- Bone Burst and the kill events ----------

test('without an effect a kill makes the usual dust and no splinters', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('crawler')], fakeWorld);
  const dust = fx.particles.filter((p) => !p.chip);
  assert.ok(dust.length >= 8 && dust.length <= 14, `dust ${dust.length}`);
  for (const p of dust) assert.ok(FX_COLORS.crawler.includes(p.color), `dust colour ${p.color}`);
  assert.deepEqual(fx.shards, []);
});

test('bone burst: a kill makes 5 splinters, no coloured dust, and keeps the chips, decal and loose pieces', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('crawler')], fakeWorld, { effect: 'boneBurst', pieces: { crawler: ['shell', 'head'] } });
  assert.equal(fx.shards.length, 5);
  assert.equal(fx.particles.filter((p) => !p.chip).length, 0, 'no dust');
  const chips = fx.particles.filter((p) => p.chip);
  assert.ok(chips.length >= 2 && chips.length <= 4, `chips ${chips.length}`);
  for (const c of chips) assert.equal(c.color, BONE);
  assert.equal(fx.decals.length, 1);
  assert.deepEqual(fx.debris.map((d) => d.id), ['shell', 'head']);
});

test('bone burst splinters stay put with reduced motion, and fly otherwise', () => {
  const still = createFx(1);
  const moving = createFx(1);
  fxEvents(still, [kill('crawler')], fakeWorld, { effect: 'boneBurst', reducedMotion: true });
  fxEvents(moving, [kill('crawler')], fakeWorld, { effect: 'boneBurst' });
  const at = (list) => list.map((s) => [s.x, s.y]);
  const stillBefore = at(still.shards);
  const movingBefore = at(moving.shards);
  updateFx(still, 0.1, 0.1);
  updateFx(moving, 0.1, 0.1);
  assert.deepEqual(at(still.shards), stillBefore);
  assert.notDeepEqual(at(moving.shards), movingBefore);
});

test('bone burst splinters are capped at 240, and the oldest go first', () => {
  const fx = createFx(1);
  // Kill i is at x = 100 * i, so each kill's splinters sit within 4 units of it.
  for (let i = 0; i < 100; i++) fxEvents(fx, [{ type: 'kill', x: i * 100, y: 0, enemyType: 'flyer', elite: false }], fakeWorld, { effect: 'boneBurst' });
  assert.equal(fx.shards.length, 240);
  assert.ok(Math.min(...fx.shards.map((s) => s.x)) > 51 * 100 + 4, 'splinters of the first 52 kills are gone');
});

test('bone burst splinters vanish after their life, at most 0.5 s', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('crawler')], fakeWorld, { effect: 'boneBurst' });
  updateFx(fx, 0.25, 0.25);
  assert.equal(fx.shards.length, 5);
  updateFx(fx, 0.25, 0.25);
  assert.equal(fx.shards.length, 0);
});

// ---------- Ink Trail ----------

test('ink trail adds a point only after the hero walks 8 units', () => {
  const fx = createFx(1);
  stepTrail(fx, 0, 0);
  assert.equal(fx.ink.length, 1);
  stepTrail(fx, 7.9, 0);
  assert.equal(fx.ink.length, 1, 'less than 8 units');
  stepTrail(fx, 8, 0);
  assert.equal(fx.ink.length, 2);
});

test('ink trail keeps the newest 40 points', () => {
  const fx = createFx(1);
  for (let i = 0; i < 60; i++) stepTrail(fx, i * 8, 0);
  assert.equal(fx.ink.length, 40);
  assert.equal(fx.ink[0].x, 20 * 8);
  assert.equal(fx.ink.at(-1).x, 59 * 8);
});

test('ink trail points are gone after INK_LIFE', () => {
  const fx = createFx(1);
  stepTrail(fx, 0, 0);
  updateFx(fx, INK_LIFE - 0.01, INK_LIFE - 0.01);
  assert.equal(fx.ink.length, 1);
  updateFx(fx, 0.02, 0.02);
  assert.equal(fx.ink.length, 0);
});

test('ink trail makes no splashes with reduced motion', () => {
  const still = createFx(1);
  const moving = createFx(1);
  for (let i = 0; i < 100; i++) {
    stepTrail(still, i * 8, 0, true);
    stepTrail(moving, i * 8, 0);
  }
  assert.ok(still.ink.length > 0);
  assert.ok(still.ink.every((p) => p.splash === null), 'a splash with reduced motion');
  assert.ok(moving.ink.some((p) => p.splash !== null), 'the control run has splashes');
});

// ---------- Drawing ----------

// Canvas stub that logs every fill colour and method call in order.
function recordingCtx() {
  const log = [];
  const stub = { addColorStop() {}, setTransform() {} };
  return {
    log,
    ctx: new Proxy({ canvas: { width: 800, height: 600 } }, {
      get(t, p) {
        if (p in t) return t[p];
        return (...args) => { log.push([p, ...args]); return stub; };
      },
      set(t, p, v) {
        log.push(['set', p, v]);
        t[p] = v;
        return true;
      },
    }),
  };
}

const fakeCache = { get: () => ({ width: 10, height: 10 }), worldSize: () => ({ w: 10, h: 10 }) };
const CLAW = { kind: 'claw', x: 0, y: 0, angle: 0, arcRad: (110 * Math.PI) / 180, range: 58, t: 0.05, life: 0.18 };

// The fill colours set while the hero's strike is drawn on an empty field.
function strikeFills(effect) {
  globalThis.DOMMatrix ??= class {};
  const { ctx, log } = recordingCtx();
  const world = {
    player: { x: 0, y: 0, hp: 100, animT: 0, moving: false, facing: 1 },
    heroStats: { maxHp: 100 },
    pools: { items: [] },
    gems: { items: [] },
    items: { items: [] },
    enemies: { items: [] },
    shots: { items: [] },
    orbit: { shards: [] },
    effects: [CLAW],
    novas: [],
    boss: null,
  };
  drawFrame(ctx, world, { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, fakeCache, 1, null, { shake: false, effect });
  return log.filter((e) => e[0] === 'set' && e[1] === 'fillStyle').map((e) => e[2]);
}

test('drawFrame without an effect strikes in bone colours', () => {
  const fills = strikeFills(null);
  assert.ok(fills.includes('#f1ffd4'), `fills ${fills}`);
  assert.ok(!fills.includes('#c02a45'));
});

test('drawFrame with wineClaw strikes in wine colours', () => {
  const fills = strikeFills('wineClaw');
  assert.ok(fills.includes('#c02a45'), `fills ${fills}`);
  assert.ok(!fills.includes('#f1ffd4'));
});

// A context that tracks the transform like a canvas (the hero's puppet turns it) and ignores the drawing calls.
const IDENTITY = [1, 0, 0, 1, 0, 0];
function trackingCtx() {
  const c = {
    m: [...IDENTITY], stack: [],
    setTransform(a, b, d, e, f, g) { c.m = [a, b, d, e, f, g]; },
    translate(x, y) { c.mul([1, 0, 0, 1, x, y]); },
    rotate(r) { c.mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
    save() { c.stack.push([...c.m]); },
    restore() { c.m = c.stack.pop(); },
    mul(b) {
      const m = c.m;
      c.m = [m[0] * b[0] + m[2] * b[1], m[1] * b[0] + m[3] * b[1], m[0] * b[2] + m[2] * b[3], m[1] * b[2] + m[3] * b[3],
        m[0] * b[4] + m[2] * b[5] + m[4], m[1] * b[4] + m[3] * b[5] + m[5]];
    },
  };
  return new Proxy(c, { get: (t, p) => (p in t ? t[p] : () => {}) });
}

// The hero rig as loadRig builds it, with the real parts file and no images.
const info = JSON.parse(readFileSync(new URL('../assets/parts/hero.json', import.meta.url), 'utf8'));
const rig = { name: 'hero', type: 'hero', viewBox: info.viewBox, parts: info.parts, passives: info.passives, byId: Object.fromEntries(info.parts.map((p) => [p.id, p])) };
rig.root = rig.byId[info.root];
const piece = (id) => ({ id, width: 40, height: 60 });
const previewPuppets = { hero: rig, cache: { part: (r, id) => piece(id), blink: () => piece('head_blink'), passive: (r, p) => piece('passive:' + p.file) } };
const previewCache = { worldSize: () => ({ w: 40, h: 60 }), get: () => piece('hero') };

test('the Wardrobe preview draws with each effect and ends on the identity matrix', () => {
  for (const effect of [null, ...Object.keys(EFFECTS)]) {
    for (const t of [0.05, 0.3]) {
      const ctx = trackingCtx();
      const canvas = { clientWidth: 70, clientHeight: 50, width: 0, height: 0, getContext: () => ctx };
      drawHeroPreview(canvas, previewPuppets, previewCache, t, false, 1, effect);
      assert.deepEqual(ctx.m, IDENTITY, `${effect} at ${t}`);
    }
  }
});
