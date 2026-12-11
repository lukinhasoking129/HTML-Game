// Headless balance run: plays a bot through createWorld/stepWorld and reports the numbers. Pure logic, no DOM.
import { createWorld, stepWorld } from '../src/game/world.js';
import { rollCards, applyCard } from '../src/game/levelup.js';
import { setupBossRush } from '../src/game/bossrush.js';

const CARD_ORDER = ['evolution', 'newWeapon', 'weaponUp', 'passiveUp', 'newPassive', 'heal', 'ichor'];
const RADIUS = 200; // circle bot's orbit, around the start point
const PULL_SCALE = 50; // radial correction reaches full strength 50 units off the orbit
const KITE_THREAT_RANGE = 250; // kite bot reacts to enemies this close
const KITE_GEM_RANGE = 400; // ...and seeks gems this close when nothing threatens
const SKIRMISH_SEEK_RANGE = 220; // skirmish bot walks toward enemies this close (edge distance)
const SKIRMISH_ENGAGE_RANGE = 75; // ...and stops walking once it is this close to the edge
const SKIRMISH_BACKOFF_RANGE = 35; // ...and steps back when closer than this
const DODGE_RANGE = 140; // dodger reacts to a spit this close to the hero...
const DODGE_CLOSING = 0.8; // ...that is heading at it (closing speed above this share of the distance)

// A bot is a factory: given the start point it returns a function (world) -> move vector.
export const BOTS = {
  circle: (start) => (world) => {
    const p = world.player;
    const rx = p.x - start.x;
    const ry = p.y - start.y;
    const r = Math.hypot(rx, ry);
    if (r < 1e-6) return { x: 1, y: 0 }; // on the centre: any direction takes it onto the orbit
    // CCW tangent, plus a pull toward the orbit radius so it does not drift.
    const pull = Math.max(-1, Math.min(1, (r - RADIUS) / PULL_SCALE));
    const tx = -ry / r - (rx / r) * pull;
    const ty = rx / r - (ry / r) * pull;
    const len = Math.hypot(tx, ty);
    return { x: tx / len, y: ty / len };
  },
  // Stand-in for a player with the starting claw (hits only where the hero faces). Engages the nearest enemy
  // and keeps about a claw's length away from it; otherwise seeks gems. Facing is kept by the game when move.x is 0.
  skirmish: () => (world) => {
    const p = world.player;
    const toward = (tx, ty) => {
      const dx = tx - p.x;
      const dy = ty - p.y;
      const len = Math.hypot(dx, dy);
      return len < 1e-6 ? { x: 0, y: 0 } : { x: dx / len, y: dy / len };
    };
    let best = null;
    let bestD = Infinity;
    for (const e of world.enemies.items) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y) - e.radius;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (best === null || bestD > SKIRMISH_SEEK_RANGE) {
      let gem = null;
      let gemD = KITE_GEM_RANGE;
      for (const g of world.gems.items) {
        const d = Math.hypot(g.x - p.x, g.y - p.y);
        if (d < gemD) {
          gemD = d;
          gem = g;
        }
      }
      if (gem !== null) return toward(gem.x, gem.y);
      if (best === null) return { x: 0, y: 0 };
    }
    if (bestD > SKIRMISH_ENGAGE_RANGE) return toward(best.x, best.y);
    if (bestD < SKIRMISH_BACKOFF_RANGE) return { x: 0, y: best.y - p.y > 0 ? -1 : 1 };
    return { x: 0, y: 0 };
  },
  // Skirmish plus dodging: sidesteps the nearest spit that is about to reach the hero, else plays skirmish.
  dodger: () => {
    const seek = BOTS.skirmish();
    return (world) => {
      const p = world.player;
      let threat = null;
      let threatD = Infinity;
      for (const s of world.shots.items) {
        const rx = p.x - s.x;
        const ry = p.y - s.y;
        const dist = Math.hypot(rx, ry);
        const speed = Math.hypot(s.vx, s.vy);
        if (dist >= DODGE_RANGE || speed < 1e-9) continue;
        const closing = (rx * s.vx + ry * s.vy) / speed;
        if (closing > DODGE_CLOSING * dist && dist < threatD) {
          threatD = dist;
          threat = s;
        }
      }
      if (threat === null) return seek(world);
      // Perpendicular to the spit's velocity, on the side the hero already is (away from the shot's line).
      const sp = Math.hypot(threat.vx, threat.vy);
      let px = -threat.vy / sp;
      let py = threat.vx / sp;
      if (px * (p.x - threat.x) + py * (p.y - threat.y) < 0) {
        px = -px;
        py = -py;
      }
      return { x: px, y: py };
    };
  },
  flee: () => () => ({ x: 1, y: 0 }),
  still: () => () => ({ x: 0, y: 0 }),
  // Stand-in for a human: run away from nearby enemies (1/d² weighted), else walk to the nearest gem.
  kite: () => (world) => {
    const p = world.player;
    let tx = 0;
    let ty = 0;
    for (const e of world.enemies.items) {
      if (e.hp <= 0) continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > KITE_THREAT_RANGE * KITE_THREAT_RANGE || d2 < 1e-12) continue;
      tx += dx / d2;
      ty += dy / d2;
    }
    if (Math.hypot(tx, ty) > 1e-9) {
      const len = Math.hypot(tx, ty);
      return { x: tx / len, y: ty / len };
    }
    let best = null;
    let bestD = KITE_GEM_RANGE;
    for (const g of world.gems.items) {
      const d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    if (best === null || bestD < 1e-6) return { x: 0, y: 0 };
    return { x: (best.x - p.x) / bestD, y: (best.y - p.y) / bestD };
  },
};

