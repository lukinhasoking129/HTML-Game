import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cutsceneAt, cutsceneLength, layersOf } from '../src/game/cutscene.js';
import { CUTSCENES } from '../src/data/cutscenes.js';

// [dur, caption] per shot, written from memoria/spec-cutscenes.md "Roteiros (S4)".
const SHOTS = {
  intro: [
    [5, 'Beneath the world, the dark keeps an eye.'],
    [5, 'Every age it wakes, and its brood crawls up to feed.'],
    [5, 'The abyss sends one of its own to close it.'],
    [4.5, 'Not a warrior. A Watcher. It does not strike: it gazes.'],
    [3.5, null],
  ],
  rushIntro: [
    [3, null],
    [5, null],
  ],
  rushWin: [
    [2.5, null],
    [3.5, 'The mother falls. Her brood goes blind.'],
  ],
  win: [
    [4.5, 'The mother-eye sinks back into the dark.'],
    [5, 'Her brood goes blind, and the abyss sleeps.'],
    [5, 'But what closes... can open again.'],
  ],
  bossBirth: [
    [1.6, null],
    [2.6, 'THE MATRIARCH AWAKENS'],
    [0.4, null],
    [1.3, null],
  ],
  hardWin: [
    [4, 'The mother-eye sinks, and this time it stays shut.'],
    [5, 'Her brood turns, looking for a new eye.'],
    [4.5, 'The abyss cannot sleep without one.'],
    [4, 'The Watcher gazes back. The abyss is its own now.'],
  ],
};

const LENGTHS = { intro: 23, rushIntro: 8, rushWin: 6, win: 14.5, hardWin: 17.5, bossBirth: 5.9 };
const IDS = Object.keys(SHOTS);

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg ?? `${a} != ${b}`);

// Every 0.05 s of a scene, as [t, state].
function* samples(id, reduced = false, step = 0.05) {
  const steps = Math.round(cutsceneLength(id) / step);
  for (let i = 0; i <= steps; i++) {
    const t = i * step;
    yield [t, cutsceneAt(id, t, reduced)];
  }
}

function numbersOf(value, out = []) {
  if (typeof value === 'number') out.push(value);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) numbersOf(v, out);
  return out;
}

for (const id of IDS) {
  test(`${id} lasts ${LENGTHS[id]} seconds`, () => {
    assert.equal(cutsceneLength(id), LENGTHS[id]);
    assert.equal(SHOTS[id].reduce((sum, [dur]) => sum + dur, 0), LENGTHS[id]);
  });
}

for (const id of IDS) {
  test(`${id}: caption is the right one in the middle of each shot`, () => {
    let start = 0;
    for (const [dur, caption] of SHOTS[id]) {
      const s = cutsceneAt(id, start + dur / 2);
      assert.equal(s.caption, caption, `${id} at ${start + dur / 2}s`);
      start += dur;
    }
  });
}

for (const id of IDS) {
  test(`${id}: chars is 0 before 0.3 s of a captioned shot and reaches the caption length`, () => {
    let start = 0;
    for (const [dur, caption] of SHOTS[id]) {
      if (caption !== null) {
        assert.equal(cutsceneAt(id, start + 0.29).chars, 0, `${id} at ${start + 0.29}s`);
        assert.ok(cutsceneAt(id, start + 0.6).chars > 0, `${id} at ${start + 0.6}s`);
        assert.equal(cutsceneAt(id, start + dur - 0.01).chars, caption.length, `${id} end of shot`);
      }
      start += dur;
    }
  });
}

