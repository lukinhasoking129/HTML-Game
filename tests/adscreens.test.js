import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in for the card screen and the revive offer.
class El {
  constructor(tag) { Object.assign(this, { tagName: tag, children: [], className: '', textContent: '', on: {}, attrs: {}, disabled: false }); }
  get lastChild() { return this.children.at(-1); }
  append(...c) { for (const x of c) { x.parent = this; this.children.push(x); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); }
  addEventListener(type, f) { (this.on[type] ??= []).push(f); }
  setAttribute(k, v) { this.attrs[k] = v; }
  matches() { return false; }
  focus() { document.activeElement = this; }
  click() { if (!this.disabled) for (const f of this.on.click ?? []) f({}); }
}
let now = 0;
globalThis.performance = { now: () => now };
globalThis.document = { createElement: (tag) => new El(tag), activeElement: null };
const keys = new Set();
globalThis.window = { addEventListener: (type, f) => keys.add(f), removeEventListener: (type, f) => keys.delete(f) };
const press = (code) => { for (const f of [...keys]) f({ code, repeat: false, preventDefault() {} }); };

const cards = await import('../src/ui/cards.js');
const revive = await import('../src/ui/revive.js');
const HAND = ['a', 'b', 'c'].map((id) => ({ kind: 'heal', id, name: id, text: '' }));
const all = (el, out = []) => { if (el.tagName === 'button') out.push(el); for (const c of el.children) all(c, out); return out; };
const named = (root, text) => all(root).find((b) => b.textContent === text);

beforeEach(() => { now = 1000; cards.unmount(); revive.unmount(); });

test('without a reroll the card screen has its cards only', () => {
  const root = new El('div');
  cards.mount(root, { cards: HAND, onPick() {} });
  assert.equal(all(root).length, 3);
});

test('the reroll waits for the screen to settle, and picks no card', () => {
  const root = new El('div');
  let rerolls = 0;
  let picks = 0;
  cards.mount(root, { cards: HAND, onPick: () => { picks++; }, reroll: { label: 'Free reroll', ad: false, onClick: () => { rerolls++; } } });
  named(root, 'Free reroll').click();
  assert.equal(rerolls, 0);
  now += 250;
  named(root, 'Free reroll').click();
  assert.deepEqual([rerolls, picks], [1, 0]);
});

test('Down goes to the reroll and Up comes back; the one with an ad is marked', () => {
  const root = new El('div');
  cards.mount(root, { cards: HAND, onPick() {}, reroll: { label: 'Watch ad: reroll', ad: true, onClick() {} } });
  now += 250;
  press('ArrowDown');
  assert.equal(document.activeElement.textContent, 'Watch ad: reroll');
  assert.match(document.activeElement.className, /ag-ad/);
  press('ArrowUp');
  assert.equal(document.activeElement, all(root)[0]);
});

test('the revive offer ignores the keys of the fight, then answers', () => {
  const root = new El('div');
  const said = [];
  revive.mount(root, { onWatch: () => said.push('watch'), onDecline: () => said.push('no') });
  named(root, 'Watch ad: revive').click();
  named(root, 'No thanks').click();
  assert.deepEqual(said, []);
  now += 700;
  named(root, 'Watch ad: revive').click();
  named(root, 'No thanks').click();
  assert.deepEqual(said, ['watch', 'no']);
});

test('with no ad ready the revive cannot be asked for, and No thanks has the focus', () => {
  const root = new El('div');
  revive.mount(root, { canWatch: false, notice: 'No ad', onWatch: () => assert.fail(), onDecline() {} });
  now += 700;
  named(root, 'Watch ad: revive').click();
  assert.equal(document.activeElement.textContent, 'No thanks');
});
