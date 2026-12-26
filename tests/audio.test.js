import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SFX_IDS } from '../src/audio/cues.js';
import { existsSync } from 'node:fs';
import { SFX_FILES, SFX_RECIPES, SFX_LEVELS, gainFor, level, loadSfxFiles, renderSfx } from '../src/audio/sfx.js';
import { createAudio } from '../src/audio/engine.js';

// Fake AudioNode: any property or call returns another fake, so recipes can run without Web Audio.
const stub = () => new Proxy(function () {}, {
  get: (_, k) => (k === 'then' ? undefined : stub()),
  apply: () => stub(),
  set: () => true,
});

test('no AudioContext means silent no-ops', async () => {
  const audio = createAudio(undefined);
  await assert.doesNotReject(audio.unlock());
  assert.doesNotThrow(() => audio.play('claw'));
  assert.doesNotThrow(() => audio.setVolumes({ master: 0.5, music: 0.2, sfx: 0.9, muted: true }));
  assert.equal(audio.ctx, null);
  assert.equal(audio.musicBus, null);
});

test('a recipe for every sfx id', () => {
  assert.deepEqual(Object.keys(SFX_RECIPES).sort(), [...SFX_IDS].sort());
});

// Longest allowed recipe per id; everything else is a short hit (0.6 s).
// The new ids use their exact lengths, so a recipe can only grow on purpose.
const MAX_DUR = {
  levelup: 1.2, bossIntro: 2.4, sweepCharge: 1.2, bomb: 1.6, bossDeath: 2.4, evolve: 1.4, revive: 1.1, eliteDeath: 0.9, chest: 1.1,
  sweep: 1.3, summon: 1, achievement: 1.2, victory: 2.6, defeat: 2.6, heal: 0.7,
  rumble: 1.8, inhale: 0.7, abyss: 4.6, eyeOpen: 1.5, skitter: 3.4, ink: 0.8, sink: 2.9, title: 2.6, // the scenes
};

test('recipe durations', () => {
  for (const [id, { dur }] of Object.entries(SFX_RECIPES)) {
    assert.ok(dur > 0, `${id} has no duration`);
    assert.ok(dur <= (MAX_DUR[id] ?? 0.6), `${id} lasts ${dur}s`);
  }
});

test('boss sounds exist as recipes and ids', () => {
  for (const id of ['bossIntro', 'sweepCharge', 'slam']) {
    assert.ok(SFX_IDS.includes(id), `${id} not in SFX_IDS`);
    assert.ok(SFX_RECIPES[id], `${id} has no recipe`);
  }
});

test('unlock survives a throwing AudioContext', async () => {
  class Broken {
    constructor() { throw new Error('no audio here'); }
  }
  const audio = createAudio(Broken);
  await assert.doesNotReject(audio.unlock());
  assert.doesNotThrow(() => audio.play('claw'));
  assert.equal(audio.ctx, null);
});

test('renderSfx makes one OfflineAudioContext per recipe, sized by its duration', async () => {
  const made = [];
  class FakeOAC {
    constructor(channels, length, rate) {
      made.push({ channels, length, rate });
      return new Proxy({
        sampleRate: rate,
        destination: stub(),
        startRendering: async () => ({ length }),
      }, { get: (t, k) => (k in t ? t[k] : stub()) });
    }
  }
  const sites = await renderSfx(8000, FakeOAC);
  assert.equal(made.length, SFX_IDS.length);
  assert.equal(sites.size, SFX_IDS.length);
  const longest = Math.max(...Object.values(SFX_RECIPES).map((r) => r.dur));
  for (const { channels, length, rate } of made) {
    assert.equal(channels, 1);
    assert.equal(rate, 8000);
    assert.ok(length > 0 && length <= Math.ceil(longest * 8000));
  }
});

