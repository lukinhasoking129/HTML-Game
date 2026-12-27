import { BOSS } from '../data/boss.js';
import { ITEMS } from '../data/items.js';
import { SHOP, SHOP_ORDER } from '../data/shop.js';

// Endless: the Matriarch comes back again and again, each round tougher. Set once per run.
export function setupEndless(world) {
  world.mode = 'endless';
  world.nextBossAt = BOSS.at;
  world.bossKills = 0;
  world.nextBombAt = ITEMS.bomb.gap; // the first minute has no bomb
  world.ichorAt8 = null;
}

// Round of the fight in progress: 1 outside endless.
export function bossRound(world) {
  return world.mode === 'endless' ? world.bossKills + 1 : 1;
}

const TRICKS = ['doubleSweep', 'bruteBrood', 'doubleBurrow'];

// Hard is a switch of the normal mode, with a fight of its own.
const fightMode = (world) => (world.hard && world.mode === 'normal' ? 'hard' : world.mode);

// The trick of the Endless round that starts now: none in round 1, then the three in turn.
// The other modes go by her phase (1 to 3).
export function bossTrick(world, phase = 1) {
  if (world.mode !== 'endless') return BOSS.tricks[fightMode(world)][phase - 1];
  const n = bossRound(world);
  return n === 1 ? null : TRICKS[(n - 2) % 3];
}

const SHOP_LEVELS = SHOP_ORDER.reduce((sum, id) => sum + SHOP[id].maxLevel, 0);

// Share of the shop bought, 0 to 1.
const shopShare = (shop) => SHOP_ORDER.reduce((sum, id) => sum + (shop[id] ?? 0), 0) / SHOP_LEVELS;

export function bossHp(world) {
  const extra = world.mode === 'bossrush' ? BOSS.rushHp : 1 + BOSS.shopHp * shopShare(world.shop);
  return BOSS.hp * extra * (1 + BOSS.endless.hpPerRound * (bossRound(world) - 1));
}

// Multiplier for every hit of hers: by the mode, and by the round in Endless.
export function bossDamageScale(world) {
  return (BOSS.hit[fightMode(world)] ?? 1) * (1 + BOSS.endless.damagePerRound * (bossRound(world) - 1));
}

// Endless only: the horde's multiplier (hp or damage, by key) grows each minute past BOSS.at. 1 otherwise,
// and 1 while the Matriarch lives, so her brood stays as her fight defines it.
export function hordeScale(world, key) {
  if (world.mode !== 'endless' || world.boss) return 1;
  return 1 + BOSS.endless.horde[key] * Math.max(0, (world.time - BOSS.at) / 60);
}

// Next time she is due after a death at `now`. Slots are BOSS.at + every * k. If the fight ran past
// the slot that came after her spawn, she returns `delay` seconds after the death instead.
export function nextEndlessBossAt(world, now) {
  const { every, delay } = BOSS.endless;
  const k = Math.floor((world.bossBornAt - BOSS.at) / every) + 1;
  const slot = BOSS.at + k * every;
  return now > slot ? now + delay : slot;
}
