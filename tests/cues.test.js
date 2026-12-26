import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SFX_IDS, createCues, cuesFor, heartDue } from '../src/audio/cues.js';
import { WEAPONS } from '../src/data/weapons.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { fireTentacleLash } from '../src/game/weapons/tentacleLash.js';
import { fireBloodNova } from '../src/game/weapons/bloodNova.js';
import { fireVeinPools } from '../src/game/weapons/veinPools.js';
import { tickBoneOrbit } from '../src/game/weapons/boneOrbit.js';
import { applyCard } from '../src/game/levelup.js';

const MID = () => 0.5; // rand() = 0.5 gives jitter factor exactly 1

test('maps every event type to its sound id', () => {
  const c = createCues();
  const events = [
    { type: 'claw', x: 0, y: 0 },
    { type: 'beam', x: 0, y: 0 },
    { type: 'hit', x: 0, y: 0, amount: 3, weaponId: 'claw' },
    { type: 'kill', x: 0, y: 0, enemyType: 'crawler', elite: false },
    { type: 'gem', value: 1 },
    { type: 'levelup', level: 2 },
    { type: 'playerHurt', amount: 5 },
    { type: 'chest', card: 'x' },
    { type: 'shot', x: 0, y: 0 },
    { type: 'item', kind: 'heal' },
    { type: 'notAnEvent' },
  ];
  const out = cuesFor(c, events, 0, MID);
  assert.deepEqual(out.map((q) => q.id), [
    'claw', 'beam', 'impact', 'death', 'gem', 'levelup', 'hurt', 'chest', 'spit', 'heal',
  ]);
});

test('kill from a brute sounds at 0.7; an elite death has its own sound at rate 1', () => {
  const c = createCues();
  const rate = (ev) => cuesFor(createCues(), [ev], 0, MID)[0].rate;
  assert.equal(rate({ type: 'kill', enemyType: 'brute', elite: false }), 0.7);
  assert.equal(rate({ type: 'kill', enemyType: 'crawler', elite: false }), 1);
  const elite = cuesFor(createCues(), [{ type: 'kill', enemyType: 'crawler', elite: true }], 0, MID)[0];
  assert.equal(elite.id, 'eliteDeath');
  assert.equal(elite.rate, 1);
  assert.equal(cuesFor(createCues(), [{ type: 'kill', enemyType: 'brute', elite: true }], 0, MID)[0].id, 'eliteDeath');
  assert.deepEqual(cuesFor(c, [], 0, MID), []);
});

test('at most 4 of one id per 50 ms', () => {
  const c = createCues();
  const ten = Array.from({ length: 10 }, () => ({ type: 'hit', x: 0, y: 0, amount: 1, weaponId: 'claw' }));
  assert.equal(cuesFor(c, ten, 0, MID).length, 4);
  assert.equal(cuesFor(c, ten, 0.06, MID).length, 4);
  assert.equal(cuesFor(c, [{ type: 'claw' }], 0.06, MID).length, 1, 'other ids are not limited');
});

test('gem ladder climbs and resets', () => {
  const c = createCues();
  const zero = () => 0; // gem has no jitter, so rate stays exact even here
  const rates = [];
  for (let i = 0; i < 13; i++) {
    rates.push(cuesFor(c, [{ type: 'gem', value: 1 }], i * 0.1, zero)[0].rate);
  }
  for (let k = 0; k <= 12; k++) {
    assert.ok(Math.abs(rates[k] - 2 ** (k / 12)) < 1e-12, `gem ${k + 1} rate ${rates[k]}`);
  }
  // the 14th gem (still close) stays at the top of the ladder
  assert.ok(Math.abs(cuesFor(c, [{ type: 'gem', value: 1 }], 1.3, zero)[0].rate - 2) < 1e-12);
  // 0.5 s without a gem: back to 1
  assert.ok(Math.abs(cuesFor(c, [{ type: 'gem', value: 1 }], 1.8, zero)[0].rate - 1) < 1e-12);
});

// Most sounds use the 3 % jitter; beam is one of them.
test('jitter stays within 3 % for most sounds', () => {
  const low = cuesFor(createCues(), [{ type: 'beam' }], 0, () => 0)[0].rate;
  assert.ok(Math.abs(low - 0.97) < 1e-12);
  for (let i = 0; i < 1000; i++) {
    const r = cuesFor(createCues(), [{ type: 'beam' }], 0, () => i / 1000)[0].rate;
    assert.ok(r >= 0.97 && r < 1.03, `rate ${r} at i=${i}`);
  }
});

