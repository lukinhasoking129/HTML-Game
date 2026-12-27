import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { setupBossRush } from '../src/game/bossrush.js';
import { birthSpot, finishBirth } from '../src/game/boss.js';
import { WEAPONS, WEAPON_ORDER } from '../src/data/weapons.js';
import { PASSIVES, computeStats } from '../src/data/passives.js';
import { HERO } from '../src/data/balance.js';
import { BOSS } from '../src/data/boss.js';
import { SPECIAL_WAVES } from '../src/data/waves.js';

const STILL = { x: 0, y: 0 };

function rush(seed) {
  const w = createWorld({ seed });
  setupBossRush(w);
  return w;
}

// Sorted [id, level] pairs of what the run starts with, so two runs compare by content.
function loadout(w) {
  const owned = (inv) => Object.entries(inv).filter(([, lv]) => lv > 0).sort();
  return JSON.stringify({ weapons: owned(w.inventory.weapons), passives: owned(w.inventory.passives) });
}

test('createWorld without Boss Rush is in normal mode', () => {
  assert.equal(createWorld({ seed: 1 }).mode, 'normal');
});

test('setupBossRush: mode bossrush, clock at 7:30, level 20, xp 0', () => {
  const w = rush(1);
  assert.equal(w.mode, 'bossrush');
  assert.equal(w.time, 450);
  assert.equal(w.level, 20);
  assert.equal(w.xp, 0);
  assert.equal(w.bossRushStart, 450);
});

test('setupBossRush: next elite is the first one after 7:30 on the normal grid', () => {
  assert.equal(rush(1).nextEliteAt, 540); // ELITE.every is 90: 450 floors to 5 steps, the next is 6 * 90
});

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const owned = (inv) => Object.entries(inv).filter(([, lv]) => lv > 0);
const total = (inv) => owned(inv).reduce((sum, [, lv]) => sum + lv, 0);

test('setupBossRush: 3 weapons with levels adding to 12, each 3 to 6', () => {
  for (const s of SEEDS) {
    const list = owned(rush(s).inventory.weapons);
    assert.equal(list.length, 3, `seed ${s}`);
    assert.equal(total(rush(s).inventory.weapons), 12, `seed ${s}`);
    for (const [id, lv] of list) assert.ok(WEAPON_ORDER.includes(id) && lv >= 3 && lv <= 6, `seed ${s}: ${id} ${lv}`);
  }
});

test('setupBossRush: 2 to 4 passives with levels adding to 6 (4 with an evolved weapon), within their max level', () => {
  for (const s of SEEDS) {
    const list = owned(rush(s).inventory.passives);
    assert.ok(list.length >= 2 && list.length <= 4, `seed ${s}: ${list.length}`);
    const evolved = Object.values(rush(s).inventory.weapons).includes(6);
    assert.equal(total(rush(s).inventory.passives), evolved ? 4 : 6, `seed ${s}`);
    for (const [id, lv] of list) assert.ok(lv <= PASSIVES[id].maxLevel, `seed ${s}: ${id} ${lv}`);
  }
});

test('setupBossRush: Claw Swipe is not guaranteed and every weapon and passive shows up', () => {
  const worlds = SEEDS.map(rush);
  assert.ok(worlds.some((w) => !(w.inventory.weapons.clawSwipe > 0)));
  for (const id of WEAPON_ORDER) assert.ok(worlds.some((w) => w.inventory.weapons[id] > 0), id);
  for (const id of Object.keys(PASSIVES)) assert.ok(worlds.some((w) => w.inventory.passives[id] > 0), id);
});

test('setupBossRush: some runs start with one evolved weapon, always with its passive, and it does not count as evolving', () => {
  let evolved = 0;
  for (const s of SEEDS) {
    const w = rush(s);
    const six = owned(w.inventory.weapons).filter(([, lv]) => lv === 6);
    assert.ok(six.length <= 1, `seed ${s}`);
    assert.deepEqual(w.stats.evolved, [], `seed ${s}`);
    if (six.length === 0) continue;
    evolved++;
    assert.ok(w.inventory.passives[WEAPONS[six[0][0]].evolution.passive] >= 1, `seed ${s}`);
  }
  assert.ok(evolved > SEEDS.length * 0.15 && evolved < SEEDS.length * 0.45, `${evolved} evolved runs`);
});

