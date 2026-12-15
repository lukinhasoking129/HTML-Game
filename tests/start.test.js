import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in: elements with children, text and attributes, plus document listeners for keydown and pointerdown.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.textContent = '';
    this.attrs = {};
    this.parent = null;
  }
  append(...nodes) {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
}

const listeners = {};
globalThis.document = {
  createElement: (tag) => new FakeEl(tag),
  addEventListener: (type, fn) => (listeners[type] ??= []).push(fn),
  removeEventListener: (type, fn) => {
    listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn);
  },
};
// Runs the listeners of one event type, as a browser dispatch would.
const fire = (type, ev = {}) => {
  for (const fn of [...(listeners[type] ?? [])]) fn(ev);
};
const listenerCount = (type) => (listeners[type] ?? []).length;

const startScreen = await import('../src/ui/start.js');

// Every text node under el, joined by spaces.
function textOf(el) {
  return [el.textContent, ...el.children.map(textOf)].filter(Boolean).join(' ');
}

beforeEach(() => {
  startScreen.unmount();
  for (const k of Object.keys(listeners)) listeners[k] = [];
});

test('start: a key press calls onStart', () => {
  let calls = 0;
  startScreen.mount(new FakeEl('div'), { onStart: () => (calls += 1) });
  fire('keydown', { code: 'KeyA' });
  assert.equal(calls, 1);
});

test('start: a pointer press calls onStart', () => {
  let calls = 0;
  startScreen.mount(new FakeEl('div'), { onStart: () => (calls += 1) });
  fire('pointerdown', { pointerType: 'mouse' });
  assert.equal(calls, 1);
});

test('start: onStart runs once, however many presses follow', () => {
  let calls = 0;
  startScreen.mount(new FakeEl('div'), { onStart: () => (calls += 1) });
  fire('keydown', { code: 'Space' });
  fire('pointerdown', { pointerType: 'touch' });
  fire('keydown', { code: 'Enter' });
  startScreen.press(); // the pad button after the screen has started
  assert.equal(calls, 1);
});

test('start: press() from a pad button starts the screen', () => {
  let calls = 0;
  startScreen.mount(new FakeEl('div'), { onStart: () => (calls += 1) });
  startScreen.press();
  assert.equal(calls, 1);
});

test('start: a coarse pointer reads Tap to start', () => {
  const root = new FakeEl('div');
  startScreen.mount(root, { onStart() {}, coarse: true });
  const text = textOf(root);
  assert.ok(text.includes('Tap to start'));
  assert.ok(!text.includes('Click or press any key'));
});

test('start: a fine pointer reads Click or press any key', () => {
  const root = new FakeEl('div');
  startScreen.mount(root, { onStart() {}, coarse: false });
  const text = textOf(root);
  assert.ok(text.includes('Click or press any key'));
  assert.ok(!text.includes('Tap to start'));
});

test('start: the prompt is a live status for screen readers, and the logo has alt text', () => {
  const root = new FakeEl('div');
  startScreen.mount(root, { onStart() {} });
  const layer = root.children[0];
  const [heading, prompt] = layer.children;
  assert.equal(prompt.attrs.role, 'status');
  assert.equal(heading.children[0].alt, 'Abyss Gazer');
});

test('start: unmount removes the screen and its listeners', () => {
  const root = new FakeEl('div');
  let calls = 0;
  startScreen.mount(root, { onStart: () => (calls += 1) });
  startScreen.unmount();
  assert.equal(root.children.length, 0);
  assert.equal(listenerCount('keydown'), 0);
  assert.equal(listenerCount('pointerdown'), 0);
  fire('keydown', { code: 'KeyA' });
  assert.equal(calls, 0);
});

test('start: mounting again does not stack listeners', () => {
  startScreen.mount(new FakeEl('div'), { onStart() {} });
  startScreen.mount(new FakeEl('div'), { onStart() {} });
  assert.equal(listenerCount('keydown'), 1);
  assert.equal(listenerCount('pointerdown'), 1);
});
