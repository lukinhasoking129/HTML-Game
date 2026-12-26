// Bone Harpoon, Brood Eyes, and the two passives that evolve them (Racing Pulse and Weak Spots).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, stepWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { applyDamage } from '../src/game/combat.js';
import { updateWeapons } from '../src/game/weapons/index.js';
import { computeStats } from '../src/data/passives.js';
import { HERO } from '../src/data/balance.js';
import { BOSS } from '../src/data/boss.js';
import { bossHp } from '../src/game/endless.js';
import { SHOP_MAX } from '../src/core/save.js';
import { EVOLVED_LEVEL, WEAPONS } from '../src/data/weapons.js';

const DT = 1 / 60;
function arena(weapon, level = 1, passives = {}) {
  const world = createWorld({ seed: 3, weapon });
  world.inventory.weapons = { [weapon]: level };
  world.inventory.passives = passives;
  world.heroStats = computeStats(HERO, passives);
  return world;
}
// A foe that stands still and does not die in one hit.
function dummy(world, x, y = 0, hp = 1e6) {
  const e = spawnEnemy(world, 'brute', world.player.x + x, world.player.y + y);
  e.hp = hp;
  e.maxHp = hp;
  return e;
}
function run(world, seconds, each = () => {}) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    world.time += DT;
    world.grid.clear();
    for (const e of world.enemies.items) if (!e.buried) world.grid.insert(e);
    updateWeapons(world, DT);
    each(world);
  }
}
const hitsOn = (world, e) => world.events.filter((v) => v.type === 'hit' && v.x === e.x && v.y === e.y).length;

test('the harpoon runs through every foe in line, and cuts each again on the way back', () => {
  const world = arena('boneHarpoon');
  const near = dummy(world, 90);
  const far = dummy(world, 190);
  run(world, 2.6);
  assert.equal(hitsOn(world, near), 2);
  assert.equal(hitsOn(world, far), 2);
  assert.equal(world.harpoons.length, 0, 'back in his hand');
  assert.equal(world.stats.damageByWeapon.boneHarpoon, 4 * WEAPONS.boneHarpoon.levels[0].damage);
});

test('the harpoon waits for a target, and comes back to a hero who moved', () => {
  const world = arena('boneHarpoon');
  run(world, 3);
  assert.equal(world.harpoons.length, 0);
  dummy(world, 120);
  run(world, 0.1);
  assert.equal(world.harpoons.length, 1, 'thrown as soon as there is one');
  world.player.y += 300;
  world.inventory.weapons = {};
  run(world, 2);
  assert.equal(world.harpoons.length, 0);
});

test('Leviathan Hooks throws three at once', () => {
  const world = arena('boneHarpoon', EVOLVED_LEVEL);
  dummy(world, 120);
  run(world, WEAPONS.boneHarpoon.levels[EVOLVED_LEVEL - 1].cooldown + 0.05);
  assert.equal(world.harpoons.length, 3);
  assert.equal(new Set(world.harpoons.map((h) => h.angle)).size, 3);
});

test('each eye of the brood hunts a foe of its own', () => {
  const world = arena('broodEyes');
  const foes = [dummy(world, 160), dummy(world, -160)];
  run(world, WEAPONS.broodEyes.levels[0].cooldown + 0.02);
  assert.equal(world.brood.length, 2);
  assert.notEqual(world.brood[0].target, world.brood[1].target);
  world.inventory.weapons = {};
  run(world, 3.5);
  for (const e of foes) assert.equal(hitsOn(world, e), 1);
  assert.equal(world.brood.length, 0);
});

test('a Ravenous Brood eye bursts on two foes, never twice on the same one', () => {
  const world = arena('broodEyes', EVOLVED_LEVEL);
  const e = dummy(world, 200);
  run(world, WEAPONS.broodEyes.levels[EVOLVED_LEVEL - 1].cooldown + 0.02);
  const { eyes, bites } = WEAPONS.broodEyes.levels[EVOLVED_LEVEL - 1];
  assert.equal(bites, 2);
  world.inventory.weapons = {};
  run(world, 4);
  assert.equal(hitsOn(world, e), eyes, 'one hit per eye on the only foe');
  assert.equal(world.brood.length, 0, 'the rest shut');
});

test('Racing Pulse makes the weapons strike faster, 6% a level', () => {
  const swings = (level) => {
    const world = arena('clawSwipe', 1, level ? { racingPulse: level } : {});
    run(world, 60);
    return world.events.filter((v) => v.type === 'claw').length;
  };
  const plain = swings(0);
  assert.ok(Math.abs(swings(5) - plain * 1.3) <= 1, `${plain} -> ${swings(5)}`);
});