test('setupBossRush: heroStats recalculated from the passives, life full', () => {
  const w = rush(1);
  assert.deepEqual(w.heroStats, computeStats(HERO, w.inventory.passives));
  assert.equal(w.player.hp, w.heroStats.maxHp);
});

test('setupBossRush: same seed gives the same loadout', () => {
  assert.equal(loadout(rush(3)), loadout(rush(3)));
});

test('setupBossRush: 5 different seeds give at least 2 different loadouts', () => {
  const seen = new Set([1, 2, 3, 4, 5].map((s) => loadout(rush(s))));
  assert.ok(seen.size >= 2, `only ${seen.size} distinct loadout(s)`);
});

test('first step fires only the 7:30 wave, not the earlier ones', () => {
  const w = rush(1);
  assert.equal(w.waveIndex, 3); // SPECIAL_WAVES[3] is the 450 s wave; 0..2 are skipped
  stepWorld(w, 1 / 60, STILL);
  assert.equal(w.waveIndex, SPECIAL_WAVES.length);
  const expected = SPECIAL_WAVES[3].groups.reduce((sum, g) => sum + g.count, 0); // 38
  assert.ok(w.enemies.count >= expected && w.enemies.count <= expected + 1, `enemies ${w.enemies.count}`);
});

test('the Matriarch is born only once the clock passes 480 s', () => {
  const w = rush(1);
  w.bossCutsceneShown = true; // headless: no birth cutscene
  w.spawning = false; // no regular spawns: this test is about the boss clock
  w.invincible = true;
  let guard = 0;
  while (w.time < BOSS.at - 1 && guard++ < 5000) stepWorld(w, 1 / 60, STILL);
  assert.equal(w.boss, null);
  while (!w.boss && guard++ < 5000) stepWorld(w, 1 / 60, STILL);
  assert.ok(w.boss, 'boss not born');
  assert.ok(w.time > BOSS.at, `born at ${w.time}`);
});

// Title screen with a minimal DOM stand-in (same idea as tests/gameover.test.js).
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
  setAttribute() {}
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
}

globalThis.document = { createElement: (tag) => new FakeEl(tag), createElementNS: (ns, tag) => new FakeEl(tag) };
const title = await import('../src/ui/title.js');

function buttonsOf(el, out = []) {
  if (el.tagName === 'button') out.push(el);
  for (const c of el.children) buttonsOf(c, out);
  return out;
}

function mountTitle(opts) {
  const root = new FakeEl('div');
  title.mount(root, { onPlay() {}, onBossRush() {}, onWardrobe() {}, onSettings() {}, ...opts });
  return buttonsOf(root);
}

test('title: buttons read Play, Hard, Boss Rush, Endless, Upgrades, Achievements, Wardrobe, Settings, Credits in that order', () => {
  const labels = mountTitle().map((b) => b.textContent);
  assert.deepEqual(labels, ['Play', 'Hard', 'Boss Rush', 'Endless', 'Upgrades', 'Achievements', 'Wardrobe', 'Settings', 'Credits']);
  title.unmount();
});

test('title: Play has focus by default, Boss Rush with focusBossRush', () => {
  let [play, , bossRush] = mountTitle();
  assert.ok(play.focused && !bossRush.focused);
  title.unmount();
  [play, , bossRush] = mountTitle({ focusBossRush: true });
  assert.ok(bossRush.focused && !play.focused);
  title.unmount();
});

test('Boss Rush: she comes through the birth cutscene, and the fight timer starts when it ends', () => {
  const w = createWorld({ seed: 7 });
  setupBossRush(w);
  w.invincible = true;
  w.time = BOSS.at;
  stepWorld(w, 1 / 60, { x: 0, y: 0 });
  assert.equal(w.events.filter((ev) => ev.type === 'bossBirthDue').length, 1);
  assert.equal(w.bossBirthPending, true);
  assert.equal(w.boss, null, 'the cutscene has not placed her yet');
  const spot = birthSpot(w);
  finishBirth(w, spot);
  assert.deepEqual([w.boss.x, w.boss.y], [spot.x, spot.y]);
  assert.equal(w.bossBornAt, w.time);
});
