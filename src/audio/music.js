// Generated dark music: a sequencer on Web Audio with four intensity layers.
// The pure part (scale, layers, melody, pitch) is tested with node --test; the
// audio part only runs in the browser and never throws into the game.

export const SCALE = [62, 63, 65, 67, 69, 70, 72]; // D dorian/phrygian-ish set, MIDI
export const BPM = 100;
export const LAYERS = [
  { id: 'drone', from: 0 },
  { id: 'arp', from: 1 },
  { id: 'perc', from: 3 },
  { id: 'high', from: 6 },
];

const STEP = 60 / BPM / 4;     // sixteenth note: 0.15 s
const BAR_STEPS = 16;
const PHRASE_STEPS = 64;       // four bars before the melody repeats
const LOOKAHEAD = 0.1;         // seconds scheduled ahead of ctx.currentTime
const TICK_MS = 25;
const FADE_IN = 2;             // seconds for a layer to enter or leave
const DUCK_LEVEL = 0.35;
const DUCK_TIME = 0.3;
const LEVEL = { drone: 0.2, arp: 0.16, perc: 0.14, high: 0.1 }; // sum of peaks stays <= ~0.6

// Scale degrees per bar (0 = SCALE[0]); negative or above 6 moves by octaves.
const BARS = [
  [0, 0, 2, 0, 4, 0, 2, 0, 1, 0, 2, 0, 0, -2, 0, -3],
  [0, 2, 3, 2, 4, 4, 2, 0, 6, 0, 4, 2, 1, 0, -1, 0],
  [0, 0, 2, 0, 4, 0, 6, 0, 5, 4, 2, 0, 1, 2, 1, 0],
  [-1, 0, 2, 4, 0, -2, 0, 1, 2, 0, -1, 0, -2, 0, 1, 0],
];

function degreeToMidi(d) {
  const octave = Math.floor(d / 7);
  return SCALE[d - octave * 7] + 12 * octave;
}

export function activeLayers(minute) {
  return LAYERS.filter((l) => minute >= l.from).map((l) => l.id);
}

export function arpNote(step) {
  const s = ((step % PHRASE_STEPS) + PHRASE_STEPS) % PHRASE_STEPS;
  const bar = BARS[Math.floor(s / BAR_STEPS)];
  return degreeToMidi(bar[s % BAR_STEPS]);
}

export function midiToHz(m) {
  return 440 * 2 ** ((m - 69) / 12);
}

