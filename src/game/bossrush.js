// Boss Rush: the run starts at 7:30 with a seeded level-20 build, so the Matriarch is reached fast. Pure logic: no DOM.
import { HERO } from '../data/balance.js';
import { ELITE } from '../data/enemies.js';
import { WEAPONS, WEAPON_ORDER } from '../data/weapons.js';
import { PASSIVES, computeStats } from '../data/passives.js';
import { SPECIAL_WAVES } from '../data/waves.js';

const START = 450; // 7:30: after the 6:00 wave, before the Matriarch at 8:00
const LEVEL = 20;
const WEAPON_LEVEL = 4;
const PASSIVE_LEVEL = 3;

// Draws `count` distinct ids with the world's seeded rng, so one seed always gives the same picks.
function pickDistinct(rng, ids, count) {
  const pool = [...ids];
  const out = [];
  while (out.length < count && pool.length > 0) out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  return out;
}

export function setupBossRush(world) {
  world.mode = 'bossrush';
  world.bossCutsceneShown = true; // Boss Rush opens with its own intro (rushIntro): no birth cutscene here
  world.time = START;
  // Skip the special waves that fell before 7:30; the 7:30 one then fires on the first step.
  const first = SPECIAL_WAVES.findIndex((w) => w.at >= START);
  world.waveIndex = first < 0 ? SPECIAL_WAVES.length : first;
  // Same rule as the director: the next elite lands on the next multiple of ELITE.every after the clock.
  world.nextEliteAt = (Math.floor(START / ELITE.every) + 1) * ELITE.every;
  world.bossRushStart = START;
  world.level = LEVEL;
  world.xp = 0;

  const { inventory } = world;
  inventory.weapons.clawSwipe = Math.min(WEAPON_LEVEL, WEAPONS.clawSwipe.levels.length);
  const others = WEAPON_ORDER.filter((id) => id !== 'clawSwipe');
  for (const id of pickDistinct(world.rng, others, 2)) {
    inventory.weapons[id] = Math.min(WEAPON_LEVEL, WEAPONS[id].levels.length);
  }
  for (const id of pickDistinct(world.rng, Object.keys(PASSIVES), 2)) {
    inventory.passives[id] = Math.min(PASSIVE_LEVEL, PASSIVES[id].maxLevel);
  }

  // Same steps as grantCard: recompute the stats from the passives, then fill the life to the new max.
  world.heroStats = computeStats(HERO, inventory.passives, world.shop);
  world.player.hp = world.heroStats.maxHp;
}
