import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as toast from '../src/ui/toast.js';

// Minimal DOM stand-in: toast.js uses createElement, className, classList, append, replaceChildren, setAttribute, getAttribute, remove and textContent.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attrs = {};
    this.parent = null;
    this.classes = new Set();
    this._text = '';
    this.classList = {
      add: (c) => this.classes.add(c),
      remove: (c) => this.classes.delete(c),
      contains: (c) => this.classes.has(c),
    };
  }
  get className() {
    return [...this.classes].join(' ');
  }
  set className(v) {
    this.classes = new Set(String(v).split(' ').filter(Boolean));
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  append(...nodes) {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }
  replaceChildren(...nodes) {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  getAttribute(k) {
    return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null;
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
}

globalThis.document = { createElement: (tag) => new FakeEl(tag) };

// The mount point holds one box; the box holds the card on screen (at most one).
function cardOn(root) {
  return root.children[0]?.children[0] ?? null;
}
const cardCount = (root) => root.children[0]?.children.length ?? 0;

test('cardText gives the name, the unlock line and the Ichor from the table', () => {
  assert.deepEqual(toast.cardText('firstEvolution'), { name: 'First Evolution', unlocks: 'Unlocks: Bone color', ichor: '+50 Ichor' });
  assert.equal(toast.cardText('untouched').unlocks, null);
});

test('announce shows one card with its name and Ichor, and it leaves after 3 seconds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const root = new FakeEl('div');
  toast.mount(root);
  toast.announce(['untouched']);
  const card = cardOn(root);
  assert.ok(card, 'a card is shown');
  assert.ok(card.textContent.includes('Untouched'));
  assert.ok(card.textContent.includes('+75 Ichor'));
  t.mock.timers.tick(2999);
  assert.ok(cardOn(root), 'still shown at 2.9 s');
  t.mock.timers.tick(1);
  assert.equal(cardOn(root), null, 'gone at 3 s');
  toast.unmount();
  t.mock.timers.reset();
});

test('several at once queue in order, one card at a time', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const root = new FakeEl('div');
  toast.mount(root);
  toast.announce(['firstEvolution', 'eliteSlayer']);
  assert.equal(cardCount(root), 1, 'only one card on screen');
  assert.ok(cardOn(root).textContent.includes('First Evolution'));
  t.mock.timers.tick(3000);
  assert.equal(cardCount(root), 1);
  assert.ok(cardOn(root).textContent.includes('Elite Hunter'));
  t.mock.timers.tick(3000);
  assert.equal(cardOn(root), null);
  toast.unmount();
  t.mock.timers.reset();
});

test('a card has no button, no tab stop and no focus, so it never takes a click or the focus', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const root = new FakeEl('div');
  toast.mount(root);
  toast.announce(['fullShop']);
  const card = cardOn(root);
  assert.equal(card.tagName, 'div');
  assert.equal(card.getAttribute('tabindex'), null);
  assert.equal(card.getAttribute('role'), null);
  toast.unmount();
  t.mock.timers.reset();
});

test('the card shows the unlock line only when the achievement opens something', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const root = new FakeEl('div');
  toast.mount(root);
  toast.announce(['firstEvolution']);
  assert.ok(cardOn(root).textContent.includes('Unlocks: Bone color'));
  toast.unmount();
  toast.mount(root);
  toast.announce(['untouched']);
  assert.ok(!cardOn(root).textContent.includes('Unlocks'));
  toast.unmount();
  t.mock.timers.reset();
});

test('unmount clears the card and the queue, and no timer fires afterwards', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const root = new FakeEl('div');
  toast.mount(root);
  toast.announce(['firstEvolution', 'eliteSlayer']);
  toast.unmount();
  assert.equal(cardCount(root), 0);
  t.mock.timers.tick(10000);
  assert.equal(cardCount(root), 0, 'nothing comes back after unmount');
  t.mock.timers.reset();
});
