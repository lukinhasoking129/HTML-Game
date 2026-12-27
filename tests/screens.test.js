import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in for the screens: createElement, append, remove, focus, listeners, attributes and textContent.
class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.className = '';
    this.style = {};
    this.parent = null;
    this.focused = false;
    this.listeners = {};
    this.attrs = {};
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
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  getAttribute(name) {
    return this.attrs[name] ?? null;
  }
  matches() {
    return false;
  }
  click() {
    for (const fn of this.listeners.click ?? []) fn({});
  }
}

// Document-level keydown listeners (Esc handling in upgrades and credits).
const docListeners = {};
globalThis.document = {
  createElement: (tag) => new FakeEl(tag),
  createElementNS: (ns, tag) => new FakeEl(tag),
  addEventListener: (type, fn) => (docListeners[type] ??= []).push(fn),
  removeEventListener: (type, fn) => {
    docListeners[type] = (docListeners[type] ?? []).filter((f) => f !== fn);
  },
};
const pressEsc = () => {
  for (const fn of [...(docListeners.keydown ?? [])]) fn({ code: 'Escape', preventDefault() {}, stopPropagation() {} });
};
const keydownCount = () => (docListeners.keydown ?? []).length;

// The real shop table (src/data/shop.js), the same one upgrades.js imports.
const { SHOP, SHOP_ORDER } = await import('../src/data/shop.js');
const upgrades = await import('../src/ui/upgrades.js');
const credits = await import('../src/ui/credits.js');
const howto = await import('../src/ui/howto.js');
const saveData = await import('../src/ui/savedata.js');
const saveChoice = await import('../src/ui/savechoice.js');
const gameover = await import('../src/ui/gameover.js');
const title = await import('../src/ui/title.js');
const achievements = await import('../src/ui/achievements.js');
const { ACHIEVEMENTS } = await import('../src/data/achievements.js');
const wardrobe = await import('../src/ui/wardrobe.js');
const { COLORS, ACCESSORIES, EFFECTS } = await import('../src/data/cosmetics.js');

function classes(el) {
  return el.className.split(' ').filter(Boolean);
}

// Every element below `el` (depth first, including el) that satisfies pred.
function findAll(el, pred, out = []) {
  if (pred(el)) out.push(el);
  for (const c of el.children) findAll(c, pred, out);
  return out;
}

function find(el, pred) {
  return findAll(el, pred)[0] ?? null;
}

function hasClass(name) {
  return (el) => classes(el).includes(name);
}

// All text under el, in order, joined by spaces.
function textOf(el) {
  return [el._text, ...el.children.map(textOf)].filter(Boolean).join(' ');
}

function buttons(root) {
  return findAll(root, (el) => el.tagName === 'button');
}

beforeEach(() => {
  upgrades.unmount();
  credits.unmount();
  saveData.unmount();
  saveChoice.unmount();
  howto.unmount();
  gameover.unmount();
  title.unmount();
  achievements.unmount();
  wardrobe.unmount();
  for (const k of Object.keys(docListeners)) docListeners[k] = [];
});

// ---------- Upgrades ----------

function shopSave(over = {}) {
  return {
    ichor: 100,
    shop: { vitality: 0, swiftness: 0, power: 0, magnetism: 0, recovery: 0, secondChance: 0 },
    ...over,
  };
}

function mountUpgrades(save, extra = {}) {
  const root = new FakeEl('div');
  const calls = { buy: [], refund: 0, back: 0 };
  upgrades.mount(root, {
    save,
    onBuy: (id) => calls.buy.push(id),
    onRefund: () => (calls.refund += 1),
    onBack: () => (calls.back += 1),
    ...extra,
  });
  return { root, calls };
}

// Buy button of the row named `name`.
function buyFor(root, name) {
  const row = findAll(root, hasClass('ag-shop-row')).find((r) => textOf(r).startsWith(name));
  return row.children[1];
}

test('upgrades: six rows in shop order, each with its effect text', () => {
  const { root } = mountUpgrades(shopSave());
  const rows = findAll(root, hasClass('ag-shop-row'));
  assert.equal(rows.length, SHOP_ORDER.length);
  rows.forEach((r, i) => {
    assert.ok(textOf(r).startsWith(SHOP[SHOP_ORDER[i]].name));
    assert.ok(textOf(r).includes(SHOP[SHOP_ORDER[i]].blurb));
  });
});

test('upgrades: level pips show the level and the aria-label says it', () => {
  const { root } = mountUpgrades(shopSave({ shop: { ...shopSave().shop, vitality: 2 } }));
  const pips = find(root, hasClass('ag-pips'));
  assert.equal(pips._text, '●●○○○');
  assert.equal(pips.attrs['aria-label'], 'Level 2 of 5');
});

test('upgrades: Buy and pips have spoken labels: next level and price, or maxed', () => {
  const { root } = mountUpgrades(shopSave({ ichor: 100, shop: { ...shopSave().shop, vitality: 1, secondChance: 1 } }));
  assert.equal(buyFor(root, 'Vitality').attrs['aria-label'], 'Buy Vitality level 2, 100 Ichor');
  assert.equal(buyFor(root, 'Second Chance').attrs['aria-label'], 'Second Chance maxed');
  assert.equal(find(root, hasClass('ag-pips')).attrs.role, 'img');
});

