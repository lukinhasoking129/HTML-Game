// Synthesized sound effects. Each recipe is { dur, build(ctx) }: build() wires
// oscillators, noise and envelopes into ctx.destination of an OfflineAudioContext.
// Effects are baked once into AudioBuffers by renderSfx(); nothing here touches world.rng.

const ATTACK = 0.003; // seconds; a fade-in shorter than 2 ms would click

// Deterministic white noise, so a baked effect sounds the same on every load.
function noiseBuffer(ctx, len) {
  const n = Math.ceil(len * ctx.sampleRate);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return buf;
}

// Sine or square with an exponential glide from -> to and an attack/decay envelope.
function tone(ctx, { type = 'sine', from, to = from, t = 0, len, peak, out = ctx.destination }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + ATTACK);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len);
}

// Filtered noise burst with an envelope; the filter frequency can glide too.
function noise(ctx, { t = 0, len, peak, filter = 'bandpass', from, to = from, q = 1, out = ctx.destination }) {
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noiseBuffer(ctx, len);
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  if (to !== from) f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + ATTACK);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + len);
}

const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

export const SFX_RECIPES = {
  // Claw swipe: a bandpassed noise whoosh falling in pitch.
  claw: {
    dur: 0.25,
    build(ctx) {
      noise(ctx, { len: 0.2, peak: 0.5, from: 2400, to: 500, q: 1.2 });
    },
  },

  // Beam: high sine with a slow vibrato, held for a moment.
  beam: {
    dur: 0.5,
    build(ctx) {
      const o = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoDepth = ctx.createGain();
      const g = ctx.createGain();
      o.frequency.value = 880;
      lfo.frequency.value = 12;
      lfoDepth.gain.value = 14;
      lfo.connect(lfoDepth).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.exponentialRampToValueAtTime(0.35, ATTACK);
      g.gain.setValueAtTime(0.35, 0.36);
      g.gain.exponentialRampToValueAtTime(0.0001, 0.48);
      o.connect(g).connect(ctx.destination);
      o.start(0);
      lfo.start(0);
      o.stop(0.48);
      lfo.stop(0.48);
    },
  },

  // Hit: a short noise crack over a low falling sine.
  impact: {
    dur: 0.15,
    build(ctx) {
      noise(ctx, { len: 0.04, peak: 0.35, filter: 'lowpass', from: 1800, q: 0.7 });
      tone(ctx, { from: 140, to: 60, len: 0.15, peak: 0.4 });
    },
  },

  // Kill: a low sine dropping away, with a rumble of noise. The game passes rate 0.7 for big ones.
  death: {
    dur: 0.55,
    build(ctx) {
      tone(ctx, { from: 220, to: 55, len: 0.5, peak: 0.5 });
      noise(ctx, { len: 0.3, peak: 0.25, filter: 'lowpass', from: 900, q: 0.7 });
    },
  },

  // Crystal: a bell-like sine near 1.3 kHz with a quiet octave overtone.
  gem: {
    dur: 0.35,
    build(ctx) {
      tone(ctx, { from: 1318, len: 0.35, peak: 0.4 });
      tone(ctx, { from: 2637, len: 0.2, peak: 0.12 });
    },
  },

  // Level up: four-note arpeggio, D minor (D, F, A, D: MIDI 62, 65, 69, 74).
  levelup: {
    dur: 0.9,
    build(ctx) {
      [62, 65, 69, 74].forEach((m, i) => {
        tone(ctx, { type: 'triangle', from: midiHz(m), t: i * 0.12, len: 0.3, peak: 0.22 });
      });
    },
  },

  // Hero hurt: a square wave falling low, softened by a lowpass.
  hurt: {
    dur: 0.25,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900;
      f.connect(ctx.destination);
      tone(ctx, { type: 'square', from: 220, to: 90, len: 0.22, peak: 0.25, out: f });
    },
  },

  // Chest: two bright triangle tones, the second a little later.
  chest: {
    dur: 0.45,
    build(ctx) {
      tone(ctx, { type: 'triangle', from: 880, len: 0.2, peak: 0.3 });
      tone(ctx, { type: 'triangle', from: 1320, t: 0.1, len: 0.35, peak: 0.3 });
    },
  },

  // Spitter shot: a wet bandpassed splat with a small low thump.
  spit: {
    dur: 0.3,
    build(ctx) {
      noise(ctx, { len: 0.28, peak: 0.5, from: 900, to: 500, q: 3 });
      tone(ctx, { from: 300, to: 180, len: 0.12, peak: 0.2 });
    },
  },

  // Pickup: a quick sine sweeping up.
  pickup: {
    dur: 0.2,
    build(ctx) {
      tone(ctx, { from: 500, to: 1400, len: 0.18, peak: 0.45 });
    },
  },

  // Heart: two low thumps, "tum-tum".
  heart: {
    dur: 0.5,
    build(ctx) {
      tone(ctx, { from: 90, to: 50, len: 0.18, peak: 0.6 });
      tone(ctx, { from: 90, to: 50, t: 0.22, len: 0.18, peak: 0.5 });
    },
  },

  // Button click: a very short high tick.
  click: {
    dur: 0.05,
    build(ctx) {
      tone(ctx, { from: 1600, to: 1200, len: 0.03, peak: 0.5 });
    },
  },

  // Keyboard focus: a softer, higher tick than click.
  focus: {
    dur: 0.06,
    build(ctx) {
      tone(ctx, { from: 2400, len: 0.05, peak: 0.3 });
    },
  },

  // Boss roar: a low sawtooth falling 110 -> 45 Hz through a lowpass that opens and closes, over low noise.
  bossIntro: {
    dur: 1.5,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 4;
      f.frequency.setValueAtTime(150, 0);
      f.frequency.exponentialRampToValueAtTime(700, 0.6);
      f.frequency.exponentialRampToValueAtTime(150, 1.5);
      f.connect(ctx.destination);
      tone(ctx, { type: 'sawtooth', from: 110, to: 45, len: 1.5, peak: 0.35, out: f });
      noise(ctx, { len: 1.2, peak: 0.25, filter: 'lowpass', from: 300, q: 0.7 });
    },
  },

  // Her aim locks: two hard bone clicks, the second one higher.
  lock: {
    dur: 0.26,
    build(ctx) {
      noise(ctx, { len: 0.03, peak: 0.5, filter: 'bandpass', from: 2600, q: 1.5 });
      tone(ctx, { type: 'triangle', from: 620, to: 560, len: 0.08, peak: 0.5 });
      noise(ctx, { t: 0.085, len: 0.03, peak: 0.55, filter: 'bandpass', from: 3400, q: 1.5 });
      tone(ctx, { type: 'triangle', from: 990, to: 930, t: 0.085, len: 0.16, peak: 0.6 });
    },
  },

  // Sweep charge: a sawtooth rising 200 -> 900 Hz while its vibrato speeds up.
  sweepCharge: {
    dur: 1.0,
    build(ctx) {
      const o = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(200, 0);
      o.frequency.exponentialRampToValueAtTime(900, 1.0);
      lfo.frequency.setValueAtTime(4, 0);
      lfo.frequency.exponentialRampToValueAtTime(22, 1.0);
      depth.gain.value = 25;
      lfo.connect(depth).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.exponentialRampToValueAtTime(0.25, ATTACK);
      g.gain.exponentialRampToValueAtTime(0.0001, 1.0);
      o.connect(g).connect(ctx.destination);
      o.start(0);
      lfo.start(0);
      o.stop(1.0);
      lfo.stop(1.0);
    },
  },

  // Slam: a low sine dropping 90 -> 35 Hz, with a short noise crack on top.
  slam: {
    dur: 0.6,
    build(ctx) {
      tone(ctx, { from: 90, to: 35, len: 0.6, peak: 0.6 });
      noise(ctx, { len: 0.05, peak: 0.4, filter: 'bandpass', from: 1200, q: 0.8 });
    },
  },

  // Bomb: a sharp crack, a deep sine falling 120 -> 28 Hz and a long rumble that closes down.
  bomb: {
    dur: 1.4,
    build(ctx) {
      noise(ctx, { len: 0.08, peak: 0.45, filter: 'lowpass', from: 5000, q: 0.7 });
      tone(ctx, { from: 120, to: 28, len: 1.1, peak: 0.6 });
      noise(ctx, { t: 0.03, len: 1.3, peak: 0.35, filter: 'lowpass', from: 1400, to: 90, q: 0.7 });
    },
  },

  // Lash: a tentacle whip, a bandpass whoosh rising 700 -> 3200 Hz, a tiny crack at its end and a soft low body.
  lash: {
    dur: 0.22,
    build(ctx) {
      noise(ctx, { len: 0.09, peak: 0.5, filter: 'bandpass', from: 700, to: 3200, q: 1.5 });
      noise(ctx, { t: 0.09, len: 0.02, peak: 0.4, filter: 'bandpass', from: 3500, q: 2 });
      tone(ctx, { from: 160, to: 90, len: 0.12, peak: 0.16 });
    },
  },

  // Nova: a deep thud falling 150 -> 45 Hz, under a wet wave of noise closing from 1600 to 200 Hz.
  nova: {
    dur: 0.5,
    build(ctx) {
      tone(ctx, { from: 150, to: 45, len: 0.35, peak: 0.28 });
      noise(ctx, { len: 0.5, peak: 0.24, filter: 'lowpass', from: 1600, to: 200, q: 0.8 });
    },
  },

  // Pool: bubbles, three short sines rising in turn, over a low murmur of noise.
  pool: {
    dur: 0.45,
    build(ctx) {
      tone(ctx, { from: 180, to: 320, t: 0, len: 0.14, peak: 0.13 });
      tone(ctx, { from: 140, to: 260, t: 0.1, len: 0.14, peak: 0.13 });
      tone(ctx, { from: 210, to: 380, t: 0.19, len: 0.14, peak: 0.13 });
      noise(ctx, { len: 0.45, peak: 0.08, filter: 'lowpass', from: 400, q: 0.7 });
    },
  },

  // Orbit: bone shards, three dry high ticks and a short breath of air after them.
  orbit: {
    dur: 0.35,
    build(ctx) {
      noise(ctx, { t: 0, len: 0.045, peak: 0.9, filter: 'bandpass', from: 2000, q: 4 });
      noise(ctx, { t: 0.08, len: 0.045, peak: 0.9, filter: 'bandpass', from: 2600, q: 4 });
      noise(ctx, { t: 0.16, len: 0.045, peak: 0.9, filter: 'bandpass', from: 3200, q: 4 });
      noise(ctx, { t: 0.2, len: 0.15, peak: 0.22, filter: 'bandpass', from: 1500, to: 800, q: 1 });
    },
  },

  // Harpoon: a bone clack as it leaves the hand, and a long whistle that falls as it flies.
  harpoon: {
    dur: 0.4,
    build(ctx) {
      noise(ctx, { len: 0.03, peak: 0.55, filter: 'bandpass', from: 2200, q: 3 });
      noise(ctx, { t: 0.02, len: 0.34, peak: 0.3, filter: 'bandpass', from: 2800, to: 700, q: 3 });
      tone(ctx, { from: 210, to: 110, len: 0.14, peak: 0.2 });
    },
  },

  // Brood: three wet blips, each a little higher, as the eyes slip out.
  brood: {
    dur: 0.36,
    build(ctx) {
      tone(ctx, { from: 260, to: 520, t: 0, len: 0.1, peak: 0.16 });
      tone(ctx, { from: 330, to: 640, t: 0.07, len: 0.1, peak: 0.15 });
      tone(ctx, { from: 400, to: 780, t: 0.14, len: 0.12, peak: 0.14 });
      noise(ctx, { len: 0.22, peak: 0.12, filter: 'lowpass', from: 900, to: 400, q: 0.8 });
    },
  },

  // Elite death: a fall 180 -> 38 Hz, a bone snap at the start and a short sawtooth snarl through a closing lowpass.
  eliteDeath: {
    dur: 0.9,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 800;
      f.connect(ctx.destination);
      tone(ctx, { from: 180, to: 38, len: 0.6, peak: 0.36 });
      noise(ctx, { len: 0.03, peak: 0.22, filter: 'bandpass', from: 2800, q: 1.5 });
      tone(ctx, { type: 'sawtooth', from: 70, to: 55, t: 0.12, len: 0.6, peak: 0.45, out: f });
    },
  },

  // Boss death: the climax. A bone snap, a sine falling 110 -> 24 Hz for 2 s, a roar through a lowpass that
  // closes, a long noise that fades, and an open D chord (MIDI 38, 45, 50) on a soft triangle at 1.4 s.
  bossDeath: {
    dur: 2.4,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 3;
      f.frequency.setValueAtTime(2000, 0);
      f.frequency.exponentialRampToValueAtTime(200, 1.6);
      f.connect(ctx.destination);
      noise(ctx, { len: 0.04, peak: 0.18, filter: 'bandpass', from: 2200, q: 1.2 });
      tone(ctx, { from: 110, to: 24, len: 2.0, peak: 0.3 });
      tone(ctx, { type: 'sawtooth', from: 165, to: 55, len: 1.6, peak: 0.42, out: f }); // the part a phone's speaker can play
      noise(ctx, { len: 1.8, peak: 0.1, filter: 'lowpass', from: 600, to: 90, q: 0.7 });
      [38, 45, 50].forEach((m) => {
        tone(ctx, { type: 'triangle', from: midiHz(m), t: 1.4, len: 0.95, peak: 0.2 });
      });
    },
  },

  // Evolve: five notes climbing D, A, D, F, D (MIDI 50, 57, 62, 65, 74) on soft triangles, over a low sine that swells,
  // and a bright D at the end.
  evolve: {
    dur: 1.4,
    build(ctx) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = midiHz(38);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.exponentialRampToValueAtTime(0.12, 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, 1.4);
      o.connect(g).connect(ctx.destination);
      o.start(0);
      o.stop(1.4);
      [50, 57, 62, 65, 74].forEach((m, i) => {
        tone(ctx, { type: 'triangle', from: midiHz(m), t: i * 0.14, len: 0.6, peak: 0.19 });
      });
      tone(ctx, { type: 'triangle', from: midiHz(86), t: 1.1, len: 0.28, peak: 0.14 });
    },
  },

  // Revive: a double heartbeat, a rising breath of noise, then a soft D-A fifth (MIDI 50, 57).
  revive: {
    dur: 1.1,
    build(ctx) {
      tone(ctx, { from: 90, to: 50, len: 0.18, peak: 0.3 });
      tone(ctx, { from: 90, to: 50, t: 0.22, len: 0.18, peak: 0.26 });
      noise(ctx, { t: 0.4, len: 0.6, peak: 0.2, filter: 'bandpass', from: 300, to: 2200, q: 0.8 });
      tone(ctx, { from: midiHz(50), t: 0.6, len: 0.45, peak: 0.1 });
      tone(ctx, { from: midiHz(57), t: 0.6, len: 0.45, peak: 0.1 });
    },
  },
};

// Bakes every recipe at sampleRate. A recipe that fails is left out; the others still render.
export function renderSfx(sampleRate, OAC = globalThis.OfflineAudioContext) {
  return Promise.all(Object.entries(SFX_RECIPES).map(async ([id, { dur, build }]) => {
    try {
      const ctx = new OAC(1, Math.ceil(dur * sampleRate), sampleRate);
      build(ctx);
      return [id, await ctx.startRendering()];
    } catch {
      return null;
    }
  })).then((entries) => new Map(entries.filter(Boolean)));
}