export function createMusic(ctx, dest) {
  let master = null;
  let layerGain = null;   // id -> GainNode
  let percFilter = null;
  let noiseBuf = null;
  let timer = null;       // sequencer interval
  let stopTimer = null;   // pending end of a fade-out
  let nextStep = 0;
  let nextTime = 0;
  let minute = 0;
  let ducked = false;
  let active = new Set();

  // Built once: the master, the layer gains, the drone and the noise buffer.
  // master is assigned last: if a node fails to build, the next start() retries the whole graph.
  function ensure() {
    if (master) return;
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(dest);

    const gains = {};
    for (const l of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      gains[l.id] = g;
    }

    const perc = ctx.createBiquadFilter();
    perc.type = 'highpass';
    perc.frequency.value = 1800;
    perc.connect(gains.perc);

    // One second of white noise, reused by every percussion hit.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Continuous drone: D2 (sawtooth) and A2 (sine) through a 400 Hz low-pass.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    lp.connect(gains.drone);
    for (const [midi, type, amp] of [[38, 'sawtooth', 0.35], [45, 'sine', 0.5]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = midiToHz(midi);
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g);
      g.connect(lp);
      o.start(ctx.currentTime);
    }

    layerGain = gains;
    percFilter = perc;
    noiseBuf = noise;
    master = out;
  }

  function rampParam(param, target, t, time) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(target, t + time);
  }

  // Ramps each layer to its level or to 0 when the set of active layers changes.
  function applyLayers(m) {
    const want = new Set(activeLayers(m));
    const t = ctx.currentTime;
    for (const l of LAYERS) {
      const on = want.has(l.id);
      if (on === active.has(l.id)) continue;
      rampParam(layerGain[l.id].gain, on ? LEVEL[l.id] : 0, t, FADE_IN);
    }
    active = want;
  }

  function playArp(t, midi) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = midiToHz(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.005);
    g.gain.linearRampToValueAtTime(0, t + 0.14);
    o.connect(g);
    g.connect(layerGain.arp);
    o.start(t);
    o.stop(t + 0.15);
  }

  function playPerc(t, peak) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.linearRampToValueAtTime(0, t + 0.08);
    src.connect(g);
    g.connect(percFilter);
    src.start(t);
    src.stop(t + 0.1);
  }

  // A long note, two bars, one octave above the arpeggio.
  function playHigh(t, midi) {
    const hold = STEP * BAR_STEPS * 2;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiToHz(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.4);
    g.gain.setValueAtTime(0.9, t + hold - 0.6);
    g.gain.linearRampToValueAtTime(0, t + hold);
    o.connect(g);
    g.connect(layerGain.high);
    o.start(t);
    o.stop(t + hold + 0.05);
  }

  function scheduleStep(s, t) {
    if (active.has('arp')) playArp(t, arpNote(s));
    if (active.has('perc') && s % 2 === 0) playPerc(t, s % 4 === 0 ? 0.9 : 0.4);
    if (active.has('high') && s % (BAR_STEPS * 2) === 0) playHigh(t, arpNote(s) + 12);
  }

  // Runs every TICK_MS: schedules the steps that fall inside the lookahead window.
  function tick() {
    try {
      const now = ctx.currentTime;
      if (nextTime < now) nextTime = now + 0.02;
      while (nextTime < now + LOOKAHEAD) {
        scheduleStep(nextStep, nextTime);
        nextTime += STEP;
        nextStep++;
      }
    } catch (e) {
      // Music is optional: a failed tick is dropped, never thrown into the game.
    }
  }

  function start() {
    try {
      ensure();
      if (timer !== null && stopTimer === null) return; // already playing
      if (stopTimer !== null) {
        clearTimeout(stopTimer);
        stopTimer = null;
      }
      const t = ctx.currentTime;
      if (timer === null) timer = setInterval(tick, TICK_MS);
      nextStep = 0;
      nextTime = t + 0.05;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(ducked ? DUCK_LEVEL : 1, t);
      for (const l of LAYERS) {
        layerGain[l.id].gain.cancelScheduledValues(t);
        layerGain[l.id].gain.setValueAtTime(0, t);
      }
      active = new Set();
      minute = 0;
      applyLayers(0);
    } catch (e) {
      // No audio context or a broken one: the game runs silent.
    }
  }

  function stop(fadeS = 1.5) {
    try {
      if (timer === null || master === null) return;
      rampParam(master.gain, 0, ctx.currentTime, fadeS);
      if (stopTimer !== null) clearTimeout(stopTimer);
      stopTimer = setTimeout(() => {
        clearInterval(timer);
        timer = null;
        stopTimer = null;
      }, fadeS * 1000);
    } catch (e) {
      // ignored on purpose
    }
  }

  function setMinute(m) {
    try {
      minute = m;
      if (master !== null && timer !== null) applyLayers(m);
    } catch (e) {
      // ignored on purpose
    }
  }

  function duck(on) {
    try {
      const next = !!on;
      if (next === ducked) return;
      ducked = next;
      // While a stop fade runs, or after it ended, the master gain belongs to stop() and start(); a ramp here would reopen the drone.
      if (master === null || timer === null || stopTimer !== null) return;
      rampParam(master.gain, ducked ? DUCK_LEVEL : 1, ctx.currentTime, DUCK_TIME);
    } catch (e) {
      // ignored on purpose
    }
  }

  return { start, stop, setMinute, duck };
}
