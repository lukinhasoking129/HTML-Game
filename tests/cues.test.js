import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SFX_IDS, createCues, cuesFor, heartDue } from '../src/audio/cues.js';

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
    'claw', 'beam', 'impact', 'death', 'gem', 'levelup', 'hurt', 'chest', 'spit', 'pickup',
  ]);
});

test('kill from brute or elite sounds at 0.7, others at 1', () => {
  const c = createCues();
  const rate = (ev) => cuesFor(createCues(), [ev], 0, MID)[0].rate;
  assert.equal(rate({ type: 'kill', enemyType: 'brute', elite: false }), 0.7);
  assert.equal(rate({ type: 'kill', enemyType: 'crawler', elite: true }), 0.7);
  assert.equal(rate({ type: 'kill', enemyType: 'crawler', elite: false }), 1);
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

test('jitter stays within 3 %', () => {
  const low = cuesFor(createCues(), [{ type: 'claw' }], 0, () => 0)[0].rate;
  assert.ok(Math.abs(low - 0.97) < 1e-12);
  for (let i = 0; i < 1000; i++) {
    const r = cuesFor(createCues(), [{ type: 'claw' }], 0, () => i / 1000)[0].rate;
    assert.ok(r >= 0.97 && r < 1.03, `rate ${r} at i=${i}`);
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
  assert.equal(one({ type: 'bossAttack', attack: 'slam' }).id, 'slam');
  const death = one({ type: 'bossDeath' });
  assert.equal(death.id, 'death');
  assert.ok(Math.abs(death.rate - 0.5) < 1e-12, `death rate ${death.rate}`);
  assert.deepEqual(cuesFor(createCues(), [{ type: 'bossAttack', attack: 'brood' }], 0, MID), []);
  assert.deepEqual(cuesFor(createCues(), [{ type: 'bossAttack' }], 0, MID), []);
});

test('every cue id is in SFX_IDS', () => {
  assert.deepEqual(SFX_IDS, ['claw', 'beam', 'impact', 'death', 'gem', 'levelup', 'hurt', 'chest', 'spit', 'pickup', 'heart', 'click', 'focus', 'bossIntro', 'sweepCharge', 'slam', 'bomb']);
  const c = createCues();
  const all = [
    { type: 'claw' }, { type: 'beam' }, { type: 'hit' }, { type: 'kill', enemyType: 'brute' },
    { type: 'gem' }, { type: 'levelup' }, { type: 'playerHurt' }, { type: 'chest' },
    { type: 'shot' }, { type: 'item' }, { type: 'bomb' },
    { type: 'bossIntro' }, { type: 'bossPhase', phase: 3 }, { type: 'bossAttack', attack: 'sweep' },
    { type: 'bossAttack', attack: 'slam' }, { type: 'bossAttack', attack: 'brood' }, { type: 'bossDeath' },
  ];
  for (let t = 0; t < 1; t += 0.1) {
    for (const q of cuesFor(c, all, t, MID)) assert.ok(SFX_IDS.includes(q.id), q.id);
  }
});

test('the slam sound marks a disc appearing; the sink is silent and the emergence repeats the slam sound', () => {
  const one = (ev) => cuesFor(createCues(), [ev], 0, MID)[0];
  assert.deepEqual(cuesFor(createCues(), [{ type: 'bossBurrow', x: 0, y: 0 }], 0, MID), []);
  assert.equal(one({ type: 'bossDisc', x: 0, y: 0 }).id, 'slam');
  assert.equal(one({ type: 'bossEmerge', x: 0, y: 0 }).id, 'slam');
});