test('upgrades: Buy shows the next level price and is on when Ichor covers it', () => {
  const { root } = mountUpgrades(shopSave({ ichor: 100 }));
  assert.equal(buyFor(root, 'Vitality')._text, 'Buy · 50');
  assert.equal(buyFor(root, 'Swiftness').disabled, false); // 60 <= 100
  assert.equal(buyFor(root, 'Power').disabled, false); // 80 <= 100
  assert.equal(buyFor(root, 'Second Chance').disabled, true); // 500 > 100
});

test('upgrades: Buy is off when Ichor is short, on when it is exactly enough', () => {
  const { root } = mountUpgrades(shopSave({ ichor: 45 }));
  assert.equal(buyFor(root, 'Magnetism').disabled, false); // 40 <= 45
  assert.equal(buyFor(root, 'Vitality').disabled, true); // 50 > 45
});

test('upgrades: a maxed upgrade says Max and is off', () => {
  const { root } = mountUpgrades(shopSave({ ichor: 9999, shop: { ...shopSave().shop, secondChance: 1 } }));
  const b = buyFor(root, 'Second Chance');
  assert.equal(b._text, 'Max');
  assert.equal(b.disabled, true);
});

test('upgrades: the price of the next level grows with the level (cost × level)', () => {
  const { root } = mountUpgrades(shopSave({ ichor: 999, shop: { ...shopSave().shop, vitality: 2 } }));
  assert.equal(buyFor(root, 'Vitality')._text, 'Buy · 150'); // 50 × 3
});

test('upgrades: a Buy click sends that upgrade id', () => {
  const { root, calls } = mountUpgrades(shopSave());
  buyFor(root, 'Power').click();
  assert.deepEqual(calls.buy, ['power']);
});

test('upgrades: Ichor line shows the amount', () => {
  const { root } = mountUpgrades(shopSave({ ichor: 1234 }));
  assert.ok(textOf(root).includes('Ichor: 1234'));
});

test('upgrades: focus goes to focusId, or to the first Buy that works', () => {
  const a = mountUpgrades(shopSave(), { focusId: 'power' });
  assert.equal(buyFor(a.root, 'Power').focused, true);
  upgrades.unmount();
  const b = mountUpgrades(shopSave({ ichor: 10 }));
  // Nothing affordable at 10 Ichor, so Refund is off and Back gets the focus.
  const back = find(b.root, (el) => el.tagName === 'button' && el._text === 'Back');
  assert.equal(back.focused, true);
});

test('upgrades: Refund all is off when nothing was spent', () => {
  const { root } = mountUpgrades(shopSave());
  const refund = find(root, (el) => el._text === 'Refund all');
  assert.equal(refund.disabled, true);
});

test('upgrades: Refund all needs a second tap, which shows the total', () => {
  // vitality level 2 costs 50 + 100 = 150; magnetism level 1 costs 40. Total spent: 190.
  const save = shopSave({ shop: { ...shopSave().shop, vitality: 2, magnetism: 1 } });
  const { root, calls } = mountUpgrades(save);
  const refund = find(root, (el) => el._text === 'Refund all');
  refund.click();
  assert.equal(refund._text, 'Sure? Refund 190');
  assert.equal(calls.refund, 0);
  refund.click();
  assert.equal(calls.refund, 1);
});

test('upgrades: Back and Esc both call onBack; unmount removes the Esc listener', () => {
  const { root, calls } = mountUpgrades(shopSave());
  find(root, (el) => el._text === 'Back').click();
  assert.equal(calls.back, 1);
  pressEsc();
  assert.equal(calls.back, 2);
  upgrades.unmount();
  assert.equal(keydownCount(), 0);
});

test('upgrades: the notice shows above Refund all, as a status, only when passed', () => {
  const plain = mountUpgrades(shopSave());
  assert.equal(findAll(plain.root, hasClass('ag-notice')).length, 0);
  upgrades.unmount();
  const text = 'Achievement: Nothing Left to Buy · +50 Ichor';
  const { root } = mountUpgrades(shopSave({ ichor: 150 }), { notice: text });
  const notice = find(root, hasClass('ag-notice'));
  assert.equal(notice._text, text);
  assert.equal(notice.attrs.role, 'status');
  // Right before Refund all, in the button stack at the bottom.
  const stack = root.children[0].children[3];
  assert.equal(stack.children[0], notice);
  assert.equal(stack.children[1]._text, 'Refund all');
  assert.ok(root.children[0].children[1]._text.includes('Ichor: 150'));
});

// ---------- Achievements ----------

function achSave(over = {}) {
  return {
    ichor: 0,
    achievements: { firstWin: '2026-12-01' },
    counters: { eliteKills: 23, evolvedWeapons: [] },
    ...over,
  };
}

function mountAchievements(save) {
  const root = new FakeEl('div');
  const calls = { back: 0 };
  achievements.mount(root, { save, onBack: () => (calls.back += 1) });
  return { root, calls };
}

function achRows(root) {
  return findAll(root, hasClass('ag-ach-row'));
}

test('achievements: twelve rows in table order, each one reachable with Tab', () => {
  const { root } = mountAchievements(achSave());
  const rows = achRows(root);
  assert.equal(rows.length, 12);
  Object.keys(ACHIEVEMENTS).forEach((id, i) => {
    assert.ok(textOf(rows[i]).startsWith(ACHIEVEMENTS[id].name));
    assert.equal(rows[i].attrs.tabindex, '0');
  });
});

