// Damage, death and contact damage. Pure logic: no DOM, no canvas.
import { ENEMIES } from '../data/enemies.js';
import { CONTACT_COOLDOWN } from '../data/balance.js';
import { BOSS } from '../data/boss.js';
import { damagePlayer } from './player.js';
import { nextEndlessBossAt, bossDamageScale } from './endless.js';
import { dropXp } from './pickups.js';
import { rollDrops, spawnItem } from './items.js';
import { HURT_TIME } from '../render/puppetpose.js';

const CRIT = 2;
const WHITE = 0.08; // seconds a foe stays white after a blow
const WHITE_EVERY = 0.4; // ...at most this often for each foe: over three flashes a second can harm a photosensitive player

// Deals up to `amount` damage to `enemy` (never more than its remaining hp) and pushes it.
// kx/ky is the raw push; the enemy's knockbackResist scales it here.
// A weapon may find a weak spot (Weak Spots) and hit twice as hard. The dice are rolled only with a chance to win.
// weaponId null is the bomb: it is no weapon, so it stays out of the damage table and shows no number per foe.
export function applyDamage(world, enemy, amount, weaponId, kx = 0, ky = 0) {
  // Dead (still in the grid until the next step), or buried: the grid is built before she buries herself, so weapons can still reach her that step.
  if (enemy.hp <= 0 || enemy.buried) return 0;
  // The hero's death in this same step beats hers: the Matriarch keeps 1 hp.
  const floor = enemy.boss && world.state === 'dead' ? 1 : 0;
  const chance = world.heroStats?.critChance ?? 0;
  const crit = weaponId !== null && chance > 0 && world.rng.chance(chance);
  const dealt = Math.min(crit ? amount * CRIT : amount, enemy.hp - floor);
  if (dealt <= 0) return 0;
  enemy.hp -= dealt;
  if (world.time - enemy.whiteAt >= WHITE_EVERY) {
    enemy.flash = WHITE;
    enemy.whiteAt = world.time;
  }
  enemy.hurtT = HURT_TIME; // the puppet's hit pose; the sprite ignores it
  const k = 1 - ENEMIES[enemy.type].knockbackResist;
  enemy.kx += kx * k;
  enemy.ky += ky * k;
  if (weaponId !== null) {
    world.stats.damageByWeapon[weaponId] = (world.stats.damageByWeapon[weaponId] ?? 0) + dealt;
    world.events.push({ type: 'hit', x: enemy.x, y: enemy.y, amount: dealt, weaponId, ...(crit ? { crit } : {}) });
  }
  if (enemy.hp <= 0) {
    enemy.hp = 0;
    if (enemy.boss) {
      killBoss(world, enemy);
      return dealt;
    }
    world.stats.kills++;
    if (enemy.elite) world.stats.eliteKills++;
    dropXp(world, enemy.x, enemy.y, enemy.xp);
    rollDrops(world, enemy.x, enemy.y);
    if (enemy.elite) spawnItem(world, 'chest', enemy.x, enemy.y);
    world.events.push({
      type: 'kill', x: enemy.x, y: enemy.y, enemyType: enemy.type, elite: enemy.elite, facing: enemy.facing, scale: enemy.scale,
    });
    world.enemies.release(enemy);
  }
  return dealt;
}

const BOSS_FX = new Set(['sweepWarn', 'sweep', 'slamWarn', 'slamRing']);

// The Matriarch dies: her attack effects stop, and everything left dies with her without gems or kills.
// Endless: she is not a victory; she drops a big chest that is never lost (a full pool gives up its oldest item),
// the next due time is set and the run goes on. Normal and Boss Rush drop nothing.
function killBoss(world, boss) {
  world.events.push({ type: 'bossDeath', x: boss.x, y: boss.y, facing: boss.facing });
  world.boss = null;
  if (world.mode === 'endless') {
    world.bossKills++;
    world.bossSpawned = false;
    world.nextBossAt = nextEndlessBossAt(world, world.time);
    if (!spawnItem(world, 'bigChest', boss.x, boss.y)) {
      world.items.release(world.items.items.find((i) => i.kind !== 'bigChest'));
      spawnItem(world, 'bigChest', boss.x, boss.y);
    }
  } else {
    world.bossDiedAt = world.time; // the Boss Rush fight timer ends here
    world.victoryT = BOSS.victoryDelay;
  }
  for (let i = world.effects.length - 1; i >= 0; i--) if (BOSS_FX.has(world.effects[i].type)) world.effects.splice(i, 1);
  for (const e of world.enemies.items.slice()) {
    e.hp = 0; // a weapon still holding this enemy gets 0 back from applyDamage
    world.enemies.release(e);
  }
}

// Each enemy touching the hero hurts it once per CONTACT_COOLDOWN.
export function updateContact(world, dt) {
  const p = world.player;
  for (const e of world.enemies.items) {
    e.contactCd = Math.max(0, e.contactCd - dt);
    if (e.contactCd > 0 || e.buried) continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius) {
      damagePlayer(world, e.boss ? e.damage * bossDamageScale(world) : e.damage, { by: 'contact', foe: e });
      e.contactCd = CONTACT_COOLDOWN;
    }
  }
}