// impact, death and claw are the hard-hit sounds: they vary 8 %.
test('impact, death and claw jitter stays within 8 %', () => {
  const events = [
    { type: 'hit', x: 0, y: 0, amount: 1, weaponId: 'claw' },
    { type: 'kill', x: 0, y: 0, enemyType: 'crawler', elite: false },
    { type: 'claw', x: 0, y: 0 },
  ];
  for (const ev of events) {
    const low = cuesFor(createCues(), [ev], 0, () => 0)[0].rate;
    assert.ok(Math.abs(low - 0.92) < 1e-12, `${ev.type} low ${low}`);
    for (let i = 0; i < 1000; i++) {
      const r = cuesFor(createCues(), [ev], 0, () => i / 1000)[0].rate;
      assert.ok(r >= 0.92 && r < 1.08, `${ev.type} rate ${r} at i=${i}`);
    }
  }
});

test('heart beats at 1.1 Hz only below 25 %', () => {
  const c = createCues();
  assert.equal(heartDue(c, 0, 0.5), false);
  // first call below 25 % beats right away
  assert.equal(heartDue(c, 5, 0.1), true);
  assert.equal(heartDue(c, 5.5, 0.1), false);
  // rising back to 25 % or more re-arms: next time below, it beats at once
  assert.equal(heartDue(c, 6, 0.3), false);
  assert.equal(heartDue(c, 6.1, 0.2), true);

  // 10 s at 60 fps, low hp: gaps are 1/1.1 s, within one frame
  const d = createCues();
  const beats = [];
  for (let i = 0; i <= 600; i++) {
    const t = i / 60;
    if (heartDue(d, t, 0.1)) beats.push(t);
  }
  assert.ok(beats.length >= 11 && beats.length <= 12, `beats ${beats.length}`);
  for (let i = 1; i < beats.length; i++) {
    const gap = beats[i] - beats[i - 1];
    assert.ok(Math.abs(gap - 1 / 1.1) <= 1 / 60 + 1e-9, `gap ${gap}`);
  }
});

test('boss events map to their sounds', () => {
  const one = (ev) => cuesFor(createCues(), [ev], 0, MID)[0];
  assert.equal(one({ type: 'bossIntro' }).id, 'bossIntro');
  const phase = one({ type: 'bossPhase', phase: 2 });
  assert.equal(phase.id, 'bossIntro');
  assert.ok(Math.abs(phase.rate - 1.15) < 1e-12, `phase rate ${phase.rate}`);
  assert.equal(one({ type: 'bossAttack', attack: 'sweep' }).id, 'sweepCharge');
  assert.equal(one({ type: 'bossAttack', attack: 'sweep' }).rate, 1);
  // The Matriarch's death has its own sound now, at normal pitch (it used to reuse 'death' at 0.5).
  const death = one({ type: 'bossDeath' });
  assert.equal(death.id, 'bossDeath');
  assert.equal(death.rate, 1);
  assert.equal(one({ type: 'bossAttack', attack: 'brood' }).id, 'summon');
  assert.equal(one({ type: 'broodBirth', points: [] }).id, 'hatch');
  assert.equal(one({ type: 'bossSweep', x: 0, y: 0 }).id, 'sweep');
  assert.deepEqual(cuesFor(createCues(), [{ type: 'bossAttack' }], 0, MID), []);
});

test('weapon and progress events map to their own sounds', () => {
  const one = (ev) => cuesFor(createCues(), [ev], 0, MID)[0].id;
  assert.equal(one({ type: 'lash', x: 0, y: 0 }), 'lash');
  assert.equal(one({ type: 'nova', x: 0, y: 0 }), 'nova');
  assert.equal(one({ type: 'pool', x: 0, y: 0 }), 'pool');
  assert.equal(one({ type: 'orbit', x: 0, y: 0 }), 'orbit');
  assert.equal(one({ type: 'evolve', id: 'veinPools' }), 'evolve');
  assert.equal(one({ type: 'revive', x: 0, y: 0 }), 'revive');
});

