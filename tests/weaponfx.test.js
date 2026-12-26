import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFx, fxEvents, updateFx, IMPACT_LIFE } from '../src/fx/fxworld.js';
import { drawBeam, drawClaw, drawImpact, drawLashes, drawNova, drawPool, drawShardTrail, lashFeet } from '../src/render/weaponfx.js';
import { drawFrame, drawHeroPuppet } from '../src/render/draw.js';
import { activePassives } from '../src/render/puppet.js';
import { heroPuppetPose } from '../src/render/heropose.js';

const hero = { player: { x: 0, y: 0 } };
const hit = (weaponId, x = 30, y = 0) => ({ type: 'hit', x, y, amount: 12, weaponId });

// Canvas stub: logs every call and every property set, and fails on a coordinate that is not a finite number.
function recordingCtx() {
  const log = [];
  const stub = { addColorStop() {}, setTransform() {} };
  const ctx = new Proxy({ canvas: { width: 800, height: 600 } }, {
    get(t, p) {
      if (p in t) return t[p];
      return (...args) => {
        for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${String(p)} got ${a}`);
        log.push([p, ...args]);
        return stub;
      };
    },
    set(t, p, v) {
      log.push(['set', p, v]);
      t[p] = v;
      return true;
    },
  });
  return { ctx, log };
}

// ---------- Marks on the foes ----------

test('a hit leaves a mark that points away from the hero, with the damage numbers on or off', () => {
  for (const numbers of [true, false]) {
    const fx = createFx(1);
    fxEvents(fx, [hit('clawSwipe', 0, 40)], hero, { numbers });
    assert.equal(fx.impacts.length, 1);
    assert.equal(fx.impacts[0].kind, 'clawSwipe');
    assert.ok(Math.abs(fx.impacts[0].ang - Math.PI / 2) < 1e-9);
  }
});

test('vein pools leave no mark, a mark lasts IMPACT_LIFE, and at most 60 live at once', () => {
  const fx = createFx(1);
  fxEvents(fx, [hit('veinPools')], hero);
  assert.equal(fx.impacts.length, 0);
  fxEvents(fx, Array.from({ length: 90 }, (_, i) => hit('gazeBeam', i)), hero);
  assert.equal(fx.impacts.length, 60);
  assert.equal(fx.impacts[59].x, 89, 'the newest stay');
  updateFx(fx, IMPACT_LIFE - 0.01, IMPACT_LIFE - 0.01);
  assert.equal(fx.impacts.length, 60);
  updateFx(fx, 0.02, 0.02);
  assert.equal(fx.impacts.length, 0);
});

test('the mark takes nothing from the effects rng', () => {
  const a = createFx(3);
  const b = createFx(3);
  fxEvents(a, [hit('clawSwipe')], hero, { numbers: false });
  assert.equal(a.rng.range(0, 1), b.rng.range(0, 1));
});

// ---------- Drawing ----------

test('every weapon effect draws finite shapes from its first instant to its last, moving or still', () => {
  const at = (life) => [0, 0.001, 0.25, 0.5, 0.75, 0.999, 1].map((k) => k * life);
  for (const still of [false, true]) {
    const { ctx, log } = recordingCtx();
    for (const t of at(0.2)) drawBeam(ctx, { x2: 300, y2: 40, width: 10, t, life: 0.2 }, 0, 0, 300, 40, 1.5, still);
    drawBeam(ctx, { x2: 0, y2: 0, width: 10, t: 0.05, life: 0.2 }, 0, 0, 0, 0, 1.5, still); // the hero on the far end
    for (const t of at(0.18)) for (const arcRad of [1.9, 2 * Math.PI]) for (const scythe of [false, true]) drawClaw(ctx, { angle: Math.PI, arcRad, range: 70, t, life: 0.18 }, 0, 0, 1.5, false, still, scythe);
    for (const t of at(0.22)) for (const angle of [0, 1.57, -2]) drawLashes(ctx, [{ length: 200, width: 24, vertical: true, angle, t, life: 0.22 }], 0, 0, 1.5, still, -1);
    for (const t of [-0.3, 0, ...at(0.4)]) drawNova(ctx, { x: 5, y: 5, t, grow: 0.25, radius: 120 }, 5, 5, 1.5, still);
    for (const t of at(4)) for (const pull of [0, 60]) drawPool(ctx, { x: 9, y: 9, t, life: 4, radius: 70, tick: 0.5, pull }, 9, 9, 1.5, still);
    for (const k of [0.02, 0.5, 1]) drawShardTrail(ctx, 80, 0, 0, 0, 1.5, k, 6);
    for (const kind of ['clawSwipe', 'gazeBeam', 'boneOrbit', 'tentacleLash', 'bloodNova']) {
      for (const t of at(IMPACT_LIFE)) drawImpact(ctx, { kind, ang: 1, seed: -7, t }, 0, 0, 1.5, still);
    }
    assert.ok(log.some((e) => e[0] === 'fill'));
  }
});

test('a lash takes the outer feet, or all three when it also strikes up and down, and gives them back at its ends', () => {
  const lash = { t: 0.1, life: 0.22 };
  assert.deepEqual(lashFeet(lash), ['foot_l', 'foot_r']);
  assert.deepEqual(lashFeet({ ...lash, vertical: true }), ['foot_l', 'foot_mid', 'foot_r']);
  assert.deepEqual(lashFeet({ ...lash, t: 0 }), []);
  assert.deepEqual(lashFeet({ ...lash, t: 0.22 }), []);
});

test('the tentacles come out from under the cloak: their feet and the tips on them are gone, and the cloak goes over them', () => {
  const info = JSON.parse(readFileSync(new URL('../assets/parts/hero.json', import.meta.url), 'utf8'));
  const rig = { name: 'hero', type: 'hero', viewBox: info.viewBox, parts: info.parts, passives: info.passives, byId: Object.fromEntries(info.parts.map((p) => [p.id, p])) };
  rig.root = rig.byId[info.root];
  const puppets = { hero: rig, cache: { part: (r, id) => ({ id, width: 40, height: 60 }), passive: (r, p) => ({ id: 'tip:' + p.parent }) } };
  const { ctx, log } = recordingCtx();
  const lash = { feet: ['foot_l', 'foot_r'], draw: () => log.push(['lash']) };
  const extras = activePassives(rig, { quickTendrils: 5 });
  drawHeroPuppet(ctx, puppets, heroPuppetPose(0.3, {}), 100, 200, 1, 60, 1, false, extras, () => ({ rot: 0, sx: 1, sy: 1 }), lash);
  const order = log.filter((e) => e[0] === 'drawImage' || e[0] === 'lash').map((e) => (e[0] === 'lash' ? 'LASH' : e[1].id));
  assert.deepEqual(order, ['lining', 'foot_mid', 'tip:foot_mid', 'LASH', 'cloak', 'arm', 'claw', 'head']);
});

function world(over) {
  return {
    player: { x: 0, y: 0, hp: 100, animT: 0, moving: false, facing: 1 }, heroStats: { maxHp: 100 },
    pools: { items: [] }, harpoons: [], brood: [], gems: { items: [] }, items: { items: [] }, enemies: { items: [] }, shots: { items: [] },
    orbit: { shards: [], cycleT: 1 }, effects: [], novas: [], boss: null, ...over,
  };
}
const cache = { get: (id) => ({ id, width: 10, height: 10 }), worldSize: () => ({ w: 10, h: 10 }) };
const frame = (w) => {
  globalThis.DOMMatrix ??= class {};
  const { ctx, log } = recordingCtx();
  drawFrame(ctx, w, { x: 0, y: 0 }, { zoom: 1, dpr: 1 }, cache, 1, createFx(1), { shake: false });
  return log;
};

test('enemy shots are drawn over the hero\'s effects', () => {
  const log = frame(world({ shots: { items: [{ x: 20, y: 0, vx: 1, vy: 0, t: 1, facing: 1, scale: 1 }] }, novas: [{ x: 0, y: 0, t: 0.2, grow: 0.25, radius: 100 }] }));
  const spit = log.findIndex((e) => e[0] === 'set' && e[1] === 'fillStyle' && e[2] === '#9cc22a'); // its bile
  const nova = log.findLastIndex((e) => e[0] === 'set' && e[1] === 'fillStyle' && e[2] === '#c24a5c');
  assert.ok(nova > 0 && spit > nova, `nova ${nova}, spit ${spit}`);
});

test('Bone Orbit shards grow in at the start of their active window and shrink at its end', () => {
  const size = (cycleT) => {
    const log = frame(world({ inventory: { weapons: { boneOrbit: 1 }, passives: {} }, orbit: { cycleT, shards: [{ x: 80, y: 0 }] } }));
    const shard = log.findIndex((e) => e[0] === 'drawImage' && e[1].id === 'bone-shard');
    return log.slice(0, shard).findLast((e) => e[0] === 'scale')[1];
  };
  assert.ok(size(0.03) < 0.3);
  assert.equal(size(1), 1);
  assert.ok(size(2.97) < 0.3);
});
