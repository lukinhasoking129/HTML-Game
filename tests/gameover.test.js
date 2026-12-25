import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in: gameover.js only uses createElement, append, remove, focus, textContent and className.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.style = {};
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
  focus(options) {
    this.focused = true;
    this.focusOptions = options;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  matches() {
    return false;
  }
}

globalThis.document = { createElement: (tag) => new FakeEl(tag) };

const { doubled, eye, mount, notice, openExits, unmount } = await import('../src/ui/gameover.js');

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

test('cause: one line under the title on a defeat, never on a victory', () => {
  const causeOf = (root) => find(root, (el) => classes(el).includes('ag-cause'));
  const cause = 'The Matriarch rose beneath you';
  const defeat = new FakeEl('div');
  mount(defeat, { stats: STATS, onRetry() {}, onTitle() {}, cause });
  assert.equal(causeOf(defeat).textContent, cause);
  const win = new FakeEl('div');
  mount(win, { stats: STATS, onRetry() {}, onTitle() {}, cause, victory: true });
  assert.equal(causeOf(win), null);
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

function achievedBox(root) {
  return find(root, (el) => classes(el).includes('ag-achieved'));
}

test('no new achievements: no unlocked box and no Bonus Ichor row', () => {
  const root = new FakeEl('div');
  mount(root, { stats: { ...STATS, ichorGained: 40 }, onRetry() {}, onTitle() {} });
  assert.equal(achievedBox(root), null);
  assert.deepEqual(rows(root).map((r) => r[0]), ['Time', 'Level', 'Kills', 'Ichor']);
});

test('new achievements: Bonus Ichor sums their rewards, right after Ichor', () => {
  const root = new FakeEl('div');
  mount(root, {
    stats: { ...STATS, ichorGained: 40 },
    achievements: ['firstWin', 'untouched'],
    onRetry() {},
    onTitle() {},
  });
  assert.deepEqual(rows(root).slice(3), [['Ichor', '+40'], ['Bonus Ichor', '+175']]);
});

test('unlocked box lists each name, with Unlocks only when there is one', () => {
  const root = new FakeEl('div');
  mount(root, {
    stats: STATS,
    achievements: ['firstWin', 'untouched'],
    onRetry() {},
    onTitle() {},
  });
  const lines = achievedBox(root).children.slice(1).map((line) => line.children.map((c) => c.textContent));
  assert.deepEqual(lines, [
    ['Matriarch Slain', 'Unlocks: Endless mode'],
    ['Untouched'],
  ]);
});

test('unlocked box comes right before the Retry and Title buttons', () => {
  const root = new FakeEl('div');
  mount(root, { stats: STATS, achievements: ['firstWin'], onRetry() {}, onTitle() {} });
  const layer = find(root, (el) => classes(el).includes('ag-layer'));
  const stack = find(root, (el) => classes(el).includes('ag-stack'));
  assert.equal(layer.children[layer.children.indexOf(achievedBox(root)) + 1], stack);
});

test('Retry has focus and Title is there, in victory too', () => {
  const root = new FakeEl('div');
  mount(root, { stats: STATS, onRetry() {}, onTitle() {}, victory: true });
  const stack = find(root, (el) => classes(el).includes('ag-stack'));
  assert.deepEqual(stack.children.map((b) => b.textContent), ['Retry', 'Title']);
  assert.equal(stack.children[0].focused, true);
});

test('endless: Mode and Matriarchs rows, and New record! only on the Matriarchs when it beats the record', () => {
  const root = new FakeEl('div');
  mount(root, {
    stats: { ...STATS, extra: [['Mode', 'Endless'], ['Matriarchs', '3']] },
    onRetry() {},
    onTitle() {},
    newRecords: ['bestBosses'],
  });
  assert.deepEqual(rows(root).slice(3), [['Mode', 'Endless'], ['Matriarchs', '3']]);
  const panel = find(root, (el) => classes(el).includes('ag-panel'));
  const flagged = panel.children.filter((r) => r.children[0].children.length > 0).map((r) => r.children[0].textContent);
  assert.deepEqual(flagged, ['Matriarchs']);
});

test('the eye and how far the run got are on a defeat only', () => {
  const progress = { kind: 'time', time: 402, goal: 480, best: 455 };
  const lost = new FakeEl('div');
  mount(lost, { stats: STATS, onRetry() {}, onTitle() {}, progress });
  assert.ok(eye());
  assert.ok(find(lost, (el) => el.textContent === '1:18 from the Matriarch'));
  assert.ok(find(lost, (el) => el.textContent === 'Best 7:35'));
  assert.equal(find(lost, (el) => classes(el).includes('ag-progress-fill')).style.width, '83.75%');
  unmount();
  assert.equal(eye(), null);
  const won = new FakeEl('div');
  mount(won, { stats: STATS, onRetry() {}, onTitle() {}, progress, victory: true });
  assert.equal(eye(), null);
  assert.ok(!find(won, (el) => classes(el).includes('ag-progress')));
});

test('killed with the Matriarch up: the life she had left, never 0%', () => {
  const said = (left) => {
    const root = new FakeEl('div');
    mount(root, { stats: STATS, onRetry() {}, onTitle() {}, progress: { kind: 'boss', left } });
    return find(root, (el) => classes(el).includes('ag-progress-text')).textContent;
  };
  assert.equal(said(0.23), 'The Matriarch had 23% life left');
  assert.equal(said(0.001), 'The Matriarch had 1% life left');
  assert.equal(said(1), 'The Matriarch was unhurt');
});

test('both endings open on the title: focusing Retry does not scroll to it', () => {
  for (const victory of [true, false]) {
    const root = new FakeEl('div');
    mount(root, { stats: STATS, onRetry() {}, onTitle() {}, victory });
    assert.equal(find(root, (el) => el.focused).focusOptions.preventScroll, true);
    unmount();
  }
});

// ---- The ads on the end screen
const buttonsOf = (root) => find(root, (el) => classes(el).includes('ag-stack')).children.filter((el) => el.tagName === 'button').map((b) => b.textContent);
const buttonOf = (root, text) => find(root, (el) => el.tagName === 'button' && el.textContent === text);
const press = (el) => { for (const fn of el.listeners.click ?? []) fn({}); };
FakeEl.prototype.setAttribute = () => {};
FakeEl.prototype.prepend = function prepend(node) {
  node.parent = this;
  this.children.unshift(node);
};

test('without ads the end screen has Retry and Title only', () => {
  const root = new FakeEl('div');
  mount(root, { stats: { ...STATS, ichorGained: 30 }, onRetry() {}, onTitle() {} });
  assert.deepEqual(buttonsOf(root), ['Retry', 'Title']);
});

test('with a full-screen ad due, Continue stands in for Retry and Title until openExits', () => {
  const root = new FakeEl('div');
  let went = 0;
  mount(root, { stats: STATS, onRetry() {}, onTitle() {}, onContinue: () => { went++; } });
  assert.deepEqual(buttonsOf(root), ['Continue']);
  assert.ok(buttonOf(root, 'Continue').focused);
  press(buttonOf(root, 'Continue'));
  assert.equal(went, 1);
  openExits();
  assert.deepEqual(buttonsOf(root), ['Retry', 'Title']);
  assert.ok(buttonOf(root, 'Retry').focused);
  openExits();
  assert.deepEqual(buttonsOf(root), ['Retry', 'Title'], 'a second call changes nothing');
});

test('the 2x Ichor offer names the ad, and once paid it shows the total and goes away', () => {
  const root = new FakeEl('div');
  mount(root, { stats: { ...STATS, ichorGained: 30 }, onRetry() {}, onTitle() {}, onContinue() {}, double: { onWatch() {} } });
  assert.deepEqual(buttonsOf(root), ['Watch ad: 2x Ichor', 'Continue']);
  assert.ok(rows(root).some(([label, value]) => label === 'Ichor' && value === '+30'));
  notice('Not finished');
  notice('Not finished');
  assert.equal(find(root, (el) => classes(el).includes('ag-stack')).children.filter((el) => classes(el).includes('ag-notice')).length, 1);
  doubled(60);
  openExits();
  assert.ok(rows(root).some(([label, value]) => label === 'Ichor' && value === '+60'));
  assert.deepEqual(buttonsOf(root), ['Retry', 'Title']);
});

test('a late answer after the screen is gone does nothing', () => {
  unmount();
  openExits();
  doubled(10);
  notice('late');
});