test('achievements: header counts the earned ones', () => {
  const { root } = mountAchievements(achSave());
  assert.equal(find(root, hasClass('ag-tagline'))._text, '1 of 12');
});

test('achievements: earned rows say Done, locked rows say Locked and show progress', () => {
  const { root } = mountAchievements(achSave());
  const rows = achRows(root);
  assert.ok(hasClass('ag-ach-done')(rows[0]));
  assert.ok(textOf(rows[0]).includes('Done\n2026-12-01'));
  const elite = rows[Object.keys(ACHIEVEMENTS).indexOf('eliteSlayer')];
  assert.ok(hasClass('ag-ach-locked')(elite));
  assert.ok(textOf(elite).includes('Locked'));
  assert.ok(textOf(elite).includes('23/50'));
});

test('achievements: Unlocks line shows only when the achievement unlocks something', () => {
  const { root } = mountAchievements(achSave());
  const rows = achRows(root);
  assert.ok(textOf(rows[0]).includes('Unlocks: Endless mode'));
  assert.ok(!textOf(rows[11]).includes('Unlocks:')); // untouched
});

test('achievements: focus starts on the first row, not on Back', () => {
  const { root } = mountAchievements(achSave());
  assert.equal(achRows(root)[0].focused, true);
  assert.equal(find(root, (el) => el._text === 'Back').focused, false);
});

test('achievements: Back and Esc call onBack; unmount removes the Esc listener', () => {
  const { root, calls } = mountAchievements(achSave());
  find(root, (el) => el._text === 'Back').click();
  pressEsc();
  assert.equal(calls.back, 2);
  achievements.unmount();
  assert.equal(keydownCount(), 0);
});

// ---------- Wardrobe ----------

function wardrobeSave(over = {}) {
  return { achievements: {}, cosmetics: { color: null, accessory: null }, ...over };
}

// The first wardrobe row is the colours, the second the accessories, the third the effects.
function mountWardrobe(save) {
  const root = new FakeEl('div');
  const calls = { back: 0, picks: [], accessoryPicks: [], effectPicks: [] };
  wardrobe.mount(root, {
    save,
    onPick: (id) => calls.picks.push(id),
    onPickAccessory: (id) => calls.accessoryPicks.push(id),
    onPickEffect: (id) => calls.effectPicks.push(id),
    onBack: () => (calls.back += 1),
  });
  const [colourRow, accessoryRow, effectRow] = findAll(root, hasClass('ag-wardrobe-row'));
  return { root, calls, swatches: buttons(colourRow), accessorySwatches: buttons(accessoryRow), effectSwatches: buttons(effectRow) };
}

const pressed = (b) => b.attrs['aria-pressed'];

test('wardrobe: with nothing earned, only None is offered in every row, with one hint for all', () => {
  const { root, swatches, accessorySwatches } = mountWardrobe(wardrobeSave());
  assert.deepEqual(swatches.map((b) => b._text), ['None']);
  assert.deepEqual(accessorySwatches.map((b) => b._text), ['None']);
  assert.equal(find(root, hasClass('ag-unlock'))._text, 'Earn achievements to unlock colors, accessories and effects.');
});

test('wardrobe: earned colours follow the COLORS order after None, with no hint', () => {
  const { root, swatches } = mountWardrobe(wardrobeSave({ achievements: { hardWin: 'x', firstEvolution: 'x' } }));
  assert.deepEqual(swatches.map((b) => b._text), ['None', COLORS.bone.name, COLORS.oldGold.name]);
  assert.equal(find(root, hasClass('ag-unlock')), null);
});

test('wardrobe: the accessory row offers None and the earned accessories in ACCESSORIES order', () => {
  const { root, accessorySwatches } = mountWardrobe(wardrobeSave({ achievements: { endless20: 'x', fourPassives: 'x' } }));
  assert.deepEqual(accessorySwatches.map((b) => b._text), ['None', ACCESSORIES.boneCrown.name, ACCESSORIES.horns.name]);
  assert.equal(find(root, hasClass('ag-unlock')), null);
  assert.equal(findAll(root, (el) => el._text === 'Accessory').length, 1);
});

test('wardrobe: an earned accessory alone hides the hint, and a colour is still None', () => {
  const { root, swatches, accessorySwatches } = mountWardrobe(wardrobeSave({ achievements: { endless20: 'x' } }));
  assert.deepEqual(swatches.map((b) => b._text), ['None']);
  assert.deepEqual(accessorySwatches.map((b) => b._text), ['None', ACCESSORIES.horns.name]);
  assert.equal(find(root, hasClass('ag-unlock')), null);
});

test('wardrobe: the worn accessory is pressed; an unknown or locked one marks None', () => {
  const worn = mountWardrobe(wardrobeSave({ achievements: { endless20: 'x' }, cosmetics: { accessory: 'horns' } })).accessorySwatches;
  assert.deepEqual(worn.map(pressed), ['false', 'true']);
  const locked = mountWardrobe(wardrobeSave({ achievements: {}, cosmetics: { accessory: 'horns' } })).accessorySwatches;
  assert.deepEqual(locked.map(pressed), ['true']);
  const unknown = mountWardrobe(wardrobeSave({ achievements: { endless20: 'x' }, cosmetics: { accessory: 'wine' } })).accessorySwatches;
  assert.deepEqual(unknown.map(pressed), ['true', 'false']);
});

