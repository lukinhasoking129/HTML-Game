// Achievements earned by one finished run. No DOM and no storage: the caller banks the run and writes the save.
import { PASSIVES } from '../data/passives.js';
import { grantAchievement, isShopFull } from '../core/save.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

// The line the Upgrades screen shows when an achievement is granted there.
export function achievementNotice(id) {
  return `Achievement: ${ACHIEVEMENTS[id].name} · +${ACHIEVEMENTS[id].ichor} Ichor`;
}

// The six that can be earned in the middle of a run. Their conditions are the ones checkAchievements uses at the end.
const LIVE = ['firstEvolution', 'thousandKills', 'eliteSlayer', 'allEvolutions', 'untouched', 'endless20'];

// Live grants: pays and returns the ids earned so far in this run, and keeps them on world.liveAchievements.
// eliteSlayer and allEvolutions count the save plus this run, without writing the counters (bankRun does that).
// Nothing is granted for an invincible world or a stress run.
export function liveGrants(save, world, { stress = false } = {}) {
  if (world.invincible || stress) return [];
  const elites = { counters: { eliteKills: save.counters.eliteKills + world.stats.eliteKills } };
  const evolved = { counters: { evolvedWeapons: [...save.counters.evolvedWeapons, ...world.stats.evolved] } };
  const reached = (id, run) => {
    const [now, goal] = ACHIEVEMENTS[id].progress(run);
    return now >= goal;
  };
  const checks = {
    firstEvolution: world.stats.evolved.length > 0,
    thousandKills: world.stats.kills >= 1000 && world.mode !== 'bossrush',
    eliteSlayer: reached('eliteSlayer', elites),
    allEvolutions: reached('allEvolutions', evolved),
    untouched: world.mode !== 'bossrush' && world.time >= 180 && (world.stats.firstHurtAt === null || world.stats.firstHurtAt >= 180),
    endless20: world.mode === 'endless' && world.time >= 1200,
  };
  const granted = LIVE.filter((id) => checks[id] && grantAchievement(save, id));
  world.liveAchievements.push(...granted);
  return granted;
}

// The gate for liveGrants: true only when something it checks may have changed since the last call (a kill milestone,
// an evolution, an elite kill, or the clock passing 3:00 or 20:00). Keeps the save from being read on every frame.
export function liveDue(world) {
  const seen = world.liveSeen;
  let due = false;
  if (world.stats.evolved.length !== seen.evolved) {
    seen.evolved = world.stats.evolved.length;
    due = true;
  }
  if (world.stats.eliteKills !== seen.elite) {
    seen.elite = world.stats.eliteKills;
    due = true;
  }
  if (!seen.kills && world.stats.kills >= 1000) {
    seen.kills = true;
    due = true;
  }
  const mark = world.time >= 1200 ? 2 : world.time >= 180 ? 1 : 0;
  if (mark > seen.time) {
    seen.time = mark;
    due = true;
  }
  return due;
}

// run: { won, mode ('normal' | 'bossrush' | 'endless'), hard, kills, time, passives, evolved, shopEmpty, firstHurtAt }.
// Returns the ids granted by this run, in ACHIEVEMENTS order.
export function checkAchievements(save, run) {
  const normal = run.mode === 'normal';
  const bossRush = run.mode === 'bossrush';
  const maxed = Object.keys(PASSIVES).filter((id) => (run.passives[id] ?? 0) >= PASSIVES[id].maxLevel).length;
  const reached = (id) => {
    const [now, goal] = ACHIEVEMENTS[id].progress(save);
    return now >= goal;
  };
  const checks = {
    firstWin: run.won && normal,
    bossRushWin: run.won && bossRush,
    firstEvolution: run.evolved.length > 0,
    thousandKills: run.kills >= 1000 && !bossRush,
    fullShop: isShopFull(save.shop),
    hardWin: run.won && normal && run.hard,
    fourPassives: run.won && normal && maxed >= 4,
    endless20: run.mode === 'endless' && run.time >= 1200,
    eliteSlayer: reached('eliteSlayer'),
    allEvolutions: reached('allEvolutions'),
    bareWin: run.won && normal && run.shopEmpty,
    untouched: !bossRush && run.time >= 180 && (run.firstHurtAt === null || run.firstHurtAt >= 180),
  };
  return Object.keys(ACHIEVEMENTS).filter((id) => checks[id] && grantAchievement(save, id));
}
