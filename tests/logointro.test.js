import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { END, PATHS, eyePose, letterOf, letterPose } from '../src/ui/logointro.js';

test('logo intro: nothing shows at first, and it ends on the still logo', () => {
  for (let letter = 0; letter < 10; letter++) {
    assert.equal(letterPose(0, letter).shown, false);
    const { shown, dx, dy, turn } = letterPose(END, letter);
    assert.equal(shown, true);
    for (const v of [dx, dy, turn]) assert.ok(Math.abs(v) < 1e-9);
  }
  assert.equal(eyePose(0).shown, false);
  const eye = eyePose(END);
  assert.ok(Math.abs(eye.open - 1) < 1e-9 && Math.abs(eye.look) < 1e-9);
});

test('logo intro: the eye opens only after every letter is in place', () => {
  for (let t = 0; t < END; t += 1 / 60) {
    if (!eyePose(t).shown) continue;
    for (let letter = 0; letter < 10; letter++) assert.ok(Math.abs(letterPose(t, letter).dy) < 1e-9, `letter ${letter} at ${t}`);
  }
});

// The letters are told apart by the order of the paths, so a new logo.svg must keep it.
test('logo intro: logo.svg still has its paths in the expected order', () => {
  const paths = [...readFileSync(new URL('../assets/logo.svg', import.meta.url), 'utf8').matchAll(/<path fill="(#\w+)" d="([^"]+)"/g)];
  assert.equal(paths.length, PATHS);
  const box = (d) => {
    const xy = d.match(/-?[\d.]+/g).map(Number);
    const [xs, ys] = [0, 1].map((k) => xy.filter((_, i) => i % 2 === k));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const outline = paths.slice(0, 10).map(([, , d]) => box(d));
  paths.slice(0, 36).forEach(([, , d], i) => {
    const [x0, y0, x1, y1] = box(d);
    const [a0, b0, a1, b1] = outline[letterOf(i)];
    assert.ok(x0 >= a0 && y0 >= b0 && x1 <= a1 && y1 <= b1, `path ${i} is outside letter ${letterOf(i)}`);
  });
  assert.equal(letterOf(36), null);
});