test('wardrobe: clicking an accessory calls onPickAccessory only, and None calls it with null', () => {
  const { accessorySwatches, calls } = mountWardrobe(wardrobeSave({ achievements: { endless20: 'x', fourPassives: 'x' }, cosmetics: { accessory: 'horns' } }));
  accessorySwatches[1].click();
  assert.deepEqual(calls.accessoryPicks, ['boneCrown']);
  assert.deepEqual(accessorySwatches.map(pressed), ['false', 'true', 'false']);
  accessorySwatches[0].click();
  assert.deepEqual(calls.accessoryPicks, ['boneCrown', null]);
  assert.deepEqual(accessorySwatches.map(pressed), ['true', 'false', 'false']);
  assert.deepEqual(calls.picks, []);
});

test('wardrobe: with a colour and an accessory worn, the focus stays on the colour', () => {
  const { swatches, accessorySwatches } = mountWardrobe(wardrobeSave({
    achievements: { thousandKills: 'x', endless20: 'x' },
    cosmetics: { color: 'wine', accessory: 'horns' },
  }));
  assert.equal(swatches[1].focused, true);
  assert.equal(accessorySwatches[1].focused, false);
});

test('wardrobe: an unknown colour id in the save marks None', () => {
  const { swatches } = mountWardrobe(wardrobeSave({ achievements: { firstEvolution: 'x' }, cosmetics: { color: 'neon' } }));
  assert.equal(pressed(swatches[0]), 'true');
  assert.equal(pressed(swatches[1]), 'false');
  assert.equal(swatches[0].focused, true);
});

test('wardrobe: the worn colour is pressed and gets the focus', () => {
  const { swatches } = mountWardrobe(wardrobeSave({ achievements: { thousandKills: 'x' }, cosmetics: { color: 'wine' } }));
  assert.deepEqual(swatches.map(pressed), ['false', 'true']);
  assert.equal(swatches[1].focused, true);
  assert.equal(swatches[0].focused, false);
});

// A browser ignores focus() on an element that is not in the page yet.
test('wardrobe: the focus is set after the screen is on the page', () => {
  const plain = FakeEl.prototype.focus;
  const onPage = [];
  FakeEl.prototype.focus = function () {
    let el = this;
    while (el.parent) el = el.parent;
    onPage.push(el === root);
  };
  const root = new FakeEl('div');
  try {
    wardrobe.mount(root, { save: wardrobeSave(), onPick() {}, onBack() {} });
  } finally {
    FakeEl.prototype.focus = plain;
  }
  assert.deepEqual(onPage, [true]);
});

test('wardrobe: clicking a colour calls onPick with its id and moves aria-pressed', () => {
  const { swatches, calls } = mountWardrobe(wardrobeSave({ achievements: { firstEvolution: 'x', thousandKills: 'x' } }));
  swatches[2].click();
  assert.deepEqual(calls.picks, ['wine']);
  assert.deepEqual(swatches.map(pressed), ['false', 'false', 'true']);
});

test('wardrobe: None calls onPick(null)', () => {
  const { swatches, calls } = mountWardrobe(wardrobeSave({ achievements: { firstEvolution: 'x' }, cosmetics: { color: 'bone' } }));
  swatches[0].click();
  assert.deepEqual(calls.picks, [null]);
  assert.deepEqual(swatches.map(pressed), ['true', 'false']);
});

test('wardrobe: Back and Esc call onBack; unmount removes the Esc listener', () => {
  const { root, calls } = mountWardrobe(wardrobeSave());
  find(root, (el) => el._text === 'Back').click();
  pressEsc();
  assert.equal(calls.back, 2);
  wardrobe.unmount();
  assert.equal(keydownCount(), 0);
});

test('wardrobe: preview is the hero canvas while the screen is up, null after unmount', () => {
  const { root } = mountWardrobe(wardrobeSave());
  const canvas = find(root, hasClass('ag-wardrobe-preview'));
  assert.equal(canvas.attrs['aria-label'], 'Hero preview');
  assert.equal(wardrobe.preview(), canvas);
  wardrobe.unmount();
  assert.equal(wardrobe.preview(), null);
});

test('wardrobe: the Effect row offers None and the earned effects in EFFECTS order', () => {
  const { root, effectSwatches } = mountWardrobe(wardrobeSave({ achievements: { bareWin: 'x', eliteSlayer: 'x' } }));
  assert.deepEqual(effectSwatches.map((b) => b._text), ['None', EFFECTS.wineClaw.name, EFFECTS.boneBurst.name]);
  assert.equal(findAll(root, (el) => el._text === 'Effect').length, 1);
});

test('wardrobe: the worn effect is pressed; a locked or unknown one marks None', () => {
  const worn = mountWardrobe(wardrobeSave({ achievements: { bareWin: 'x' }, cosmetics: { effect: 'boneBurst' } })).effectSwatches;
  assert.deepEqual(worn.map(pressed), ['false', 'true']);
  const locked = mountWardrobe(wardrobeSave({ achievements: {}, cosmetics: { effect: 'boneBurst' } })).effectSwatches;
  assert.deepEqual(locked.map(pressed), ['true']);
  const unknown = mountWardrobe(wardrobeSave({ achievements: { bareWin: 'x' }, cosmetics: { effect: 'horns' } })).effectSwatches;
  assert.deepEqual(unknown.map(pressed), ['true', 'false']);
});