// Records every node and connection, so a test can see how play() routed a sound.
function recordingContext({ panner }) {
  const log = [];
  const node = () => {
    const n = {
      gain: { value: 1 },
      pan: { value: 0 },
      playbackRate: { value: 1 },
      connect(to) { log.push({ from: n, to }); return to; },
      start() {},
    };
    return n;
  };
  class AC {
    constructor() {
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = { connect(to) { return to; } };
      this.resume = async () => {};
      this.createGain = node;
      this.createDynamicsCompressor = () => ({ ...node(), threshold: { value: 0 }, ratio: { value: 0 } });
      this.createBufferSource = node;
      if (panner) this.createStereoPanner = node;
    }
  }
  return { AC, log };
}

// A fake sfx bake, so unlock() gets buffers without Web Audio. Tone-only recipes (gem) bake under the stub;
// noise recipes throw on the stub's sampleRate, and renderSfx leaves them out.
function bakeWithStubs() {
  const saved = globalThis.OfflineAudioContext;
  globalThis.OfflineAudioContext = class { constructor() { return stub(); } };
  return () => { globalThis.OfflineAudioContext = saved; };
}

test('play with a pan routes the sound through a StereoPanner to the sfx bus', async () => {
  const restore = bakeWithStubs();
  try {
    const { AC, log } = recordingContext({ panner: true });
    const audio = createAudio(AC);
    await audio.unlock();
    audio.play('gem', 1, 0); // centre: straight to the bus, which is the source's target
    const bus = log.find((e) => e.from.buffer !== undefined && e.from.buffer !== null).to;
    log.length = 0;
    audio.play('gem', 1, 0.5);
    const toPanner = log.find((e) => e.from.buffer !== undefined && e.from.buffer !== null).to;
    assert.notEqual(toPanner, bus, 'the source goes to a panner, not the bus');
    assert.equal(toPanner.pan.value, 0.5);
    const fromPanner = log.find((e) => e.from === toPanner);
    assert.equal(fromPanner.to, bus, 'the panner feeds the same sfx bus');
  } finally {
    restore();
  }
});

test('play with a pan but no StereoPanner plays centred, without throwing', async () => {
  const restore = bakeWithStubs();
  try {
    const { AC, log } = recordingContext({ panner: false });
    const audio = createAudio(AC);
    await audio.unlock();
    log.length = 0;
    assert.doesNotThrow(() => audio.play('gem', 1, 0.5));
    const src = log.find((e) => e.from.buffer !== undefined && e.from.buffer !== null);
    assert.ok(src, 'the sound still plays');
    assert.equal(log.filter((e) => e.from !== src.from).length, 0, 'no extra node, straight to the bus');
  } finally {
    restore();
  }
});

test('unlock retries after a failure and closes the failed context', async () => {
  let built = 0;
  let closed = 0;
  class Flaky {
    constructor() {
      built++;
      const ctx = { sampleRate: 8000, destination: stub(), resume: async () => {}, close: () => { closed++; } };
      // The first context is built, then fails on its first node, so there is something to close.
      if (built === 1) ctx.createGain = () => { throw new Error('first attempt fails after building'); };
      return new Proxy(ctx, { get: (t, k) => (k in t ? t[k] : stub()) });
    }
  }
  // renderSfx reads the global OfflineAudioContext when none is passed; Node has none.
  const saved = globalThis.OfflineAudioContext;
  globalThis.OfflineAudioContext = class { constructor() { return stub(); } };
  try {
    const audio = createAudio(Flaky);
    await audio.unlock();
    await new Promise((r) => setTimeout(r, 0)); // close() runs as a microtask after the failure
    assert.equal(closed, 1);
    assert.equal(audio.ctx, null);
    await audio.unlock();
    assert.equal(built, 2);
    assert.ok(audio.ctx);
  } finally {
    globalThis.OfflineAudioContext = saved;
  }
});

test('a later gesture resumes a suspended context', async () => {
  let resumes = 0;
  let plain = null;
  class Suspended {
    constructor() {
      plain = {
        state: 'suspended',
        sampleRate: 8000,
        destination: stub(),
        close() {},
        resume() {
          resumes++;
          if (resumes === 1) return new Promise(() => {}); // the first gesture the browser ignores
          plain.state = 'running';
          return Promise.resolve();
        },
      };
      return new Proxy(plain, { get: (t, k) => (k in t ? t[k] : stub()) });
    }
  }
  const saved = globalThis.OfflineAudioContext;
  globalThis.OfflineAudioContext = class { constructor() { return stub(); } };
  try {
    const audio = createAudio(Suspended);
    const timeout = new Promise((r) => setTimeout(() => r('timeout'), 200));
    const first = await Promise.race([audio.unlock().then(() => 'done'), timeout]);
    assert.equal(first, 'done'); // the first unlock resolves even though resume() is still pending
    await audio.unlock();
    assert.equal(audio.ctx.state, 'running');
    assert.equal(resumes, 2);
  } finally {
    globalThis.OfflineAudioContext = saved;
  }
});

