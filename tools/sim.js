// Headless balance run: plays a bot through createWorld/stepWorld and reports the numbers. Pure logic, no DOM.
import { createWorld, stepWorld } from '../src/game/world.js';
import { rollCards, applyCard } from '../src/game/levelup.js';

const CARD_ORDER = ['newWeapon', 'weaponUp', 'passiveUp', 'newPassive', 'heal', 'ichor'];
const RADIUS = 200; // circle bot's orbit, around the start point
const PULL_SCALE = 50; // radial correction reaches full strength 50 units off the orbit
const KITE_THREAT_RANGE = 250; // kite bot reacts to enemies this close
const KITE_GEM_RANGE = 400; // ...and seeks gems this close when nothing threatens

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

// Returns levelAt (level at the end of each minute; after a death, the level at death), firstLevelUp and diedAt (seconds or null), kills and damageByWeapon.
export function runSim({ seed, bot, minutes = 8, mortal = false, dt = 1 / 60 }) {
  if (!BOTS[bot]) throw new Error(`unknown bot: ${bot}`);
  const world = createWorld({ seed, view: { w: 1920, h: 1080, zoom: 1, dpr: 1 } });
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
  };
}
