// Achievements earned by one finished run. No DOM and no storage: the caller banks the run and writes the save.
import { PASSIVES } from '../data/passives.js';
import { grantAchievement, isShopFull } from '../core/save.js';
import { ACHIEVEMENTS } from '../data/achievements.js';

// The line the Upgrades screen shows when an achievement is granted there.
export function achievementNotice(id) {
  return `Achievement: ${ACHIEVEMENTS[id].name} · +${ACHIEVEMENTS[id].ichor} Ichor`;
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
