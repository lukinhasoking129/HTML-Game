import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in for ui/death.js.
const listeners = () => {
  const map = {};
  return {
    addEventListener(type, f) { (map[type] ??= []).push(f); },
    removeEventListener(type, f) { map[type] = (map[type] ?? []).filter((g) => g !== f); },
    fire(type, e = {}) { for (const f of [...(map[type] ?? [])]) f(e); },
  };
};
class El {
  constructor() { this.children = []; Object.assign(this, listeners()); }
  append(...c) { for (const x of c) { x.parent = this; this.children.push(x); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  setAttribute() {}
}
globalThis.document = { createElement: () => new El(), ...listeners() };
const { mount, press, update, unmount } = await import('../src/ui/death.js');

const open = () => {
  const root = new El();
  let done = 0;
  mount(root, { cause: 'Torn apart by a Crawler', onDone: () => { done++; } });
  return { root, layer: root.children[0], done: () => done };
};
const key = (code, repeat = false) => {
  const e = { code, repeat, prevented: false, preventDefault() { this.prevented = true; } };
  document.fire('keydown', e);
  return e;
};

test('the line says what killed him', () => {
  const s = open();
  assert.equal(s.layer.children[0].textContent, 'Torn apart by a Crawler');
  unmount();
  assert.equal(s.root.children.length, 0);
});

test('nothing skips the first second; after it Enter, a tap or a pad button does, once', () => {
  for (const act of [() => key('Enter'), (s) => s.layer.fire('click'), () => press()]) {
    const s = open();
    update(0.9);
    act(s);
    assert.equal(s.done(), 0);
    update(1.1);
    act(s);
    act(s);
    assert.equal(s.done(), 1);
    assert.equal(s.root.children.length, 0);
  }
});

test('the movement keys and a key still held never skip it', () => {
  const s = open();
  update(2);
  key('KeyW');
  key('ArrowUp');
  key('Space', true);
  assert.equal(s.done(), 0);
  assert.ok(key('Enter').prevented); // it must not click Retry
  assert.equal(s.done(), 1);
});

test('the start of a run has no line and lets go sooner', () => {
  const root = new El();
  let done = 0;
  mount(root, { skipAfter: 0.3, onDone: () => { done++; } });
  assert.equal(root.children[0].children.length, 0);
  update(0.2);
  key('Escape');
  assert.equal(done, 0);
  update(0.35);
  key('Escape');
  assert.equal(done, 1);
});