test('each item sounds like itself, and a chest does not sound twice', () => {
  const ids = (ev) => cuesFor(createCues(), [ev], 0, MID).map((q) => q.id);
  assert.deepEqual(ids({ type: 'item', kind: 'heal' }), ['heal']);
  assert.deepEqual(ids({ type: 'item', kind: 'magnet' }), ['magnet']);
  assert.deepEqual(ids({ type: 'item', kind: 'ichor' }), ['pickup']);
  assert.deepEqual(ids({ type: 'item', kind: 'bigChest' }), ['chest']);
  assert.deepEqual(ids({ type: 'chest' }), ['chest']);
  assert.deepEqual(ids({ type: 'item', kind: 'chest' }), []);
  assert.deepEqual(ids({ type: 'item', kind: 'bomb' }), []);
  assert.deepEqual(ids({ type: 'broodBurst', x: 0, y: 0 }), ['burst']);
});

test('every cue id is in SFX_IDS', () => {
  assert.deepEqual(SFX_IDS, ['claw', 'beam', 'impact', 'death', 'gem', 'levelup', 'hurt', 'chest', 'spit', 'pickup', 'heart', 'click', 'focus', 'bossIntro', 'sweepCharge', 'lock', 'slam', 'bomb', 'lash', 'nova', 'pool', 'orbit', 'eliteDeath', 'bossDeath', 'evolve', 'revive', 'harpoon', 'brood', 'sweep', 'summon', 'hatch', 'burrow', 'burst', 'heal', 'magnet', 'achievement', 'buy', 'victory', 'defeat', 'rumble', 'inhale', 'abyss', 'eyeOpen', 'skitter', 'ink', 'sink', 'title']);
  const c = createCues();
  const all = [
    { type: 'claw' }, { type: 'beam' }, { type: 'hit' }, { type: 'kill', enemyType: 'brute' },
    { type: 'kill', enemyType: 'crawler', elite: true },
    { type: 'gem' }, { type: 'levelup' }, { type: 'playerHurt' }, { type: 'chest' },
    { type: 'shot' }, { type: 'item' }, { type: 'bomb' },
    { type: 'bossIntro' }, { type: 'bossPhase', phase: 3 }, { type: 'bossAttack', attack: 'sweep' },
    { type: 'bossAttack', attack: 'slam' }, { type: 'bossAttack', attack: 'brood' }, { type: 'bossDeath' },
    { type: 'lash' }, { type: 'nova' }, { type: 'pool' }, { type: 'orbit' }, { type: 'evolve' }, { type: 'revive' }, { type: 'harpoon' }, { type: 'brood' },
  ];
  for (let t = 0; t < 1; t += 0.1) {
    for (const q of cuesFor(c, all, t, MID)) assert.ok(SFX_IDS.includes(q.id), q.id);
  }
});

test('an aimed blow sounds low when the warning appears, high when it locks, and as a slam when it lands; the sink is a low rumble', () => {
  const one = (ev) => cuesFor(createCues(), [ev], 0, MID)[0];
  assert.equal(one({ type: 'bossBurrow', x: 0, y: 0 }).id, 'burrow');
  const lock = one({ type: 'bossLock', x: 0, y: 0 });
  assert.deepEqual([lock.id, lock.rate], ['lock', 1]);
  for (const ev of [{ type: 'bossDisc', x: 0, y: 0 }, { type: 'bossAttack', attack: 'slam', x: 0, y: 0 }]) {
    assert.equal(one(ev).id, 'lock');
    assert.ok(one(ev).rate < 0.7, 'clearly lower than the lock itself');
  }
  assert.equal(one({ type: 'bossSlam', x: 0, y: 0 }).id, 'slam');
  assert.equal(one({ type: 'bossEmerge', x: 0, y: 0 }).id, 'slam');
});

// Stereo: the hero is at x = 100 and half the screen is 200 world units wide.
test('pan follows the event x relative to the hero, up to 0.6 toward the edge', () => {
  const ear = { x: 100, half: 200 };
  const at = (x) => cuesFor(createCues(), [{ type: 'hit', x, y: 0, amount: 1, weaponId: 'claw' }], 0, MID, ear)[0];
  assert.ok(Math.abs(at(300).pan - 0.6) < 1e-12, 'right edge pans right');
  assert.ok(Math.abs(at(-100).pan + 0.6) < 1e-12, 'left edge pans left');
  assert.ok(Math.abs(at(200).pan - 0.3) < 1e-12, 'halfway pans half');
  assert.ok(Math.abs(at(500).pan - 0.6) < 1e-12, 'beyond the edge clamps');
  assert.equal(at(100).pan, undefined, 'centre has no pan field');
  assert.equal(at(102).pan, undefined, 'a pan under 0.02 has no pan field');
  assert.deepEqual(at(100), { id: 'impact', rate: 1 });
});

