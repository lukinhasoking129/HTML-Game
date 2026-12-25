// End of a run: banks the Ichor once and updates the records. Pure: main.js writes the save.
import { BOSS } from '../data/boss.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { checkAchievements } from './achievements.js';

// Banks the run into the save (mutates it) and returns what the end screen needs.
// quit = left from the pause: the Ichor and the counters are kept, but leaving is not a result, so no records and no achievements.
export function bankRun(save, world, { quit = false } = {}) {
  if (world.banked) return { ichorGained: 0, newRecords: [], newAchievements: [] };
  world.banked = true;
  const bossRush = world.mode === 'bossrush';
  const won = world.bossDiedAt != null;
  const ichorGained = bossRush ? Math.floor(world.ichor / 2) : bankedIchor(world);
  save.ichor += ichorGained;
  world.ichorToDouble = ichorGained;
  const { counters } = save;
  counters.eliteKills += world.stats.eliteKills;
  for (const id of world.stats.evolved) if (!counters.evolvedWeapons.includes(id)) counters.evolvedWeapons.push(id);
  const newRecords = quit ? [] : bankRecords(save, world, won);
  // Achievements paid during the run (liveGrants) are listed here too, but were paid already: grantAchievement skips them.
  const finals = quit ? [] : checkAchievements(save, {
    won,
    mode: world.mode,
    hard: world.hard === true,
    kills: world.stats.kills,
    time: world.time,
    passives: world.inventory.passives,
    evolved: world.stats.evolved,
    shopEmpty: Object.values(world.shop).every((level) => level === 0),
    firstHurtAt: world.stats.firstHurtAt,
  });
  const live = quit ? [] : world.liveAchievements;
  const newAchievements = Object.keys(ACHIEVEMENTS).filter((id) => live.includes(id) || finals.includes(id));
  return { ichorGained, newRecords, newAchievements };
}

// Pays the run's Ichor a second time, once and only after bankRun. The Ichor of the achievements is not doubled.
// Mutates the save and returns what was added.
export function doubleIchor(save, world) {
  const extra = world.ichorToDouble ?? 0;
  world.ichorToDouble = 0;
  save.ichor += extra;
  return extra;
}

// How close a lost run came to the Matriarch, for the game over. With her on the field, or in Boss Rush: the share of her
// life that was left. Before that: the time, when she was due, and the best time before this run (null: none to show).
export function runProgress(world, best = 0) {
  if (world.boss || world.mode === 'bossrush') return { kind: 'boss', left: world.boss ? world.boss.hp / world.boss.maxHp : 1 };
  const goal = world.mode === 'endless' ? world.nextBossAt : BOSS.at;
  return { kind: 'time', time: Math.min(world.time, goal), goal, best: best > 0 && best < goal ? best : null };
}

// Endless: the Ichor from after 8:00 counts half. Never reached 8:00: all of it.
function bankedIchor(world) {
  if (world.mode !== 'endless' || world.ichorAt8 === null) return world.ichor;
  return world.ichorAt8 + Math.floor((world.ichor - world.ichorAt8) / 2);
}

// Updates the records of the run's mode (only up) and returns the keys that became new records.
function bankRecords(save, world, won) {
  const newRecords = [];
  if (world.mode === 'endless') {
    const best = save.records.endless;
    if (world.time > best.bestTime) {
      best.bestTime = world.time;
      newRecords.push('bestTime');
    }
    if (world.bossKills > best.bestBosses) {
      best.bestBosses = world.bossKills;
      newRecords.push('bestBosses');
    }
    return newRecords;
  }
  if (world.mode === 'bossrush') {
    const best = save.records.bossRush;
    const fight = world.bossDiedAt - world.bossBornAt;
    if (won && (best.bestFight === null || fight < best.bestFight)) {
      best.bestFight = fight;
      newRecords.push('bestFight');
    }
    return newRecords;
  }

  const best = world.hard ? save.records.hard : save.records.normal; // a Hard run never touches the normal bests
  const time = won ? BOSS.at : Math.min(world.time, BOSS.at); // a victory counts as the full 8:00, a later death at 8:00 at most
  if (time > best.bestTime) {
    best.bestTime = time;
    newRecords.push('bestTime');
  }
  if (world.stats.kills > best.bestKills) {
    best.bestKills = world.stats.kills;
    newRecords.push('bestKills');
  }
  if (won && !best.won) {
    best.won = true;
    newRecords.push('won');
  }
  return newRecords;
}
