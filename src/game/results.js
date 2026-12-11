// End of a run: banks the Ichor once and updates the records. Pure: main.js writes the save.
import { BOSS } from '../data/boss.js';

// Banks the run into the save (mutates it) and returns what the end screen needs.
// quit = left from the pause: the Ichor is kept, but leaving is not a result, so no records.
export function bankRun(save, world, { quit = false } = {}) {
  if (world.banked) return { ichorGained: 0, newRecords: [] };
  world.banked = true;
  const bossRush = world.mode === 'bossrush';
  const won = world.bossDiedAt != null;
  const ichorGained = bossRush ? Math.floor(world.ichor / 2) : world.ichor;
  save.ichor += ichorGained;
  const newRecords = [];
  if (quit) return { ichorGained, newRecords };

  if (bossRush) {
    const best = save.records.bossRush;
    const fight = world.bossDiedAt - world.bossBornAt;
    if (won && (best.bestFight === null || fight < best.bestFight)) {
      best.bestFight = fight;
      newRecords.push('bestFight');
    }
    return { ichorGained, newRecords };
  }

  const best = save.records.normal;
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
  return { ichorGained, newRecords };
}