// A context that records what it is asked to do.
function fakeContext(log) {
  return class {
    constructor() {
      this.state = 'running';
      this.sampleRate = 48000;
      this.destination = {};
      const node = () => ({ gain: { value: 1 }, threshold: {}, ratio: {}, connect: (to) => to });
      this.createGain = node;
      this.createDynamicsCompressor = node;
    }
    suspend() { log.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
    resume() { log.push('resume'); this.state = 'running'; return Promise.resolve(); }
  };
}

test('sleep stops the sound of the whole game, and wake brings it back', () => {
  const log = [];
  const audio = createAudio(fakeContext(log));
  audio.sleep();
  audio.wake();
  assert.deepEqual(log, [], 'nothing to do before the first gesture');
  audio.unlock();
  log.length = 0;
  audio.wake();
  assert.deepEqual(log, [], 'a context that is not asleep is left alone');
  audio.sleep();
  audio.wake();
  assert.deepEqual(log, ['suspend', 'resume']);
});

test('sleep and wake never throw on a broken context', () => {
  const Broken = fakeContext([]);
  const audio = createAudio(class extends Broken {
    suspend() { throw new Error('x'); }
  });
  audio.unlock();
  assert.doesNotThrow(() => { audio.sleep(); audio.wake(); });
});

test('every sound has a target level', () => {
  assert.deepEqual(Object.keys(SFX_LEVELS).sort(), [...SFX_IDS].sort());
  for (const [id, db] of Object.entries(SFX_LEVELS)) assert.ok(db <= -8 && db >= -30, id);
});

test('gainFor brings the loudest tenth of a second to the target, and never past the ceiling', () => {
  const rate = 24000;
  const wave = (amp, hz) => Float32Array.from({ length: rate }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
  const quiet = gainFor(wave(0.01, 3000), rate, -20);
  const loud = gainFor(wave(0.1, 3000), rate, -20);
  assert.ok(Math.abs(quiet / loud - 10) < 0.01, 'ten times quieter, ten times the gain');
  assert.ok(Math.abs(20 * Math.log10((0.1 * loud) / Math.SQRT2) + 20) < 0.5, 'lands on the target');
  const blow = wave(0.5, 3000);
  level(blow, rate, 0);
  assert.ok(Math.max(...blow) <= 0.9, 'the ceiling');
  assert.ok(Math.max(...blow) > 0.7, 'and close to it');
  assert.equal(gainFor(new Float32Array(100), rate, -20), 1, 'silence is left alone');
});

test('recorded sounds exist and stand in for known ids', () => {
  assert.deepEqual(Object.keys(SFX_FILES).sort(), ['bossDeath', 'bossIntro', 'chest', 'eyeOpen', 'sweep']);
  for (const url of Object.values(SFX_FILES)) assert.ok(existsSync(new URL(`../${url}`, import.meta.url)), url);
});

test('a recorded sound takes the place of the synthesized one; a failed one leaves it', async () => {
  const buffers = new Map(Object.keys(SFX_FILES).map((id) => [id, `${id} synth`]));
  const ctx = { decodeAudioData: async (bytes) => `${bytes} file` };
  await loadSfxFiles(ctx, buffers, async (url) => {
    if (url === SFX_FILES.sweep) throw new Error('offline');
    return url;
  });
  assert.equal(buffers.get('sweep'), 'sweep synth');
  assert.equal(buffers.get('chest'), `${SFX_FILES.chest} file`);
  assert.equal(buffers.get('bossIntro'), `${SFX_FILES.bossIntro} file`);
});
