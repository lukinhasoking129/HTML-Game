import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { puppetPose, hurtBody, PUPPET_PERIOD, HURT_TIME } from '../src/render/puppetpose.js';
import { createFx } from '../src/fx/fxworld.js';
import { frameIndex, FRAMES, windupProgress, windupWhite } from '../src/render/puppet.js';
import { ENEMIES } from '../src/data/enemies.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { drawFrame } from '../src/render/draw.js';

const DEG = Math.PI / 180;
const TYPES = ['crawler', 'flyer', 'brute', 'spitter'];
const STILL = { moving: false, windup: false, hurtT: 0, reducedMotion: false };

// Every number in a pose, flattened: the body and each part, as [dx, dy, rot].
function numbers(pose) {
  return [pose.body, ...Object.values(pose.parts)].flatMap((q) => [q.dx, q.dy, q.rot]);
}

test('a still puppet moves only a little, and reduced motion moves it even less', () => {
  for (const type of TYPES) {
    for (let i = 0; i < 40; i++) {
      const t = i * 0.05;
      const normal = numbers(puppetPose(type, t, 0.7, STILL));
      const reduced = numbers(puppetPose(type, t, 0.7, { ...STILL, reducedMotion: true }));
      for (let j = 0; j < normal.length; j += 3) {
        assert.ok(Math.abs(normal[j]) <= 1.5 && Math.abs(normal[j + 1]) <= 1.5, `${type} t=${t} displacement`);
        assert.ok(Math.abs(normal[j + 2]) <= 5 * DEG, `${type} t=${t} turn`);
      }
      const biggest = (a) => Math.max(...a.map(Math.abs));
      assert.ok(biggest(reduced) <= biggest(normal) + 1e-12, `${type} t=${t} reduced is not smaller`);
    }
  }
});

test('reduced motion makes a moving puppet swing less', () => {
  for (const type of TYPES) {
    let big = 0;
    let small = 0;
    for (let i = 0; i < 60; i++) {
      const t = i * 0.021;
      const moving = { ...STILL, moving: true, windup: 0.5 };
      big = Math.max(big, ...numbers(puppetPose(type, t, 0, moving)).map(Math.abs));
      small = Math.max(small, ...numbers(puppetPose(type, t, 0, { ...moving, reducedMotion: true })).map(Math.abs));
    }
    assert.ok(small < big, `${type}: reduced ${small} is not below normal ${big}`);
  }
});

test('every pose repeats after PUPPET_PERIOD, for any state and phase', () => {
  const states = [STILL, { ...STILL, moving: true }, { ...STILL, moving: true, windup: 0.6 }, { ...STILL, windup: true }];
  for (const type of TYPES) {
    for (const state of states) {
      for (const phase of [0, 2.1]) {
        for (const t of [0, 0.013, 0.2, 0.37, 0.91, 1.7]) {
          const a = numbers(puppetPose(type, t, phase, state));
          const b = numbers(puppetPose(type, t + PUPPET_PERIOD[type], phase, state));
          a.forEach((x, j) => assert.ok(Math.abs(x - b[j]) < 1e-9, `${type} t=${t} phase=${phase} value ${j}: ${x} vs ${b[j]}`));
        }
      }
    }
  }
});

test('a hit changes the pose and pushes the body back', () => {
  for (const type of TYPES) {
    const calm = puppetPose(type, 0.3, 0, STILL);
    const hit = puppetPose(type, 0.3, 0, { ...STILL, hurtT: HURT_TIME });
    assert.notDeepEqual(hit, calm, `${type}: a hit did not change the pose`);
    assert.ok(hit.body.dx < 0, `${type}: the body did not recoil`);
  }
});

const rigFile = new URL('../assets/parts/enemy-crawler.json', import.meta.url);

// The parts file of a sprite: each piece once, in drawing order, with a parent and a file that exist, and a root with no parent.
function checkPartsFile(name) {
  const info = JSON.parse(readFileSync(new URL(`../assets/parts/${name}.json`, import.meta.url), 'utf8'));
  assert.equal(info.viewBox.length, 4);
  const ids = info.parts.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate piece ids');
  info.parts.forEach((p, j) => {
    if (j > 0) assert.ok(p.order > info.parts[j - 1].order, `order not increasing at ${p.id}`);
    assert.ok(p.parent === null || ids.includes(p.parent), `${p.id} has a parent that does not exist: ${p.parent}`);
    assert.ok(existsSync(new URL('../assets/parts/' + p.file, import.meta.url)), `missing file ${p.file}`);
  });
  assert.ok(ids.includes(info.root), `root ${info.root} is not a piece`);
  assert.equal(info.parts.find((p) => p.id === info.root).parent, null, 'the root has a parent');
  return ids;
}

