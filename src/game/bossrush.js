// Boss Rush: the run starts at 7:30 with a random level-20 build (drawn from the world's seed), so the Matriarch is reached fast. Pure logic: no DOM.
import { HERO } from '../data/balance.js';
import { ELITE } from '../data/enemies.js';
import { WEAPONS, WEAPON_ORDER, MAX_LEVEL, EVOLVED_LEVEL } from '../data/weapons.js';
import { PASSIVES, computeStats } from '../data/passives.js';
import { SPECIAL_WAVES } from '../data/waves.js';

const START = 450; // 7:30: after the 6:00 wave, before the Matriarch at 8:00
const LEVEL = 20;
// Every build has the same total power: only how it is spread changes.
const WEAPON_COUNT = 3;
const WEAPON_MIN = 3;
const WEAPON_TOTAL = 12;
const PASSIVE_COUNT = [2, 4];
const PASSIVE_TOTAL = 6;
const EVOLVED_PASSIVE_TOTAL = 4; // the evolution is strong by itself: that run gets fewer passive levels
const EVOLVED_CHANCE = 0.3;

// Draws `count` distinct ids with the world's seeded rng, so one seed always gives the same picks.
function pickDistinct(rng, ids, count) {
  const pool = [...ids];
  const out = [];
  while (out.length < count && pool.length > 0) out.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  return out;
}

// Adds one level at a time to a random id below its cap until the levels add up to `total`.
function spread(rng, levels, total, capOf) {
  let left = total - Object.values(levels).reduce((sum, lv) => sum + lv, 0);
  while (left > 0) {
    const open = Object.keys(levels).filter((id) => levels[id] < capOf(id));
    if (open.length === 0) return;
    levels[rng.pick(open)] += 1;
    left -= 1;
  }
}

// Replaces the starting inventory. An evolved weapon is not pushed to stats.evolved: the player did not evolve it.
function rollBuild(world) {
  const { rng } = world;
  const ids = pickDistinct(rng, WEAPON_ORDER, WEAPON_COUNT);
  const evolved = rng.next() < EVOLVED_CHANCE ? ids[0] : null;
  const weapons = Object.fromEntries(ids.map((id) => [id, id === evolved ? EVOLVED_LEVEL : WEAPON_MIN]));
  spread(rng, weapons, WEAPON_TOTAL, (id) => (id === evolved ? EVOLVED_LEVEL : MAX_LEVEL));

  const count = rng.int(...PASSIVE_COUNT);
  const forced = evolved ? [WEAPONS[evolved].evolution.passive] : [];
  const others = Object.keys(PASSIVES).filter((id) => !forced.includes(id));
  const picked = [...forced, ...pickDistinct(rng, others, count - forced.length)];
  const passives = Object.fromEntries(picked.map((id) => [id, 1]));
  spread(rng, passives, evolved ? EVOLVED_PASSIVE_TOTAL : PASSIVE_TOTAL, (id) => PASSIVES[id].maxLevel);

  world.inventory.weapons = weapons;
  world.inventory.passives = passives;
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

  rollBuild(world);
  const { inventory } = world;

  // Same steps as grantCard: recompute the stats from the passives, then fill the life to the new max.
  world.heroStats = computeStats(HERO, inventory.passives, world.shop);
  world.player.hp = world.heroStats.maxHp;
}
