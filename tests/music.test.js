import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCALE, BPM, BOSS_BPM, LAYERS, activeLayers, arpNote, bossArpNote, midiToHz, createMusic } from '../src/audio/music.js';

test('layers by minute', () => {
  assert.deepEqual(activeLayers(0), ['drone']);
  assert.deepEqual(activeLayers(0.99), ['drone']);
  assert.deepEqual(activeLayers(1), ['drone', 'arp']);
  assert.deepEqual(activeLayers(3), ['drone', 'arp', 'perc']);
  assert.deepEqual(activeLayers(6), ['drone', 'arp', 'perc', 'high']);
  assert.equal(LAYERS.length, 4);
  assert.equal(BPM, 100);
});

test('arp stays in the scale', () => {
  const pcs = new Set(SCALE.map((m) => m % 12));
  for (let s = 0; s < 256; s++) {
    assert.ok(pcs.has(arpNote(s) % 12), `step ${s} gave ${arpNote(s)}`);
  }
});

test('arp repeats every 64 steps', () => {
  for (let s = 0; s < 128; s++) {
    assert.equal(arpNote(s), arpNote(s + 64), `step ${s}`);
  }
});

test('arp varies within 64 steps', () => {
  let varies = false;
  for (let s = 0; s < 48; s++) if (arpNote(s) !== arpNote(s + 16)) varies = true;
  assert.ok(varies);
});

test('boss tempo is 132 and the normal tempo is unchanged', () => {
  assert.equal(BOSS_BPM, 132);
  assert.equal(BPM, 100);
});

test('boss arp stays in the scale and repeats every 64 steps', () => {
  const pcs = new Set(SCALE.map((m) => m % 12));
  for (let s = 0; s < 256; s++) {
    assert.ok(pcs.has(bossArpNote(s) % 12), `step ${s} gave ${bossArpNote(s)}`);
  }
  for (let s = 0; s < 128; s++) {
    assert.equal(bossArpNote(s), bossArpNote(s + 64), `step ${s}`);
  }
});

test('boss arp is lower than the normal arp', () => {
  let lower = 0;
  for (let s = 0; s < 64; s++) if (bossArpNote(s) < arpNote(s)) lower++;
  assert.ok(lower > 32, `lower in ${lower} of 64 steps`);
});

test('midiToHz maps A4 and A5', () => {
  assert.equal(midiToHz(69), 440);
  assert.equal(midiToHz(81), 880);
});

// Minimal stand-in for Web Audio: enough for the scheduler to run without throwing.
function param(v = 0) {
  return { value: v, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} };
}
function node() {
  return { gain: param(1), frequency: param(), type: '', connect() {}, start() {}, stop() {} };
}
const fakeCtx = {
  currentTime: 0,
  sampleRate: 8000,
  createGain: node,
  createOscillator: node,
  createBiquadFilter: node,
  createBufferSource: node,
  createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
};

// Like fakeCtx, but counts ramps so a test can see whether a layer change happened.
function countingCtx() {
  const ramps = { n: 0 };
  const par = (v = 0) => ({ value: v, setValueAtTime() {}, linearRampToValueAtTime() { ramps.n++; }, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
  const nd = () => ({ gain: par(1), frequency: par(), Q: par(), type: '', connect() {}, start() {}, stop() {} });
  const ctx = {
    currentTime: 0, sampleRate: 8000,
    createGain: nd, createOscillator: nd, createBiquadFilter: nd, createBufferSource: nd,
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
  };
  return { ctx, ramps };
}

test('setBoss changes layers once; repeated calls with the same value do nothing', () => {
  const { ctx, ramps } = countingCtx();
  const m = createMusic(ctx, { connect() {} });
  m.start();
  const started = ramps.n;
  m.setBoss(true);
  const on = ramps.n;
  assert.ok(on > started, 'boss turns the upper layers on');
  m.setBoss(true);
  assert.equal(ramps.n, on, 'same value again');
  m.setBoss(false);
  assert.ok(ramps.n > on, 'boss off drops the layers back');
  m.setBoss(false);
  const off = ramps.n;
  m.setBoss(false);
  assert.equal(ramps.n, off, 'same value again');
  m.stop(0.01);
});

test('start, duck, setMinute and stop do not throw on a minimal context', () => {
  const m = createMusic(fakeCtx, node());
  m.start();
  m.start(); // second start must not duplicate the sequencer
  m.setMinute(3);
  m.duck(true);
  m.duck(false);
  m.stop(0.01);
});

test('start after a boss fight plays the normal layers again, as a fresh start does', () => {
  const fresh = countingCtx();
  const a = createMusic(fresh.ctx, { connect() {} });
  const freshBefore = fresh.ramps.n;
  a.start();
  const freshCost = fresh.ramps.n - freshBefore;
  a.stop(0.01);

  const used = countingCtx();
  const b = createMusic(used.ctx, { connect() {} });
  b.start();
  b.setBoss(true);
  b.stop(0.01);
  const before = used.ramps.n;
  b.start();
  assert.equal(used.ramps.n - before, freshCost, 'same layer fades as a fresh start');
  b.stop(0.01);
});