test('wardrobe: clicking an effect calls onPickEffect only, and None calls it with null', () => {
  const { effectSwatches, calls } = mountWardrobe(wardrobeSave({ achievements: { eliteSlayer: 'x', bareWin: 'x' }, cosmetics: { effect: 'boneBurst' } }));
  effectSwatches[1].click();
  assert.deepEqual(calls.effectPicks, ['wineClaw']);
  assert.deepEqual(effectSwatches.map(pressed), ['false', 'true', 'false']);
  effectSwatches[0].click();
  assert.deepEqual(calls.effectPicks, ['wineClaw', null]);
  assert.deepEqual(effectSwatches.map(pressed), ['true', 'false', 'false']);
  assert.deepEqual(calls.picks, []);
  assert.deepEqual(calls.accessoryPicks, []);
});

// ---------- Credits ----------

test('credits: the four lines and a link to the source in a new tab', () => {
  const root = new FakeEl('div');
  credits.mount(root, { onBack() {} });
  const text = textOf(root);
  assert.ok(text.includes('Made by Tilted Crown'));
  assert.ok(text.includes('Art: generated by a Python script from the hero design'));
  assert.ok(text.includes('Music, some sounds: Suno'));
  assert.ok(text.includes('No libraries, no build step'));
  const link = find(root, (el) => el.tagName === 'a');
  assert.equal(link.href, 'https://github.com/tiltedcrowngames/abyss-gazer');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
});

test('credits: a link to the public privacy policy in a new tab', () => {
  const root = new FakeEl('div');
  credits.mount(root, { onBack() {} });
  const link = find(root, (el) => el._text === 'Privacy policy');
  assert.equal(link.tagName, 'a');
  // A full address: inside the app a relative one would open over the game, with no way back.
  assert.equal(link.href, 'https://tiltedcrowngames.github.io/abyss-gazer/privacy.html');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(find(root, (el) => el._text === 'Terms of use').href, 'https://tiltedcrowngames.github.io/abyss-gazer/terms.html');
});

test('credits: Back has focus, and Back or Esc call onBack', () => {
  const root = new FakeEl('div');
  let back = 0;
  credits.mount(root, { onBack: () => (back += 1) });
  const b = find(root, (el) => el._text === 'Back');
  assert.equal(b.focused, true);
  b.click();
  pressEsc();
  assert.equal(back, 2);
  credits.unmount();
  assert.equal(keydownCount(), 0);
});

// ---------- Save data and the choice between two saves ----------

const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const labels = (root) => findAll(root, (el) => el.tagName === 'button').map((b) => b._text);
const press = async (root, label) => {
  const b = find(root, (el) => el.tagName === 'button' && el._text === label);
  assert.ok(b, `${label} is not in ${labels(root)}`);
  b.click();
  await settle();
};

function mountSaveData(state, over = {}) {
  const root = new FakeEl('div');
  const calls = [];
  const say = (name) => async () => { calls.push(name); return true; };
  saveData.mount(root, {
    state, onConnect: say('connect'), onChoose: () => calls.push('choose'), onDeleteCloud: say('cloud'), onDeleteAll: say('all'), onBack: () => calls.push('back'), ...over,
  });
  return { root, calls };
}

test('save data: each state of the account offers what makes sense in it', () => {
  const rest = ['Delete all my progress', 'Back'];
  for (const [state, extra] of [
    ['none', []], ['waiting', []], ['signedOut', ['Save to my account']], ['off', ['Save to my account']],
    ['synced', ['Delete from my account']], ['choice', ['Choose a save', 'Delete from my account']],
    ['newer', ['Delete from my account']], ['unreadable', ['Delete from my account']], ['failed', ['Delete from my account']],
  ]) assert.deepEqual(labels(mountSaveData(state).root), [...extra, ...rest], state);
});

test('save data: deleting asks first, with Go back in focus, and then says what happened', async () => {
  const { root, calls } = mountSaveData('synced');
  await press(root, 'Delete all my progress');
  assert.deepEqual(calls, []);
  assert.equal(find(root, (el) => el._text === 'Go back').focused, true);
  assert.ok(textOf(root).includes('and from your account'));
  await press(root, 'Go back');
  await press(root, 'Delete all my progress');
  await press(root, 'Yes, delete everything');
  assert.deepEqual(calls, ['all']);
  assert.ok(textOf(root).includes('Your progress was deleted.'));
});

test('save data: a failed delete says that nothing was deleted', async () => {
  const { root } = mountSaveData('synced', { onDeleteCloud: async () => false });
  await press(root, 'Delete from my account');
  await press(root, 'Yes, delete the copy');
  assert.ok(textOf(root).includes('nothing was deleted'));
});

test('save data: a new state changes the screen, but not under a question', async () => {
  const { root } = mountSaveData('waiting');
  saveData.update('synced');
  assert.ok(labels(root).includes('Delete from my account'));
  await press(root, 'Delete from my account');
  saveData.update('failed');
  assert.ok(labels(root).includes('Yes, delete the copy'));
});

