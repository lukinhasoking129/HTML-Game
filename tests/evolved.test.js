import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../src/data/weapons.js';
import { HERO } from '../src/data/balance.js';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { fireClawSwipe } from '../src/game/weapons/clawSwipe.js';
import { fireGazeBeam } from '../src/game/weapons/gazeBeam.js';
import { fireTentacleLash } from '../src/game/weapons/tentacleLash.js';
import { tickBoneOrbit } from '../src/game/weapons/boneOrbit.js';
import { fireBloodNova, updateNovas } from '../src/game/weapons/bloodNova.js';
import { fireVeinPools, updatePools } from '../src/game/weapons/veinPools.js';

// Evolved levels written out by hand, so these tests do not depend on the level table.
const RENDING = { cooldown: 0.75, damage: 30, range: 100, arcDeg: 360, knockback: 160, backSwing: false };
const THOUSAND = { cooldown: 1.0, damage: 26, length: 420, width: 18, beams: 5 };
const OSSUARY = { shards: 6, radius: 80, degPerSec: 180, damage: 16, hitCooldown: 0.5, shardRadius: 10, knockback: 40, active: 4, off: 0, blockShots: true };
const WRITHING = { cooldown: 0.8, damage: 28, length: 224, width: 30, knockback: 60, vertical: true, diagonals: true };
const CRIMSON = { cooldown: 2.2, damage: 40, radius: 168, knockback: 320, rings: 2, growTime: 0.35, healPerHit: 1, healCap: 10 };
const ABYSSAL = { cooldown: 2.5, damage: 14, radius: 70, duration: 4, tick: 0.5, pools: 4, pull: 60 };

const mods = { damageMul: 1, areaMul: 1 };
const DT = 1 / 60;

// A crawler with a huge hp, so a hit never kills it and the damage taken is 1e6 - hp.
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

function addShot(world, x, y) {
  const s = world.shots.spawn();
  Object.assign(s, { x, y, vx: 0, vy: 0, radius: 6, damage: 5, t: 0, life: 4 });
  return s;
}

test('Ossuary Ward: a shard releases the enemy shot it touches and leaves a shot far away', () => {
  const world = createWorld();
  addShot(world, 80, 0); // exactly on the first shard (the shard at angle 0 sits at x = 80)
  const far = addShot(world, 0, 500);
  tickBoneOrbit(world, OSSUARY, mods, 0);
  assert.equal(world.shots.count, 1);
  assert.equal(world.shots.items[0], far);
});

test('Bone Orbit level 5 (no blockShots): the shot on the shard stays', () => {
  const world = createWorld();
  addShot(world, 80, 0);
  tickBoneOrbit(world, WEAPONS.boneOrbit.levels[4], mods, 0);
  assert.equal(world.shots.count, 1);
});

test('Writhing Mass: 8 whips hit foes at every 45 degrees, one hit each', () => {
  const world = createWorld();
  const foes = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    foes.push(place(world, 150 * Math.cos(a), 150 * Math.sin(a)));
  }
  rebuildGrid(world);
  assert.equal(fireTentacleLash(world, WRITHING, mods), true);
  for (const f of foes) assert.equal(1e6 - f.hp, 28);
});

test('Writhing Mass: the diagonal whips are drawn with the existing lash effect', () => {
  const world = createWorld();
  place(world, 150, 0);
  rebuildGrid(world);
  fireTentacleLash(world, WRITHING, mods);
  const angles = world.effects.filter((fx) => fx.kind === 'lash').map((fx) => fx.angle);
  assert.ok(angles.some((a) => Math.abs(a - Math.PI / 4) < 1e-9));
  assert.ok(angles.some((a) => Math.abs(a - (3 * Math.PI) / 4) < 1e-9));
});

test('Tentacle Lash level 4 (no diagonals): foes at 45 degrees are not hit', () => {
  const world = createWorld();
  const aim = place(world, 120, 0); // nearest foe, so the whips are laid out from 0 degrees
  const diag = place(world, 150 * Math.SQRT1_2, 150 * Math.SQRT1_2);
  rebuildGrid(world);
  fireTentacleLash(world, WEAPONS.tentacleLash.levels[3], mods);
  assert.equal(1e6 - aim.hp, 18);
  assert.equal(diag.hp, 1e6);
});

