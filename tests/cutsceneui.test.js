import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in: elements with children, text, attributes and style, plus document listeners for keydown and pointerdown.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.textContent = '';
    this.attrs = {};
    this.style = {};
    this.listeners = {};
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
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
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
// Returns the event object, so a test can read whether a listener cancelled it.
const fire = (type, ev = {}) => {
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...ev };
  for (const fn of [...(listeners[type] ?? [])]) fn(event);
  return event;
};
const listenerCount = (type) => (listeners[type] ?? []).length;
const click = (el) => {
  for (const fn of [...(el.listeners.click ?? [])]) fn({});
};

const cutscene = await import('../src/ui/cutscene.js');

// Mounts the scene and returns the pieces a test reads: the root, the layer, the logo, the caption, the Skip button and the screen-reader span.
function mountScene(onDone) {
  const root = new FakeEl('div');
  cutscene.mount(root, { onDone });
  const layer = root.children[0];
  const [logo, caption, skip, live] = layer.children;
  return { root, layer, logo, caption, skip, live };
}

// A state as cutsceneAt gives it, with the caption typed up to `chars` letters.
const state = (caption, chars = 0, extra = {}) => ({ caption, chars, captionAlpha: 1, logo: 0, ...extra });

beforeEach(() => {
  cutscene.unmount();
  for (const k of Object.keys(listeners)) listeners[k] = [];
});

test('cutscene: a key before 0.5 s does not skip', () => {
  let calls = 0;
  mountScene(() => (calls += 1));
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0 }, 0.2);
  fire('keydown', { code: 'KeyA' });
  assert.equal(calls, 0);
});

test('cutscene: a key after 0.5 s skips, once', () => {
  let calls = 0;
  mountScene(() => (calls += 1));
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0 }, 0.6);
  fire('keydown', { code: 'KeyA' });
  fire('keydown', { code: 'KeyB' });
  assert.equal(calls, 1);
});

test('cutscene: a pointerdown and then a click on Skip call onDone once in total', () => {
  let calls = 0;
  const { skip } = mountScene(() => (calls += 1));
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0 }, 1);
  fire('pointerdown', { pointerType: 'mouse' });
  click(skip);
  assert.equal(calls, 1);
});

test('cutscene: press() does nothing before 0.5 s and skips after it', () => {
  let calls = 0;
  mountScene(() => (calls += 1));
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0 }, 0.3);
  cutscene.press();
  assert.equal(calls, 0);
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0 }, 0.5);
  cutscene.press();
  assert.equal(calls, 1);
});

test('cutscene: the caption types out letter by letter, from state.chars', () => {
  const { caption } = mountScene(() => {});
  cutscene.update(state('Beneath the world, the dark keeps an eye.', 5), 1);
  assert.equal(caption.textContent, 'Benea');
  cutscene.update(state('Beneath the world, the dark keeps an eye.', 0), 1.1);
  assert.equal(caption.textContent, '');
  const sentence = 'Beneath the world, the dark keeps an eye.';
  cutscene.update(state(sentence, sentence.length), 2);
  assert.equal(caption.textContent, sentence);
});

test('cutscene: update sets both opacities, and no caption text when there is none', () => {
  const { caption, logo } = mountScene(() => {});
  cutscene.update({ caption: 'Beneath the world.', chars: 3, captionAlpha: 0.4, logo: 0 }, 1);
  assert.equal(Number(caption.style.opacity), 0.4);
  assert.equal(Number(logo.style.opacity), 0);
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0.75 }, 2);
  assert.equal(caption.textContent, '');
  assert.equal(Number(caption.style.opacity), 0);
  assert.equal(Number(logo.style.opacity), 0.75);
});

test('cutscene: the sentence goes to the screen-reader span once per caption, not per letter', () => {
  const { live } = mountScene(() => {});
  let sets = 0;
  let value = '';
  Object.defineProperty(live, 'textContent', {
    get: () => value,
    set: (v) => {
      sets += 1;
      value = v;
    },
  });
  const sentence = 'Beneath the world, the dark keeps an eye.';
  for (const chars of [1, 5, 12, 40]) cutscene.update(state(sentence, chars), 1);
  assert.equal(value, sentence);
  assert.equal(sets, 1);
  cutscene.update(state('The abyss sends one of its own.', 2), 2);
  assert.equal(value, 'The abyss sends one of its own.');
  assert.equal(sets, 2);
});

test('cutscene: the visible caption is hidden from assistive tech, the span is a polite live region with the sr-only class', () => {
  const { caption, live, logo } = mountScene(() => {});
  assert.equal(caption.attrs['aria-hidden'], 'true');
  assert.equal(caption.attrs['aria-live'], undefined);
  assert.equal(live.attrs['aria-live'], 'polite');
  assert.equal(live.className, 'ag-sr-only');
  assert.equal(logo.alt, 'Abyss Gazer');
});

test('cutscene: the caption band height follows bar, in CSS px', () => {
  const { caption } = mountScene(() => {});
  cutscene.update(state('Hi.', 2), 1, { bar: 88 });
  assert.equal(caption.style.height, '88px');
  cutscene.update(state('Hi.', 2), 1.1, { bar: 100.5 });
  assert.equal(caption.style.height, '100.5px');
});

test('cutscene: unmount removes the listeners, so a later key calls nothing', () => {
  let calls = 0;
  const { root } = mountScene(() => (calls += 1));
  cutscene.update({ caption: null, captionAlpha: 0, logo: 0 }, 1);
  cutscene.unmount();
  assert.equal(root.children.length, 0);
  assert.equal(listenerCount('keydown'), 0);
  assert.equal(listenerCount('pointerdown'), 0);
  fire('keydown', { code: 'KeyA' });
  assert.equal(calls, 0);
});

test('cutscene: unmount twice does not throw', () => {
  mountScene(() => {});
  cutscene.unmount();
  assert.doesNotThrow(() => cutscene.unmount());
});

test('cutscene: Enter, Space and Escape are cancelled, other keys are not', () => {
  for (const code of ['Enter', 'NumpadEnter', 'Space', 'Escape']) {
    mountScene(() => {});
    assert.equal(fire('keydown', { code }).defaultPrevented, true, `${code} keeps its default action`);
    cutscene.unmount();
  }
  mountScene(() => {});
  assert.equal(fire('keydown', { code: 'KeyA' }).defaultPrevented, false);
});

test('cutscene: a tall portrait bar keeps the caption band at 120 px, right under the picture', () => {
  const { caption } = mountScene(() => {});
  cutscene.update(state('Hi.', 2), 1, { bar: 326 });
  assert.equal(caption.style.height, '120px');
  assert.equal(caption.style.bottom, '206px');
});
