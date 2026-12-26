import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { TRACKS, loopPosition, createSoundtrack } from '../src/audio/soundtrack.js';

// A context whose clock the test moves, and a generated score that only records what it is asked to do.
function setup({ tracks = TRACKS, fail = [] } = {}) {
  const sources = [];
  const gains = [];
  const param = (v = 0) => ({
    value: v,
    cancelScheduledValues() {},
    setValueAtTime(x) { this.value = x; },
    linearRampToValueAtTime(x, t) { this.value = x; (this.ramps ??= []).push([x, t]); },
  });
  const ctx = {
    currentTime: 0,
    createGain: () => { const g = { gain: param(1), connect(to) { this.to = to; } }; gains.push(g); return g; },
    createBufferSource: () => {
      const s = { buffer: null, loop: false, stopped: false, connect() {}, start(t, offset) { this.offset = offset; }, stop() { this.stopped = true; } };
      sources.push(s);
      return s;
    },
    decodeAudioData: async (bytes) => ({ id: bytes.id }),
  };
  const synth = {
    on: false, minute: null, boss: null, starts: 0,
    start() { this.on = true; this.starts++; },
    stop() { this.on = false; },
    setMinute(m) { this.minute = m; },
    setBoss(b) { this.boss = b; },
    duck() {},
  };
  const asked = [];
  const load = async (url) => {
    asked.push(url);
    if (fail.some((id) => url.includes(id))) throw new Error('offline');
    return { id: url.match(/boss|menu|run/)[0] };
  };
  const dest = {};
  const music = createSoundtrack(ctx, dest, { tracks, load, synth });
  const out = () => gains.find((g) => g.to === dest); // the one door to the speakers
  const playing = () => sources.filter((s) => !s.stopped).map((s) => s.buffer.id);
  return { ctx, music, synth, sources, asked, playing, out };
}
const settle = () => new Promise((resolve) => { setImmediate(resolve); });

test('the files exist and each loop is inside sane bounds', () => {
  for (const track of Object.values(TRACKS)) {
    assert.ok(existsSync(new URL(`../${track.url}`, import.meta.url)), track.url);
    assert.ok(track.loopStart > 0 && track.loopEnd - track.loopStart > 60, track.url);
    assert.ok(track.gain > 0 && track.gain <= 1, track.url);
  }
});

test('the position wraps inside the loop, and the opening plays only once', () => {
  const track = { loopStart: 10, loopEnd: 30 };
  assert.equal(loopPosition(track, 5), 5);
  assert.equal(loopPosition(track, 29), 29);
  assert.equal(loopPosition(track, 30), 10);
  assert.equal(loopPosition(track, 75), 15);
});

test('without a menu track the title plays the generated music, and a run plays its track', async () => {
  const { music, synth, playing } = setup({ tracks: { run: TRACKS.run, boss: TRACKS.boss } });
  music.start();
  await settle();
  assert.equal(synth.on, true);
  assert.deepEqual(playing(), []);
  music.stop(0.3);
  music.setRun(true);
  music.start();
  assert.equal(synth.on, false);
  assert.deepEqual(playing(), ['run']);
  music.setRun(false);
  assert.equal(synth.on, true, 'back at the title');
  assert.deepEqual(playing(), []);
});

test('the source loops between the two marks of its track', async () => {
  const { music, sources } = setup();
  music.setRun(true);
  music.start();
  await settle();
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);
  assert.equal(sources[0].loopStart, TRACKS.run.loopStart);
  assert.equal(sources[0].loopEnd, TRACKS.run.loopEnd);
});

test('the boss track replaces the run track, which goes on later from where it was', async () => {
  const { ctx, music, sources, playing } = setup();
  music.setRun(true);
  music.start();
  await settle();
  music.setMinute(7);
  await settle();
  ctx.currentTime = 40;
  music.setBoss(true);
  assert.deepEqual(playing(), ['boss']);
  const n = sources.length;
  music.setBoss(true);
  assert.equal(sources.length, n, 'called every frame, starts once');
  ctx.currentTime = 100;
  music.setBoss(false);
  assert.deepEqual(playing(), ['run']);
  assert.equal(sources.at(-1).offset, 40);
});

