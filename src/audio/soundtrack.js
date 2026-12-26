// The music of the game: recorded tracks for the runs, the Matriarch's fight and the menus ('menu'). The generated music
// (music.js) covers every moment whose track does not exist or did not load. Like the rest of the sound it is optional: a failure never reaches the game.
import { createMusic, DUCK_LEVEL, DUCK_TIME } from './music.js';
import { fetchBytes } from './load.js';

// Each file plays from its start and then repeats between the two marks (seconds). The marks sit on bar lines and the
// file goes on a little past loopEnd, so the small delay some MP3 decoders add moves both marks alike.
export const TRACKS = {
  menu: { url: 'assets/music/menu.mp3', loopStart: 20.88, loopEnd: 138.6612, gain: 1 },
  run: { url: 'assets/music/run.mp3', loopStart: 45.2, loopEnd: 148.4073, gain: 0.9 },
  boss: { url: 'assets/music/boss.mp3', loopStart: 17.8, loopEnd: 117.0198, gain: 1 },
};

const BOSS_LOAD_MINUTE = 5; // she comes at 8:00; decoded audio takes a lot of memory, so not before it is needed
const DIP_LEVEL = 0.3;      // the music under her roar
const SWAP = 1.2;           // seconds for one piece to give way to another

// Where a track is after t seconds from its start.
export function loopPosition(track, t) {
  if (t < track.loopEnd) return t;
  return track.loopStart + ((t - track.loopStart) % (track.loopEnd - track.loopStart));
}

export function createSoundtrack(ctx, dest, { tracks = TRACKS, load = fetchBytes, synth = null } = {}) {
  const out = ctx.createGain(); // all the music, generated or recorded: dip() lowers it
  out.connect(dest);
  synth ??= createMusic(ctx, out);
  const buffers = {};
  const asked = new Set(); // ids already requested; a failed one is not asked again until the next start()
  const failed = new Set();
  let bus = null;          // every track goes through it: the duck under the menus
  let voice = null;        // the track on: { id, src, gain, from, at }
  let runAt = 0;           // where the run track goes on from after a boss fight
  let playing = false;
  let synthOn = false;
  let inRun = false;
  let boss = false;
  let ducked = false;

  function guard(fn) {
    return (...args) => {
      try {
        fn(...args);
      } catch {
        // Music is optional.
      }
    };
  }

  function ramp(param, target, time) {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(target, t + time);
  }

  function request(id) {
    if (!tracks[id] || asked.has(id)) return;
    asked.add(id);
    load(tracks[id].url)
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => {
        if (!asked.has(id)) return; // released while it loaded
        buffers[id] = buffer;
        guard(update)();
      })
      .catch(() => failed.add(id)); // the generated music stays on
  }

  // A decoded track takes about 50 MB. One that cannot be needed soon is dropped and asked for again later.
  function release(id) {
    delete buffers[id];
    asked.delete(id);
  }

  function endVoice(fade) {
    if (!voice) return;
    if (voice.id === 'run') runAt = loopPosition(tracks.run, voice.from + ctx.currentTime - voice.at);
    ramp(voice.gain.gain, 0, fade);
    voice.src.stop(ctx.currentTime + fade + 0.05);
    voice = null;
  }

  function startVoice(id) {
    const track = tracks[id];
    if (!bus) {
      bus = ctx.createGain();
      bus.gain.value = ducked && inRun ? DUCK_LEVEL : 1;
      bus.connect(out);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffers[id];
    src.loop = true;
    src.loopStart = track.loopStart;
    src.loopEnd = track.loopEnd;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(bus);
    const from = id === 'run' ? runAt : 0;
    src.start(ctx.currentTime, from);
    ramp(gain.gain, track.gain, SWAP);
    voice = { id, src, gain, from, at: ctx.currentTime };
  }

  // Puts on what the moment asks for; does nothing when it already plays, so the game may call it every frame.
  function update() {
    if (!playing) return;
    const want = inRun ? (boss ? 'boss' : 'run') : 'menu';
    const id = buffers[want] ? want : null;
    if (id !== (voice?.id ?? null)) {
      endVoice(SWAP);
      if (id) startVoice(id);
    }
    if (synthOn !== (id === null)) {
      synthOn = !synthOn;
      if (synthOn) synth.start();
      else synth.stop(SWAP);
    }
  }

  function start() {
    if (playing) return;
    playing = true;
    boss = false;
    runAt = 0;
    for (const id of failed) asked.delete(id);
    failed.clear();
    request('menu');
    request('run');
    update();
  }

  function stop(fade = 1.5) {
    if (!playing) return;
    playing = false;
    endVoice(fade);
    if (synthOn) synth.stop(fade);
    synthOn = false;
    request('menu'); // the result screen gives it time to load
  }

  // The menus pause a run, so its music ducks under them; at the title they have a track of their own, at full level.
  function applyDuck() {
    if (bus) ramp(bus.gain, ducked && inRun ? DUCK_LEVEL : 1, DUCK_TIME);
  }

  // On when a run begins, off at the title.
  function setRun(on) {
    if (inRun !== !!on) {
      inRun = !!on;
      applyDuck();
    }
    if (!inRun) {
      boss = false;
      runAt = 0;
      release('boss');
      request('menu');
    }
    update();
  }

  function setMinute(minute) {
    if (inRun && minute >= BOSS_LOAD_MINUTE && !asked.has('boss')) {
      release('menu');
      request('boss');
    }
    if (synthOn) synth.setMinute(minute);
  }

  function setBoss(on) {
    if (boss !== !!on) {
      boss = !!on;
      if (boss) request('boss');
      update();
    }
    if (synthOn) synth.setBoss(boss);
  }

  function duck(on) {
    synth.duck(on);
    if (ducked === !!on) return;
    ducked = !!on;
    applyDuck();
  }

  // Makes room for a sound that must be heard: down at once, held for hold seconds, then back.
  function dip(hold = 2) {
    const t = ctx.currentTime;
    ramp(out.gain, DIP_LEVEL, 0.08);
    out.gain.linearRampToValueAtTime(DIP_LEVEL, t + hold);
    out.gain.linearRampToValueAtTime(1, t + hold + 0.9);
  }

  return {
    start: guard(start), stop: guard(stop), setRun: guard(setRun), setMinute: guard(setMinute), setBoss: guard(setBoss), duck: guard(duck), dip: guard(dip),
  };
}
