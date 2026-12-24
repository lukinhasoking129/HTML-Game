import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SFX_IDS } from '../src/audio/cues.js';
import { SFX_RECIPES, renderSfx } from '../src/audio/sfx.js';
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
const MAX_DUR = { levelup: 1.2, bossIntro: 1.6, sweepCharge: 1.2, bomb: 1.6 };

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
  for (const { channels, length, rate } of made) {
    assert.equal(channels, 1);
    assert.equal(rate, 8000);
    assert.ok(length > 0 && length <= 1.6 * 8000 + 1);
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
