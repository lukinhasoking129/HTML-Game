// The Matriarch: spawn, her walk and her attacks (sweep, brood, slam, burrow). Their values live in BOSS.attacks.
import { visibleRect } from '../core/camera.js';
import { BOSS } from '../data/boss.js';
import { CONTACT_COOLDOWN } from '../data/balance.js';
import { SPAWN_MARGIN } from '../data/waves.js';
import { spawnEnemy } from './enemies.js';
import { damagePlayer } from './player.js';
import { bossHp, bossDamageScale, bossTrick } from './endless.js';

const A = BOSS.attacks;

// Spawns her once, above the hero and out of view. Returns null when the pool is full, so the caller retries.
export function spawnBoss(world) {
  const p = world.player;
  const rect = visibleRect({ x: p.x, y: p.y }, world.view.w, world.view.h, world.view.zoom);
  return placeBoss(world, p.x, rect.y0 - SPAWN_MARGIN - BOSS.height / 2); // whole sprite above the view
}

// Where the birth cutscene puts her: a fixed offset from the hero, on the side he faces (above him on a portrait screen).
export function birthSpot(world) {
  const { x, y, facing } = world.player;
  if (world.view.h > world.view.w) return { x, y: y - BOSS.birth.up }; // portrait: above him
  return { x: x + BOSS.birth.dx * facing, y: y + BOSS.birth.dy };
}

// Places her at (x, y) after the birth cutscene. Returns null when no slot can be had, and then leaves the flags alone so the caller can retry.
export function spawnBossAt(world, x, y) {
  const e = placeBoss(world, x, y);
  if (e === null) return null;
  world.bossCutsceneShown = true;
  world.bossBirthPending = false;
  return e;
}

// The birth cutscene ended (or was skipped). If she cannot be placed now, the cutscene is not replayed, and
// stepWorld brings her in through spawnBoss as soon as there is room.
export function finishBirth(world, spot) {
  if (spawnBossAt(world, spot.x, spot.y) !== null) return;
  world.bossCutsceneShown = true;
  world.bossBirthPending = false;
}

// Takes the ordinary foe farthest from the hero out of a full horde: no kill, no drop. False when there is none to take.
function makeRoom(world) {
  const { x, y } = world.player;
  let out = null;
  let far = -1;
  for (const e of world.enemies.items) {
    if (e.boss || e.elite) continue;
    const d = (e.x - x) ** 2 + (e.y - y) ** 2;
    if (d > far) {
      far = d;
      out = e;
    }
  }
  if (out === null) return false;
  world.enemies.release(out);
  return true;
}

// The shared part of every birth: the enemy, her hp and ai, and the intro event.
function placeBoss(world, x, y) {
  // A horde at its limit must not keep her out: she would walk in later from another side than the cutscene showed.
  const e = spawnEnemy(world, 'matriarch', x, y) ?? (makeRoom(world) ? spawnEnemy(world, 'matriarch', x, y) : null);
  if (e === null) return null;
  e.hp = bossHp(world); // no hpScale: her hp is fixed (endless rounds add to it)
  e.maxHp = e.hp;
  e.boss = true;
  e.buried = false; // pooled objects are reused
  // ai: phase; n = attacks started (picks the cycle slot); stage with its time left t and length dur;
  // x, y, angle, dir and hit are the lock of the attack in progress; clock is seconds since birth or the last burrow;
  // burrowDue is set when a pause starts and decides whether that pause ends in a burrow.
  // aim is the warning that is still going after the hero: { fx, until (seconds of it left when it locks), speed or turn }, or null.
  // trick is the one of this phase, or of this round in Endless (or null); pass counts the sweeps of a doubleSweep (1 or 2); burrowsLeft is the sinks still to come.
  e.ai = { phase: 1, n: 0, stage: 'pause', t: A.pause, dur: A.pause, attack: null, x: 0, y: 0, angle: 0, dir: 1, hit: false, aim: null, clock: 0, burrowDue: false, trick: bossTrick(world), pass: 1, burrowsLeft: 0 };
  world.boss = e;
  world.bossSpawned = true;
  world.bossBornAt = world.time; // the Boss Rush fight timer starts here (results.js)
  world.events.push({ type: 'bossIntro' });
  return e;
}

