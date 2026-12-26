import { test } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in for the Settings screen: createElement, children, text, ids, value, listeners, focus and querySelector.
class FakeEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.type = '';
    this.id = '';
    this.htmlFor = '';
    this.className = '';
    this.children = [];
    this.disabled = false;
    this.checked = false;
    this.min = '';
    this.max = '';
    this.step = '';
    this.value = '';
    this.listeners = {};
    this._text = '';
  }
  get textContent() {
    return this._text;
  }
  set textContent(v) {
    this._text = String(v);
  }
  append(...nodes) {
    for (const n of nodes) n.parent = this;
    this.children.push(...nodes);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
  }
  setAttribute() {}
  getClientRects() {
    return [{}];
  }
  focus() {
    document.activeElement = this;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  dispatchEvent(ev) {
    for (const fn of this.listeners[ev.type] ?? []) fn(ev);
    return true;
  }
  // Supports a tag name ('input') or a class ('.ag-value'), searching depth-first.
  querySelector(sel) {
    const hit = (el) => (sel.startsWith('.') ? el.className.split(' ').includes(sel.slice(1)) : el.tagName === sel.toUpperCase());
    for (const c of this.children) {
      if (hit(c)) return c;
      const inner = c.querySelector(sel);
      if (inner) return inner;
    }
    return null;
  }
}

globalThis.document = {
  activeElement: null,
  createElement: (tag) => new FakeEl(tag),
  addEventListener() {},
  removeEventListener() {},
};

const settingsScreen = await import('../src/ui/settings.js');
const { moveFocus, nudgeRange } = await import('../src/ui/focusnav.js');

const SETTINGS = { master: 0.8, music: 0.6, sfx: 0.8, muted: false, shake: true, reducedMotion: false, damageNumbers: true, atmosphere: true, showFps: false };

function open(onChange = () => {}) {
  const root = new FakeEl('div');
  document.activeElement = null;
  settingsScreen.mount(root, { settings: SETTINGS, onChange, onBack: () => {} });
  return root;
}

test('Settings opens with the first slider focused', () => {
  open();
  assert.equal(document.activeElement.type, 'range');
  assert.equal(document.activeElement.id, 'ag-set-master');
});

test('up and down reach the sliders, the checkboxes and Back, then wrap', () => {
  const root = open();
  const order = [];
  for (let i = 0; i < 8; i++) order.push(moveFocus(root, 'next'));
  const names = order.map((el) => el.id || el.textContent || el.type);
  assert.deepEqual(names, ['ag-set-music', 'ag-set-sfx', 'checkbox', 'checkbox', 'checkbox', 'checkbox', 'checkbox', 'Back']);
  assert.equal(moveFocus(root, 'next').id, 'ag-set-master');
  assert.equal(moveFocus(root, 'prev').textContent, 'Back');
});

test('left and right change a focused slider by 5 and send the change a mouse drag sends', () => {
  const sent = [];
  const root = open((s) => sent.push(s));
  const master = document.activeElement;
  assert.equal(nudgeRange(master, 'next'), true);
  assert.equal(master.value, '85');
  assert.equal(sent.at(-1).master, 0.85);
  assert.equal(root.querySelector('.ag-value').textContent, '85');
  nudgeRange(master, 'prev');
  assert.equal(master.value, '80');
  assert.equal(sent.at(-1).master, 0.8);
});

test('a slider stops at 0 and at 100', () => {
  open();
  const master = document.activeElement;
  master.value = '98';
  nudgeRange(master, 'next');
  assert.equal(master.value, '100');
  nudgeRange(master, 'next');
  assert.equal(master.value, '100');
  master.value = '2';
  nudgeRange(master, 'prev');
  assert.equal(master.value, '0');
  nudgeRange(master, 'prev');
  assert.equal(master.value, '0');
});

function findRow(el, text) {
  if (el.children.some((c) => c.textContent === text)) return el;
  for (const c of el.children) {
    const hit = findRow(c, text);
    if (hit) return hit;
  }
  return null;
}

test('the Reduced motion toggle is off by default and sends its change', () => {
  const sent = [];
  const root = open((s) => sent.push(s));
  const row = findRow(root, 'Reduced motion');
  assert.ok(row, 'toggle label is on the screen');
  const box = row.children[0];
  assert.equal(box.type, 'checkbox');
  assert.equal(box.checked, false);
  box.checked = true;
  box.dispatchEvent({ type: 'change' });
  assert.equal(sent.at(-1).reducedMotion, true);
  assert.equal(sent.at(-1).shake, true);
});