test('Crimson Tide: 12 foes in two rings heal at most healCap (10) per nova', () => {
  const world = createWorld();
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    place(world, 50 * Math.cos(a), 50 * Math.sin(a));
  }
  rebuildGrid(world);
  world.player.hp = world.heroStats.maxHp - 20;
  const before = world.player.hp;
  fireBloodNova(world, CRIMSON, mods);
  for (let i = 0; i < 90; i++) updateNovas(world, DT);
  assert.equal(world.player.hp - before, 10);
});

test('Crimson Tide: healing stops at the maximum life', () => {
  const world = createWorld();
  for (let k = 0; k < 5; k++) {
    const a = (k * Math.PI * 2) / 5;
    place(world, 50 * Math.cos(a), 50 * Math.sin(a));
  }
  rebuildGrid(world);
  world.player.hp = world.heroStats.maxHp - 3;
  fireBloodNova(world, CRIMSON, mods);
  for (let i = 0; i < 90; i++) updateNovas(world, DT);
  assert.equal(world.player.hp, world.heroStats.maxHp);
});

test('Blood Nova level 5 (no healPerHit): hits do not heal the hero', () => {
  const world = createWorld();
  place(world, 50, 0);
  rebuildGrid(world);
  world.player.hp = world.heroStats.maxHp - 20;
  fireBloodNova(world, WEAPONS.bloodNova.levels[4], mods);
  for (let i = 0; i < 90; i++) updateNovas(world, DT);
  assert.equal(world.player.hp, world.heroStats.maxHp - 20);
});

test('Abyssal Maw: a crawler inside the pool walks to its centre at 60 u/s; an elite and the Matriarch stay put', () => {
  const world = createWorld();
  place(world, 100, 0); // the only foe on screen, so the pool opens under it
  rebuildGrid(world);
  assert.equal(fireVeinPools(world, ABYSSAL, mods), true);
  assert.equal(world.pools.count, 1);

  const pullee = place(world, 130, 0);
  const elite = spawnEnemy(world, 'crawler', 100, 40, { elite: true });
  elite.hp = 1e6;
  const boss = place(world, 60, 0);
  boss.boss = true;
  rebuildGrid(world);

  for (let i = 0; i < 10; i++) updatePools(world, DT);
  assert.ok(Math.abs(pullee.x - 120) < 1e-9);
  assert.ok(Math.abs(pullee.y) < 1e-9);

  for (let i = 0; i < 50; i++) updatePools(world, DT);
  assert.ok(Math.abs(pullee.x - 100) < 1e-9); // stops at the centre, no overshoot
  assert.ok(Math.abs(pullee.y) < 1e-9);
  assert.equal(elite.x, 100);
  assert.equal(elite.y, 40);
  assert.equal(boss.x, 60);
  assert.equal(boss.y, 0);
});

test('Rending Talons: the 360 arc hits a foe behind the hero; a 120 arc does not', () => {
  const world = createWorld();
  // The nearer foe is the aim, so the front one is placed closer than the one behind.
  const front = place(world, 30, 0);
  const behind = place(world, -50, 0);
  rebuildGrid(world);
  assert.equal(fireClawSwipe(world, RENDING, mods), true);
  assert.equal(1e6 - front.hp, 30);
  assert.equal(1e6 - behind.hp, 30);

  const narrow = createWorld();
  const frontN = place(narrow, 30, 0);
  const behindN = place(narrow, -50, 0);
  rebuildGrid(narrow);
  fireClawSwipe(narrow, { ...RENDING, arcDeg: 120 }, mods);
  assert.equal(1e6 - frontN.hp, 30);
  assert.equal(behindN.hp, 1e6);
});

test('Thousand Gaze: 5 beams hit the 5 nearest of 6 foes, one hit each', () => {
  const world = createWorld();
  const eyeX = HERO.eyeOffsetX; // hero at (0, 0) facing right
  const eyeY = HERO.eyeOffsetY;
  const polar = (deg, d) => [eyeX + d * Math.cos((deg * Math.PI) / 180), eyeY + d * Math.sin((deg * Math.PI) / 180)];
  const near = [
    [0, 100],
    [60, 110],
    [120, 120],
    [180, 130],
    [240, 140],
  ].map(([deg, d]) => place(world, ...polar(deg, d)));
  const farthest = place(world, ...polar(300, 200));
  rebuildGrid(world);
  assert.equal(fireGazeBeam(world, THOUSAND, mods), true);
  for (const e of near) assert.equal(1e6 - e.hp, 26);
  assert.equal(farthest.hp, 1e6);
});
