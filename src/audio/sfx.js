// Synthesized sound effects. Each recipe is { dur, build(ctx) }: build() wires
// oscillators, noise and envelopes into ctx.destination of an OfflineAudioContext.
// Effects are baked once into AudioBuffers by renderSfx(), each at the level SFX_LEVELS gives it; nothing here touches world.rng.

const ATTACK = 0.003; // seconds; a fade-in shorter than 2 ms would click

// Quick rise, then a fall that is 20 dB down only near the end, so the sound is heard for most of its length.
function envelope(param, t, len, peak) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + ATTACK);
  param.exponentialRampToValueAtTime(peak * 0.1, t + len * 0.8);
  param.linearRampToValueAtTime(0, t + len);
}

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
  envelope(g.gain, t, len, peak);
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
  envelope(g.gain, t, len, peak);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + len);
}

// A sound that holds: it rises, stays and leaves. from is a pitch in Hz, or null for noise under a lowpass at filter Hz.
function held(ctx, { type = 'sine', from, to = from, t = 0, len, peak, rise = 0.05, fall = len * 0.4, filter = 4000, out = ctx.destination }) {
  const g = ctx.createGain();
  let src;
  if (from === null) {
    const f = ctx.createBiquadFilter();
    src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, len);
    f.type = 'lowpass';
    f.frequency.value = filter;
    src.connect(f).connect(g);
  } else {
    src = ctx.createOscillator();
    src.type = type;
    src.frequency.setValueAtTime(from, t);
    if (to !== from) src.frequency.exponentialRampToValueAtTime(to, t + len);
    src.connect(g);
  }
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + rise);
  g.gain.setValueAtTime(peak, t + len - fall);
  g.gain.linearRampToValueAtTime(0, t + len);
  g.connect(out);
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

  // Chest: the lid knocks open, then five bright notes climb (D, F, A, D, A: MIDI 74 to 93) into a shimmer.
  chest: {
    dur: 1.1,
    build(ctx) {
      noise(ctx, { len: 0.07, peak: 0.5, filter: 'bandpass', from: 700, q: 1.2 });
      tone(ctx, { from: 190, to: 110, len: 0.12, peak: 0.4 });
      [74, 77, 81, 86, 93].forEach((m, i) => {
        tone(ctx, { type: 'triangle', from: midiHz(m), t: 0.1 + i * 0.08, len: i === 4 ? 0.65 : 0.3, peak: 0.26 });
      });
      noise(ctx, { t: 0.42, len: 0.6, peak: 0.07, filter: 'bandpass', from: 5200, to: 7500, q: 2 });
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
      tone(ctx, { type: 'triangle', from: 210, to: 120, len: 0.12, peak: 0.2 }); // a small speaker plays only this part
      tone(ctx, { from: 90, to: 50, t: 0.22, len: 0.18, peak: 0.5 });
      tone(ctx, { type: 'triangle', from: 190, to: 110, t: 0.22, len: 0.12, peak: 0.16 });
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

  // The Matriarch's roar: a torn voice that swells, holds and sinks for 2.3 s. Three sawtooths and a breath of noise shake
  // at 29 Hz, are torn by distortion and leave through four throat resonances; the upper three reach a phone's speaker.
  bossIntro: {
    dur: 2.4,
    build(ctx) {
      const throat = ctx.createGain(); // everything sung goes through here, and the growl shakes it
      throat.gain.value = 0.6;
      const growl = ctx.createOscillator();
      const depth = ctx.createGain();
      growl.type = 'triangle';
      growl.frequency.setValueAtTime(34, 0);
      growl.frequency.linearRampToValueAtTime(29, 1.2);
      growl.frequency.linearRampToValueAtTime(17, 2.3);
      depth.gain.value = 0.4;
      growl.connect(depth).connect(throat.gain);
      growl.start(0);
      growl.stop(2.35);

      for (const [ratio, peak] of [[1, 0.5], [1.51, 0.3], [2.03, 0.26]]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(68 * ratio, 0);
        o.frequency.exponentialRampToValueAtTime(142 * ratio, 0.32);
        o.frequency.exponentialRampToValueAtTime(118 * ratio, 1.2);
        o.frequency.exponentialRampToValueAtTime(46 * ratio, 2.3);
        g.gain.value = peak;
        o.connect(g).connect(throat);
        o.start(0);
        o.stop(2.35);
      }
      noise(ctx, { len: 2.3, peak: 0.9, filter: 'bandpass', from: 1700, to: 500, q: 0.6, out: throat });

      const torn = ctx.createWaveShaper();
      const curve = new Float32Array(1025);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * 4);
      torn.curve = curve;
      const breath = ctx.createGain(); // the swell and the fall of the whole voice
      breath.gain.setValueAtTime(0.0001, 0);
      breath.gain.exponentialRampToValueAtTime(0.5, 0.1);
      breath.gain.linearRampToValueAtTime(1, 0.35);
      breath.gain.linearRampToValueAtTime(0.85, 1.2);
      breath.gain.linearRampToValueAtTime(0.3, 1.9);
      breath.gain.linearRampToValueAtTime(0, 2.38);
      throat.connect(torn).connect(breath);

      for (const [closed, open, q, level] of [[150, 190, 1, 0.21], [380, 720, 1.8, 0.54], [900, 1500, 2, 0.61], [2100, 2700, 2, 0.43]]) {
        const f = ctx.createBiquadFilter();
        const g = ctx.createGain();
        f.type = 'bandpass';
        f.Q.value = q;
        f.frequency.setValueAtTime(closed, 0);
        f.frequency.exponentialRampToValueAtTime(open, 0.4);
        f.frequency.exponentialRampToValueAtTime(closed * 0.8, 2.3);
        g.gain.value = level;
        breath.connect(f).connect(g).connect(ctx.destination);
      }
      tone(ctx, { from: 95, to: 32, len: 0.7, peak: 0.24 }); // the blow under its first moment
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
      g.gain.setValueAtTime(0.03, 0); // it swells with the pitch, up to the blow
      g.gain.exponentialRampToValueAtTime(0.3, 0.9);
      g.gain.linearRampToValueAtTime(0, 1.0);
      o.connect(g).connect(ctx.destination);
      o.start(0);
      lfo.start(0);
      o.stop(1.0);
      lfo.stop(1.0);
    },
  },

  // Slam: a low sine dropping 90 -> 35 Hz, a burst of broken floor and a short crack on top.
  slam: {
    dur: 0.6,
    build(ctx) {
      tone(ctx, { from: 90, to: 35, len: 0.6, peak: 0.4 });
      tone(ctx, { type: 'triangle', from: 260, to: 70, len: 0.35, peak: 0.4 });
      noise(ctx, { len: 0.5, peak: 0.55, filter: 'lowpass', from: 2400, to: 220, q: 0.8 });
      noise(ctx, { len: 0.05, peak: 0.4, filter: 'bandpass', from: 1200, q: 0.8 });
    },
  },

  // Bomb: a sharp crack, a deep sine falling 120 -> 28 Hz and a long rumble that closes down.
  bomb: {
    dur: 1.4,
    build(ctx) {
      noise(ctx, { len: 0.08, peak: 0.45, filter: 'lowpass', from: 5000, q: 0.7 });
      tone(ctx, { from: 120, to: 28, len: 1.1, peak: 0.42 });
      noise(ctx, { t: 0.03, len: 1.3, peak: 0.6, filter: 'lowpass', from: 2600, to: 90, q: 0.7 });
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
      tone(ctx, { from: 110, to: 24, len: 2.0, peak: 0.2 });
      tone(ctx, { type: 'sawtooth', from: 165, to: 55, len: 1.6, peak: 0.6, out: f }); // the part a phone's speaker can play
      noise(ctx, { len: 1.8, peak: 0.4, filter: 'lowpass', from: 2200, to: 150, q: 0.7 });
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

  // Her sweep: the gaze itself tearing across the arena, a buzzing beam that falls as it turns. As long as the sweep.
  sweep: {
    dur: 1.25,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      f.type = 'bandpass';
      f.Q.value = 1.4;
      f.frequency.setValueAtTime(2200, 0);
      f.frequency.exponentialRampToValueAtTime(700, 1.2);
      g.gain.setValueAtTime(0.0001, 0);
      g.gain.exponentialRampToValueAtTime(0.5, 0.03);
      g.gain.setValueAtTime(0.5, 0.95);
      g.gain.linearRampToValueAtTime(0, 1.22);
      f.connect(g).connect(ctx.destination);
      for (const hz of [146, 149, 293]) held(ctx, { type: 'sawtooth', from: hz, to: hz * 0.75, len: 1.24, peak: 0.4, out: f });
      held(ctx, { from: null, len: 1.24, peak: 0.5, out: f });
    },
  },

  // Her brood is called: a throaty double call that rises, over a stirring of the ground.
  summon: {
    dur: 1,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 2;
      f.frequency.setValueAtTime(500, 0);
      f.frequency.exponentialRampToValueAtTime(1300, 0.9);
      f.connect(ctx.destination);
      tone(ctx, { type: 'sawtooth', from: 130, to: 210, len: 0.4, peak: 0.5, out: f });
      tone(ctx, { type: 'sawtooth', from: 150, to: 290, t: 0.36, len: 0.6, peak: 0.6, out: f });
      noise(ctx, { len: 0.95, peak: 0.3, filter: 'lowpass', from: 300, to: 900, q: 0.8 });
    },
  },

  // The brood comes out: wet pops around her, one after the other.
  hatch: {
    dur: 0.55,
    build(ctx) {
      [320, 260, 410, 300, 370].forEach((hz, i) => {
        tone(ctx, { from: hz, to: hz * 2.1, t: i * 0.07, len: 0.12, peak: 0.3 });
        noise(ctx, { t: i * 0.07, len: 0.1, peak: 0.3, from: 900 + i * 180, to: 400, q: 1.5 });
      });
    },
  },

  // She sinks into the floor: earth closing over her, falling away.
  burrow: {
    dur: 0.6,
    build(ctx) {
      noise(ctx, { len: 0.6, peak: 0.6, filter: 'lowpass', from: 1100, to: 180, q: 1 });
      tone(ctx, { type: 'triangle', from: 170, to: 50, len: 0.55, peak: 0.45 });
      for (const t of [0.05, 0.17, 0.31]) noise(ctx, { t, len: 0.06, peak: 0.3, from: 1500, q: 2 });
    },
  },

  // A brood eye bursts: a wet pop.
  burst: {
    dur: 0.28,
    build(ctx) {
      tone(ctx, { from: 520, to: 130, len: 0.16, peak: 0.45 });
      noise(ctx, { len: 0.26, peak: 0.45, from: 1500, to: 450, q: 1.1 });
    },
  },

  // Healing: a soft open chord that blooms upward (D, A, D: MIDI 62, 69, 74).
  heal: {
    dur: 0.7,
    build(ctx) {
      [62, 69, 74].forEach((m, i) => tone(ctx, { type: 'triangle', from: midiHz(m), t: i * 0.09, len: 0.5, peak: 0.25 }));
      noise(ctx, { len: 0.5, peak: 0.06, from: 1800, to: 4200, q: 1 });
    },
  },

  // Magnet: a hum that bends up as every crystal starts to move.
  magnet: {
    dur: 0.6,
    build(ctx) {
      tone(ctx, { type: 'triangle', from: 160, to: 760, len: 0.58, peak: 0.35 });
      tone(ctx, { type: 'triangle', from: 163, to: 790, len: 0.58, peak: 0.3 });
      noise(ctx, { t: 0.1, len: 0.45, peak: 0.15, from: 800, to: 4500, q: 2 });
    },
  },

  // Achievement: two bells a fifth apart, then the octave (MIDI 74, 81, 86), left to ring.
  achievement: {
    dur: 1.2,
    build(ctx) {
      [74, 81, 86].forEach((m, i) => {
        tone(ctx, { from: midiHz(m), t: i * 0.13, len: 0.9, peak: 0.28 });
        tone(ctx, { from: midiHz(m) * 2.76, t: i * 0.13, len: 0.3, peak: 0.07 }); // the metal of the bell
      });
    },
  },

  // A purchase: two coins of Ichor and a low seal.
  buy: {
    dur: 0.45,
    build(ctx) {
      tone(ctx, { type: 'triangle', from: midiHz(81), len: 0.16, peak: 0.3 });
      tone(ctx, { type: 'triangle', from: midiHz(86), t: 0.09, len: 0.34, peak: 0.32 });
      tone(ctx, { from: 220, to: 110, t: 0.09, len: 0.2, peak: 0.3 });
    },
  },

  // Victory: the minor chord climbs and opens into the major one (D, A, D, F#: MIDI 50 to 78).
  victory: {
    dur: 2.6,
    build(ctx) {
      [50, 57, 62, 69].forEach((m, i) => tone(ctx, { type: 'triangle', from: midiHz(m), t: i * 0.16, len: 0.9, peak: 0.22 }));
      for (const m of [50, 62, 66, 69, 74, 78]) held(ctx, { type: 'triangle', from: midiHz(m), t: 0.72, len: 1.85, peak: 0.16 });
      noise(ctx, { t: 0.72, len: 1.2, peak: 0.08, from: 3000, to: 6000, q: 1 });
    },
  },

  // Defeat: three notes step down (F, Eb, D) onto a low fifth, as the abyss closes.
  defeat: {
    dur: 2.6,
    build(ctx) {
      [65, 63].forEach((m, i) => tone(ctx, { type: 'triangle', from: midiHz(m), t: i * 0.32, len: 0.55, peak: 0.3 }));
      for (const m of [38, 45, 50, 62]) held(ctx, { type: 'triangle', from: midiHz(m), to: midiHz(m) * 0.985, t: 0.64, len: 1.9, peak: 0.24 });
      noise(ctx, { t: 0.64, len: 1.8, peak: 0.16, filter: 'lowpass', from: 700, to: 150, q: 0.8 });
    },
  },

  // ---- The scenes ----

  // The ground shakes and cracks.
  rumble: {
    dur: 1.8,
    build(ctx) {
      held(ctx, { from: null, len: 1.75, peak: 0.7, filter: 320 });
      held(ctx, { type: 'triangle', from: 62, to: 44, len: 1.75, peak: 0.4 });
      for (const [t, hz] of [[0.2, 1500], [0.42, 2100], [0.55, 1200], [0.95, 1800], [1.02, 2600], [1.4, 1300]]) noise(ctx, { t, len: 0.09, peak: 0.6, from: hz, to: hz * 0.6, q: 1.6 });
    },
  },

  // She draws the air in before the blast.
  inhale: {
    dur: 0.7,
    build(ctx) {
      const src = ctx.createBufferSource();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      src.buffer = noiseBuffer(ctx, 0.7);
      f.type = 'bandpass';
      f.Q.value = 1.3;
      f.frequency.setValueAtTime(350, 0);
      f.frequency.exponentialRampToValueAtTime(2600, 0.62);
      g.gain.setValueAtTime(0.02, 0);
      g.gain.exponentialRampToValueAtTime(0.8, 0.6);
      g.gain.linearRampToValueAtTime(0, 0.68);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(0);
    },
  },

  // The abyss breathes: a wide, slightly sour chord (D, A, D, Eb) that swells and leaves.
  abyss: {
    dur: 4.6,
    build(ctx) {
      for (const [m, peak] of [[38, 0.5], [45, 0.34], [50, 0.3], [50.12, 0.3], [63, 0.1], [57, 0.16]]) held(ctx, { type: 'triangle', from: midiHz(m), len: 4.5, peak, rise: 1.8, fall: 1.9 });
      held(ctx, { from: null, len: 4.5, peak: 0.22, rise: 2, fall: 1.9, filter: 500 });
    },
  },

  // The great eye opens: wet lids, then a deep bell under a rising shine.
  eyeOpen: {
    dur: 1.5,
    build(ctx) {
      noise(ctx, { len: 0.32, peak: 0.5, from: 420, to: 1500, q: 2.4 });
      tone(ctx, { from: 240, to: 520, t: 0.05, len: 0.18, peak: 0.25 });
      tone(ctx, { type: 'triangle', from: midiHz(50), t: 0.25, len: 1.2, peak: 0.45 });
      tone(ctx, { from: midiHz(50) * 2.4, t: 0.25, len: 0.9, peak: 0.16 });
      held(ctx, { from: midiHz(74), to: midiHz(75), t: 0.25, len: 1.2, peak: 0.12, rise: 0.4, fall: 0.6 });
    },
  },

  // The horde crawls: dozens of dry legs, near and far, swelling and passing.
  skitter: {
    dur: 3.4,
    build(ctx) {
      for (let i = 0; i < 64; i++) {
        const at = i / 64;
        const hz = 1100 + ((i * 617) % 2300);
        noise(ctx, { t: 0.04 + at * 3.1 + ((i * 37) % 11) * 0.006, len: 0.05, peak: 0.12 + 0.4 * Math.sin(Math.PI * at) * (0.5 + ((i * 7) % 5) / 8), from: hz, q: 4 });
      }
      held(ctx, { from: null, len: 3.3, peak: 0.16, rise: 1.4, fall: 1.4, filter: 420 });
    },
  },

  // Ink floods the picture: a wet sweep of noise.
  ink: {
    dur: 0.8,
    build(ctx) {
      noise(ctx, { len: 0.78, peak: 0.5, filter: 'lowpass', from: 2600, to: 220, q: 1.6 });
      tone(ctx, { from: 260, to: 70, len: 0.6, peak: 0.3 });
    },
  },

  // The mother-eye sinks: a long moan that slides down.
  sink: {
    dur: 2.9,
    build(ctx) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 4;
      f.frequency.setValueAtTime(1100, 0);
      f.frequency.exponentialRampToValueAtTime(260, 2.8);
      f.connect(ctx.destination);
      held(ctx, { type: 'sawtooth', from: 196, to: 65, len: 2.85, peak: 0.32, rise: 0.3, fall: 1.4, out: f });
      held(ctx, { type: 'sawtooth', from: 199, to: 64, len: 2.85, peak: 0.32, rise: 0.3, fall: 1.4, out: f });
      held(ctx, { from: null, len: 2.85, peak: 0.25, rise: 0.4, fall: 1.4, filter: 380 });
    },
  },

  // A title lands: a deep blow and an open chord that rings (D, A, D, F).
  title: {
    dur: 2.6,
    build(ctx) {
      tone(ctx, { from: 120, to: 36, len: 0.9, peak: 0.6 });
      noise(ctx, { len: 0.3, peak: 0.4, filter: 'lowpass', from: 2400, to: 300, q: 0.8 });
      [38, 45, 50, 62, 65].forEach((m) => tone(ctx, { type: 'triangle', from: midiHz(m), t: 0.02, len: 2.5, peak: 0.24 }));
    },
  },
};

