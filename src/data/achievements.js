// Achievements granted once each. The ichor is paid into the save when the achievement is first earned.
// goal: what to do. unlocks: what it opens (null when it only pays Ichor). progress(save) -> [now, goal], where it counts.
import { WEAPONS } from './weapons.js';

const ELITE_GOAL = 50;

export const ACHIEVEMENTS = Object.freeze({
  firstWin: { name: 'Matriarch Slain', goal: 'Defeat the Matriarch', unlocks: 'Endless mode', ichor: 100 },
  bossRushWin: { name: 'Rush Breaker', goal: 'Defeat the Matriarch in Boss Rush', unlocks: 'Hard difficulty', ichor: 100 },
  firstEvolution: { name: 'First Evolution', goal: 'Evolve a weapon', unlocks: 'Bone color', ichor: 50 },
  thousandKills: { name: 'Thousandfold', goal: 'Kill 1,000 foes in one run', unlocks: 'Wine color', ichor: 75 },
  fullShop: { name: 'Nothing Left to Buy', goal: 'Buy every upgrade', unlocks: 'Abyss color', ichor: 50 },
  hardWin: { name: 'Hard Won', goal: 'Win on Hard', unlocks: 'Old Gold color', ichor: 150 },
  fourPassives: { name: 'Fully Grown', goal: 'Win with four passives at level 5', unlocks: 'Bone Crown', ichor: 125 },
  endless20: { name: 'Twenty Minutes Deep', goal: 'Survive 20 minutes in Endless', unlocks: 'Horns', ichor: 150 },
  eliteSlayer: {
    name: 'Elite Hunter',
    goal: `Slay ${ELITE_GOAL} elites`,
    unlocks: 'Wine claw strike',
    ichor: 75,
    progress: (save) => [Math.min(save.counters.eliteKills, ELITE_GOAL), ELITE_GOAL],
  },
  allEvolutions: {
    name: 'Every Shape',
    goal: 'Evolve all six weapons',
    unlocks: 'Ink trail',
    ichor: 100,
    progress: (save) => {
      const ids = Object.keys(WEAPONS);
      return [ids.filter((id) => save.counters.evolvedWeapons.includes(id)).length, ids.length];
    },
  },
  bareWin: { name: 'Bare Handed', goal: 'Win with no upgrades bought', unlocks: 'Bone burst', ichor: 125 },
  untouched: { name: 'Untouched', goal: 'Take no damage in the first 3 minutes', unlocks: null, ichor: 75 },
});
