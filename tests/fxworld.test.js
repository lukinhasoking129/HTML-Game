import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFx, fxEvents, updateFx, shakeOffset } from '../src/fx/fxworld.js';
import { createWorld, stepWorld } from '../src/game/world.js';
import { rollCards, applyCard } from '../src/game/levelup.js';
import { BOTS } from '../tools/sim.js';

const kill = (enemyType, elite = false) => ({ type: 'kill', x: 10, y: 20, enemyType, elite });
const hit = (amount) => ({ type: 'hit', x: 10, y: 20, amount, weaponId: 'clawSwipe' });
const fakeWorld = { player: { x: 0, y: 0 } };

test('a kill is one death decal of its kind that points away from the hero, with no loose particles', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ ...kill('crawler'), x: 0, y: 30 }], fakeWorld);
  assert.equal(fx.particles.length, 0);
  assert.equal(fx.decals.length, 1);
  const [d] = fx.decals;
  assert.equal(d.kind, 'death');
  assert.equal(d.type, 'crawler');
  assert.ok(Math.abs(d.ang - Math.PI / 2) < 1e-9);
});

test('a massacre leaves shorter stains and fewer wing scraps than a lone kill', () => {
  const fx = createFx(1);
  for (let i = 0; i < 40; i++) fxEvents(fx, [kill('flyer')], fakeWorld);
  const [first, last] = [fx.decals[0], fx.decals.at(-1)];
  assert.ok(last.life < first.life, `${last.life} < ${first.life}`);
  assert.ok(last.scraps < first.scraps, `${last.scraps} < ${first.scraps}`);
});

test('caps hold under 1000 kills', () => {
  const fx = createFx(1);
  const events = [];
  for (let i = 0; i < 1000; i++) events.push(kill('flyer'));
  fxEvents(fx, events, fakeWorld);
  assert.equal(fx.decals.length, 80);

  const fx2 = createFx(1);
  const hits = [];
  for (let i = 0; i < 1000; i++) hits.push(hit(5));
  fxEvents(fx2, hits, fakeWorld);
  assert.equal(fx2.numbers.length, 60);
});

test('numbers off creates none', () => {
  const fx = createFx(1);
  fxEvents(fx, [hit(30), hit(60)], fakeWorld, { numbers: false });
  assert.equal(fx.numbers.length, 0);
  assert.equal(fx.decals.length, 0);
});

test('numbers fade in 0.6 s and decals in 4 s', () => {
  const fx = createFx(1);
  fxEvents(fx, [hit(12), kill('spitter')], fakeWorld);
  assert.equal(fx.numbers.length, 1);
  assert.equal(fx.decals.length, 1);
  updateFx(fx, 0.61, 0.61);
  assert.equal(fx.numbers.length, 0);
  assert.equal(fx.decals.length, 1);
  updateFx(fx, 3.4, 3.4);
  assert.equal(fx.decals.length, 0);
});

test('damage numbers are big from 50 up', () => {
  const fx = createFx(1);
  fxEvents(fx, [hit(49), hit(50)], fakeWorld);
  assert.equal(fx.numbers[0].big, false);
  assert.equal(fx.numbers[1].big, true);
});

test('levelup adds a burst at the hero', () => {
  const fx = createFx(1);
  const world = { player: { x: 300, y: -40 } };
  fxEvents(fx, [{ type: 'levelup', level: 2 }], world);
  assert.equal(fx.bursts.length, 1);
  assert.equal(fx.bursts[0].x, 300);
  assert.equal(fx.bursts[0].y, -40);
  updateFx(fx, 0.69, 0.69);
  assert.equal(fx.bursts.length, 0);
});

test('trauma: brute kill adds 0.3 up to a cap of 0.45, crawler kill adds 0, decays in real time even when gameDt is 0', () => {
  const brute = createFx(1);
  fxEvents(brute, [kill('brute')], fakeWorld);
  assert.equal(brute.trauma, 0.3);

  const crawler = createFx(1);
  fxEvents(crawler, [kill('crawler')], fakeWorld);
  assert.equal(crawler.trauma, 0);

  const many = createFx(1);
  fxEvents(many, [kill('brute'), kill('brute'), kill('brute'), kill('brute')], fakeWorld);
  assert.equal(many.trauma, 0.45, 'brutes that die together do not shake the screen harder and harder');
  many.trauma = 1;
  fxEvents(many, [kill('brute')], fakeWorld);
  assert.equal(many.trauma, 1, 'the cap never lowers a stronger shake');

  updateFx(many, 0, 0.5);
  assert.ok(Math.abs(many.trauma - 0.25) < 1e-9, `trauma ${many.trauma}`);
  updateFx(many, 0, 1);
  assert.equal(many.trauma, 0);
});

test('elite kill adds 0.5 trauma', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('crawler', true)], fakeWorld);
  assert.equal(fx.trauma, 0.5);
});