test('save data: Esc leaves a question first, then the screen', async () => {
  const { root, calls } = mountSaveData('none');
  await press(root, 'Delete all my progress');
  pressEsc();
  assert.deepEqual(calls, []);
  pressEsc();
  assert.deepEqual(calls, ['back']);
  saveData.unmount();
  assert.equal(keydownCount(), 0);
});

const SIDE = { ichor: 640, upgrades: 5, achievements: 1, bestTime: 512, fresh: false };

async function mountChoice(t, { device = SIDE, cloud = {}, onPick } = {}) {
  let now = 1000;
  t.mock.method(performance, 'now', () => now);
  const root = new FakeEl('div');
  const calls = [];
  saveChoice.mount(root, {
    choice: { device, cloud: { ...SIDE, savedAt: null, ...cloud } },
    onPick: onPick ?? (async (side) => { calls.push(side); return true; }),
    onLater: () => calls.push('later'),
  });
  return { root, calls, wait: () => { now += 700; } };
}

test('save choice: a tap meant for the title does not answer; after that it asks before replacing', async (t) => {
  const { root, calls, wait } = await mountChoice(t);
  await press(root, 'Restore this save');
  assert.ok(labels(root).includes('Keep this save'), 'still on the comparison');
  wait();
  await press(root, 'Restore this save');
  assert.deepEqual(calls, []);
  assert.ok(textOf(root).includes('The progress on this device will be replaced'));
  await press(root, 'Go back');
  await press(root, 'Keep this save');
  assert.ok(textOf(root).includes('The save in your account will be replaced'));
  await press(root, 'Yes, keep this one');
  assert.deepEqual(calls, ['device']);
});

test('save choice: with nothing to lose it does not ask twice', async (t) => {
  const { root, calls, wait } = await mountChoice(t, { device: { ...SIDE, fresh: true } });
  assert.ok(textOf(root).includes('Nothing earned yet'));
  wait();
  await press(root, 'Restore this save');
  assert.deepEqual(calls, ['cloud']);
});

test('save choice: a failure comes back to the comparison and says so', async (t) => {
  const { root, wait } = await mountChoice(t, { onPick: async () => false });
  wait();
  await press(root, 'Keep this save');
  await press(root, 'Yes, keep this one');
  assert.ok(textOf(root).includes('Nothing was changed'));
  assert.ok(labels(root).includes('Restore this save'));
});

test('save choice: Esc goes back from the question, then leaves it for later', async (t) => {
  const { root, calls, wait } = await mountChoice(t);
  wait();
  await press(root, 'Restore this save');
  pressEsc();
  assert.deepEqual(calls, []);
  pressEsc();
  assert.deepEqual(calls, ['later']);
});

// ---------- How to play ----------

function howtoLines(root) {
  return findAll(root, hasClass('ag-howto-line')).map((el) => el._text);
}

test('howto: the move line changes with the device', () => {
  const cases = [
    ['keyboard', 'WASD / Arrows to move.'],
    ['gamepad', 'Left stick to move.'],
    ['touch', 'Drag on the left side to move.'],
  ];
  for (const [device, line] of cases) {
    const root = new FakeEl('div');
    howto.mount(root, { device, onDone() {} });
    assert.equal(howtoLines(root)[0], line);
    assert.equal(howtoLines(root).length, 3);
    howto.unmount();
  }
});

test('howto: an unknown device falls back to the keyboard line', () => {
  const root = new FakeEl('div');
  howto.mount(root, { device: 'joystick-of-the-future', onDone() {} });
  assert.equal(howtoLines(root)[0], 'WASD / Arrows to move.');
});

test('howto: Got it has focus and starts the run', () => {
  const root = new FakeEl('div');
  let done = 0;
  howto.mount(root, { device: 'keyboard', onDone: () => (done += 1) });
  const got = find(root, (el) => el._text === 'Got it');
  assert.equal(got.focused, true);
  got.click();
  assert.equal(done, 1);
});

// ---------- Game over ----------

const STATS = { time: 83.4, level: 7, kills: 412 };

function gameoverRows(root) {
  return findAll(root, hasClass('ag-row')).map((r) => [r.children[0], r.children[1]]);
}

test('gameover: Ichor row appears only when ichorGained is given', () => {
  const with_ = new FakeEl('div');
  gameover.mount(with_, { stats: { ...STATS, ichorGained: 12 }, onRetry() {}, onTitle() {} });
  const lastRow = gameoverRows(with_).at(-1);
  assert.equal(lastRow[0]._text, 'Ichor');
  assert.equal(lastRow[1]._text, '+12');

  const without = new FakeEl('div');
  gameover.mount(without, { stats: STATS, onRetry() {}, onTitle() {} });
  assert.equal(gameoverRows(without).length, 3);
});

