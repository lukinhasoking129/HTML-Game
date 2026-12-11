import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in: gameover.js only uses createElement, append, remove, focus, textContent and className.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.parent = null;
    this.focused = false;
    this.listeners = {};
    this._text = '';
  }
  get textContent() {
    return this._text;
  }
  set textContent(v) {
    this._text = String(v);
  }
  get lastChild() {
    return this.children[this.children.length - 1] ?? null;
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
  focus() {
    this.focused = true;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  matches() {
    return false;
  }
}

globalThis.document = { createElement: (tag) => new FakeEl(tag) };

const { mount, unmount } = await import('../src/ui/gameover.js');

const STATS = { time: 83.4, level: 7, kills: 412 };

function classes(el) {
  return el.className.split(' ').filter(Boolean);
}

// First element below `el` (depth first) that satisfies pred.
function find(el, pred) {
  if (pred(el)) return el;
  for (const c of el.children) {
    const hit = find(c, pred);
    if (hit) return hit;
  }
  return null;
}

// The rows of the panel as [label, value] pairs.
function rows(root) {
  const panel = find(root, (el) => classes(el).includes('ag-panel'));
  return panel.children.map((r) => [r.children[0].textContent, r.children[1].textContent]);
}

function titleOf(root) {
  return find(root, (el) => el.tagName === 'h1');
}

beforeEach(() => unmount());

test('defeat (no victory flag): title "Consumed", ag-lose, no ag-win', () => {
  const root = new FakeEl('div');
  mount(root, { stats: STATS, onRetry() {}, onTitle() {} });
  const h1 = titleOf(root);
  assert.equal(h1.textContent, 'Consumed');
  assert.ok(classes(h1).includes('ag-lose'));
  assert.ok(!classes(h1).includes('ag-win'));
});

test('victory: title "The Abyss Blinks" with ag-h1 ag-win, and no ag-lose', () => {
  const root = new FakeEl('div');
  mount(root, { stats: STATS, onRetry() {}, onTitle() {}, victory: true });
  const h1 = titleOf(root);
  assert.equal(h1.textContent, 'The Abyss Blinks');
  assert.ok(classes(h1).includes('ag-h1'));
  assert.ok(classes(h1).includes('ag-win'));
  assert.ok(!classes(h1).includes('ag-lose'));
});

test('Time, Level and Kills show the same in both screens', () => {
  const expected = [
    ['Time', '1:23'],
    ['Level', '7'],
    ['Kills', '412'],
  ];
  const defeat = new FakeEl('div');
  mount(defeat, { stats: STATS, onRetry() {}, onTitle() {} });
  assert.deepEqual(rows(defeat), expected);
  const win = new FakeEl('div');
  mount(win, { stats: STATS, onRetry() {}, onTitle() {}, victory: true });
  assert.deepEqual(rows(win), expected);
});

test('stats.extra adds rows after Kills', () => {
  const root = new FakeEl('div');
  mount(root, {
    stats: { ...STATS, extra: [['Mode', 'Boss Rush'], ['Fight', '1:23']] },
    onRetry() {},
    onTitle() {},
    victory: true,
  });
  assert.deepEqual(rows(root).slice(3), [['Mode', 'Boss Rush'], ['Fight', '1:23']]);
});

test('no stats.extra: only the three standard rows', () => {
  const root = new FakeEl('div');
  mount(root, { stats: STATS, onRetry() {}, onTitle() {} });
  assert.equal(rows(root).length, 3);
});

test('Retry has focus and Title is there, in victory too', () => {
  const root = new FakeEl('div');
  mount(root, { stats: STATS, onRetry() {}, onTitle() {}, victory: true });
  const stack = find(root, (el) => classes(el).includes('ag-stack'));
  assert.deepEqual(stack.children.map((b) => b.textContent), ['Retry', 'Title']);
  assert.equal(stack.children[0].focused, true);
});
