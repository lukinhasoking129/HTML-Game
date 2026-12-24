// Pure sound-cue rules: which sound plays, how fast, and when.
// No Web Audio here; the caller turns each { id, rate } into a sound.

export const SFX_IDS = ['claw', 'beam', 'impact', 'death', 'gem', 'levelup', 'hurt', 'chest', 'spit', 'pickup', 'heart', 'click', 'focus', 'bossIntro', 'sweepCharge', 'slam', 'bomb'];

const LIMIT_COUNT = 4;      // max sounds of one id...
const LIMIT_WINDOW = 0.05;  // ...in this many seconds
const GEM_GAP = 0.4;        // a pickup this soon after the last one climbs the ladder
const GEM_MAX_STEP = 12;    // one octave of semitones
const HEART_PERIOD = 1 / 1.1;
const HEART_HP = 0.25;
const JITTER = 0.03;

const ID_OF = new Map([
  ['claw', 'claw'],
  ['beam', 'beam'],
  ['hit', 'impact'],
  ['kill', 'death'],
  ['gem', 'gem'],
  ['levelup', 'levelup'],
  ['revive', 'levelup'],
  ['revivePush', 'slam'],
  ['playerHurt', 'hurt'],
  ['chest', 'chest'],
  ['shot', 'spit'],
  ['item', 'pickup'],
  ['bomb', 'bomb'],
  ['bossIntro', 'bossIntro'],
  ['bossPhase', 'bossIntro'],
  ['bossDeath', 'death'],
  // The sinking (bossBurrow) is silent: the sound comes when the disc appears (bossDisc), the same warning sound as a slam.
  ['bossDisc', 'slam'],
  // There is no separate impact sound, so her emergence repeats the slam sound.
  ['bossEmerge', 'slam'],
]);

// bossAttack names its sound by attack; 'brood' stays silent on purpose.
const ATTACK_ID = new Map([
  ['sweep', 'sweepCharge'],
  ['slam', 'slam'],
]);

const RATE_OF = new Map([
  ['bossPhase', 1.15],
  ['bossDeath', 0.5],
]);

// The Matriarch's chest is a bigger pickup, so it gets the chest sound rather than the pickup one.
function idOf(ev) {
  if (ev.type === 'bossAttack') return ATTACK_ID.get(ev.attack);
  if (ev.type === 'item' && ev.kind === 'bigChest') return 'chest';
  return ID_OF.get(ev.type);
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

export function cuesFor(c, events, now, rand = Math.random) {
  const out = [];
  for (const ev of events) {
    const id = idOf(ev);
    if (!id) continue;
    if (ev.type === 'gem') {
      const rate = gemRate(c, now);
      if (admit(c, id, now)) out.push({ id, rate });
      continue;
    }
    const base = ev.type === 'kill' && (ev.enemyType === 'brute' || ev.elite) ? 0.7 : (RATE_OF.get(ev.type) ?? 1);
    if (!admit(c, id, now)) continue;
    out.push({ id, rate: base * (1 + (rand() * 2 - 1) * JITTER) });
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