test('gameover: damage table is sorted, shows icon, name, total and share', () => {
  const root = new FakeEl('div');
  gameover.mount(root, {
    stats: { ...STATS, damage: { gazeBeam: 100, clawSwipe: 300, boneOrbit: 0 } },
    onRetry() {},
    onTitle() {},
  });
  const lines = findAll(root, hasClass('ag-dmg-row'));
  assert.equal(lines.length, 2); // boneOrbit did 0, so it is left out
  const [first, second] = lines;
  assert.equal(first.children[0].src, 'assets/icons/clawSwipe.svg');
  assert.equal(first.children[1]._text, 'Claw Swipe');
  assert.equal(first.children[2]._text, '300');
  assert.equal(first.children[3]._text, '75%');
  assert.equal(second.children[1]._text, 'Gaze Beam');
  assert.equal(second.children[3]._text, '25%');
});

test('gameover: no damage data (or all zero) means no damage table', () => {
  const a = new FakeEl('div');
  gameover.mount(a, { stats: STATS, onRetry() {}, onTitle() {} });
  assert.equal(find(a, hasClass('ag-damage')), null);
  const b = new FakeEl('div');
  gameover.mount(b, { stats: { ...STATS, damage: { clawSwipe: 0 } }, onRetry() {}, onTitle() {} });
  assert.equal(find(b, hasClass('ag-damage')), null);
});

test('gameover: New record badge goes on the row that beat its record', () => {
  const root = new FakeEl('div');
  gameover.mount(root, {
    stats: { ...STATS, extra: [['Mode', 'Boss Rush'], ['Fight', '1:12']] },
    onRetry() {},
    onTitle() {},
    newRecords: ['bestTime', 'bestFight'],
  });
  const badges = findAll(root, hasClass('ag-record'));
  assert.equal(badges.length, 2);
  const labels = findAll(root, hasClass('ag-row')).filter((r) => find(r.children[0], hasClass('ag-record')))
    .map((r) => r.children[0]._text.split(' ')[0]);
  assert.deepEqual(labels, ['Time', 'Fight']);
});

test('gameover: "First victory!" appears only when newRecords has "won"', () => {
  const yes = new FakeEl('div');
  gameover.mount(yes, { stats: STATS, onRetry() {}, onTitle() {}, victory: true, newRecords: ['won'] });
  assert.ok(find(yes, (el) => el._text === 'First victory!'));
  const no = new FakeEl('div');
  gameover.mount(no, { stats: STATS, onRetry() {}, onTitle() {}, victory: true });
  assert.equal(find(no, (el) => el._text === 'First victory!'), null);
});

// ---------- Title ----------

function titleButtons(root) {
  return buttons(root).map((b) => b._text);
}

test('title: buttons in order Play, Hard, Boss Rush, Endless, Upgrades, Achievements, Wardrobe, Settings, Credits', () => {
  const root = new FakeEl('div');
  title.mount(root, { onPlay() {}, onBossRush() {}, onEndless() {}, onUpgrades() {}, onAchievements() {}, onWardrobe() {}, onSettings() {}, onCredits() {} });
  assert.deepEqual(titleButtons(root), ['Play', 'Hard', 'Boss Rush', 'Endless', 'Upgrades', 'Achievements', 'Wardrobe', 'Settings', 'Credits']);
});

test('title: each button calls its own callback', () => {
  const root = new FakeEl('div');
  const hit = [];
  title.mount(root, {
    onPlay: () => hit.push('play'),
    onBossRush: () => hit.push('boss'),
    onEndless: () => hit.push('endless'),
    onUpgrades: () => hit.push('upgrades'),
    onAchievements: () => hit.push('achievements'),
    onWardrobe: () => hit.push('wardrobe'),
    onSettings: () => hit.push('settings'),
    onCredits: () => hit.push('credits'),
    endlessUnlocked: true,
  });
  for (const b of buttons(root)) b.click();
  assert.deepEqual(hit, ['play', 'boss', 'endless', 'upgrades', 'achievements', 'wardrobe', 'settings', 'credits']);
});

test('title: Endless is locked until the first win, with its hint', () => {
  const root = new FakeEl('div');
  title.mount(root, { onPlay() {}, onBossRush() {}, onEndless() {}, onUpgrades() {}, onSettings() {}, onCredits() {} });
  const endless = buttons(root).find((b) => b._text === 'Endless');
  assert.equal(endless.disabled, true);
  assert.ok(textOf(root).includes('Defeat the Matriarch to unlock'));
  assert.ok(find(endless, (el) => el.tagName === 'svg'), 'padlock icon');
});

test('title: Endless is a normal button once unlocked, and the hint goes', () => {
  const root = new FakeEl('div');
  const hit = [];
  title.mount(root, { onPlay() {}, onBossRush() {}, onEndless: () => hit.push('endless'), onUpgrades() {}, onSettings() {}, onCredits() {}, endlessUnlocked: true });
  const endless = buttons(root).find((b) => b._text === 'Endless');
  assert.ok(!endless.disabled);
  endless.click();
  assert.deepEqual(hit, ['endless']);
  assert.ok(!textOf(root).includes('Defeat the Matriarch to unlock'));
});

test('title: Hard is locked until the Boss Rush win, with the padlock and its hint', () => {
  const root = new FakeEl('div');
  title.mount(root, { onPlay() {}, onBossRush() {}, onEndless() {}, onUpgrades() {}, onSettings() {}, onCredits() {} });
  const hard = buttons(root).find((b) => b._text === 'Hard');
  assert.equal(hard.disabled, true);
  assert.ok(find(hard, (el) => el.tagName === 'svg'), 'padlock icon');
  assert.ok(textOf(root).includes('Win Boss Rush to unlock'));
});

