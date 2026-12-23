import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPAWNABLE } from '../src/data/waves.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { createFx, fxEvents } from '../src/fx/fxworld.js';
import { drawFrame } from '../src/render/draw.js';
import { drawFlame, ELITES, paintCrown } from '../src/render/elitefx.js';

const asset = (path) => readFileSync(new URL('../assets/parts/' + path, import.meta.url), 'utf8');
const infoOf = (type) => JSON.parse(asset(`enemy-${type}.json`));

function recordingCtx() {
  const log = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (...a) => {
      for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`);
      log.push([k, ...a]);
    },
    set: (t, k, v) => { log.push(['set', k, v]); return true; },
  });
  return { ctx, log };
}

test('every foe that can be an elite has its look, and it fits its drawing', () => {
  for (const type of SPAWNABLE) {
    const E = ELITES[type];
    assert.ok(E, `no elite look for ${type}`);
    const info = infoOf(type);
    assert.deepEqual(E.viewBox, info.viewBox, `${type} viewBox`);
    const svgs = info.parts.map((p) => asset(p.file).toLowerCase()).join('');
    for (const from of Object.keys(E.swap)) assert.ok(svgs.includes(from), `${type}: ${from} is not in its pieces`);
    for (const id of E.without ?? []) assert.ok(info.parts.some((p) => p.id === id), `${type}: no piece ${id}`);
  }
});

test('no two thorns of a crown are alike', () => {
  for (const [type, E] of Object.entries(ELITES)) {
    const lengths = E.crown.map((c) => c[3]);
    assert.equal(new Set(lengths).size, lengths.length, `${type}: ${lengths}`);
    const { ctx, log } = recordingCtx();
    paintCrown(ctx, type);
    assert.ok(log.some((x) => x[0] === 'fill'));
  }
});

test('the flame is black edge, rim, then colour, and it never fades', () => {
  for (const type of Object.keys(ELITES)) {
    for (let i = 0; i < 60; i++) {
      const { ctx, log } = recordingCtx();
      let rims = 0;
      drawFlame(ctx, type, i * 0.13, false, 1, () => {}, () => { rims++; log.push(['rim']); });
      assert.equal(rims, 1);
      const order = log.filter((x) => x[0] === 'rim' || (x[0] === 'set' && x[1] === 'fillStyle')).map((x) => (x[0] === 'rim' ? 'rim' : x[2]));
      assert.deepEqual(order, ['#010101', 'rim', ...ELITES[type].flame]);
      assert.ok(!log.some((x) => x[1] === 'globalAlpha'));
    }
  }
});

test('the flame moves, but stands still with reduced motion', () => {
  const draw = (t, still) => {
    const { ctx, log } = recordingCtx();
    drawFlame(ctx, 'crawler', t, still, 1, () => {});
    return log;
  };
  assert.notDeepEqual(draw(0.2, false), draw(0.7, false));
  assert.deepEqual(draw(0.2, true), draw(0.7, true));
});

// Draws one frame with a foe and says which rig its walk frame came from.
function rigsUsed(elite, withElites) {
  globalThis.DOMMatrix ??= class {};
  const info = infoOf('crawler');
  const root = info.parts.find((p) => p.id === info.root);
  const plain = { name: 'plain', type: 'crawler', viewBox: info.viewBox, root };
  const strong = { name: 'strong', type: 'crawler', viewBox: info.viewBox, root, rim: { color: '#ffffff', ink: 1 } };
  const canvas = { width: 52, height: 72, spriteW: 40, spriteH: 60, padX: 6, padTop: 6, padBottom: 6 };
  const used = [];
  const puppets = {
    rigs: new Map([['crawler', plain]]),
    elites: withElites ? new Map([['crawler', strong]]) : null,
    cache: { frame: (r) => (used.push(r.name), canvas), rim: (r) => (used.push('rim ' + r.name), canvas), part: () => canvas },
  };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => canvas };
  const ctx = new Proxy({ canvas: { width: 800, height: 600 }, createPattern: () => ({ setTransform() {} }) },
    { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const world = createWorld({ seed: 1 });
  spawnEnemy(world, 'crawler', world.player.x + 100, world.player.y, { elite });
  drawFrame(ctx, world, { x: world.player.x, y: world.player.y }, { zoom: 1, dpr: 1, w: 800, h: 600 }, cache, 0.4, null, { shake: false, puppets });
  return used;
}

test('only an elite is drawn from the elite pieces, and plain ones do when those did not load', () => {
  assert.deepEqual(rigsUsed(true, true), ['strong', 'rim strong']);
  assert.deepEqual(rigsUsed(false, true), ['plain']);
  assert.deepEqual(rigsUsed(true, false), ['plain']);
});

test('a dead elite falls in its own colours and its crown splinters', () => {
  const pieces = { crawler: ['shell', 'head'] };
  const kill = (elite) => {
    const fx = createFx(2);
    fxEvents(fx, [{ type: 'kill', x: 40, y: 0, enemyType: 'crawler', elite, scale: elite ? 1.3 : 1 }], { player: { x: 0, y: 0 } }, { pieces });
    return fx;
  };
  assert.ok(kill(true).debris.every((d) => d.elite === true) && kill(true).shards.length > 0);
  assert.ok(kill(false).debris.every((d) => d.elite === false) && kill(false).shards.length === 0);
});

test('the elites are painted ahead one image per frame, then no more, and again for a new zoom', () => {
  globalThis.DOMMatrix ??= class {};
  const info = infoOf('spitter');
  const rig = { type: 'spitter', viewBox: info.viewBox, root: info.parts.find((p) => p.id === info.root), rim: { color: '#ffffff', ink: 1 } };
  const canvas = { width: 52, height: 72, spriteW: 40, spriteH: 60, padX: 6, padTop: 6, padBottom: 6 };
  const made = new Set();
  const puppets = {
    rigs: new Map(),
    elites: new Map([['spitter', rig]]),
    cache: {
      frame: (r, i, h, zoom, white) => (made.add(`walk ${i} ${white} ${zoom}`), canvas),
      windup: (r, p, h, zoom, white) => (made.add(`wind ${p.toFixed(2)} ${white} ${zoom}`), canvas),
      rim: () => canvas,
    },
  };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => canvas };
  const ctx = new Proxy({ canvas: { width: 800, height: 600 }, createPattern: () => ({ setTransform() {} }) },
    { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const world = createWorld({ seed: 1 });
  const frames = (n, zoom) => {
    for (let i = 0; i < n; i++) {
      const before = made.size;
      drawFrame(ctx, world, { x: 0, y: 0 }, { zoom, dpr: 1, w: 800, h: 600 }, cache, 0.4, createFx(1), { shake: false, puppets });
      assert.ok(made.size - before <= 1, 'more than one image in a frame');
    }
  };
  frames(100, 1);
  assert.equal(made.size, (10 + 4) * 2, 'walk and wind-up frames, plain and white');
  frames(100, 1.5);
  assert.equal(made.size, (10 + 4) * 4);
});
