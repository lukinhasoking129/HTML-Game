import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCALE, BPM, LAYERS, activeLayers, arpNote, midiToHz, createMusic } from '../src/audio/music.js';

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

test('start, duck, setMinute and stop do not throw on a minimal context', () => {
  const m = createMusic(fakeCtx, node());
  m.start();
  m.start(); // second start must not duplicate the sequencer
  m.setMinute(3);
  m.duck(true);
  m.duck(false);
  m.stop(0.01);
});
