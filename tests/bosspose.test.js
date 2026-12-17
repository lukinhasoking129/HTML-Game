import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bossPuppetPose, PUPPET_PERIOD, DUR, ALTURA, PARTS } from '../src/render/bosspose.js';

const DEG = Math.PI / 180;
const info = JSON.parse(readFileSync(new URL('../assets/parts/enemy-matriarch.json', import.meta.url), 'utf-8'));
const maxAbs = (pose, field) => Math.max(...[pose.body, ...Object.values(pose.parts)].map((q) => Math.abs(q[field] ?? 0)));

// Two poses are the same within tol, every number of the body, the sink and each part.
function sameAs(a, b, msg, tol = 1e-6) {
  assert.ok(Math.abs(a.sink - b.sink) < tol, `${msg} sink`);
  for (const c of ['dx', 'dy', 'rot']) assert.ok(Math.abs(a.body[c] - b.body[c]) < tol, `${msg} body.${c}`);
  for (const k of PARTS) for (const c of ['dx', 'dy', 'rot', 'sx', 'sy']) assert.ok(Math.abs(a.parts[k][c] - b.parts[k][c]) < tol, `${msg} ${k}.${c}`);
}

// Every stage at four moments, with each flag on its own.
const STATES = [];
for (const stage of Object.keys(DUR)) for (const f of [0, 0.3, 0.77, 1]) {
  for (const extra of [{}, { moving: true }, { reducedMotion: true }, { hurtT: 0.1, hurtSide: -1 }, { prevStage: 'slamRing' }, { prevStage: 'sweep' }, { prevStage: 'broodPrep' }, { emerging: true }]) {
    STATES.push({ stage, stageT: f * DUR[stage], ...extra });
  }
}

test('no stage is a still pose: all zero and nothing sunk', () => {
  for (const t of [0, 0.7, 1.9]) {
    const z = bossPuppetPose(t);
    assert.equal(z.sink, 0);
    for (const c of ['dx', 'dy', 'rot']) assert.equal(z.body[c], 0);
    for (const k of PARTS) assert.deepEqual(z.parts[k], { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 });
  }
});

test('the pose repeats every PUPPET_PERIOD seconds in every stage', () => {
  for (let i = 0; i < 80; i++) {
    const t = i * 0.0731;
    for (const st of STATES) sameAs(bossPuppetPose(t, st), bossPuppetPose(t + PUPPET_PERIOD, st), `period ${JSON.stringify(st)}`);
  }
});

test('a still pause barely breathes', () => {
  let maxDisp = 0;
  for (let i = 0; i < 200; i++) {
    const p = bossPuppetPose(i * 0.0173, { stage: 'pause', stageT: 0.5, moving: false });
    maxDisp = Math.max(maxDisp, maxAbs(p, 'dx'), maxAbs(p, 'dy'));
    assert.ok(maxAbs(p, 'rot') <= 1.5 * DEG);
  }
  assert.ok(maxDisp <= 0.01 * ALTURA, `breathing moves ${maxDisp.toFixed(2)} units`);
});

test('walking turns the tentacles, and reduced motion moves less than half as much', () => {
  let walkRot = 0, reducedRot = 0, walkDy = 0, reducedDy = 0;
  for (let i = 0; i < 200; i++) {
    const t = i * 0.0173;
    const a = bossPuppetPose(t, { stage: 'pause', stageT: 0.6, moving: true });
    const r = bossPuppetPose(t, { stage: 'pause', stageT: 0.6, moving: true, reducedMotion: true });
    walkRot = Math.max(walkRot, maxAbs(a, 'rot')); reducedRot = Math.max(reducedRot, maxAbs(r, 'rot'));
    walkDy = Math.max(walkDy, maxAbs(a, 'dy')); reducedDy = Math.max(reducedDy, maxAbs(r, 'dy'));
  }
  assert.ok(walkRot > 5 * DEG, 'walking turns the tentacles');
  assert.ok(reducedRot < 0.5 * walkRot && reducedDy < 0.5 * walkDy, 'reduced motion is under half');
});

test('the two groups of tentacles alternate on the ground', () => {
  const lev = (t, n) => bossPuppetPose(t, { stage: 'pause', stageT: 0.6, moving: true }).parts[n].dy;
  assert.ok(lev(0.2, 'front_mid') < -3 && lev(0.2, 'front_l') === 0 && lev(1.0, 'front_l') < -3 && lev(1.0, 'front_mid') === 0);
});

test('the sweep shakes only without reduced motion', () => {
  const tremor = (r) => {
    let s = 0, ant = null;
    for (let i = 0; i < 100; i++) {
      const p = bossPuppetPose(i * 0.01, { stage: 'sweep', stageT: 0.6, reducedMotion: r });
      if (ant !== null) s = Math.max(s, Math.abs(p.parts.bulb.dx - ant));
      ant = p.parts.bulb.dx;
    }
    return s;
  };
  assert.ok(tremor(false) > 0.1 && tremor(true) === 0);
});