test('title: Hard switch toggles its label and aria-pressed, calls onHardToggle, and is not remounted', () => {
  const root = new FakeEl('div');
  const seen = [];
  title.mount(root, { onPlay() {}, onBossRush() {}, onEndless() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, hardUnlocked: true, hard: false, onHardToggle: (next) => seen.push(next) });
  assert.equal(buttons(root)[0]._text, 'Play');
  assert.equal(buttons(root)[0].focused, true, 'Play keeps the initial focus');
  const hard = buttons(root).find((b) => b._text === 'Hard: Off');
  assert.equal(hard.getAttribute('aria-pressed'), 'false');
  assert.ok(!textOf(root).includes('Win Boss Rush'));

  hard.click();
  assert.deepEqual(seen, [true]);
  assert.equal(hard._text, 'Hard: On');
  assert.equal(hard.getAttribute('aria-pressed'), 'true');
  assert.ok(find(root, (el) => el === hard), 'same element: the screen was not remounted');

  hard.click();
  assert.deepEqual(seen, [true, false]);
  assert.equal(hard._text, 'Hard: Off');
  assert.equal(hard.getAttribute('aria-pressed'), 'false');
});

test('title: the Play strip shows the normal best, and the Hard best while the switch is on', () => {
  const root = new FakeEl('div');
  title.mount(root, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, hardUnlocked: true, best: { time: 60, kills: 5 }, hardBest: { time: 480, kills: 1234 } });
  const hard = buttons(root).find((b) => b._text === 'Hard: Off');
  assert.ok(textOf(root).includes('Best: 1:00 · 5 kills'));
  assert.ok(!textOf(root).includes('Hard best'));
  hard.click();
  assert.ok(textOf(root).includes('Hard best: 8:00 · 1,234 kills'));
  assert.ok(!textOf(root).includes('Best: 1:00'));

  const none = new FakeEl('div');
  title.mount(none, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, hardUnlocked: true, hard: true, hardBest: null });
  assert.ok(!textOf(none).includes('Hard best'));
});

test('title: the mode under the pointer or the focus is told to the backdrop, a locked one is not', () => {
  const root = new FakeEl('div');
  const moods = [];
  title.mount(root, { onPlay() {}, onBossRush() {}, onEndless() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, onMood: (m) => moods.push(m) });
  const fire = (label, type) => { for (const fn of buttons(root).find((b) => b._text === label).listeners[type] ?? []) fn({}); };
  fire('Boss Rush', 'pointerenter');
  fire('Boss Rush', 'focus');
  fire('Boss Rush', 'pointerleave');
  fire('Endless', 'pointerenter');
  assert.deepEqual(moods, ['bossRush', null]);
});

test('title: Endless best line, singular and plural Matriarchs, hidden without a record', () => {
  const many = new FakeEl('div');
  title.mount(many, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, endlessUnlocked: true, endlessBest: { time: 1390, bosses: 3 } });
  assert.ok(textOf(many).includes('Best: 23:10 · 3 Matriarchs'));

  const one = new FakeEl('div');
  title.mount(one, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, endlessUnlocked: true, endlessBest: { time: 60, bosses: 1 } });
  assert.ok(textOf(one).includes('Best: 1:00 · 1 Matriarch'));

  const none = new FakeEl('div');
  title.mount(none, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, endlessBest: null });
  assert.ok(!textOf(none).includes('Best:'));
});

test('title: best line is formatted and hidden when there is no record', () => {
  const with_ = new FakeEl('div');
  title.mount(with_, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, best: { time: 462, kills: 1234 } });
  assert.ok(textOf(with_).includes('Best: 7:42 · 1,234 kills'));

  const without = new FakeEl('div');
  title.mount(without, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, best: null });
  assert.ok(!textOf(without).includes('Best:'));
});

test('title: Boss Rush best line shows only when there is one', () => {
  const with_ = new FakeEl('div');
  title.mount(with_, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, bossRushBest: 72 });
  assert.ok(textOf(with_).includes('Best: 1:12'));

  const without = new FakeEl('div');
  title.mount(without, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, bossRushBest: null });
  assert.ok(!textOf(without).includes('Best:'));
});

test('title: Ichor corner shows the amount when given', () => {
  const root = new FakeEl('div');
  title.mount(root, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, ichor: 1200 });
  assert.ok(find(root, (el) => el._text === 'Ichor 1,200'));
});

test('title: Play has the focus, or Boss Rush with focusBossRush', () => {
  const a = new FakeEl('div');
  title.mount(a, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {} });
  assert.equal(find(a, (el) => el._text === 'Play').focused, true);
  title.unmount();
  const b = new FakeEl('div');
  title.mount(b, { onPlay() {}, onBossRush() {}, onUpgrades() {}, onSettings() {}, onCredits() {}, focusBossRush: true });
  assert.equal(find(b, (el) => el._text === 'Boss Rush').focused, true);
});

test('gameover: a first win on Hard says so', () => {
  const root = new FakeEl('div');
  gameover.mount(root, { stats: { ...STATS, extra: [['Mode', 'Hard']] }, onRetry() {}, onTitle() {}, victory: true, newRecords: ['won'] });
  assert.ok(find(root, (el) => el._text === 'First Hard victory!'));
});
