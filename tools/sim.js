// Headless balance run: plays a bot through createWorld/stepWorld and reports the numbers. Pure logic, no DOM.
import { createWorld, stepWorld } from '../src/game/world.js';
import { levelCards, applyCard } from '../src/game/levelup.js';
import { setupBossRush } from '../src/game/bossrush.js';
import { setupEndless } from '../src/game/endless.js';
import { BOSS } from '../src/data/boss.js';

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
const SURVIVOR_DIRS = Array.from({ length: 16 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 8), y: Math.sin((i * Math.PI) / 8) }));
SURVIVOR_DIRS.push({ x: 0, y: 0 }); // standing still, last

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
  // Keeps the safest of 16 directions (foes, spits, warning discs), collects gems, holds a distance from the Matriarch
  // and faces the nearest foe.
  survivor: () => {
    let last = { x: 1, y: 0 };
    return (world) => {
      const p = world.player;
      const near = world.enemies.items.filter((e) => e.hp > 0 && !e.buried && Math.abs(e.x - p.x) < 320 && Math.abs(e.y - p.y) < 320);
      let gem = null;
      let gd = 500;
      for (const g of world.gems.items) {
        const d = Math.hypot(g.x - p.x, g.y - p.y);
        if (d < gd) {
          gd = d;
          gem = g;
        }
      }
      let foe = null;
      let fd = Infinity;
      for (const e of near) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < fd) {
          fd = d;
          foe = e;
        }
      }
      let best = SURVIVOR_DIRS[16];
      let bestScore = -Infinity;
      for (const d of SURVIVOR_DIRS) {
        let score = 0;
        for (const step of [30, 75]) {
          const qx = p.x + d.x * step;
          const qy = p.y + d.y * step;
          for (const e of near) {
            const gap = Math.max(6, Math.hypot(e.x - qx, e.y - qy) - e.radius - p.radius);
            score -= (e.damage * (e.boss ? 6 : 1) * 60) / (gap * gap);
          }
          for (const s of world.shots.items) {
            const gap = Math.max(6, Math.hypot(s.x + s.vx * 0.3 - qx, s.y + s.vy * 0.3 - qy) - p.radius);
            score -= 3000 / (gap * gap);
          }
          for (const f of world.effects) {
            if ((f.type === 'slamWarn' || f.type === 'burrowWarn') && Math.hypot(f.x - qx, f.y - qy) < (f.r ?? BOSS.attacks.slam.r) + p.radius) score -= 60;
          }
        }
        if (gem) score += (((gem.x - p.x) * d.x + (gem.y - p.y) * d.y) / (gd || 1)) * 1.2;
        if (world.boss) {
          const bx = world.boss.x - p.x;
          const by = world.boss.y - p.y;
          const bd = Math.hypot(bx, by) || 1;
          const want = bd > 190 ? 1 : -1; // hold about 190 from her
          score += want * ((bx * d.x + by * d.y) / bd) * 3 + Math.abs((bx * d.y - by * d.x) / bd) * 1.5;
        }
        if (foe && Math.sign(d.x) === Math.sign(foe.x - p.x)) score += 0.6; // face the nearest foe
        score += (d.x * last.x + d.y * last.y) * 0.4;
        if (score > bestScore) {
          bestScore = score;
          best = d;
        }
      }
      last = best;
      return best;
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

// The card the bot takes from a card screen. Matriarch chest: bigHp below half HP, else the big damage or area boon the
// run has fewer of (tie: damage). Endless small cards: the heal card below half HP, else the small boon the run has
// fewest of (ties: the order given). Anything else: the first card by CARD_ORDER.
export function pickCard(world, cards) {
  const hurt = world.player.hp < world.heroStats.maxHp / 2;
  if (cards.length > 0 && cards.every((c) => c.kind === 'boon' && c.big)) {
    if (hurt) return cards.find((c) => c.id === 'bigHp');
    const damage = world.boons.bigDamage ?? 0;
    const area = world.boons.bigArea ?? 0;
    return cards.find((c) => c.id === (area < damage ? 'bigArea' : 'bigDamage'));
  }
  const smalls = cards.filter((c) => c.kind === 'boon' && !c.big);
  if (smalls.length > 0) {
    const heal = cards.find((c) => c.kind === 'heal');
    if (hurt && heal) return heal;
    return smalls.reduce((best, c) => ((world.boons[c.id] ?? 0) < (world.boons[best.id] ?? 0) ? c : best));
  }
  return cards.slice().sort((a, b) => CARD_ORDER.indexOf(a.kind) - CARD_ORDER.indexOf(b.kind))[0];
}