test('the warning raises the bulb and grows the eye; the brood swells and opens the front', () => {
  const sw0 = bossPuppetPose(0, { stage: 'sweepWarn', stageT: 0 }), sw1 = bossPuppetPose(0, { stage: 'sweepWarn', stageT: 1 });
  assert.ok(sw1.parts.bulb.dy < sw0.parts.bulb.dy - 4 && sw1.parts.eye.sx > 1.1);
  const br = bossPuppetPose(0, { stage: 'broodPrep', stageT: 0.4 });
  assert.ok(br.parts.bulb.sx > 1.05 && br.parts.front_l.dx < -3 && br.parts.front_r.dx > 3);
});

test('a sweep warning that follows a sweep starts with the bulb already raised', () => {
  const sweepEnd = bossPuppetPose(0, { stage: 'sweep', stageT: DUR.sweep });
  const again = bossPuppetPose(0, { stage: 'sweepWarn', stageT: 0, prevStage: 'sweep' });
  const first = bossPuppetPose(0, { stage: 'sweepWarn', stageT: 0 });
  assert.ok(Math.abs(again.parts.bulb.dy - sweepEnd.parts.bulb.dy) < 1e-9, 'no drop at the start');
  assert.ok(first.parts.bulb.dy > -1, 'a first warning still rises from the ground');
});

test('stage transitions do not jump', () => {
  const fim = (st, extra = {}) => ({ stage: st, stageT: extra.stageDur ?? DUR[st], ...extra });
  const ini = (st, extra = {}) => ({ stage: st, stageT: 0, ...extra });
  const ENC = [
    ['pause -> sweepWarn', fim('pause'), ini('sweepWarn')],
    ['pause -> broodPrep', fim('pause', { moving: true }), ini('broodPrep')],
    ['pause -> slamWarn', fim('pause', { prevStage: 'slamRing', moving: true }), ini('slamWarn')],
    ['pause -> burrowSink', fim('pause', { prevStage: 'sweep' }), ini('burrowSink')],
    ['sweepWarn -> sweep', fim('sweepWarn'), ini('sweep')],
    ['sweep -> pause', fim('sweep'), ini('pause', { prevStage: 'sweep' })],
    ['broodPrep -> pause (deflates)', fim('broodPrep'), ini('pause', { prevStage: 'broodPrep' })],
    ['slamWarn -> slamRing', fim('slamWarn'), ini('slamRing')],
    ['slamRing -> pause', fim('slamRing'), ini('pause', { prevStage: 'slamRing' })],
    ['burrowSink -> burrowWarn', fim('burrowSink'), ini('burrowWarn')],
    ['burrowWarn -> slamRing (emerge)', fim('burrowWarn'), ini('slamRing', { emerging: true })],
    ['emerge -> pause', fim('slamRing', { emerging: true }), ini('pause', { prevStage: 'slamRing' })],
    ['pause end = still', fim('pause', { moving: true }), {}],
    ['short slamRing (0.28 s)', fim('slamRing', { stageDur: 0.28, emerging: true }), ini('pause', { prevStage: 'slamRing' })],
    ['short pause (0.96 s)', fim('pause', { stageDur: 0.96, moving: true }), {}],
  ];
  for (const t of [0, 0.31, 1.77, 2.9]) for (const [name, a, b] of ENC) sameAs(bossPuppetPose(t, a), bossPuppetPose(t, b), `jump at ${name}`);
});

test('inside each stage no part jumps between frames of 1/60 s', () => {
  const LIM = { dx: 5, dy: 12, rot: 7 * DEG };
  for (const [name, ex] of [['pause', { moving: true }], ['sweepWarn', {}], ['sweep', {}], ['broodPrep', {}], ['slamWarn', {}], ['burrowSink', {}], ['slamRing', { emerging: true }], ['pause', { prevStage: 'broodPrep' }]]) {
    let ant = null;
    for (let T = 0; T <= DUR[name] + 1e-9; T += 1 / 60) {
      const p = bossPuppetPose(1.234 + T, { stage: name, stageT: T, ...ex });
      if (ant) {
        // sinking and emerging move the whole body, so they get their own limit
        const lim = name === 'burrowSink' || ex.emerging ? ALTURA * 0.12 : LIM.dy;
        assert.ok(Math.abs(p.body.dy - ant.body.dy) < lim, `${name} body.dy jumps`);
        for (const k of PARTS) {
          assert.ok(Math.abs(p.parts[k].dx - ant.parts[k].dx) < LIM.dx && Math.abs(p.parts[k].dy - ant.parts[k].dy) < LIM.dy, `${name} ${k} jumps`);
          assert.ok(Math.abs(p.parts[k].rot - ant.parts[k].rot) < LIM.rot, `${name} ${k} turns suddenly (${((p.parts[k].rot - ant.parts[k].rot) / DEG).toFixed(1)} deg)`);
        }
      }
      ant = p;
    }
  }
});

