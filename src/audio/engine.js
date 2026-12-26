// Web Audio engine: one AudioContext, sfx and music buses into a master gain,
// then a light compressor so stacked hits do not clip. Any failure turns it into silence.
import { renderSfx, loadSfxFiles } from './sfx.js';
import { fetchBytes } from './load.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function createAudio(AC = globalThis.AudioContext) {
  const vol = { master: 0.8, music: 0.6, sfx: 0.8, muted: false };
  let masterGain = null;
  let sfxBus = null;
  let sfxBuffers = null;
  let sceneBus = null; // the sounds of the cutscene on screen
  let pending = null;
  let made = null; // the context of the current attempt, closed if the attempt fails
  let asleep = false; // stopped by sleep(), so only wake() starts it again

  const audio = { ctx: null, musicBus: null, unlock, play, playScene, endScene, setVolumes, sleep, wake: wakeUp };

  // Pushes the current volumes onto the live gain nodes (no-op until the graph exists).
  function applyVolumes() {
    if (!masterGain) return;
    masterGain.gain.value = vol.muted ? 0 : vol.master;
    sfxBus.gain.value = vol.sfx;
    audio.musicBus.gain.value = vol.music;
  }

  async function start() {
    if (!AC) return;
    const ctx = new AC();
    made = ctx;
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain();
    const music = ctx.createGain();
    sfxBus.connect(master);
    music.connect(master);
    masterGain = master;
    audio.ctx = ctx;
    audio.musicBus = music;
    applyVolumes();
    // Not awaited: a first gesture the browser ignores (Esc, a touch) leaves resume() pending for a long time.
    wake(ctx);
    sfxBuffers = await renderSfx(ctx.sampleRate);
    loadSfxFiles(ctx, sfxBuffers, fetchBytes); // not awaited: the synthesized ones play meanwhile
  }

  // Asks a suspended context to run. Browsers accept this only inside a user gesture; a refusal leaves it suspended.
  function wake(ctx) {
    try {
      return Promise.resolve(ctx.resume()).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }

  // First user gesture calls this. Repeated calls share one promise and it never rejects.
  // After a failure the promise is forgotten, so the next call builds a fresh context.
  // A later gesture on a still-suspended context resumes it, and its promise waits for that resume.
  function unlock() {
    let woke = null;
    if (!pending) {
      pending = start().catch(() => {
        // Close the half-built context, if one was made, so it does not linger.
        const failed = made;
        made = null;
        Promise.resolve().then(() => failed?.close?.()).catch(() => {});
        audio.ctx = null;
        audio.musicBus = null;
        masterGain = null;
        sfxBus = null;
        sfxBuffers = null;
        pending = null;
      });
    } else if (audio.ctx?.state === 'suspended') {
      woke = wake(audio.ctx);
    }
    return woke ? pending.then(() => woke) : pending;
  }

  // The app went to the background: everything stops where it is, the music too.
  function sleep() {
    if (!audio.ctx || asleep) return;
    asleep = true;
    try {
      Promise.resolve(audio.ctx.suspend()).catch(() => {});
    } catch {
      // Sound is optional.
    }
  }

  // Back on screen: goes on from where sleep() stopped it.
  function wakeUp() {
    if (!audio.ctx || !asleep) return;
    asleep = false;
    wake(audio.ctx);
  }

  // pan runs from -1 (left) to 1 (right); a context without StereoPanner plays centred, as before.
  function play(id, rate = 1, pan = 0, bus = sfxBus) {
    try {
      const buf = sfxBuffers?.get(id);
      if (!audio.ctx || !sfxBus || !buf) return;
      const src = audio.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      if (pan !== 0 && audio.ctx.createStereoPanner) {
        const panner = audio.ctx.createStereoPanner();
        panner.pan.value = pan;
        src.connect(panner).connect(bus);
      } else {
        src.connect(bus);
      }
      src.start();
    } catch {
      // Sound is optional: a failed play must never break the game.
    }
  }

  // A cutscene's sound: endScene() fades it out when the scene is skipped.
  function playScene(id, rate) {
    if (!audio.ctx || !sfxBus) return;
    if (!sceneBus) {
      sceneBus = audio.ctx.createGain();
      sceneBus.connect(sfxBus);
    }
    play(id, rate, 0, sceneBus);
  }

  function endScene(fade = 0.3) {
    if (!sceneBus) return;
    const bus = sceneBus;
    sceneBus = null;
    const t = audio.ctx.currentTime;
    bus.gain.setValueAtTime(1, t);
    bus.gain.linearRampToValueAtTime(0, t + fade);
  }

  // Takes 0..1 volumes and a mute flag; values set before unlock apply once the context exists.
  function setVolumes(v = {}) {
    for (const k of ['master', 'music', 'sfx']) {
      if (Number.isFinite(v[k])) vol[k] = clamp01(v[k]);
    }
    if (typeof v.muted === 'boolean') vol.muted = v.muted;
    try {
      applyVolumes();
    } catch {
      // Same rule as play(): volume changes are never fatal.
    }
  }

  return audio;
}