// Recorded sounds that take the place of a recipe above, already at their level. The recipe plays until the file arrives, or if it never does.
export const SFX_FILES = {
  bossIntro: 'assets/sfx/roar.mp3',
  bossDeath: 'assets/sfx/matriarch-death.mp3',
  sweep: 'assets/sfx/sweep.mp3',
  chest: 'assets/sfx/chest.mp3',
  eyeOpen: 'assets/sfx/eye.mp3',
};

// Puts each file that loads into buffers (id -> AudioBuffer). It never rejects.
export function loadSfxFiles(ctx, buffers, load) {
  return Promise.all(Object.entries(SFX_FILES).map(async ([id, url]) => {
    try {
      buffers.set(id, await ctx.decodeAudioData(await load(url)));
    } catch {
      // The synthesized one stays.
    }
  }));
}

// How loud each sound is: its loudest tenth of a second, in dB, without the lows a small speaker cannot play.
// What sounds all the time sits low; what happens once, or warns, sits high.
export const SFX_LEVELS = {
  claw: -18, beam: -16, lash: -17, nova: -15, pool: -18, orbit: -17, harpoon: -17, brood: -18, burst: -18,
  impact: -23, death: -19, eliteDeath: -14, gem: -20, pickup: -16, heal: -14, magnet: -14, chest: -12,
  levelup: -14, evolve: -12, revive: -13, hurt: -13, heart: -18, spit: -20, bomb: -10,
  bossIntro: -11, sweepCharge: -16, sweep: -13, lock: -15, slam: -12, summon: -14, hatch: -15, burrow: -14, bossDeath: -9,
  click: -22, focus: -27, buy: -15, achievement: -14, victory: -12, defeat: -13,
  rumble: -14, inhale: -14, abyss: -17, eyeOpen: -14, skitter: -18, ink: -17, sink: -15, title: -12,
};