test('playerHurt shakes by the share of life lost, and a crowd of small bites does not add up', () => {
  const hurt = (...amounts) => {
    const fx = createFx(1);
    fxEvents(fx, amounts.map((amount) => ({ type: 'playerHurt', amount })), fakeWorld);
    return fx.trauma;
  };
  assert.ok(hurt(15) > hurt(2), 'a Brute shakes more than a Crawler');
  assert.equal(hurt(2, 2, 2, 2, 2, 2), hurt(2));
  assert.equal(hurt(500), 0.6);
});

test('playerHurt lights the edge on the side of the blow; blows from one side share it, and it goes out', () => {
  const fx = createFx(1);
  const p = fakeWorld.player;
  const from = (dx, dy, amount = 15) => fxEvents(fx, [{ type: 'playerHurt', amount, x: p.x + dx, y: p.y + dy }], fakeWorld);
  from(50, 0);
  from(50, 5, 2);
  assert.equal(fx.hurts.length, 1);
  assert.ok(Math.abs(fx.hurts[0].ang) < 0.01);
  assert.ok(fx.hurts[0].k > 0.5, 'the bite does not dim the blow');
  from(-50, 0);
  assert.equal(fx.hurts.length, 2);
  fxEvents(fx, [{ type: 'playerHurt', amount: 5 }], fakeWorld);
  assert.equal(fx.hurts[2].ang, null, 'a blow from nowhere has no side');
  updateFx(fx, 0, 0.5);
  assert.equal(fx.hurts.length, 0);
});

test('gem: a couple of sparks at the hero, none with reduced motion', () => {
  const sparks = (reducedMotion) => {
    const fx = createFx(1);
    fxEvents(fx, [{ type: 'gem', value: 1 }], fakeWorld, { reducedMotion });
    return fx.particles.length;
  };
  assert.equal(sparks(false), 2);
  assert.equal(sparks(true), 0);
});

test('shakeOffset: nothing with no trauma, at most trauma squared times maxU on each axis, and it swings smoothly', () => {
  const fx = createFx(1);
  assert.deepEqual(shakeOffset(fx), { x: 0, y: 0 });
  let top = 0;
  let jump = 0;
  let before = null;
  for (let i = 0; i < 240; i++) {
    fx.trauma = 0.5;
    const s = shakeOffset(fx, 8);
    assert.ok(Math.abs(s.x) <= 2 && Math.abs(s.y) <= 2);
    top = Math.max(top, Math.abs(s.x));
    if (before) jump = Math.max(jump, Math.abs(s.x - before.x));
    before = s;
    updateFx(fx, 0, 1 / 120);
  }
  assert.ok(top > 1, `it moves the screen: ${top}`);
  assert.ok(jump < 1, `no jump from frame to frame: ${jump}`);
});

// Same level-up resolution as runSim in tools/sim.js (the UI picks cards in this order).
const CARD_ORDER = ['newWeapon', 'weaponUp', 'passiveUp', 'newPassive', 'heal', 'ichor'];
function resolveLevelUps(world) {
  while (world.state === 'levelup') {
    const cards = rollCards(world, 3);
    const pick = cards.slice().sort((a, b) => CARD_ORDER.indexOf(a.kind) - CARD_ORDER.indexOf(b.kind))[0];
    applyCard(world, pick);
  }
}

test('fx never touches the game', () => {
  // Seed 3 gives two kills and hits within the 600 steps; without kill events the test would prove little.
  const view = { w: 1920, h: 1080, zoom: 1, dpr: 1 };
  const plain = createWorld({ seed: 3, view });
  const withFx = createWorld({ seed: 3, view });
  plain.invincible = true;
  withFx.invincible = true;
  const movePlain = BOTS.circle({ x: plain.player.x, y: plain.player.y });
  const moveFx = BOTS.circle({ x: withFx.player.x, y: withFx.player.y });
  const fx = createFx(7);
  let fxInput = 0; // events handed to the fx, to prove it saw some

  for (let i = 0; i < 600; i++) {
    stepWorld(plain, 1 / 60, movePlain(plain));
    plain.events.length = 0;
    resolveLevelUps(plain);

    stepWorld(withFx, 1 / 60, moveFx(withFx));
    fxInput += withFx.events.length;
    fxEvents(fx, withFx.events, withFx);
    withFx.events.length = 0;
    resolveLevelUps(withFx);
    updateFx(fx, 1 / 60, 1 / 60);
  }

  assert.ok(withFx.stats.kills > 0, 'the run must include kills');
  assert.ok(fxInput > 0, 'fx received events');
  assert.equal(withFx.rng.next(), plain.rng.next());
  assert.equal(withFx.time, plain.time);
  assert.equal(withFx.stats.kills, plain.stats.kills);
  assert.equal(withFx.player.x, plain.player.x);
  assert.equal(withFx.player.y, plain.player.y);
});