// Resolves every pending level-up or Matriarch chest the way the UI does, with pickCard.
function resolveLevelUps(world) {
  while (world.state === 'levelup') applyCard(world, pickCard(world, levelCards(world)));
}

// Returns levelAt (level at the end of each minute; after a death, the level at death), firstLevelUp and diedAt (seconds or null), kills,
// damageByWeapon and heroMaxHp (the hero's max HP after the shop, so a test can see the shop reached the world).
// shop: id → level, as the save stores it (createWorld's shop option). {} is no shop.
export function runSim({ seed, bot, minutes = 8, mortal = false, dt = 1 / 60, shop = {} }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop });
  world.bossCutsceneShown = true; // headless: no birth cutscene, she is placed when she is due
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

// Endless run from the start until `minutes` pass or the hero dies. A player walks to each Matriarch chest, so the
// bot pulls every chest to the hero. fights: one entry per Matriarch; died is null while she is alive (or at the end).
export function runEndless({ seed, bot, minutes = 20, mortal = false, dt = 1 / 60, shop = {} }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop });
  world.bossCutsceneShown = true; // headless: no birth cutscene, she is placed when she is due
  world.invincible = !mortal;
  setupEndless(world);
  const move = BOTS[bot]({ x: world.player.x, y: world.player.y });
  const end = minutes * 60;
  const fights = [];
  let killsSeen = 0;

  while (world.time < end - 1e-9 && world.state !== 'dead') {
    stepWorld(world, dt, move(world));
    world.events.length = 0;
    for (const it of world.items.items) if (it.kind === 'bigChest') it.pulled = true;
    resolveLevelUps(world);
    if (world.bossSpawned && fights.length === world.bossKills) {
      fights.push({ round: world.bossKills + 1, born: world.bossBornAt, died: null });
    }
    if (world.bossKills > killsSeen) {
      fights[killsSeen].died = world.time;
      killsSeen = world.bossKills;
    }
  }

  return {
    reached: world.state !== 'dead',
    time: world.time,
    diedAt: world.state === 'dead' ? world.time : null,
    bossKills: world.bossKills,
    fights,
    level: world.level,
    kills: world.stats.kills,
    boons: { ...world.boons },
  };
}

// Boss Rush run from 7:30 until the Matriarch dies (state 'won'), the hero dies or the clock passes 450 + limit.
// fight is birth to her death; if she is still alive at the end (dead or timeout), birth to the end of the run.
export function runBossRush({ seed, bot, mortal = false, dt = 1 / 60, limit = 600, shop = {} }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop });
  world.bossCutsceneShown = true; // headless: no birth cutscene, she is placed when she is due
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

// Normal-mode run from 0:00 until the Matriarch dies (state 'won'), the hero dies or the clock reaches `limit` seconds.
// fight is her birth to her death (or to the end of the run while she lives); null if she never spawned.
// hpLeft and lowestHp are hero hp over max hp: now, and the lowest seen during the run.
export function runFull({ seed, bot, hard = false, mortal = false, dt = 1 / 60, shop = {}, limit = 900 }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 }, shop, hard });
  world.bossCutsceneShown = true; // headless: no birth cutscene, she is placed when she is due
  world.invincible = !mortal;
  const move = BOTS[bot]({ x: world.player.x, y: world.player.y });
  const ratio = () => world.player.hp / world.heroStats.maxHp;
  let lowestHp = ratio();
  let bossSpawnAt = null;

  while (world.time < limit - 1e-9 && world.state !== 'won' && world.state !== 'dead') {
    stepWorld(world, dt, move(world));
    world.events.length = 0;
    if (bossSpawnAt === null && world.boss) bossSpawnAt = world.time;
    resolveLevelUps(world);
    lowestHp = Math.min(lowestHp, ratio());
  }

  return {
    result: world.state === 'won' ? 'won' : world.state === 'dead' ? 'dead' : 'timeout',
    time: world.time,
    fight: bossSpawnAt === null ? null : (world.bossDiedAt ?? world.time) - bossSpawnAt,
    hpLeft: ratio(),
    lowestHp,
    level: world.level,
    kills: world.stats.kills,
  };
}