test('the sickle rises slowly in the warning and falls fast on the blow', () => {
  const sickleDy = (st) => bossPuppetPose(1, st).parts.sickle.dy;
  const top = sickleDy({ stage: 'slamWarn', stageT: DUR.slamWarn });
  assert.ok(top < -20, 'sickle rises in the warning');
  assert.ok(sickleDy({ stage: 'slamWarn', stageT: 0.4 * DUR.slamWarn }) > top * 0.5, 'rises slowly: under half the rise at 40 % of the time');
  assert.ok(sickleDy({ stage: 'slamRing', stageT: 0.1 }) > 0, 'falls fast: past rest in 0.1 s');
  assert.ok(bossPuppetPose(1, { stage: 'slamRing', stageT: 0.12 }).parts.sickle.rot < -20 * DEG, 'already down 0.12 s after the blow');
});

test('burrowing sinks the body from 0 to 1 and back, and the crown leaves first', () => {
  let prev = -1;
  for (let T = 0; T <= 0.5 + 1e-9; T += 0.05) {
    const p = bossPuppetPose(0, { stage: 'burrowSink', stageT: T });
    assert.ok(p.sink >= prev - 1e-9 && Math.abs(p.body.dy - p.sink * ALTURA) < 1e-6, 'sink rises from 0 to 1');
    prev = p.sink;
  }
  assert.equal(bossPuppetPose(0, { stage: 'burrowSink', stageT: 0.5 }).sink, 1);
  assert.equal(bossPuppetPose(0, { stage: 'burrowWarn', stageT: 0.5 }).sink, 1);
  prev = 2;
  for (let T = 0; T <= 0.28 + 1e-9; T += 0.02) {
    const p = bossPuppetPose(0, { stage: 'slamRing', emerging: true, stageT: T });
    assert.ok(p.sink <= prev + 1e-9, 'emerging only lowers the sink');
    prev = p.sink;
  }
  assert.equal(bossPuppetPose(0, { stage: 'slamRing', emerging: true, stageT: 0.28 }).sink, 0);
  assert.ok(bossPuppetPose(0, { stage: 'slamRing', emerging: true, stageT: 0.12 }).parts.crown.dy < -10, 'emerging: the crown rises ahead of the body');
  const half = bossPuppetPose(0, { stage: 'burrowSink', stageT: 0.25 });
  assert.ok(half.sink > 0.4 && half.sink < 0.6, 'half sunk at 0.25 s');
});

test('a hit recoils the body and shakes the nearest part; reduced motion does not shake', () => {
  const still = bossPuppetPose(0.3, { stage: 'pause', stageT: 0.6, moving: true });
  const left = bossPuppetPose(0.3, { stage: 'pause', stageT: 0.6, moving: true, hurtT: 0.12, hurtSide: -1 });
  assert.ok(left.body.dx < still.body.dx, 'hit recoils');
  assert.notEqual(left.parts.sickle.rot, still.parts.sickle.rot, 'left hit shakes the sickle');
  assert.equal(left.parts.back_r.rot, still.parts.back_r.rot, 'left hit leaves the back tentacle alone');
  const right = bossPuppetPose(0.3, { stage: 'pause', stageT: 0.6, moving: true, hurtT: 0.12, hurtSide: 1 });
  assert.notEqual(right.parts.back_r.rot, still.parts.back_r.rot, 'right hit shakes the back tentacle');
  const centre = bossPuppetPose(0.3, { stage: 'pause', stageT: 0.6, moving: true, hurtT: 0.12, hurtSide: 0 });
  assert.notEqual(centre.parts.crown.rot, still.parts.crown.rot, 'middle hit shakes the crown');
  const calm = { stage: 'pause', stageT: 0.6, moving: true, reducedMotion: true };
  const r2 = bossPuppetPose(0.3, { ...calm, hurtT: 0.12, hurtSide: -1 }), r1 = bossPuppetPose(0.3, calm);
  assert.equal(r2.parts.sickle.rot, r1.parts.sickle.rot, 'reduced motion: the hit does not shake');
  sameAs(bossPuppetPose(0.3, { stage: 'pause', stageT: 0.6, moving: true, hurtT: 0 }), still, 'hurtT 0 is no hit');
});

test('part ids match the game art sheet', () => {
  const ids = info.parts.map((p) => p.id).sort();
  assert.deepEqual([...PARTS].sort(), ids);
  assert.deepEqual(Object.keys(bossPuppetPose(0).parts).sort(), ids);
});