const CEILING = 0.9; // no sound peaks above this
const PUSH = 1.8;    // a heavy blow may ask for this much more than the ceiling: its peaks are rounded off, not cut
const LOW_CUT = 250; // Hz

// The gain that brings a rendered sound to its level, within reach of the ceiling.
export function gainFor(data, sampleRate, db) {
  const n = Math.max(1, Math.round(sampleRate / 10));
  const a = Math.exp((-2 * Math.PI * LOW_CUT) / sampleRate);
  const high = new Float32Array(data.length);
  let y = 0;
  let last = 0;
  let sum = 0;
  let loudest = 0;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    y = a * (y + data[i] - last);
    last = data[i];
    high[i] = y;
    sum += y * y - (i >= n ? high[i - n] ** 2 : 0);
    loudest = Math.max(loudest, sum);
    peak = Math.max(peak, Math.abs(data[i]));
  }
  if (loudest <= 0 || peak <= 0) return 1;
  return Math.min(10 ** (db / 20) / Math.sqrt(loudest / n), (CEILING * PUSH) / peak);
}

// Scales data in place; when the result would pass the ceiling, the whole wave bends toward it.
export function level(data, sampleRate, db) {
  const gain = gainFor(data, sampleRate, db);
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] *= gain;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  if (peak <= CEILING) return;
  for (let i = 0; i < data.length; i++) data[i] = CEILING * Math.tanh(data[i] / CEILING);
}

// Bakes every recipe at sampleRate. A recipe that fails is left out; the others still render.
export function renderSfx(sampleRate, OAC = globalThis.OfflineAudioContext) {
  return Promise.all(Object.entries(SFX_RECIPES).map(async ([id, { dur, build }]) => {
    try {
      const ctx = new OAC(1, Math.ceil(dur * sampleRate), sampleRate);
      build(ctx);
      const buffer = await ctx.startRendering();
      try {
        level(buffer.getChannelData(0), buffer.sampleRate, SFX_LEVELS[id]);
      } catch {
        // The sound plays as it was made.
      }
      return [id, buffer];
    } catch {
      return null;
    }
  })).then((entries) => new Map(entries.filter(Boolean)));
}