test('a burrow leaves magenta dust where she sinks, and paper clouds round the hole, the far ones behind her', () => {
  const fx = createFx(1);
  fxEvents(fx, [{ type: 'bossBurrow', x: 50, y: 60 }], fakeWorld);
  const clouds = fx.particles.filter((p) => p.puff);
  const rest = fx.particles.filter((p) => !p.puff);
  assert.ok(rest.length > 0 && clouds.length > 0, 'both were spawned');
  for (const p of rest) {
    assert.equal(p.x, 50);
    assert.equal(p.y, 60);
  }
  const middle = clouds.reduce((sum, p) => sum + p.y, 0) / clouds.length;
  for (const p of clouds) {
    assert.ok(Math.abs(p.x - 50) < 160 && p.y > 60, 'at her foot');
    if (p.back) assert.ok(p.y < middle, 'behind her');
  }
  assert.ok(clouds.some((p) => p.back) && clouds.some((p) => !p.back));
});

test('a kill of a puppet type leaves one loose piece per part, gone after about 1 s', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('crawler')], fakeWorld, { pieces: { crawler: ['spikes', 'shell', 'head'] } });
  assert.deepEqual(fx.debris.map((d) => d.id), ['spikes', 'shell', 'head']);
  updateFx(fx, 0.5, 0.5);
  assert.equal(fx.debris.length, 3);
  updateFx(fx, 0.6, 0.6);
  assert.equal(fx.debris.length, 0);
});

test('the flyer leaves no whole wings: they come down in scraps', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('flyer')], fakeWorld, { pieces: { flyer: ['tail', 'wing_l', 'wing_r', 'torso'] } });
  assert.deepEqual(fx.debris.map((d) => d.id), ['tail', 'torso']);
  assert.ok(fx.decals[0].scraps > 0);
});

test('a loose piece makes one short hop and tips over less than a quarter turn: it never spins', () => {
  const fx = createFx(1);
  for (let i = 0; i < 15; i++) fxEvents(fx, [kill('brute')], fakeWorld, { pieces: { brute: ['trunk', 'arm_l', 'arm_r', 'leg_l'] } });
  for (const d of fx.debris) {
    assert.ok(Math.abs(d.tilt) < Math.PI / 2, `tilt ${d.tilt}`);
    const reach = Math.hypot(d.dx, d.dy);
    assert.ok(reach >= 24 && reach <= 58, `reach ${reach}`);
    assert.ok(d.hop >= 16 && d.hop <= 44, `hop ${d.hop}`);
    assert.ok(d.fly <= 0.5, `in the air for ${d.fly} s`); // it is on the floor before it shrinks away
  }
  const before = fx.debris.map((d) => [d.x, d.y, d.tilt]);
  updateFx(fx, 0.2, 0.2);
  assert.deepEqual(fx.debris.map((d) => [d.x, d.y, d.tilt]), before);
});

test('a kill of a type without pieces leaves no loose pieces', () => {
  const fx = createFx(1);
  fxEvents(fx, [kill('flyer')], fakeWorld, { pieces: { crawler: ['shell'] } });
  assert.equal(fx.debris.length, 0);
});

test('loose pieces are capped at 150 and the oldest go first', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const fx = createFx(1);
  const events = Array.from({ length: 40 }, (_, i) => ({ type: 'kill', x: i, y: 0, enemyType: 'crawler', elite: false }));
  for (const ev of events) fxEvents(fx, [ev], fakeWorld, { pieces: { crawler: ids } });
  assert.equal(fx.debris.length, 150);
  // 360 pieces were made; the last 150 come from kills 23 (part of it) to 39.
  assert.equal(Math.min(...fx.debris.map((d) => d.x)), 23);
  assert.equal(Math.max(...fx.debris.map((d) => d.x)), 39);
});

test('a batch of kills past the cap makes only the pieces that stay, the same ones one kill at a time keeps', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const events = Array.from({ length: 100 }, (_, i) => ({ type: 'kill', x: i, y: 0, enemyType: 'crawler', elite: false }));
  const batch = createFx(1);
  let made = 0; // pieces pushed onto the list, counting the ones that are dropped at once
  const push = batch.debris.push.bind(batch.debris);
  batch.debris.push = (...items) => { made += items.length; return push(...items); };
  fxEvents(batch, events, fakeWorld, { pieces: { crawler: ids } });
  const serial = createFx(1);
  for (const ev of events) fxEvents(serial, [ev], fakeWorld, { pieces: { crawler: ids } });
  assert.equal(batch.debris.length, 150);
  assert.equal(made, 150, `${made} pieces were made, 750 of them were thrown away`);
  assert.deepEqual(batch.debris.map((d) => [d.x, d.id]), serial.debris.map((d) => [d.x, d.id]));
});