for (const id of IDS) {
  test(`${id}: captionAlpha rises in, is 1 in the middle and falls to 0 at the end of each shot`, () => {
    let start = 0;
    for (const [dur, caption] of SHOTS[id]) {
      const at = (t) => cutsceneAt(id, start + t).captionAlpha;
      if (caption === null) {
        assert.equal(at(dur / 2), 0, `${id} no caption at ${start + dur / 2}s`);
      } else {
        near(at(0), 0, `${id} start of shot at ${start}s`);
        near(at(dur / 2), 1, `${id} middle of shot at ${start + dur / 2}s`);
        near(at(dur - 0.4), 1, `${id} 0.4 s before the end`);
        near(at(dur - 0.2), 0.5, `${id} 0.2 s before the end`);
        assert.ok(at(dur - 0.01) < 0.05, `${id} at the end of the shot`);
      }
      start += dur;
    }
  });
}

test('caption alpha is 0 where the shot has no caption', () => {
  assert.equal(cutsceneAt('intro', 20).captionAlpha, 0);
});

test('ink rises at the end of the shot before an ink shot and falls at the start of that shot', () => {
  // win: shot 1 is 0-4.5 s (fade), shot 2 is 4.5-9.5 s (ink), shot 3 is 9.5-14.5 s (cut).
  const ink = (t) => cutsceneAt('win', t).ink;
  assert.equal(ink(4.0), 0);
  assert.ok(ink(4.25) > 0 && ink(4.25) < 1, `rising at 4.25: ${ink(4.25)}`);
  near(ink(4.5), 1);
  assert.ok(ink(4.7) > 0 && ink(4.7) < 1, `falling at 4.7: ${ink(4.7)}`);
  near(ink(4.95), 0);
  assert.equal(ink(9.4), 0, 'no ink before a cut');
});

test('fade is 1 at the start of a fade-in scene and falls to 0 after 0.45 s', () => {
  for (const id of ['intro', 'rushIntro', 'win', 'hardWin']) {
    near(cutsceneAt(id, 0).fade, 1, `${id} start`);
    near(cutsceneAt(id, 0.45).fade, 0, `${id} after 0.45 s`);
  }
});

test('bossBirth goes back to the game without fading: the last frame is the whole view, as captured', () => {
  const origin = { x: 760, y: 333, scale: 1, push: 1 };
  near(cutsceneAt('bossBirth', 0, false, origin).fade, 0);
  const last = cutsceneAt('bossBirth', 5.9, false, origin);
  near(last.fade, 0, 'no fade to black');
  assert.deepEqual(last.camera, { x: 640, y: 360, zoom: 1 });
});

test('rushWin starts with a cut, not from black', () => {
  near(cutsceneAt('rushWin', 0).fade, 0);
});

test('fade goes to black in the last 0.5 s of the scene', () => {
  near(cutsceneAt('intro', 22.4).fade, 0);
  near(cutsceneAt('intro', 22.5).fade, 0);
  near(cutsceneAt('intro', 22.75).fade, 0.5);
  near(cutsceneAt('intro', 23).fade, 1);
  near(cutsceneAt('win', 14.5).fade, 1);
});

test('a layer with span keeps from before the span and to after it', () => {
  // rushIntro shot 2 starts at 3 s; rush-subtitle has span [0.25, 0.75] of 5 s = local 1.25..3.75.
  const data = CUTSCENES.rushIntro.shots[1].layers.find((l) => l.src === 'rush-subtitle');
  const layer = (t) => cutsceneAt('rushIntro', t).layers.find((l) => l.src === 'rush-subtitle');
  near(layer(4.0).dx, data.from.dx, 'before the span');
  near(layer(7.5).dx, data.to.dx, 'after the span');
  const mid = layer(5.5).dx;
  assert.ok(mid > data.from.dx && mid < data.to.dx, `inside the span: ${mid}`);
});

test('reducedMotion: the camera stays at the shot start for the whole shot', () => {
  const from = CUTSCENES.intro.shots[0].camera.from;
  for (const [t, s] of samples('intro', true)) {
    if (s.index !== 0) continue;
    assert.deepEqual(s.camera, from, `camera at ${t}s`);
  }
  assert.notDeepEqual(cutsceneAt('intro', 5, false).camera, from, 'the normal camera does move');
});

