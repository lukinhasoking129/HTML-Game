// XP, level-ups and the cards offered on each level-up. Pure logic: no DOM, no canvas.
import { HERO, xpToNext } from '../data/balance.js';
import { WEAPONS, WEAPON_ORDER } from '../data/weapons.js';
import { PASSIVES, computeStats } from '../data/passives.js';

const MAX_LEVEL = 5;
const HEAL_AMOUNT = 30;
const ICHOR_AMOUNT = 15;

// Adds XP, runs the level loop and returns how many levels were gained.
export function addXp(world, amount) {
  world.xp += amount;
  let gained = 0;
  while (world.xp >= xpToNext(world.level)) {
    world.xp -= xpToNext(world.level);
    world.level += 1;
    world.pendingLevelUps += 1;
    gained++;
    world.events.push({ type: 'levelup', level: world.level });
  }
  // Dead heroes keep their 'dead' state even if a gem is collected in the same step.
  if (world.pendingLevelUps > 0 && world.state === 'playing') world.state = 'levelup';
  return gained;
}

// Describes what changes from one weapon level to the next, for the card text.
function weaponDiff(a, b) {
  const parts = [];
  if (a.damage !== b.damage) parts.push(`Damage ${a.damage} → ${b.damage}`);
  if (a.cooldown !== b.cooldown) parts.push(`Cooldown ${a.cooldown} → ${b.cooldown} s`);
  if (a.range !== b.range) parts.push(`Range ${a.range} → ${b.range}`);
  if (a.width !== b.width) parts.push(`Width ${a.width} → ${b.width}`);
  if (a.beams !== b.beams) parts.push(`Beams ${a.beams} → ${b.beams}`);
  if (!a.backSwing && b.backSwing) parts.push('Also strikes behind');
  return parts.join(' · ');
}

// Draws `count` distinct cards. Weighted: upgrades weigh 2, new items weigh 1.
export function rollCards(world, count = 3) {
  const inv = world.inventory;
  const cands = [];

  for (const id of WEAPON_ORDER) {
    const w = WEAPONS[id];
    const lv = inv.weapons[id] ?? 0;
    if (lv >= 1 && lv < w.levels.length) {
      cands.push([
        { kind: 'weaponUp', id, from: lv, to: lv + 1, name: w.name, text: weaponDiff(w.levels[lv - 1], w.levels[lv]) },
        2,
      ]);
    }
  }
  const ownedWeapons = Object.values(inv.weapons).filter((l) => l > 0).length;
  if (ownedWeapons < HERO.weaponSlots) {
    for (const id of WEAPON_ORDER) {
      if ((inv.weapons[id] ?? 0) === 0) {
        cands.push([{ kind: 'newWeapon', id, from: 0, to: 1, name: WEAPONS[id].name, text: WEAPONS[id].blurb }, 1]);
      }
    }
  }

  for (const id of Object.keys(PASSIVES)) {
    const p = PASSIVES[id];
    const lv = inv.passives[id] ?? 0;
    if (lv >= 1 && lv < p.maxLevel) {
      cands.push([{ kind: 'passiveUp', id, from: lv, to: lv + 1, name: p.name, text: p.blurb }, 2]);
    }
  }
  const ownedPassives = Object.values(inv.passives).filter((l) => l > 0).length;
  if (ownedPassives < HERO.passiveSlots) {
    for (const id of Object.keys(PASSIVES)) {
      const p = PASSIVES[id];
      if ((inv.passives[id] ?? 0) === 0) {
        cands.push([{ kind: 'newPassive', id, from: 0, to: 1, name: p.name, text: p.blurb }, 1]);
      }
    }
  }

  const picked = [];
  while (picked.length < count && cands.length > 0) {
    const card = world.rng.weighted(cands);
    cands.splice(cands.findIndex(([c]) => c === card), 1);
    picked.push(card);
  }

  // Fallbacks, at most one of each, so the pool never runs dry.
  const fallbacks = [
    { kind: 'heal', name: 'Heal', text: `Restore ${HEAL_AMOUNT} HP.` },
    { kind: 'ichor', name: `+${ICHOR_AMOUNT} Ichor`, text: 'Keep it for the shop.' },
  ];
  for (const fb of fallbacks) {
    if (picked.length < count) picked.push(fb);
  }
  return picked;
}

// Applies a chosen card, recomputes the hero stats and closes one pending level-up.
export function applyCard(world, card) {
  if (world.pendingLevelUps <= 0) return; // a stray pick must not push the queue below zero
  const inv = world.inventory;
  if (card.kind === 'heal') {
    world.player.hp = Math.min(world.heroStats.maxHp, world.player.hp + HEAL_AMOUNT);
  } else if (card.kind === 'ichor') {
    world.ichor += ICHOR_AMOUNT;
  } else if (card.kind === 'newWeapon' || card.kind === 'weaponUp') {
    inv.weapons[card.id] = card.to;
  } else if (card.kind === 'newPassive' || card.kind === 'passiveUp') {
    inv.passives[card.id] = card.to;
  }
  world.heroStats = computeStats(HERO, inv.passives);
  world.pendingLevelUps -= 1;
  if (world.pendingLevelUps === 0) world.state = 'playing';
}