// Walks straight at the hero at BOSS.speed, only in the pause. She is never moved back, however far the hero goes.
// Attacks hold her still from the warning to the end. An aimed warning goes after the hero first and then locks, and the
// blow lands where it locked.
export function updateBoss(world, dt) {
  const b = world.boss;
  const p = world.player;
  const ai = b.ai;
  const dx = p.x - b.x;
  const dy = p.y - b.y;
  const dist = Math.hypot(dx, dy);
  if (dx !== 0) b.facing = dx > 0 ? 1 : -1;
  if (ai.stage === 'pause' && dist > 1e-6) {
    const step = Math.min(dist, BOSS.speed * dt);
    b.x += (dx / dist) * step;
    b.y += (dy / dist) * step;
  }
  b.flash = Math.max(0, b.flash - dt);

  const phase = 1 + A.phaseAt.filter((f) => b.hp <= b.maxHp * f).length;
  if (phase > ai.phase) {
    ai.phase = phase;
    world.events.push({ type: 'bossPhase', phase });
  }

  ai.clock += dt;
  ai.t -= dt;
  if (ai.aim) follow(world, b, ai, dt);
  if (ai.stage === 'sweep') hitCheck(world, ai);
  while (ai.t <= 0) nextStage(world, b, ai);
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // the same angle, from -pi to pi

// Moves the warning toward the hero, no faster than its speed, until it locks. ai and the warning on the floor always agree.
function follow(world, b, ai, dt) {
  const p = world.player;
  const { fx, until, speed, turn } = ai.aim;
  if (turn) {
    ai.x = b.x + A.eye.x * b.facing;
    ai.y = b.y + A.eye.y;
    const off = wrap(Math.atan2(p.y - ai.y, p.x - ai.x) - ai.angle);
    ai.angle += Math.max(-turn * dt, Math.min(turn * dt, off));
    fx.angle = ai.angle;
  } else {
    const dx = p.x - ai.x;
    const dy = p.y - ai.y;
    const d = Math.hypot(dx, dy);
    const k = d > 0 ? Math.min(1, (speed * dt) / d) : 0;
    ai.x += dx * k;
    ai.y += dy * k;
  }
  fx.x = ai.x;
  fx.y = ai.y;
  if (ai.t > until) return;
  ai.aim = null;
  world.events.push({ type: 'bossLock', x: ai.x, y: ai.y });
}

// Ends the stage in progress and starts the next one: pause, then the attack's stages, then pause again.
function nextStage(world, b, ai) {
  const p = world.player;
  const scale = (s) => (ai.phase > 1 ? s / A.speedUp : s);
  // Starts a stage and returns its length, which is also the effect's life. fixed: seconds that no phase makes shorter.
  const start = (stage, seconds, fixed = 0) => {
    ai.stage = stage;
    ai.dur = scale(seconds) + fixed;
    ai.t += ai.dur; // the overshoot of the last step carries over, so the timing does not drift
    // A pause decides here whether the next thing she does is a burrow (checked at the pause's start, used at its end).
    if (stage === 'pause') ai.burrowDue = ai.clock >= A.burrow.every && Math.hypot(p.x - b.x, p.y - b.y) > A.burrow.range;
    return ai.dur;
  };
  // Starts an aimed warning. fx.follow: seconds of it before it locks, for the drawing.
  const aim = (stage, spec, fx) => {
    fx.life = start(stage, spec.follow, spec.lock);
    fx.follow = fx.life - spec.lock;
    fx.t = 0;
    world.effects.push(fx);
    ai.aim = { fx, until: spec.lock, speed: spec.followSpeed, turn: spec.followTurn };
  };
  // Sinks her in place; the disc comes on the hero's spot in burrowSink.
  const burrow = () => {
    b.buried = true;
    world.events.push({ type: 'bossBurrow', x: b.x, y: b.y });
    start('burrowSink', A.burrow.sink);
  };
  switch (ai.stage) {
    case 'pause': {
      ai.trick = bossTrick(world, ai.phase); // a new phase's trick starts here, so no attack changes halfway
      const cycle = A.cycles[ai.phase - 1];
      // With doubleBurrow, the last slot of the cycle is two burrows in place of its attack.
      const doubleBurrow = ai.trick === 'doubleBurrow' && ai.n % cycle.length === cycle.length - 1;
      if (ai.burrowDue || doubleBurrow) {
        // The burrow takes the place of the next attack; the cycle index does not move, unless it is a double burrow.
        if (doubleBurrow) ai.n++;
        ai.burrowsLeft = doubleBurrow ? 1 : 0;
        ai.burrowDue = false;
        ai.clock = 0;
        burrow();
        break;
      }
      ai.attack = cycle[ai.n % cycle.length];
      ai.n++;
      ai.hit = false;
      ai.pass = 1;
      world.events.push({ type: 'bossAttack', attack: ai.attack, x: b.x, y: b.y });
      if (ai.attack === 'sweep') {
        ai.x = b.x + A.eye.x * b.facing;
        ai.y = b.y + A.eye.y;
        ai.angle = Math.atan2(p.y - ai.y, p.x - ai.x);
        ai.dir = world.rng.pick([-1, 1]);
        aim('sweepWarn', A.sweep, { type: 'sweepWarn', x: ai.x, y: ai.y, angle: ai.angle, dir: ai.dir, len: A.sweep.len, width: A.sweep.width });
      } else if (ai.attack === 'brood') {
        ai.broodPoints = broodPoints(b, ai);
        world.events.push({ type: 'broodPrep', points: ai.broodPoints, time: A.brood.prep });
        start('broodPrep', A.brood.prep);
      } else {
        ai.x = p.x;
        ai.y = p.y;
        aim('slamWarn', A.slam, { type: 'slamWarn', x: ai.x, y: ai.y, r: A.slam.r });
      }
      break;
    }
    case 'sweepWarn':
      world.events.push({ type: 'bossSweep', x: ai.x, y: ai.y });
      world.effects.push({ type: 'sweep', x: ai.x, y: ai.y, angle0: ai.angle, dir: ai.dir, len: A.sweep.len, width: A.sweep.width, t: 0, life: start('sweep', A.sweep.time) });
      break;
    case 'sweep':
      world.events.push({ type: 'sweepEnd', x: ai.x, y: ai.y, angle: ai.angle + ai.dir * A.sweep.turn, dir: ai.dir, len: A.sweep.len, width: A.sweep.width });
      if (ai.trick === 'doubleSweep' && ai.pass === 1) {
        // The second pass starts where the first stopped and turns back.
        ai.pass = 2;
        ai.angle += ai.dir * A.sweep.turn;
        ai.dir = -ai.dir;
        ai.hit = false;
        world.events.push({ type: 'bossAttack', attack: 'sweep', x: b.x, y: b.y }); // the second warning sounds like the first
        world.effects.push({ type: 'sweepWarn', x: ai.x, y: ai.y, angle: ai.angle, dir: ai.dir, len: A.sweep.len, width: A.sweep.width, t: 0, life: start('sweepWarn', BOSS.endless.sweepAgainWarn) });
      } else start('pause', A.pause);
      break;
    case 'broodPrep': {
      const brutes = ai.trick === 'bruteBrood';
      for (const pt of ai.broodPoints) {
        const c = spawnEnemy(world, brutes ? 'brute' : 'crawler', pt.x, pt.y);
        if (c) {
          c.contactCd = A.brood.birthCd;
          c.bornAt = world.time;
        }
      }
      world.events.push({ type: 'broodBirth', points: ai.broodPoints });
      start('pause', A.pause);
      break;
    }
    case 'slamWarn':
      // The blow lands when the warning ends: only a hero still inside the warned disc takes it.
      if (Math.hypot(p.x - ai.x, p.y - ai.y) < A.slam.r + p.radius) damagePlayer(world, A.slam.damage * bossDamageScale(world), { by: 'slam', foe: b });
      world.events.push({ type: 'bossSlam', x: ai.x, y: ai.y });
      world.effects.push({ type: 'slamRing', x: ai.x, y: ai.y, rMax: A.slam.rMax, width: A.slam.width, t: 0, life: start('slamRing', A.slam.time) });
      break;
    case 'slamRing':
      // After an emerge, a double burrow sinks again at once.
      if (ai.burrowsLeft > 0) {
        ai.burrowsLeft--;
        burrow();
      } else start('pause', A.pause);
      break;
    case 'burrowSink':
      // The disc comes up where the hero stands now and goes after him until it locks.
      ai.x = p.x;
      ai.y = p.y;
      aim('burrowWarn', A.burrow, { type: 'slamWarn', x: ai.x, y: ai.y, r: A.burrow.r });
      world.events.push({ type: 'bossDisc', x: ai.x, y: ai.y });
      break;
    case 'burrowWarn':
      // Same rule as the slam: only a hero still inside the disc takes the blow, and only when it ends.
      if (Math.hypot(p.x - ai.x, p.y - ai.y) < A.burrow.r + p.radius) damagePlayer(world, A.burrow.damage * bossDamageScale(world), { by: 'burrow', foe: b });
      b.x = ai.x;
      b.y = ai.y;
      b.buried = false;
      b.contactCd = CONTACT_COOLDOWN; // she comes up on the hero's spot: no contact hit on that step
      world.events.push({ type: 'bossEmerge', x: b.x, y: b.y });
      world.effects.push({ type: 'slamRing', x: ai.x, y: ai.y, rMax: A.slam.rMax, width: A.slam.width, t: 0, life: start('slamRing', A.slam.time) });
      break;
  }
}

// Where the brood comes out: an even ring around her, just outside her body. Fixed when the prep starts (she does not move in it).
function broodPoints(b, ai) {
  const ring = BOSS.radius + A.brood.gap;
  const count = ai.trick === 'bruteBrood' ? BOSS.endless.broodBrutes : A.brood.count;
  const points = [];
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / count;
    points.push({ x: b.x + Math.cos(a) * ring, y: b.y + Math.sin(a) * ring });
  }
  return points;
}

// The sweep hits the hero at most once, where the beam is at the current point of the turn.
function hitCheck(world, ai) {
  if (ai.hit) return;
  const p = world.player;
  const f = Math.min(1, Math.max(0, (ai.dur - ai.t) / ai.dur));
  const ang = ai.angle + ai.dir * A.sweep.turn * f;
  const tipX = ai.x + A.sweep.len * Math.cos(ang);
  const tipY = ai.y + A.sweep.len * Math.sin(ang);
  if (distToSegment(p.x, p.y, ai.x, ai.y, tipX, tipY) > A.sweep.reach + p.radius) return;
  ai.hit = true;
  damagePlayer(world, A.sweep.damage * bossDamageScale(world), { by: 'sweep', foe: world.boss });
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}
