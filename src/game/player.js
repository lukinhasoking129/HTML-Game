// Hero state and movement. Pure logic: no DOM, no canvas.
import { ENEMIES } from '../data/enemies.js';
import { AD_REVIVE, KNOCK_DECAY, SECOND_CHANCE } from '../data/balance.js';
import { awayFrom } from './geom.js';

export function createPlayer(heroStats) {
  return { x: 0, y: 0, hp: heroStats.maxHp, facing: 1, moving: false, animT: 0, radius: heroStats.radius, invulnT: 0, pushT: 0, clearT: 0, pushed: false };
}

// move is a unit (or zero) vector from input.js.
export function updatePlayer(world, dt, move) {
  const p = world.player;
  const hs = world.heroStats;
  p.x += move.x * hs.speed * dt;
  p.y += move.y * hs.speed * dt;
  if (move.x !== 0) p.facing = move.x > 0 ? 1 : -1;
  p.moving = move.x !== 0 || move.y !== 0;
  p.animT += dt;
  p.hp = Math.min(hs.maxHp, p.hp + hs.regen * dt);
  p.invulnT = Math.max(0, p.invulnT - dt);
}

// Second Chance: a moment after the revive the arms of his mantle fling open and push the foes round him out to
// pushRadius, the closest ones the hardest. It does no damage and does not move the Matriarch. Needs this step's grid.
// After an ad's revive (clearT) it repeats, without the thud, so the foes stay away for a while.
export function updateRevivePush(world, dt) {
  const p = world.player;
  if (p.pushT <= 0) return;
  p.pushT -= dt;
  p.clearT = Math.max(0, p.clearT - dt);
  if (p.pushT > 0) return;
  p.pushT = p.clearT > 0 ? AD_REVIVE.every : 0;
  for (const e of world.grid.query(p.x, p.y, SECOND_CHANCE.pushRadius)) {
    if (e.boss || e.hp <= 0) continue;
    const u = awayFrom(p.x, p.y, e.x, e.y, p.facing);
    const short = Math.max(0, SECOND_CHANCE.pushRadius - Math.hypot(e.x - p.x, e.y - p.y));
    const push = short * KNOCK_DECAY * (1 - ENEMIES[e.type].knockbackResist * SECOND_CHANCE.resist);
    e.kx += u.x * push;
    e.ky += u.y * push;
  }
  if (!p.pushed) world.events.push({ type: 'revivePush', x: p.x, y: p.y });
  p.pushed = true;
}

// Half life, a short invulnerability (the hero blinks) and the push. clear: seconds the foes are kept away.
function revive(world, clear) {
  const p = world.player;
  p.hp = world.heroStats.maxHp / 2;
  p.invulnT = SECOND_CHANCE.invuln;
  p.pushT = SECOND_CHANCE.pushAt;
  p.clearT = clear;
  p.pushed = false;
  world.events.push({ type: 'revive', x: p.x, y: p.y });
}

// Brings the dead hero back after an ad, once per run. Returns false when it cannot.
export function reviveByAd(world) {
  if (world.state !== 'dead' || world.adRevived) return false;
  world.adRevived = true;
  world.death = null;
  // A level or a chest from the step he died in is still waiting for its cards.
  world.state = world.pendingLevelUps > 0 || world.pendingBossChests > 0 ? 'levelup' : 'playing';
  revive(world, AD_REVIVE.clear);
  return true;
}

// Armor reduces damage, but every hit does at least 1. Returns the damage applied.
// Outside 'playing' (level-up slow motion, death), during the victory delay and while invulnerable the hero takes no damage.
// by: what hit him, { by: 'contact' | 'shot' | 'sweep' | 'slam' | 'burrow', foe?, shot? }; the hit that kills is kept in world.death.
export function damagePlayer(world, amount, by = null) {
  const p = world.player;
  if (world.invincible || world.state !== 'playing' || world.victoryT > 0 || p.invulnT > 0) return 0;
  const applied = Math.max(1, amount - world.heroStats.armor);
  p.hp -= applied;
  if (world.stats.firstHurtAt === null) world.stats.firstHurtAt = world.time;
  if (p.hp <= 0 && world.secondChance) {
    world.secondChance = false; // one revive per run
    revive(world, 0);
  } else if (p.hp <= 0) {
    p.hp = 0;
    world.state = 'dead';
    world.death = by ?? { by: null };
  }
  const from = by?.foe ?? by?.shot; // where the blow came from, for the sound and the lit edge of the screen
  world.events.push(from ? { type: 'playerHurt', amount: applied, x: from.x, y: from.y } : { type: 'playerHurt', amount: applied });
  return applied;
}