test('reducedMotion: no shake anywhere, while the normal mode shakes', () => {
  assert.ok(cutsceneAt('rushIntro', 1.5).shake > 0);
  for (const id of IDS) {
    for (const [t, s] of samples(id, true)) assert.equal(s.shake, 0, `${id} shake at ${t}s`);
  }
});

test('reducedMotion: where an ink change happens there is a fade instead', () => {
  let checked = 0;
  for (const [t, normal] of samples('hardWin')) {
    if (normal.ink <= 0) continue;
    checked++;
    const reduced = cutsceneAt('hardWin', t, true);
    assert.equal(reduced.ink, 0, `ink at ${t}s`);
    assert.ok(reduced.fade >= normal.ink - 1e-9, `fade at ${t}s is ${reduced.fade}, ink was ${normal.ink}`);
  }
  assert.ok(checked > 0, 'hardWin has ink changes to check');
});

test('done is false before the end and true at the end', () => {
  for (const id of IDS) {
    const end = cutsceneLength(id);
    assert.equal(cutsceneAt(id, 0).done, false, `${id} start`);
    assert.equal(cutsceneAt(id, end - 0.01).done, false, `${id} just before the end`);
    assert.equal(cutsceneAt(id, end).done, true, `${id} at the end`);
    assert.equal(cutsceneAt(id, end + 5).done, true, `${id} after the end`);
  }
});

test('times before 0 and after the end are clamped to the scene', () => {
  const before = cutsceneAt('intro', -5);
  assert.equal(before.index, 0);
  assert.equal(before.local, 0);
  assert.equal(before.caption, SHOTS.intro[0][1]);
  const after = cutsceneAt('intro', 999);
  assert.equal(after.index, SHOTS.intro.length - 1);
  assert.equal(after.done, true);
});

test('state has exactly the fields of the spec', () => {
  const s = cutsceneAt('intro', 7);
  assert.deepEqual(Object.keys(s).sort(), ['burst', 'camera', 'caption', 'captionAlpha', 'chars', 'done', 'dur', 'eyes',
    'fade', 'index', 'ink', 'layers', 'local', 'logo', 'shake', 'tint']);
  assert.deepEqual(Object.keys(s.camera).sort(), ['x', 'y', 'zoom']);
  assert.deepEqual(Object.keys(s.layers[0]).sort(), ['alpha', 'depth', 'dx', 'dy', 'scale', 'src']);
});

test('the red light comes in on the first Hard ending shot, stays for the next two, and no other scene has it', () => {
  assert.equal(cutsceneAt('hardWin', 0).tint, 0);
  for (const t of [4.01, 7, 11, 13]) assert.ok(Math.abs(cutsceneAt('hardWin', t).tint - 0.7) < 1e-9, `tint at ${t}`);
  for (const id of IDS.filter((i) => i !== 'hardWin')) assert.equal(cutsceneAt(id, 2).tint, 0);
});

// The horde layers carry their own eyes, so no scene adds loose eye pairs (the user saw them as random red dots, 17/12).
test('no scene uses the loose eye pairs', () => {
  for (const id of IDS) for (const shot of CUTSCENES[id].shots) assert.equal(shot.eyes, undefined, `${id} has eyes`);
});

for (const id of IDS) {
  test(`${id}: every layer is an existing assets/cutscenes/<src>.svg, listed once`, () => {
    const list = layersOf(id);
    assert.ok(list.length > 0);
    assert.equal(new Set(list).size, list.length, 'duplicated src');
    for (const src of list) {
      const file = fileURLToPath(new URL(`../assets/cutscenes/${src}.svg`, import.meta.url));
      assert.ok(existsSync(file), `missing ${file}`);
    }
  });
}

