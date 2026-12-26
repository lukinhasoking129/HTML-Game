// Pure sound-cue rules: which sound plays, how fast, and when.
// No Web Audio here; the caller turns each { id, rate } into a sound.

export const SFX_IDS = ['claw', 'beam', 'impact', 'death', 'gem', 'levelup', 'hurt', 'chest', 'spit', 'pickup', 'heart', 'click', 'focus', 'bossIntro', 'sweepCharge', 'lock', 'slam', 'bomb', 'lash', 'nova', 'pool', 'orbit', 'eliteDeath', 'bossDeath', 'evolve', 'revive', 'harpoon', 'brood', 'sweep', 'summon', 'hatch', 'burrow', 'burst', 'heal', 'magnet', 'achievement', 'buy', 'victory', 'defeat', 'rumble', 'inhale', 'abyss', 'eyeOpen', 'skitter', 'ink', 'sink', 'title'];

const LIMIT_COUNT = 4;      // max sounds of one id...
const LIMIT_WINDOW = 0.05;  // ...in this many seconds
const GEM_GAP = 0.4;        // a pickup this soon after the last one climbs the ladder
const GEM_MAX_STEP = 12;    // one octave of semitones
const HEART_PERIOD = 1 / 1.1;
const HEART_HP = 0.25;
const JITTER = 0.03;
const PAN_DEPTH = 0.6;      // a sound at the screen edge pans to 60 % of the way to the side
const PAN_MIN = 0.02;       // smaller pans are centre: the cue gets no pan field at all

// Hard-hit sounds vary more in pitch, so they sound less like a loop.
const JITTER_OF = new Map([
  ['impact', 0.08],
  ['death', 0.08],
  ['claw', 0.08],
]);

const ID_OF = new Map([
  ['claw', 'claw'],
  ['beam', 'beam'],
  ['hit', 'impact'],
  ['kill', 'death'],
  ['gem', 'gem'],
  ['levelup', 'levelup'],
  ['revive', 'revive'],
  ['revivePush', 'slam'],
  ['playerHurt', 'hurt'],
  ['chest', 'chest'],
  ['shot', 'spit'],
  ['item', 'pickup'],
  ['bomb', 'bomb'],
  ['bossIntro', 'bossIntro'],
  ['bossPhase', 'bossIntro'],
  ['bossDeath', 'bossDeath'],
  ['lash', 'lash'],
  ['nova', 'nova'],
  ['pool', 'pool'],
  ['orbit', 'orbit'],
  ['harpoon', 'harpoon'],
  ['brood', 'brood'],
  ['evolve', 'evolve'],
  // An aimed blow is heard three times: low when the warning starts to follow the hero, high when it locks, and the blow.
  // The sinking (bossBurrow) is a low rumble with no edge: her disc (bossDisc) is what warns.
  ['bossDisc', 'lock'],
  ['bossLock', 'lock'],
  ['bossSlam', 'slam'],
  ['bossSweep', 'sweep'],
  ['bossBurrow', 'burrow'],
  ['broodBirth', 'hatch'],
  ['broodBurst', 'burst'],
  ['bossEmerge', 'slam'],
]);

// bossAttack names its sound by attack.
const ATTACK_ID = new Map([
  ['sweep', 'sweepCharge'],
  ['slam', 'lock'],
  ['brood', 'summon'],
]);

// Items with a sound of their own; the rest get 'pickup'. The bomb and the plain chest are heard through their own events.
const ITEM_ID = new Map([
  ['bigChest', 'chest'],
  ['heal', 'heal'],
  ['magnet', 'magnet'],
  ['chest', null],
  ['bomb', null],
]);

const RATE_OF = new Map([
  ['bossPhase', 1.15],
  ['bossDisc', 0.55],
  ['slam', 0.55], // by attack: the gaze has a sound of its own
]);

// The Matriarch's chest is a bigger pickup, so it gets the chest sound rather than the pickup one.
// An elite's death gets its own, heavier sound; a plain kill stays 'death'.
function idOf(ev) {
  if (ev.type === 'bossAttack') return ATTACK_ID.get(ev.attack);
  if (ev.type === 'item' && ITEM_ID.has(ev.kind)) return ITEM_ID.get(ev.kind);
  if (ev.type === 'kill' && ev.elite) return 'eliteDeath';
  return ID_OF.get(ev.type);
}

// Stereo: a sound at the left or right edge of the screen pans most of the way to that side.
// Returns the cue with a pan field only when the pan is audible; centre stays { id, rate }.
function withPan(cue, ev, ear) {
  if (!ear || typeof ev.x !== 'number') return cue;
  const pan = Math.min(1, Math.max(-1, (ev.x - ear.x) / ear.half)) * PAN_DEPTH;
  if (Math.abs(pan) > PAN_MIN) cue.pan = pan;
  return cue;
}

export function createCues() {
  return { recent: {}, step: 0, lastGemAt: null, heartNext: null };
}

// Keeps at most LIMIT_COUNT accept times per id; a rejected cue is dropped, not queued.
function admit(c, id, now) {
  const times = (c.recent[id] ??= []); // accept times only grow, so the oldest sit at the front
  while (times.length && times[0] <= now - LIMIT_WINDOW) times.shift();
  const ok = times.length < LIMIT_COUNT;
  if (ok) times.push(now);
  return ok;
}

// Ladder state is updated on every pickup, even when the sound itself is limited.
function gemRate(c, now) {
  const quick = c.lastGemAt !== null && now - c.lastGemAt < GEM_GAP;
  c.step = quick ? Math.min(c.step + 1, GEM_MAX_STEP) : 0;
  c.lastGemAt = now;
  return 2 ** (c.step / 12);
}

// ear = { x, half }: the hero's x and half the screen width, in world units. Without it there is no pan.
export function cuesFor(c, events, now, rand = Math.random, ear = null) {
  const out = [];
  for (const ev of events) {
    const id = idOf(ev);
    if (!id) continue;
    if (ev.type === 'gem') {
      const rate = gemRate(c, now);
      if (admit(c, id, now)) out.push(withPan({ id, rate }, ev, ear));
      continue;
    }
    // A plain brute dies lower; an elite keeps the full pitch of its own sound.
    const base = ev.type === 'kill' && !ev.elite && ev.enemyType === 'brute' ? 0.7 : (RATE_OF.get(ev.type === 'bossAttack' ? ev.attack : ev.type) ?? 1);
    if (!admit(c, id, now)) continue;
    const jitter = JITTER_OF.get(id) ?? JITTER;
    out.push(withPan({ id, rate: base * (1 + (rand() * 2 - 1) * jitter) }, ev, ear));
  }
  return out;
}

// Beats once on entering low hp, then every HEART_PERIOD while it stays low.
// Going back to 25 % or more re-arms, so the next low-hp moment beats at once.
export function heartDue(c, now, hpFrac) {
  if (hpFrac >= HEART_HP) {
    c.heartNext = null;
    return false;
  }
  if (c.heartNext === null) {
    c.heartNext = now + HEART_PERIOD;
    return true;
  }
  if (now < c.heartNext) return false;
  // Keep the schedule steady; after a long gap, restart the cadence from now.
  c.heartNext = now - c.heartNext > HEART_PERIOD ? now + HEART_PERIOD : c.heartNext + HEART_PERIOD;
  return true;
}
