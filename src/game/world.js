import { createRng } from '../core/rng.js';
import { createPool } from '../core/pool.js';
import { SpatialGrid } from '../core/grid.js';
import { HERO } from '../data/balance.js';
import { ELITE } from '../data/enemies.js';
import { BOSS } from '../data/boss.js';
import { computeStats } from '../data/passives.js';
import { createPlayer, updatePlayer, updateRevivePush } from './player.js';
import { spawnEnemy, updateEnemies } from './enemies.js';
import { updateShots } from './shots.js';
import { updateSpawner, updateDirector } from './spawner.js';
import { spawnBoss, updateBoss, birthSpot } from './boss.js';
import { updateWeapons } from './weapons/index.js';
import { updateContact } from './combat.js';
import { updateGems } from './pickups.js';
import { updateItems } from './items.js';
import { MAX_ALIVE, HARD } from '../data/waves.js';

// shop: the save's shop levels (id → level); secondChance is the only one that changes the rules here.
// hard: the Hard difficulty (normal mode only; see HARD in src/data/waves.js).
// weapon: the one the run starts with (src/data/starters.js).
export function createWorld({ seed = 1, view = { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop = {}, hard = false, weapon = 'clawSwipe' } = {}) {
  const heroStats = computeStats(HERO, {}, shop);
  return {
    seed,
    shop,
    hard,
    secondChance: shop.secondChance > 0, // one revive per run (damagePlayer in player.js)
    adRevived: false, // an ad has brought him back this run (reviveByAd in player.js)
    lastAdAt: null, // the run's time when the last rewarded ad was seen
    rerolls: 1, // free rerolls of the level-up cards left; only offered where there are ads
    mode: 'normal', // 'bossrush' after setupBossRush (src/game/bossrush.js)
    rng: createRng(seed),
    time: 0,
    spawnAcc: 0,
    nextEliteAt: hard ? HARD.eliteEvery : ELITE.every, // seconds; the director puts an elite here, then every interval (src/game/spawner.js)
    waveIndex: 0, // next SPECIAL_WAVES entry
    boss: null, // the Matriarch while alive
    bossSpawned: false, // she is placed once she is due (retried while the pool is full)
    bossCutsceneShown: false, // the birth cutscene has played this run; later births skip it (Endless round 2 on)
    bossBirthPending: false, // the birth event fired and the cutscene has not placed her yet
    nextBossAt: BOSS.at, // seconds when she is due next; the endless mode moves it (src/game/endless.js)
    bossKills: 0, // endless: deaths so far
    nextBombAt: 0, // endless: no bomb falls before this time (src/game/items.js)
    ichorAt8: null, // endless: the Ichor when the clock reached 8:00
    liveAchievements: [], // achievements paid during this run (liveGrants), listed on the end screen
    liveSeen: { evolved: 0, elite: 0, kills: false, time: 0 }, // what liveDue last saw, so the save is read only on a change
    victoryT: 0, // seconds left before state becomes won after her death
    player: createPlayer(heroStats),
    enemies: createPool(() => ({}), MAX_ALIVE),
    gems: createPool(() => ({}), 1200),
    effects: [],
    events: [],
    grid: new SpatialGrid(64),
    view,
    stats: { kills: 0, damageByWeapon: {}, eliteKills: 0, evolved: [], firstHurtAt: null },
    inventory: { weapons: { [weapon]: 1 }, passives: {} },
    weaponTimers: {},
    orbit: { angle: 0, cycleT: 0, active: true, shards: [] }, // Bone Orbit state
    novas: [], // Blood Nova rings
    harpoons: [], // Bone Harpoons out of his hand
    brood: [], // Brood Eyes on the hunt
    items: createPool(() => ({}), 200), // heal, magnet, ichor, bomb and chest pickups
    pools: createPool(() => ({}), 32), // Vein Pools
    shots: createPool(() => ({}), 200), // enemy projectiles (Spitter)
    heroStats,
    ichor: 0,
    pendingLevelUps: 0,
    boons: {}, // endless: boon id → count, stacked into heroStats
    pendingBossChests: 0, // endless: Matriarch chests collected and not yet opened
    level: 1,
    xp: 0,
    state: 'playing',
    death: null, // what killed the hero (see damagePlayer)
    invincible: false, // debug: damagePlayer does nothing
    spawning: true, // debug: stepWorld skips updateSpawner when false
  };
}

// ignoreLevelUp lets the world run under the level-up card screen (slow motion); never in 'dead'.
export function stepWorld(world, dt, move, { ignoreLevelUp = false } = {}) {
  const running = world.state === 'playing' || (world.state === 'levelup' && ignoreLevelUp);
  if (!running) return;
  updatePlayer(world, dt, move);
  if (world.spawning) {
    updateSpawner(world, dt, (t, x, y) => spawnEnemy(world, t, x, y));
    updateDirector(world, (t, x, y, opts) => spawnEnemy(world, t, x, y, opts));
  }
  if (!world.bossSpawned && world.time >= world.nextBossAt) {
    if (world.bossCutsceneShown) spawnBoss(world);
    else if (!world.bossBirthPending) {
      // The first birth of the run plays its cutscene first; main.js places her with spawnBossAt when it ends.
      world.bossBirthPending = true;
      const spot = birthSpot(world);
      world.events.push({ type: 'bossBirthDue', x: spot.x, y: spot.y });
    }
  }
  world.grid.clear();
  for (const e of world.enemies.items) if (!e.buried) world.grid.insert(e); // buried foes are not in the grid, so grid hits skip them
  updateRevivePush(world, dt);
  updateEnemies(world, dt);
  if (world.boss) updateBoss(world, dt);
  updateShots(world, dt);
  updateWeapons(world, dt);
  updateContact(world, dt);
  updateGems(world, dt);
  updateItems(world, dt);
  for (let i = world.effects.length - 1; i >= 0; i--) {
    const fx = world.effects[i];
    fx.t += dt;
    if (fx.t >= fx.life) world.effects.splice(i, 1);
  }
  if (world.victoryT > 0) {
    world.victoryT -= dt;
    if (world.victoryT <= 0) {
      world.victoryT = 0;
      world.state = 'won';
    }
  }
  world.time += dt;
  if (world.mode === 'endless' && world.ichorAt8 === null && world.time >= BOSS.at) world.ichorAt8 = world.ichor;
}