// Resolves every pending level-up the way the UI does, picking the first card by CARD_ORDER.
function resolveLevelUps(world) {
  while (world.state === 'levelup') {
    const cards = rollCards(world, 3);
    const pick = cards.slice().sort((a, b) => CARD_ORDER.indexOf(a.kind) - CARD_ORDER.indexOf(b.kind))[0];
    applyCard(world, pick);
  }
}

// Returns levelAt (level at the end of each minute; after a death, the level at death), firstLevelUp and diedAt (seconds or null), kills,
// damageByWeapon and heroMaxHp (the hero's max HP after the shop, so a test can see the shop reached the world).
// shop: id → level, as the save stores it (createWorld's shop option). {} is no shop.
export function runSim({ seed, bot, minutes = 8, mortal = false, dt = 1 / 60, shop = {} }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop });
  world.invincible = !mortal;
  const move = BOTS[bot]({ x: world.player.x, y: world.player.y });
  const end = minutes * 60;
  const levelAt = [];
  let firstLevelUp = null;
  let diedAt = null;

  while (world.time < end - 1e-9 && world.state !== 'dead') {
    stepWorld(world, dt, move(world));
    world.events.length = 0; // the game clears events each frame; the sim must too
    if (firstLevelUp === null && world.level > 1) firstLevelUp = world.time;
    resolveLevelUps(world);
    if (world.state === 'dead' && diedAt === null) diedAt = world.time;
    while (levelAt.length < minutes && world.time >= (levelAt.length + 1) * 60 - 1e-9) levelAt.push(world.level);
  }
  while (levelAt.length < minutes) levelAt.push(world.level);

  return {
    levelAt,
    firstLevelUp,
    diedAt,
    kills: world.stats.kills,
    damageByWeapon: { ...world.stats.damageByWeapon },
    heroMaxHp: world.heroStats.maxHp,
  };
}

// Boss Rush run from 7:30 until the Matriarch dies (state 'won'), the hero dies or the clock passes 450 + limit.
// fight is birth to her death; if she is still alive at the end (dead or timeout), birth to the end of the run.
export function runBossRush({ seed, bot, mortal = false, dt = 1 / 60, limit = 600, shop = {} }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop });
  world.invincible = !mortal;
  setupBossRush(world);
  const owned = (table) => Object.fromEntries(Object.entries(table).filter(([, lv]) => lv > 0));
  const build = { weapons: owned(world.inventory.weapons), passives: owned(world.inventory.passives) };
  const move = BOTS[bot]({ x: world.player.x, y: world.player.y });
  const end = world.time + limit;
  let boss = null;
  let bossSpawnAt = null;

  while (world.time <= end && world.state !== 'won' && world.state !== 'dead') {
    stepWorld(world, dt, move(world));
    world.events.length = 0;
    if (boss === null && world.boss) {
      boss = world.boss;
      bossSpawnAt = world.time;
    }
    resolveLevelUps(world);
  }

  const result = world.state === 'won' ? 'won' : world.state === 'dead' ? 'dead' : 'timeout';
  return {
    result,
    fight: bossSpawnAt === null ? null : (world.bossDiedAt ?? world.time) - bossSpawnAt, // bossDiedAt: set in killBoss
    bossSpawnAt,
    hpLeft: boss?.hp ?? null,
    kills: world.stats.kills,
    damageByWeapon: { ...world.stats.damageByWeapon },
    build,
  };
}
