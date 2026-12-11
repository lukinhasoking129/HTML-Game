import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in for cards.js, hud.js and gameover.js: createElement, children, classes, text, style and focus.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.parent = null;
    this.focused = false;
    this.listeners = {};
    this.style = {};
    this.attrs = {};
    this._text = '';
    this.classList = {
      toggle: (name, on) => {
        const has = this.hasClass(name);
        const want = on ?? !has;
        if (want && !has) this.className = [...this.classes(), name].join(' ');
        if (!want && has) this.className = this.classes().filter((c) => c !== name).join(' ');
      },
    };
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
  classes() {
    return this.className.split(' ').filter(Boolean);
  }
  hasClass(name) {
    return this.classes().includes(name);
  }
  append(...nodes) {
    for (const n of nodes) {
      if (typeof n === 'string') continue;
      n.parent = this;
      this.children.push(n);
    }
  }
  replaceChildren(...nodes) {
    for (const c of this.children) c.parent = null;
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  focus() {
    this.focused = true;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  removeEventListener() {}
  matches() {
    return false;
  }
}

globalThis.document = { createElement: (tag) => new FakeEl(tag), activeElement: null };
globalThis.window = { addEventListener() {}, removeEventListener() {} };

const cards = await import('../src/ui/cards.js');
const hud = await import('../src/ui/hud.js');
const gameover = await import('../src/ui/gameover.js');
const { WEAPONS } = await import('../src/data/weapons.js');

// First element below `el` (depth first) that satisfies pred.
function find(el, pred) {
  if (pred(el)) return el;
  for (const c of el.children) {
    const hit = find(c, pred);
    if (hit) return hit;
  }
  return null;
}

const EVO = WEAPONS.clawSwipe.evolution;

beforeEach(() => {
  cards.unmount();
  hud.unmount();
  gameover.unmount();
});

// ---- Level-up cards ----

test('evolution card has the gold class, an "Evolution" tag, its name and its text', () => {
  const root = new FakeEl('div');
  const card = { kind: 'evolution', id: 'clawSwipe', from: 5, to: 6, name: EVO.name, text: EVO.blurb };
  cards.mount(root, { cards: [card], onPick() {} });
  const button = find(root, (el) => el.hasClass('ag-card'));
  assert.ok(button.hasClass('ag-card--evolution'));
  assert.equal(find(button, (el) => el.hasClass('ag-tag')).textContent, 'Evolution');
  assert.equal(find(button, (el) => el.hasClass('ag-card-name')).textContent, 'Rending Talons');
  assert.equal(find(button, (el) => el.hasClass('ag-card-text')).textContent, EVO.blurb);
});

test('a normal upgrade card is not gold and has no Evolution tag', () => {
  const root = new FakeEl('div');
  const card = { kind: 'weaponUp', id: 'clawSwipe', from: 2, to: 3, name: 'Claw Swipe', text: 'x' };
  cards.mount(root, { cards: [card], onPick() {} });
  const button = find(root, (el) => el.hasClass('ag-card'));
  assert.ok(!button.hasClass('ag-card--evolution'));
  assert.equal(find(button, (el) => el.hasClass('ag-tag')).textContent, 'LV 2 → 3');
});

test('a card with a hint shows the hint on its own line', () => {
  const root = new FakeEl('div');
  const card = { kind: 'newWeapon', id: 'clawSwipe', from: 0, to: 1, name: 'Claw Swipe', text: 'x', hint: 'Evolves with Sharp Bone' };
  cards.mount(root, { cards: [card], onPick() {} });
  const hint = find(root, (el) => el.hasClass('ag-card-hint'));
  assert.equal(hint.textContent, 'Evolves with Sharp Bone');
});

test('a card without a hint shows no hint line', () => {
  const root = new FakeEl('div');
  const card = { kind: 'passiveUp', id: 'sharpBone', from: 1, to: 2, name: 'Sharp Bone', text: 'x' };
  cards.mount(root, { cards: [card], onPick() {} });
  assert.equal(find(root, (el) => el.hasClass('ag-card-hint')), null);
});

// ---- HUD slots ----

function hudWith(weapons) {
  const root = new FakeEl('div');
  hud.mount(root, {});
  const world = {
    xp: 0, level: 1, time: 0, ichor: 0, bossSpawned: false, boss: null,
    stats: { kills: 0 },
    player: { hp: 100 },
    heroStats: { maxHp: 100 },
    inventory: { weapons, passives: {} },
  };
  hud.update(world);
  return root;
}

test('HUD: a weapon at level 6 has the gold slot class, the evolved name and icon', () => {
  const root = hudWith({ clawSwipe: 6 });
  const slots = find(root, (el) => el.hasClass('ag-slots'));
  const slot = slots.children[0];
  assert.ok(slot.hasClass('ag-slot--evolved'));
  const img = slot.children[0];
  assert.equal(img.alt, 'Rending Talons');
  assert.equal(img.src, `assets/icons/${EVO.id}.svg`);
});

test('HUD: a weapon below level 6 keeps the base name, icon and no gold class', () => {
  const root = hudWith({ clawSwipe: 5 });
  const slot = find(root, (el) => el.hasClass('ag-slots')).children[0];
  assert.ok(!slot.hasClass('ag-slot--evolved'));
  assert.equal(slot.children[0].alt, 'Claw Swipe');
  assert.equal(slot.children[0].src, 'assets/icons/clawSwipe.svg');
});

// ---- Game over damage table ----

const STATS = { time: 83.4, level: 7, kills: 412 };

function damageRows(root) {
  const box = find(root, (el) => el.hasClass('ag-damage'));
  return box ? box.children.slice(1) : [];
}

test('game over: a weapon at level 6 in weaponLevels shows the evolved name and icon', () => {
  const root = new FakeEl('div');
  gameover.mount(root, {
    stats: { ...STATS, damage: { clawSwipe: 100, gazeBeam: 50 }, weaponLevels: { clawSwipe: 6, gazeBeam: 3 } },
    onRetry() {},
    onTitle() {},
  });
  const [first, second] = damageRows(root);
  assert.equal(first.children[1].textContent, 'Rending Talons');
  assert.equal(first.children[0].src, `assets/icons/${EVO.id}.svg`);
  assert.equal(second.children[1].textContent, 'Gaze Beam');
  assert.equal(second.children[0].src, 'assets/icons/gazeBeam.svg');
});

test('game over: without weaponLevels the damage table keeps the base names', () => {
  const root = new FakeEl('div');
  gameover.mount(root, {
    stats: { ...STATS, damage: { clawSwipe: 100 } },
    onRetry() {},
    onTitle() {},
  });
  const [first] = damageRows(root);
  assert.equal(first.children[1].textContent, 'Claw Swipe');
  assert.equal(first.children[0].src, 'assets/icons/clawSwipe.svg');
});
