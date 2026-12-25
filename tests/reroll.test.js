import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { canReroll, levelCards, rerollCards } from '../src/game/levelup.js';
import { WEAPONS } from '../src/data/weapons.js';
import { PASSIVES } from '../src/data/passives.js';

const key = (c) => `${c.kind}:${c.id ?? ''}`;

test('a run starts with one free reroll', () => {
  assert.equal(createWorld({ seed: 1 }).rerolls, 1);
});

test('a reroll deals three distinct cards, none of them from the hand it replaces', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const w = createWorld({ seed });
    const shown = levelCards(w);
    assert.equal(canReroll(w, shown), true);
    const next = rerollCards(w, shown);
    assert.equal(next.length, 3);
    assert.equal(new Set(next.map(key)).size, 3);
    for (const c of next) assert.ok(!shown.some((s) => key(s) === key(c)), `seed ${seed} repeats ${key(c)}`);
  }
});

test('an evolution ready stays in the hand', () => {
  const w = createWorld({ seed: 4 });
  const evo = WEAPONS.clawSwipe.evolution;
  w.inventory.weapons = { clawSwipe: 5 };
  w.inventory.passives = { [evo.passive]: 1 };
  const shown = levelCards(w);
  assert.equal(shown[0].kind, 'evolution');
  const next = rerollCards(w, shown);
  assert.equal(next[0].kind, 'evolution');
  for (const c of next.slice(1)) assert.ok(!shown.some((s) => key(s) === key(c)));
});

// Four weapons and four passives, all at their top but the ones named in `open`.
function nearlyDone(open) {
  const w = createWorld({ seed: 9 });
  w.inventory.weapons = Object.fromEntries(Object.keys(WEAPONS).slice(0, 4).map((id) => [id, open.includes(id) ? 2 : 6]));
  w.inventory.passives = Object.fromEntries(Object.keys(PASSIVES).slice(0, 4).map((id) => [id, open.includes(id) ? 1 : PASSIVES[id].maxLevel]));
  return w;
}

test('with fewer than three new cards left, the hand is filled with the old ones', () => {
  const w = nearlyDone(Object.keys(WEAPONS).slice(0, 4));
  const shown = levelCards(w);
  const next = rerollCards(w, shown);
  assert.equal(canReroll(w, shown), true);
  assert.equal(new Set(next.map(key)).size, 3);
  assert.ok(next.some((c) => !shown.some((s) => key(s) === key(c))), 'something new');
  assert.ok(next.every((c) => c.kind === 'weaponUp'), 'an upgrade beats a heal card');
});

test('nothing new to deal: no reroll', () => {
  const w = nearlyDone([Object.keys(WEAPONS)[0]]);
  assert.equal(canReroll(w, levelCards(w)), false);
  const full = nearlyDone([]);
  full.mode = 'endless';
  assert.equal(canReroll(full, levelCards(full)), false);
});

test("the Matriarch's chest cannot be rerolled", () => {
  const w = createWorld({ seed: 2 });
  w.pendingBossChests = 1;
  assert.equal(canReroll(w, levelCards(w)), false);
});