test('nudgeRange does nothing for buttons, checkboxes and nothing focused', () => {
  const button = new FakeEl('button');
  assert.equal(nudgeRange(button, 'next'), false);
  assert.equal(nudgeRange(null, 'next'), false);
});

// ---- The purchase that removes the ads
function openStore(store) {
  const root = new FakeEl('div');
  settingsScreen.mount(root, { settings: SETTINGS, onChange() {}, onBack() {}, store });
  return root;
}
const all = (el, pred, out = []) => {
  if (pred(el)) out.push(el);
  for (const c of el.children) all(c, pred, out);
  return out;
};
const buttonNames = (root) => all(root, (el) => el.tagName === 'BUTTON').map((b) => b.textContent);
const click = async (root, name) => {
  all(root, (el) => el.tagName === 'BUTTON' && el.textContent === name)[0].dispatchEvent({ type: 'click' });
  await new Promise((resolve) => setTimeout(resolve, 0));
};
const messageOf = (root) => root.querySelector('.ag-store-message').textContent;
const BOTH = { owned: false, price: null, onBuy: async () => 'bought', onRestore: async () => 'restored' };

test('without a store Settings sells nothing', () => {
  assert.deepEqual(buttonNames(open()), ['Back']);
});

test('Remove Ads and Restore Purchases are offered, with the price of the store', () => {
  assert.deepEqual(buttonNames(openStore(BOTH)), ['Remove Ads', 'Restore Purchases', 'Back']);
  assert.ok(buttonNames(openStore({ ...BOTH, price: 'R$ 9,90' })).includes('Remove Ads (R$ 9,90)'));
});

test('once bought or restored, only Restore Purchases stays', async () => {
  for (const name of ['Remove Ads', 'Restore Purchases']) {
    const root = openStore(BOTH);
    await click(root, name);
    assert.deepEqual(buttonNames(root), ['Restore Purchases', 'Back']);
    assert.match(messageOf(root), /gone/);
  }
  assert.deepEqual(buttonNames(openStore({ ...BOTH, owned: true })), ['Restore Purchases', 'Back']);
});

test('a purchase that did not go through says why and stays on offer', async () => {
  for (const [answer, text] of [['pending', /pending/], ['cancelled', /cancelled/], ['failed', /Try again/]]) {
    const root = openStore({ ...BOTH, onBuy: async () => answer });
    await click(root, 'Remove Ads');
    assert.match(messageOf(root), text);
    assert.ok(buttonNames(root).includes('Remove Ads'));
  }
  const root = openStore({ ...BOTH, onRestore: async () => 'none' });
  await click(root, 'Restore Purchases');
  assert.match(messageOf(root), /No purchase found/);
});

test('Privacy options is there only when the store asks for it, also after the purchase', async () => {
  let opened = 0;
  const onPrivacy = async () => { opened += 1; return true; };
  const root = openStore({ ...BOTH, onPrivacy });
  assert.deepEqual(buttonNames(root), ['Remove Ads', 'Restore Purchases', 'Privacy options', 'Back']);
  await click(root, 'Privacy options');
  assert.equal(opened, 1);
  assert.equal(messageOf(root), '');
  await click(root, 'Remove Ads');
  assert.deepEqual(buttonNames(root), ['Restore Purchases', 'Privacy options', 'Back']);
});

test('Privacy options that do not open say so', async () => {
  const root = openStore({ ...BOTH, onPrivacy: async () => false });
  await click(root, 'Privacy options');
  assert.match(messageOf(root), /privacy options/i);
});

test('Settings: Save data is there only when the screen was opened from the title', () => {
  const has = (root) => {
    const names = [];
    for (let i = 0; i < 12; i++) names.push(moveFocus(root, 'next').textContent);
    return names.includes('Save data');
  };
  assert.equal(has(open()), false);
  const root = new FakeEl('div');
  document.activeElement = null;
  let opened = 0;
  settingsScreen.mount(root, { settings: SETTINGS, onChange() {}, onBack() {}, onSaveData: () => { opened += 1; } });
  assert.equal(has(root), true);
  while (document.activeElement.textContent !== 'Save data') moveFocus(root, 'next');
  document.activeElement.dispatchEvent({ type: 'click' });
  assert.equal(opened, 1);
});
