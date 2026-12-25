import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { computeStats } from '../src/data/passives.js';
import { HERO } from '../src/data/balance.js';

class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.parent = null;
    this.focused = false;
    this.listeners = {};
    this.attrs = {};
    this._text = '';
  }
  get textContent() {
    return this._text + this.children.map((c) => c.textContent).join(' ');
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
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  focus() {
    this.focused = true;
    for (const fn of this.listeners.focus ?? []) fn({});
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  matches() {
    return false;
  }
  click() {
    for (const fn of this.listeners.click ?? []) fn({});
  }
}

globalThis.document = {
  createElement: (tag) => new FakeEl(tag),
  addEventListener() {},
  removeEventListener() {},
};
const pause = await import('../src/ui/pause.js');

function all(el, hit, out = []) {
  if (hit(el)) out.push(el);
  for (const c of el.children) all(c, hit, out);
  return out;
}
const byClass = (root, cls) => all(root, (el) => el.className.split(' ').includes(cls));

function mount(edit = () => {}) {
  const world = createWorld({ seed: 1 });
  world.inventory.weapons = { gazeBeam: 5, boneOrbit: 3 };
  world.inventory.passives = { manyEyes: 2 };
  world.heroStats = computeStats(HERO, world.inventory.passives);
  edit(world);
  const root = new FakeEl('div');
  const calls = [];
  pause.mount(root, {
    world,
    onResume: () => calls.push('resume'),
    onSettings: () => calls.push('settings'),
    onQuit: () => calls.push('quit'),
  });
  const slot = (name) => byClass(root, 'ag-build-slot').find((b) => b.attrs['aria-label'].startsWith(name));
  const detail = () => byClass(root, 'ag-build-detail')[0].textContent;
  return { root, calls, slot, detail, world };
}

test('pause: Resume, Settings and Quit work and Resume has the focus', () => {
  const { root, calls } = mount();
  const actions = byClass(root, 'ag-pause-actions')[0].children;
  assert.deepEqual(actions.map((b) => b.textContent), ['Resume', 'Settings', 'Quit']);
  assert.equal(actions[0].focused, true);
  actions.forEach((b) => b.click());
  assert.deepEqual(calls, ['resume', 'settings', 'quit']);
  pause.unmount();
  assert.equal(root.children.length, 0);
});

test('pause: one slot per owned weapon and passive, the first weapon already described', () => {
  const { root, detail } = mount();
  assert.deepEqual(byClass(root, 'ag-build-slot').map((b) => b.attrs['aria-label']), ['Gaze Beam, level 5', 'Bone Orbit, level 3', 'Many Eyes, level 2']);
  assert.match(detail(), /Gaze Beam/);
  pause.unmount();
});

test('pause: a weapon shows level, what it does, its numbers and the evolution it can reach', () => {
  const { slot, detail } = mount();
  slot('Gaze Beam').focus();
  assert.match(detail(), /Level 5 of 5/);
  assert.match(detail(), /piercing beam/);
  assert.match(detail(), /Damage 21/);
  assert.match(detail(), /Thousand Gaze/);
  assert.match(detail(), /Many Eyes \(owned\)/);
  slot('Bone Orbit').click();
  assert.match(detail(), /Shards 3/);
  assert.match(detail(), /Thick Hide \(missing\)/);
  pause.unmount();
});

test('pause: an evolved weapon shows the evolution name and text', () => {
  const { slot, detail } = mount((w) => { w.inventory.weapons = { gazeBeam: 6 }; });
  slot('Thousand Gaze').focus();
  assert.match(detail(), /Evolved/);
  assert.match(detail(), /Five piercing beams/);
  assert.match(detail(), /Damage 26/);
  pause.unmount();
});

test('pause: a passive shows level, what it does, the total bonus and its weapon', () => {
  const { slot, detail } = mount();
  slot('Many Eyes').click();
  assert.match(detail(), /Level 2 of 5/);
  assert.match(detail(), /10% wider/);
  assert.match(detail(), /\+20% area/);
  assert.match(detail(), /Gaze Beam/);
  pause.unmount();
});

test('pause: run line and hero numbers', () => {
  const { root } = mount((w) => {
    w.time = 462;
    w.level = 20;
    w.stats.kills = 134;
  });
  assert.match(byClass(root, 'ag-pause-run')[0].textContent, /7:42 · Level 20 · 134 kills/);
  const stats = byClass(root, 'ag-pause-stats')[0].textContent;
  assert.match(stats, /Area\s+120%/);
  assert.match(stats, new RegExp(`HP\\s+${HERO.maxHp} / ${HERO.maxHp}`));
  pause.unmount();
});

test('pause: Endless boons are listed with their count', () => {
  const { slot, detail } = mount((w) => { w.boons = { bigDamage: 2 }; });
  slot('Abyssal Wrath').click();
  assert.match(detail(), /×2/);
  assert.match(detail(), /\+15% damage/);
  pause.unmount();
});