test('Weak Spots doubles some hits; without it no dice are rolled and the bomb never doubles', () => {
  const world = arena('clawSwipe', 1, { weakSpots: 5 });
  const e = dummy(world, 60);
  let doubled = 0;
  for (let i = 0; i < 2000; i++) doubled += applyDamage(world, e, 10, 'clawSwipe') === 20 ? 1 : 0;
  assert.ok(doubled > 500 && doubled < 700, `${doubled} of 2000 at 30%`);
  assert.equal(world.events.filter((v) => v.crit).length, doubled);
  for (let i = 0; i < 50; i++) assert.equal(applyDamage(world, e, 10, null), 10);
  const plain = arena('clawSwipe');
  const f = dummy(plain, 60);
  const before = plain.rng.next();
  const twin = arena('clawSwipe');
  dummy(twin, 60);
  assert.equal(twin.rng.next(), before);
  applyDamage(plain, f, 10, 'clawSwipe');
  assert.equal(plain.rng.next(), twin.rng.next());
});

test('nothing breaks with both weapons evolved in a full run', () => {
  const world = createWorld({ seed: 9, weapon: 'broodEyes' });
  world.inventory.weapons = { broodEyes: 6, boneHarpoon: 6 };
  world.invincible = true;
  world.time = 300;
  for (let i = 0; i < 60 * 30; i++) {
    stepWorld(world, DT, { x: Math.sin(i / 90), y: Math.cos(i / 70) }, { ignoreLevelUp: true });
    world.events.length = 0;
    for (const o of [...world.brood, ...world.harpoons]) assert.ok(Number.isFinite(o.x + o.y + o.angle));
  }
  assert.ok(world.stats.damageByWeapon.broodEyes > 0 && world.stats.damageByWeapon.boneHarpoon > 0);
});

// One big foe standing alone must not eat a whole volley: that is what melted the Matriarch in half the time.
const dealt = (world, e) => 1e6 - e.hp;

test('one foe takes the first harpoon in full and a quarter of the others, on each way', () => {
  const world = arena('boneHarpoon', EVOLVED_LEVEL);
  const e = dummy(world, 40);
  e.radius = 60; // wide enough for the three of them
  run(world, 2.5); // one volley: the first comes after a cooldown of 1.3 s
  const { damage } = WEAPONS.boneHarpoon.levels[EVOLVED_LEVEL - 1];
  assert.equal(dealt(world, e), damage * (1 + 0.25 + 0.25) * 2);
});

test('one foe takes the first eye of a brood in full and 40% of the others', () => {
  const world = arena('broodEyes', 5);
  const e = dummy(world, 90);
  run(world, 2.5); // one volley: the first comes after a cooldown of 1.3 s
  const lv = WEAPONS.broodEyes.levels[4];
  assert.ok(Math.abs(dealt(world, e) - lv.damage * (1 + 0.3 * (lv.eyes - 1))) < 1e-6, String(dealt(world, e)));
});

test('pools that overlap under the Matriarch count half; under any other foe they count in full', () => {
  const taken = (boss) => {
    const world = arena('veinPools', 1);
    world.inventory.weapons = {};
    const e = dummy(world, 90);
    e.boss = boss;
    for (let i = 0; i < 2; i++) Object.assign(world.pools.spawn(), { x: e.x, y: e.y, radius: 50, damage: 10, life: 1, t: 0, tick: 0.5, tickT: 0, ticks: 0, maxTicks: 2, pull: 0 });
    run(world, 1.1);
    return 1e6 - e.hp;
  };
  assert.equal(taken(false), 40);
  assert.equal(taken(true), 30);
});

test('the Matriarch has health of its own in Boss Rush, whatever the shop', () => {
  assert.equal(bossHp({ mode: 'bossrush', bossKills: 0, shop: {} }), BOSS.hp * BOSS.rushHp);
  assert.equal(bossHp({ mode: 'bossrush', bossKills: 0, shop: SHOP_MAX }), BOSS.hp * BOSS.rushHp);
});

test('the Matriarch gains health with the upgrades bought: none without them, all of it with the full shop', () => {
  const hp = (shop, mode = 'normal') => bossHp({ mode, bossKills: 0, shop });
  assert.equal(hp({}), BOSS.hp);
  assert.equal(hp(SHOP_MAX), BOSS.hp * (1 + BOSS.shopHp));
  assert.equal(hp(SHOP_MAX, 'endless'), hp(SHOP_MAX));
  const some = hp({ vitality: 5, power: 5 });
  assert.ok(some > hp({ vitality: 5 }) && some < hp(SHOP_MAX));
});