for (const type of TYPES) {
  const name = `enemy-${type}`;
  test(`${name} parts file lists its pieces once, in drawing order, with parents that exist`, () => {
    const ids = checkPartsFile(name);
    assert.deepEqual([...ids].sort(), Object.keys(puppetPose(type, 0, 0, STILL).parts).sort(),
      'the pose and the parts file name different pieces');
  });
}

for (const name of ['hero', 'enemy-matriarch']) {
  test(`${name} parts file lists its pieces once, in drawing order, with parents that exist`, () => {
    checkPartsFile(name);
  });
}

test('the hero has its closed-eye head file, head_blink.svg', () => {
  assert.ok(existsSync(new URL('../assets/parts/hero/head_blink.svg', import.meta.url)));
});

// The hero's passives (parts/hero.json "passives"): 6 passives at levels 1, 3 and 5, each file exists, parent and after name
// hero pieces (or null), and only the blade replaces a hero piece (the claw).
test('the hero passives list has the 6 passives at levels 1, 3 and 5, with files and pieces that exist', () => {
  const hero = JSON.parse(readFileSync(new URL('../assets/parts/hero.json', import.meta.url), 'utf8'));
  const heroIds = new Set(hero.parts.map((p) => p.id));
  const items = hero.passives ?? [];
  for (const id of ['thickHide', 'quickTendrils', 'abyssalPull', 'sharpBone', 'manyEyes', 'hunger']) {
    for (const level of [1, 3, 5]) {
      assert.ok(items.some((p) => p.id === id && p.level === level), `${id} has no level ${level}`);
    }
  }
  for (const p of items) {
    assert.ok(existsSync(new URL('../assets/parts/' + p.file, import.meta.url)), `missing file ${p.file}`);
    assert.ok(p.parent === null || heroIds.has(p.parent), `${p.file}: parent ${p.parent} is not a hero piece`);
    assert.ok(p.after === null || heroIds.has(p.after), `${p.file}: after ${p.after} is not a hero piece`);
    if ('replaces' in p) {
      assert.equal(p.id, 'sharpBone', `${p.file} replaces a piece but is not the blade`);
      assert.equal(p.replaces, 'claw');
    }
  }
  assert.ok(items.some((p) => p.replaces === 'claw'), 'the blade does not replace the claw');
});

test('the wind-up progress stays in 0..1 and runs from the start of the wind-up to the shot', () => {
  const every = 2.4;
  const windup = 0.6;
  for (let i = 0; i <= 300; i++) {
    const p = windupProgress(i * 0.01, every, windup);
    assert.ok(p >= 0 && p <= 1, `progress ${p} out of range`);
  }
  assert.equal(windupProgress(every - windup, every, windup), 0);
  assert.ok(Math.abs(windupProgress(every - windup / 2, every, windup) - 0.5) < 1e-12);
  assert.equal(windupProgress(every, every, windup), 1);
});

test('frameIndex stays in 0..n-1 and repeats every period', () => {
  const period = PUPPET_PERIOD.crawler;
  for (let i = 0; i < 200; i++) {
    const t = i * 0.0371 + 0.011;
    const phase = (i * 0.9) % (2 * Math.PI);
    const f = frameIndex(t, phase, period, FRAMES);
    assert.ok(Number.isInteger(f) && f >= 0 && f < FRAMES, `frame ${f} out of range`);
    assert.equal(frameIndex(t + period, phase, period, FRAMES), f, `not periodic at t=${t}`);
  }
});

test('frameIndex gives frame i at the time the baked frame i is posed for', () => {
  const period = PUPPET_PERIOD.crawler;
  for (let i = 0; i < FRAMES; i++) {
    assert.equal(frameIndex((i / FRAMES) * period, 0, period, FRAMES), i);
  }
});

