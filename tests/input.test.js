import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keysToVector, createKeyboard } from '../src/core/input.js';

test('KeyD gives (1,0)', () => {
  assert.deepEqual(keysToVector(new Set(['KeyD'])), { x: 1, y: 0 });
});

test('diagonal W+D has length 1', () => {
  const v = keysToVector(new Set(['KeyW', 'KeyD']));
  assert.ok(Math.abs(Math.hypot(v.x, v.y) - 1) <= 1e-9);
});

test('opposite keys cancel to (0,0)', () => {
  assert.deepEqual(keysToVector(new Set(['KeyA', 'KeyD'])), { x: 0, y: 0 });
});

test('ArrowLeft gives (-1,0)', () => {
  assert.deepEqual(keysToVector(new Set(['ArrowLeft'])), { x: -1, y: 0 });
});

test('consume returns true once per press', () => {
  const listeners = {};
  const target = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
  };
  const kb = createKeyboard(target);
  listeners.keydown({ code: 'KeyP', repeat: false });
  assert.equal(kb.consume('KeyP'), true);
  assert.equal(kb.consume('KeyP'), false);
  kb.dispose();
});

test('a repeated keydown (held key) is not a new press', () => {
  const listeners = {};
  const target = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
  };
  const kb = createKeyboard(target);
  listeners.blur(); // focus left: the held key is no longer in down
  listeners.keydown({ code: 'Escape', repeat: true });
  assert.equal(kb.consume('Escape'), false);
  kb.dispose();
});
