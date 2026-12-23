import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/game/world.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { fireShot, updateShots } from '../src/game/shots.js';
import { ENEMIES } from '../src/data/enemies.js';
import { createFx, fxEvents, updateFx, SPIT_LIFE } from '../src/fx/fxworld.js';
import { drawShot, drawSpit, drawSwell, SHOT_REACH } from '../src/render/shotfx.js';

// Canvas stub: keeps the matrix, the points of every path and the values set; fails on a number that is not finite.
function recordingCtx() {
  const sets = [];
  const pts = [];
  const shapes = []; // the points of each closed shape
  const origins = [];
  let m = [1, 0, 0, 1, 0, 0];
  const own = {
    setTransform: (...a) => { m = a; origins.push([a[4], a[5]]); },
    scale: (x, y) => { m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; },
    moveTo: (x, y) => { shapes.push([]); own.lineTo(x, y); },
    lineTo: (x, y) => {
      const p = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      pts.push(p);
      shapes.at(-1).push(p);
    },
  };
  const ctx = new Proxy({}, {
    get: (t, k) => (...a) => {
      for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`);
      return own[k]?.(...a);
    },
    set: (t, k, v) => { sets.push([k, v]); return true; },
  });
  const far = (x = 0, y = 0) => Math.max(0, ...pts.map((p) => Math.hypot(p[0] - x, p[1] - y)));
  const areaOf = (s) => Math.abs(s.reduce((sum, p, i) => sum + p[0] * s[(i + 1) % s.length][1] - s[(i + 1) % s.length][0] * p[1], 0)) / 2;
  return { ctx, sets, pts, origins, far, area: () => shapes.reduce((sum, s) => sum + areaOf(s), 0) };
}
const spit = (kind, t, more = {}) => ({ kind, x: 0, y: 0, ang: 0, facing: 1, scale: 1, seed: 0, still: false, life: SPIT_LIFE[kind], t, ...more });
const KINDS = Object.keys(SPIT_LIFE);

function spitterWorld(dx = 250) {
  const world = createWorld({ seed: 4 });
  const e = spawnEnemy(world, 'spitter', world.player.x + dx, world.player.y);
  e.facing = dx > 0 ? -1 : 1;
  world.events.length = 0;
  return { world, e };
}

test('the shot event tells the effects where the mouth is and which way the drop goes', () => {
  const { world, e } = spitterWorld();
  const shot = fireShot(world, e);
  const ev = world.events.find((x) => x.type === 'shot');
  assert.ok(Math.abs(Math.abs(ev.ang) - Math.PI) < 1e-9, `the hero is on the left, ang ${ev.ang}`);
  assert.equal(ev.facing, -1);
  assert.equal(ev.scale, 1);
  assert.deepEqual([shot.x, shot.y, shot.radius], [e.x, e.y, ENEMIES.spitter.shot.radius], 'the shot itself still starts at the middle');
});

test('a shot that hits ends with one shotEnd on the hero, after the damage', () => {
  const { world, e } = spitterWorld(40);
  fireShot(world, e);
  const hp = world.player.hp;
  for (let i = 0; i < 60 && world.shots.count > 0; i++) updateShots(world, 1 / 60);
  const ends = world.events.filter((x) => x.type === 'shotEnd');
  assert.equal(ends.length, 1);
  assert.equal(ends[0].hit, true);
  assert.ok(world.player.hp < hp);
  const { x, y } = world.player;
  assert.ok(Math.hypot(ends[0].x - x, ends[0].y - y) < ENEMIES.spitter.shot.radius + world.player.radius);
});

test('a shot that runs out ends with one shotEnd that did not hit', () => {
  const { world, e } = spitterWorld();
  const shot = fireShot(world, e);
  shot.vx = -shot.vx; // away from the hero
  const hp = world.player.hp;
  for (let i = 0; i < 300; i++) updateShots(world, 1 / 60);
  const ends = world.events.filter((x) => x.type === 'shotEnd');
  assert.deepEqual(ends.map((x) => x.hit), [false]);
  assert.equal(world.player.hp, hp);
});

test('the flash stays at the Spitter, the splash on the hero is kept from his place, and each leaves on time', () => {
  const world = { player: { x: 100, y: 50 } };
  const fx = createFx(1);
  fxEvents(fx, [
    { type: 'shot', x: 300, y: 50, ang: Math.PI, facing: -1, scale: 1.3 },
    { type: 'shotEnd', x: 110, y: 45, ang: Math.PI, hit: true },
    { type: 'shotEnd', x: 700, y: 90, ang: 0, hit: false },
  ], world);
  assert.deepEqual(fx.spits.map((s) => [s.kind, s.x, s.y]), [['muzzle', 300, 50], ['hit', 10, -5], ['miss', 700, 90]]);
  assert.deepEqual([fx.spits[0].facing, fx.spits[0].scale], [-1, 1.3]);
  updateFx(fx, SPIT_LIFE.muzzle + 0.01, 0);
  assert.deepEqual(fx.spits.map((s) => s.kind), ['hit', 'miss']);
  updateFx(fx, SPIT_LIFE.miss, 0);
  assert.equal(fx.spits.length, 0);
});

test('a storm of shots keeps the list short and takes nothing from the effects rng', () => {
  const fx = createFx(9);
  const events = Array.from({ length: 200 }, (_, i) => ({ type: 'shot', x: i, y: 0, ang: 0, facing: 1, scale: 1 }));
  fxEvents(fx, events, { player: { x: 0, y: 0 } });
  assert.ok(fx.spits.length <= 60, `${fx.spits.length} spits`);
  assert.equal(fx.spits.at(-1).x, 199, 'the newest one stays');
  assert.equal(fx.rng.range(0, 1), createFx(9).rng.range(0, 1));
});

test('every drawing stays inside its reach and never fades', () => {
  for (const kind of KINDS) {
    for (const seed of [0, 1]) {
      for (let i = 0; i < 40; i++) {
        const r = recordingCtx();
        const sp = spit(kind, (SPIT_LIFE[kind] * i) / 40, { seed });
        drawSpit(r.ctx, sp, 0, 0, 1);
        assert.ok(r.far() <= SHOT_REACH + 8, `${kind} ${seed} frame ${i} reaches ${r.far()}`);
        assert.ok(!r.sets.some(([k]) => k === 'globalAlpha'), `${kind} fades`);
      }
    }
  }
});

test('the splashes end by shape: near the end they cover far less than at their height', () => {
  const size = (kind, share) => {
    const r = recordingCtx();
    drawSpit(r.ctx, spit(kind, SPIT_LIFE[kind] * share), 0, 0, 1);
    return r.area();
  };
  for (const kind of KINDS) assert.ok(size(kind, 0.97) < size(kind, 0.3) * 0.25, `${kind}: ${size(kind, 0.97)} against ${size(kind, 0.3)}`);
});

test('reduced motion: one still drawing for the whole life', () => {
  for (const kind of KINDS) {
    const at = (t) => {
      const r = recordingCtx();
      drawSpit(r.ctx, spit(kind, t, { still: true }), 0, 0, 1);
      return r.pts;
    };
    assert.ok(at(0).length > 0, `${kind} draws nothing`);
    assert.deepEqual(at(0), at(SPIT_LIFE[kind] * 0.9), kind);
  }
  const shot = (t) => {
    const r = recordingCtx();
    drawShot(r.ctx, { t, vx: 1, vy: 0, facing: 1, scale: 1 }, 0, 0, 1, true);
    return r.pts;
  };
  assert.deepEqual(shot(0.5), shot(1.27));
});

test('the drop leaves the mouth and is soon drawn where the shot really is', () => {
  const at = (t, facing) => {
    const r = recordingCtx();
    drawShot(r.ctx, { t, vx: 180 * facing, vy: 0, facing, scale: 1 }, 200, 100, 1);
    return r.origins[0];
  };
  for (const facing of [1, -1]) {
    const [x, y] = at(0, facing);
    assert.ok((x - 200) * facing > 5 && y < 90, `starts at ${x}, ${y}`);
    assert.deepEqual(at(0.15, facing), [200, 100]);
  }
});

test('the drop looks at least as big as what hits, and its tail trails behind it', () => {
  const r = recordingCtx();
  drawShot(r.ctx, { t: 1, vx: 1, vy: 0, facing: 1, scale: 1 }, 0, 0, 1);
  const front = Math.max(...r.pts.map((p) => p[0]));
  const back = Math.min(...r.pts.map((p) => p[0]));
  assert.ok(front >= ENEMIES.spitter.shot.radius && front <= ENEMIES.spitter.shot.radius + 3, `front ${front}`);
  assert.ok(back < -20, `tail ${back}`);
});

test('the drop swells at the mouth during the wind-up', () => {
  const e = { facing: 1, scale: 1 };
  const size = (w) => {
    const r = recordingCtx();
    drawSwell(r.ctx, e, w, 0, 0, 1);
    const xs = r.pts.map((p) => p[0]);
    return xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  };
  assert.equal(size(0), 0);
  assert.ok(size(0.3) > 0 && size(0.6) > size(0.3) && size(1) > size(0.6));
});
