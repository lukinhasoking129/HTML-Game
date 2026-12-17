import { BOSS } from '../data/boss.js';

// Endless: the Matriarch comes back again and again, each round tougher. Set once per run.
export function setupEndless(world) {
  world.mode = 'endless';
  world.nextBossAt = BOSS.at;
  world.bossKills = 0;
  world.ichorAt8 = null;
}

// Round of the fight in progress: 1 outside endless.
export function bossRound(world) {
  return world.mode === 'endless' ? world.bossKills + 1 : 1;
}

const TRICKS = ['doubleSweep', 'bruteBrood', 'doubleBurrow'];

// The trick of the round that starts now: none outside endless and in round 1, then the three in turn.
export function bossTrick(world) {
  if (world.mode !== 'endless') return null;
  const n = bossRound(world);
  return n === 1 ? null : TRICKS[(n - 2) % 3];
}

export function bossHp(world) {
  return BOSS.hp * (1 + BOSS.endless.hpPerRound * (bossRound(world) - 1));
}

// Multiplier for every hit of hers in the current round.
export function bossDamageScale(world) {
  return 1 + BOSS.endless.damagePerRound * (bossRound(world) - 1);
}

// Next time she is due after a death at `now`. Slots are BOSS.at + every * k. If the fight ran past
// the slot that came after her spawn, she returns `delay` seconds after the death instead.
export function nextEndlessBossAt(world, now) {
  const { every, delay } = BOSS.endless;
  const k = Math.floor((world.bossBornAt - BOSS.at) / every) + 1;
  const slot = BOSS.at + k * every;
  return now > slot ? now + delay : slot;
}