for (const id of IDS) {
  test(`${id}: no NaN in any state sampled every 0.05 s, normal and reducedMotion`, () => {
    for (const reduced of [false, true]) {
      for (const [t, s] of samples(id, reduced)) {
        for (const n of numbersOf(s)) assert.ok(Number.isFinite(n), `${id} at ${t}s (reduced ${reduced}) has ${n}`);
        for (const key of ['ink', 'fade', 'captionAlpha']) {
          assert.ok(s[key] >= 0 && s[key] <= 1, `${id} ${key} ${s[key]} at ${t}s`);
        }
        if (s.eyes) assert.ok(Number.isInteger(s.eyes.count), `${id} eyes.count ${s.eyes.count} at ${t}s`);
      }
    }
  });
}


import * as cutsceneModule from '../src/game/cutscene.js';

// Origin (Task 2 of memoria/plano.md): anchored layers and camera move by origin minus the stage centre.
test('origin: the default origin gives the same frame as before, for every scene, normal and reducedMotion', () => {
  for (const id of IDS) {
    for (const reduced of [false, true]) {
      for (const [t, s] of samples(id, reduced)) {
        assert.deepEqual(cutsceneAt(id, t, reduced, { x: 640, y: 360 }), s, `${id} at ${t}s (reduced ${reduced})`);
      }
    }
  }
});

test('origin: anchored camera ends and layers are placed around the origin; plain ones do not move', () => {
  const layers = [
    { src: 'a', depth: 1, from: { dx: 10, dy: 20 }, to: { dx: 10, dy: 20 }, anchored: true, clip: 450 },
    { src: 'b', depth: 1, from: { dx: 5, dy: 5 }, to: { dx: 5, dy: 5 } },
  ];
  const shots = [{
    dur: 4, in: 'cut', caption: null,
    camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 700, y: 330, zoom: 1.7, anchored: true } },
    layers,
  }];
  const origin = { x: 900, y: 200, scale: 0.5, push: 2 };
  const start = cutsceneModule.frameAt(shots, 0, false, origin);
  const end = cutsceneModule.frameAt(shots, 4, false, origin);
  assert.deepEqual(start.camera, { x: 640, y: 360, zoom: 1 }, 'a plain camera end does not move');
  near(end.camera.x, 900 + 60 * 0.5, 'camera x is measured from the origin, in design units');
  near(end.camera.y, 200 - 30 * 0.5, 'camera y');
  near(end.camera.zoom, 1 + 0.7 * 2, 'push scales the zoom');
  const [a, b] = end.layers;
  assert.deepEqual(a.anchor, { x: 900, y: 200, s: 0.5 });
  assert.equal(a.clip, 450);
  assert.equal(b.anchor, undefined);
  assert.equal(b.clip, undefined);
  assert.equal(a.dx, 10, 'the offset stays in design units; drawCutscene maps it');
});

test('bossBirth ends with a blast: energy bursts from her as the last shot starts, the screen shakes hard and both are over at the end', () => {
  const origin = { x: 760, y: 333, scale: 1, push: 1 };
  assert.equal(cutsceneAt('bossBirth', 4.5, false, origin).burst, null, 'nothing before the blast');
  const hit = cutsceneAt('bossBirth', 4.62, false, origin);
  assert.ok(hit.burst.k >= 0 && hit.burst.k < 0.1, `k ${hit.burst.k}`);
  assert.deepEqual([hit.burst.x, hit.burst.y, hit.burst.s], [760, 333, 1], 'it comes from where she stands');
  assert.ok(hit.shake >= 25, `shake ${hit.shake}`);
  const last = cutsceneAt('bossBirth', 5.9, false, origin);
  assert.equal(last.burst.k, 1);
  assert.equal(last.shake, 0, 'the picture is still when the game takes over');
  const calm = cutsceneAt('bossBirth', 4.62, true, origin);
  assert.equal(calm.burst, null, 'no flash with reduced motion');
  assert.equal(calm.shake, 0);
});
