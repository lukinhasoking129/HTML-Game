// Hero state and movement. Pure logic: no DOM, no canvas.

export function createPlayer(heroStats) {
  return { x: 0, y: 0, hp: heroStats.maxHp, facing: 1, moving: false, animT: 0, radius: heroStats.radius, invulnT: 0 };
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

// Armor reduces damage, but every hit does at least 1. Returns the damage applied.
// Outside 'playing' (level-up slow motion, death), during the victory delay and while invulnerable the hero takes no damage.
export function damagePlayer(world, amount) {
  const p = world.player;
  if (world.invincible || world.state !== 'playing' || world.victoryT > 0 || p.invulnT > 0) return 0;
  const applied = Math.max(1, amount - world.heroStats.armor);
  p.hp -= applied;
  if (world.stats.firstHurtAt === null) world.stats.firstHurtAt = world.time;
  if (p.hp <= 0 && world.secondChance) {
    // Second Chance: one revive per run, at half life, then a short invulnerability (the hero blinks).
    world.secondChance = false;
    p.hp = world.heroStats.maxHp / 2;
    p.invulnT = 2;
    world.events.push({ type: 'revive', x: p.x, y: p.y });
  } else if (p.hp <= 0) {
    p.hp = 0;
    world.state = 'dead';
  }
  world.events.push({ type: 'playerHurt', amount: applied });
  return applied;
}