test('without ear the cue is { id, rate } even for an event far to one side', () => {
  const out = cuesFor(createCues(), [{ type: 'hit', x: 900, y: 0, amount: 1, weaponId: 'claw' }], 0, MID);
  assert.deepEqual(out, [{ id: 'impact', rate: 1 }]);
});

// --- Weapon and level-up events: the game side of the sounds above ---

const mods = { damageMul: 1, areaMul: 1 };
const ABYSSAL = { cooldown: 2.5, damage: 14, radius: 70, duration: 4, tick: 0.5, pools: 4, pull: 60 };
const CRIMSON = { cooldown: 2.2, damage: 40, radius: 168, knockback: 320, rings: 2, growTime: 0.35, healPerHit: 1, healCap: 10 };

function place(world, x, y) {
  const e = spawnEnemy(world, 'crawler', x, y);
  e.hp = 1e6;
  e.maxHp = 1e6;
  return e;
}

function rebuildGrid(world) {
  world.grid.clear();
  for (const e of world.enemies.items) world.grid.insert(e);
}

test('a lash shot makes one lash event, however many tentacles it sends', () => {
  const world = createWorld();
  place(world, 150, 0);
  rebuildGrid(world);
  const lv = WEAPONS.tentacleLash.levels[WEAPONS.tentacleLash.levels.length - 1];
  assert.equal(fireTentacleLash(world, lv, mods), true);
  const lashes = world.events.filter((e) => e.type === 'lash');
  assert.deepEqual(lashes, [{ type: 'lash', x: world.player.x, y: world.player.y }]);
});

test('a blood nova makes one nova event, not one per ring', () => {
  const world = createWorld();
  fireBloodNova(world, CRIMSON, mods);
  assert.equal(world.novas.length, 2, 'two rings were started');
  const novas = world.events.filter((e) => e.type === 'nova');
  assert.deepEqual(novas, [{ type: 'nova', x: world.player.x, y: world.player.y }]);
});

test('a vein pools shot makes one pool event, at the first pool it opened', () => {
  const world = createWorld();
  for (const [x, y] of [[30, 0], [-30, 10], [10, -40], [50, 50]]) place(world, x, y);
  rebuildGrid(world);
  assert.equal(fireVeinPools(world, ABYSSAL, mods), true);
  const pools = world.events.filter((e) => e.type === 'pool');
  assert.equal(pools.length, 1);
  assert.ok(world.pools.items.some((pl) => pl.x === pools[0].x && pl.y === pools[0].y), 'the event sits on an opened pool');
});

test('a vein pools shot with no foe on screen makes no pool event', () => {
  const world = createWorld();
  assert.equal(fireVeinPools(world, ABYSSAL, mods), false);
  assert.equal(world.events.filter((e) => e.type === 'pool').length, 0);
});

// The orbit starts active (world.js), so its first active step is an activation.
test('bone orbit with an off window sounds once per switch-on', () => {
  const lv = { degPerSec: 0, shards: 1, radius: 10, damage: 0, hitCooldown: 1, knockback: 0, shardRadius: 1, active: 1, off: 1, blockShots: false };
  const world = createWorld();
  for (let i = 0; i < 360; i++) tickBoneOrbit(world, lv, mods, 1 / 60); // 6 s: on, off, on, off, on, off
  assert.equal(world.events.filter((e) => e.type === 'orbit').length, 3);
});

test('bone orbit that is always on sounds only at its first activation', () => {
  const lv = { degPerSec: 0, shards: 1, radius: 10, damage: 0, hitCooldown: 1, knockback: 0, shardRadius: 1, active: 4, off: 0, blockShots: false };
  const world = createWorld();
  for (let i = 0; i < 300; i++) tickBoneOrbit(world, lv, mods, 1 / 60);
  assert.equal(world.events.filter((e) => e.type === 'orbit').length, 1);
});

test('an evolution card makes one evolve event; an ordinary card makes none', () => {
  const world = createWorld();
  world.pendingLevelUps = 2;
  applyCard(world, { kind: 'evolution', id: 'veinPools', from: 5, to: 6, name: 'Abyssal Maw', text: '' });
  assert.deepEqual(world.events.filter((e) => e.type === 'evolve'), [{ type: 'evolve', id: 'veinPools' }]);
  applyCard(world, { kind: 'heal', name: 'Heal', text: '' });
  assert.equal(world.events.filter((e) => e.type === 'evolve').length, 1);
});