test('a crawler with a rig is drawn from its walk frame, and a hit turns the frame', () => {
  globalThis.DOMMatrix ??= class {};
  const info = JSON.parse(readFileSync(rigFile, 'utf8'));
  const rig = { type: 'crawler', viewBox: info.viewBox, root: info.parts.find((p) => p.id === info.root) };
  const frames = [];
  const fakeCanvas = { width: 52, height: 72, spriteW: 40, spriteH: 60, padX: 6, padTop: 6, padBottom: 6 }; // a frame with margins
  const puppets = {
    rigs: new Map([['crawler', rig]]),
    cache: { frame: (r, i, h, z, white, reduced) => (frames.push([i, reduced]), fakeCanvas), part: () => fakeCanvas },
  };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => fakeCanvas };
  const log = [];
  const ctx = new Proxy({
    canvas: { width: 800, height: 600 },
    setTransform: (...a) => log.push(['setTransform', ...a]),
    translate: (...a) => log.push(['translate', ...a]),
    rotate: (...a) => log.push(['rotate', ...a]),
    drawImage: (...a) => log.push(['drawImage', ...a]),
    createPattern: () => ({ setTransform() {} }),
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const world = createWorld({ seed: 1 });
  const e = spawnEnemy(world, 'crawler', world.player.x + 100, world.player.y);
  const view = { zoom: 1, dpr: 1, w: 800, h: 600 };
  const draw = (reducedMotion) => drawFrame(ctx, world, { x: world.player.x, y: world.player.y }, view, cache, 0.4, null,
    { shake: false, puppets, reducedMotion });

  draw(true);
  const walking = frameIndex(0.4, e.phase, PUPPET_PERIOD.crawler, FRAMES);
  assert.deepEqual(frames, [[walking, true]], 'reduced motion still walks, from the calmer set of frames');

  frames.length = 0;
  log.length = 0;
  draw(false);
  assert.deepEqual(frames, [[walking, false]]);
  assert.ok(!log.some((x) => x[0] === 'rotate' && Math.abs(x[1] + 3 * DEG) < 1e-9), 'no hit, no body turn');
  const feet = log.find((x) => x[0] === 'setTransform' && x[5] === 500); // the foe is 100 px right of the centre
  assert.equal(feet[6], 300 + 30, 'the feet sit half a sprite (not half a frame) below the centre');
  assert.ok(log.some((x) => x[0] === 'drawImage' && x[2] === -26 && x[3] === -66), 'the frame is drawn from its bottom centre');

  e.hurtT = HURT_TIME;
  log.length = 0;
  draw(false);
  assert.ok(log.some((x) => x[0] === 'rotate' && Math.abs(x[1] + 3 * DEG) < 1e-9), 'a hit turns the body by 3 degrees');
});

test('a spitter winding up is drawn from its wind-up frame, at the wind-up progress', () => {
  globalThis.DOMMatrix ??= class {};
  const info = JSON.parse(readFileSync(new URL('../assets/parts/enemy-spitter.json', import.meta.url), 'utf8'));
  const rig = { type: 'spitter', viewBox: info.viewBox, root: info.parts.find((p) => p.id === info.root) };
  const fakeCanvas = { width: 52, height: 72, spriteW: 40, spriteH: 60, padX: 6, padTop: 6, padBottom: 6 };
  const made = [];
  const puppets = {
    rigs: new Map([['spitter', rig]]),
    cache: {
      frame: () => (made.push(['walk']), fakeCanvas),
      windup: (r, p) => (made.push(['windup', p]), fakeCanvas),
      part: () => fakeCanvas,
    },
  };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => fakeCanvas };
  const ctx = new Proxy({
    canvas: { width: 800, height: 600 },
    setTransform() {},
    translate() {},
    rotate() {},
    drawImage() {},
    createPattern: () => ({ setTransform() {} }),
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const world = createWorld({ seed: 1 });
  const e = spawnEnemy(world, 'spitter', world.player.x + 100, world.player.y);
  const { every, windup } = ENEMIES.spitter.shot;
  e.windup = true;
  e.shotT = every - windup / 2;
  drawFrame(ctx, world, { x: world.player.x, y: world.player.y }, { zoom: 1, dpr: 1, w: 800, h: 600 }, cache, 0.4, null,
    { shake: false, puppets, reducedMotion: false });
  assert.equal(made.length, 1);
  assert.equal(made[0][0], 'windup', 'the wind-up frame was not used');
  assert.ok(Math.abs(made[0][1] - 0.5) < 1e-9, `progress ${made[0][1]} is not 0.5`);
});

test('a wind-up is one white flash, not a flicker, and shots are far enough apart for three a second at most', () => {
  const { every, windup } = ENEMIES.spitter.shot;
  let flashes = 0;
  let on = false;
  for (let i = 0; i <= 300; i++) {
    const white = windupWhite(i / 300);
    if (white && !on) flashes++;
    on = white;
  }
  assert.equal(flashes, 1);
  assert.ok(windupWhite(0), 'it is white as the warning starts');
  assert.ok(!windupWhite(1), 'and has its colours again when it fires');
  assert.ok(flashes / every <= 3 && windup * 0.4 > 0.08);
});

test('hurtBody gives the body of puppetPose, written into the object it is given', () => {
  const out = { dx: 9, dy: 9, rot: 9 };
  for (const type of TYPES) {
    for (const hurtT of [0, HURT_TIME / 3, HURT_TIME, 0.4]) {
      for (const reducedMotion of [false, true]) {
        const body = puppetPose(type, 0.3, 0.5, { moving: true, windup: false, hurtT, reducedMotion }).body;
        assert.equal(hurtBody(type, hurtT, reducedMotion, out), out);
        assert.deepEqual(out, body, `${type} hurtT=${hurtT} reducedMotion=${reducedMotion}`);
      }
    }
  }
});

// A fake 2D context that follows the current matrix like a canvas (save and restore included) and logs each draw
// call with the matrix it was made under.
function matrixCtx(log) {
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const mul = (b) => {
    m = [m[0] * b[0] + m[2] * b[1], m[1] * b[0] + m[3] * b[1], m[0] * b[2] + m[2] * b[3], m[1] * b[2] + m[3] * b[3],
      m[0] * b[4] + m[2] * b[5] + m[4], m[1] * b[4] + m[3] * b[5] + m[5]];
  };
  const target = {
    canvas: { width: 800, height: 600 },
    setTransform: (a, b, c, d, e, f) => { m = [a, b, c, d, e, f]; },
    translate: (x, y) => mul([1, 0, 0, 1, x, y]),
    rotate: (r) => mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
    scale: (x, y) => mul([x, 0, 0, y, 0, 0]),
    save: () => stack.push([...m]),
    restore: () => { m = stack.pop() ?? [1, 0, 0, 1, 0, 0]; },
    createPattern: () => ({ setTransform() {} }),
  };
  for (const name of ['drawImage', 'fillRect', 'fill', 'stroke', 'fillText', 'strokeText']) {
    target[name] = () => log.push({ name, m: [...m] });
  }
  return new Proxy(target, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}

test('loose pieces leave the identity matrix behind, so the shots and the health bar after them are not turned', () => {
  globalThis.DOMMatrix ??= class {};
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  const info = JSON.parse(readFileSync(rigFile, 'utf8'));
  const rig = { type: 'crawler', viewBox: info.viewBox, root: info.parts.find((p) => p.id === info.root) };
  const fakeCanvas = { width: 52, height: 72, spriteW: 40, spriteH: 60, padX: 6, padTop: 6, padBottom: 6 };
  const log = [];
  const puppets = {
    rigs: new Map([['crawler', rig]]),
    cache: { frame: () => fakeCanvas, part: () => (log.push({ name: 'part' }), fakeCanvas) },
  };
  const cache = { worldSize: () => ({ w: 40, h: 60 }), get: () => fakeCanvas };
  const world = createWorld({ seed: 1 });
  world.shots.items.push({ x: world.player.x, y: world.player.y + 40, vx: 1, vy: 0, t: 1, facing: 1, scale: 1 }); // a shot drawn after the pieces, flying right
  const fx = createFx(1);
  for (const id of info.parts.map((p) => p.id)) {
    fx.debris.push({ type: 'crawler', id, x: world.player.x + 100, y: world.player.y, dx: 0, dy: 0, hop: 30, fly: 0.44, tilt: 0.7, side: 1, facing: 1, scale: 1, t: 0.4 });
  }
  drawFrame(matrixCtx(log), world, { x: world.player.x, y: world.player.y }, { zoom: 1, dpr: 1, w: 800, h: 600 },
    cache, 0.4, fx, { shake: false, numbers: false, puppets });
  const lastPart = log.findLastIndex((x) => x.name === 'part');
  assert.ok(lastPart >= 0, 'the pieces were not drawn');
  assert.notDeepEqual(log[lastPart + 1].m, IDENTITY, 'the piece itself is not turned');
  // Next comes the hero, who turns his own sprite; the shot, the health bar and the rest follow him.
  const after = log.slice(lastPart + 3);
  assert.ok(after.length >= 2, 'nothing was drawn after the pieces');
  // The shot moves to its own place (400, 340 on this canvas) but is not turned; everything else is left where it is.
  const shot = [1, 0, 0, 1, 400, 340];
  const own = after.filter((x) => x.m[4] !== 0);
  assert.ok(own.length > 0 && own.length < after.length, 'the shot was not drawn, or nothing else was');
  for (const x of after) assert.deepEqual(x.m, own.includes(x) ? shot : IDENTITY, `${x.name} after the pieces is turned`);
});