test('the boss track is fetched only when the fight is near, and once', async () => {
  const { music, asked } = setup();
  music.setRun(true);
  music.start();
  await settle();
  music.setMinute(2);
  assert.deepEqual(asked, [TRACKS.menu.url, TRACKS.run.url]);
  music.setMinute(5);
  music.setMinute(5.1);
  music.setMinute(5.2);
  assert.deepEqual(asked, [TRACKS.menu.url, TRACKS.run.url, TRACKS.boss.url]);
});

test('a track that does not load leaves the generated music on, without asking every frame', async () => {
  const { music, synth, asked, playing } = setup({ fail: ['menu', 'run', 'boss'] });
  music.setRun(true);
  music.start();
  await settle();
  music.setMinute(6);
  music.setBoss(true);
  await settle();
  music.setMinute(6.1);
  await settle();
  assert.deepEqual(playing(), []);
  assert.equal(synth.on, true);
  assert.equal(synth.minute, 6.1);
  assert.equal(synth.boss, true);
  assert.equal(asked.length, 3);
});

test('a track that arrives late takes over from the generated music', async () => {
  const { music, synth, playing } = setup();
  music.setRun(true);
  music.start();
  assert.equal(synth.on, true);
  await settle();
  assert.equal(synth.on, false);
  assert.deepEqual(playing(), ['run']);
});

test('stop silences the track, and a new run starts it from the beginning', async () => {
  const { ctx, music, synth, sources, playing } = setup();
  music.setRun(true);
  music.start();
  await settle();
  ctx.currentTime = 50;
  music.stop(0.4);
  music.setMinute(1);
  music.setBoss(false);
  assert.deepEqual(playing(), []);
  assert.equal(synth.on, false);
  music.start();
  assert.deepEqual(playing(), ['run']);
  assert.equal(sources.at(-1).offset, 0);
});

test('dip lowers all the music for a moment and brings it back', async () => {
  const { ctx, music, out } = setup();
  music.setRun(true);
  music.start();
  await settle();
  ctx.currentTime = 10;
  music.dip(1.5);
  const [down, hold, back] = out().gain.ramps;
  assert.ok(down[0] < 0.5 && down[1] < 10.2, 'down at once');
  assert.deepEqual([hold[0], hold[1]], [down[0], 11.5]);
  assert.equal(back[0], 1);
  assert.ok(back[1] > 11.5);
});

test('the menu track plays at the title and gives way to the run', async () => {
  const { music, synth, playing } = setup();
  music.start();
  await settle();
  assert.deepEqual(playing(), ['menu']);
  assert.equal(synth.on, false);
  music.stop(0.3);
  music.setRun(true);
  music.start();
  assert.deepEqual(playing(), ['run']);
  music.setRun(false);
  assert.deepEqual(playing(), ['menu']);
});

test('with no tracks the generated music plays everywhere', async () => {
  const { music, synth, asked } = setup({ tracks: {} });
  music.setRun(true);
  music.start();
  music.setMinute(6);
  music.setBoss(true);
  await settle();
  assert.equal(synth.on, true);
  assert.equal(synth.boss, true);
  assert.deepEqual(asked, []);
});

test('only two tracks stay in memory: the menu one leaves for the boss, and the boss one leaves at the title', async () => {
  const { music, asked, playing } = setup();
  const count = (id) => asked.filter((url) => url === TRACKS[id].url).length;
  music.setRun(true);
  music.start();
  await settle();
  music.setMinute(5);
  await settle();
  assert.equal(count('menu'), 1);
  music.stop(0.4); // the run is over: the menu track comes back while the result is on screen
  await settle();
  assert.equal(count('menu'), 2);
  music.setRun(false);
  music.start();
  assert.deepEqual(playing(), ['menu']);
  music.stop(0.3);
  music.setRun(true);
  music.start();
  music.setMinute(5);
  await settle();
  assert.equal(count('boss'), 2);
  assert.equal(count('run'), 1);
});

test('a track still loading is not asked for twice; one that failed is asked for again on the next start', async () => {
  const { music, asked } = setup();
  music.setRun(false); // as the game does when the sound unlocks
  music.start();
  await settle();
  assert.deepEqual(asked, [TRACKS.menu.url, TRACKS.run.url]);

  const offline = setup({ fail: ['menu', 'run'] });
  offline.music.start();
  await settle();
  offline.music.stop(0.3);
  offline.music.start();
  assert.equal(offline.asked.filter((url) => url === TRACKS.run.url).length, 2);
});
