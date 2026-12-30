// XP, level-ups and the cards offered on each level-up. Pure logic: no DOM, no canvas.
import { HERO, xpToNext } from '../data/balance.js';
import { WEAPONS, WEAPON_ORDER, MAX_LEVEL, EVOLVED_LEVEL } from '../data/weapons.js';
import { PASSIVES, BOONS, computeStats } from '../data/passives.js';
import { HARD } from '../data/waves.js';

const HEAL_AMOUNT = 30;
const ICHOR_AMOUNT = 15;
const SMALL_BOONS = ['smallDamage', 'smallHp', 'smallSpeed'];
const BIG_BOONS = ['bigDamage', 'bigHp', 'bigArea'];

function boonCard(id) {
  const b = BOONS[id];
  return { kind: 'boon', id, name: b.name, text: b.text, icon: b.icon, big: b.big };
}

// Adds XP, runs the level loop and returns how many levels were gained.
export function addXp(world, amount) {
  world.xp += world.hard ? amount * HARD.xp : amount;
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

// Card text per stat. Returns null when the change to that stat gets no line on the card.
const DIFF_TEXT = {
  damage: (a, b) => `Damage ${a} → ${b}`,
  cooldown: (a, b) => `Cooldown ${a} → ${b} s`,
  range: (a, b) => `Range ${a} → ${b}`,
  width: (a, b) => `Width ${a} → ${b}`,
  beams: (a, b) => `Beams ${a} → ${b}`,
  backSwing: (a, b) => (!a && b ? 'Also strikes behind' : null),
  shards: (a, b) => `Shards ${a} → ${b}`,
  active: (a, b) => `Active ${a} → ${b} s`,
  off: (a, b) => (b === 0 ? 'Always active' : `Off ${a} → ${b} s`), // off 0 means always active
  length: (a, b) => `Length ${a} → ${b}`,
  vertical: (a, b) => (!a && b ? 'Adds two side lashes' : null),
  radius: (a, b) => `Radius ${a} → ${b}`,
  rings: (a, b) => (b === 2 ? 'Second ring' : `Rings ${a} → ${b}`),
  pools: (a, b) => `Pools ${a} → ${b}`,
  harpoons: (a, b) => (b === 2 ? 'Second harpoon' : `Harpoons ${a} → ${b}`),
  eyes: (a, b) => `Eyes ${a} → ${b}`,
  burst: (a, b) => `Burst ${a} → ${b}`,
  duration: (a, b) => `Duration ${a} → ${b} s`,
};

// Describes what changes from one weapon level to the next, for the card text.
export function weaponDiff(a, b) {
  const parts = [];
  for (const key of Object.keys(DIFF_TEXT)) {
    if (a[key] === b[key]) continue;
    const text = DIFF_TEXT[key](a[key], b[key]);
    if (text) parts.push(text);
  }
  return parts.join(' · ');
}

// Weapons at the max level whose partner passive is owned: the ids that can evolve now.
export function evolutionsReady(world) {
  const inv = world.inventory;
  return WEAPON_ORDER.filter((id) => {
    const evo = WEAPONS[id].evolution;
    return (inv.weapons[id] ?? 0) === MAX_LEVEL && (inv.passives[evo.passive] ?? 0) >= 1;
  });
}

// Synergy line on a card: the passive a weapon evolves with, or the weapon a passive evolves with (when owned).
function synergyHint(inv, kind, id) {
  if (kind === 'newWeapon' || kind === 'weaponUp') {
    return `Evolves with ${PASSIVES[WEAPONS[id].evolution.passive].name}`;
  }
  const pair = WEAPON_ORDER.find((w) => WEAPONS[w].evolution.passive === id);
  const lv = pair ? inv.weapons[pair] ?? 0 : 0;
  if (lv >= 1 && lv <= MAX_LEVEL) return `Evolves ${WEAPONS[pair].name}`; // no hint once that weapon has evolved
  return undefined;
}

// Every upgrade and new item the hero can take now, as [card, weight]: upgrades weigh 2, new items weigh 1.
function candidates(world) {
  const inv = world.inventory;
  const cands = [];

  for (const id of WEAPON_ORDER) {
    const w = WEAPONS[id];
    const lv = inv.weapons[id] ?? 0;
    if (lv >= 1 && lv < MAX_LEVEL) {
      cands.push([
        {
          kind: 'weaponUp', id, from: lv, to: lv + 1, name: w.name, text: weaponDiff(w.levels[lv - 1], w.levels[lv]),
          hint: synergyHint(inv, 'weaponUp', id),
        },
        2,
      ]);
    }
  }
  const ownedWeapons = Object.values(inv.weapons).filter((l) => l > 0).length;
  if (ownedWeapons < HERO.weaponSlots) {
    for (const id of WEAPON_ORDER) {
      if ((inv.weapons[id] ?? 0) === 0) {
        cands.push([
          {
            kind: 'newWeapon', id, from: 0, to: 1, name: WEAPONS[id].name, text: WEAPONS[id].blurb,
            hint: synergyHint(inv, 'newWeapon', id),
          },
          1,
        ]);
      }
    }
  }

  for (const id of Object.keys(PASSIVES)) {
    const p = PASSIVES[id];
    const lv = inv.passives[id] ?? 0;
    if (lv >= 1 && lv < p.maxLevel) {
      cands.push([
        { kind: 'passiveUp', id, from: lv, to: lv + 1, name: p.name, text: p.blurb, hint: synergyHint(inv, 'passiveUp', id) },
        2,
      ]);
    }
  }
  const ownedPassives = Object.values(inv.passives).filter((l) => l > 0).length;
  if (ownedPassives < HERO.passiveSlots) {
    for (const id of Object.keys(PASSIVES)) {
      const p = PASSIVES[id];
      if ((inv.passives[id] ?? 0) === 0 && world.time >= (p.from ?? 0)) {
        cands.push([
          { kind: 'newPassive', id, from: 0, to: 1, name: p.name, text: p.blurb, hint: synergyHint(inv, 'newPassive', id) },
          1,
        ]);
      }
    }
  }

  return cands;
}

// Moves random cards from cands to picked until it has `count` or cands is empty.
function draw(world, picked, cands, count) {
  while (picked.length < count && cands.length > 0) {
    const card = world.rng.weighted(cands);
    cands.splice(cands.findIndex(([c]) => c === card), 1);
    picked.push(card);
  }
}

// Fallbacks, at most one of each, so the pool never runs dry.
function fillUp(picked, count) {
  const fallbacks = [
    { kind: 'heal', name: 'Heal', text: `Restore ${HEAL_AMOUNT} HP.` },
    { kind: 'ichor', name: `+${ICHOR_AMOUNT} Ichor`, text: 'Keep it for the shop.' },
  ];
  for (const fb of fallbacks) {
    if (picked.length < count) picked.push(fb);
  }
  return picked;
}

// Draws `count` distinct cards. An evolution ready goes first.
export function rollCards(world, count = 3) {
  const picked = [];
  const ready = evolutionsReady(world);
  if (ready.length > 0) {
    const id = ready.length > 1 ? world.rng.pick(ready) : ready[0];
    const evo = WEAPONS[id].evolution;
    picked.push({ kind: 'evolution', id, from: MAX_LEVEL, to: EVOLVED_LEVEL, name: evo.name, text: evo.blurb });
  }
  draw(world, picked, candidates(world), count);
  return fillUp(picked, count);
}

const inHand = (shown, card) => shown.some((s) => s.kind === card.kind && s.id === card.id);

// Whether a reroll would bring at least one card that is not in the hand. The Matriarch's chest always has the same three.
export function canReroll(world, shown) {
  return world.pendingBossChests === 0 && candidates(world).some(([card]) => !inHand(shown, card));
}

// A new hand in place of `shown`: an evolution stays, and the cards just seen come back only when nothing else is left.
export function rerollCards(world, shown) {
  const picked = shown.filter((card) => card.kind === 'evolution');
  const cands = candidates(world);
  draw(world, picked, cands.filter(([card]) => !inHand(shown, card)), shown.length);
  draw(world, picked, cands.filter(([card]) => inHand(shown, card)), shown.length);
  return fillUp(picked, shown.length);
}

// The cards for the next card screen. A pending Matriarch chest comes first, with its three big boons.
// Endless: a fully upgraded run gets the three small boons in place of the ichor card.
export function levelCards(world) {
  if (world.pendingBossChests > 0) return BIG_BOONS.map(boonCard);
  const cards = rollCards(world, 3);
  if (world.mode !== 'endless' || !cards.every((c) => c.kind === 'heal' || c.kind === 'ichor')) return cards;
  return [...SMALL_BOONS.map(boonCard), cards.find((c) => c.kind === 'heal')];
}

// Applies a card's effect and recomputes the hero stats. Does not touch the level-up queue.
export function grantCard(world, card) {
  const inv = world.inventory;
  if (card.kind === 'heal') {
    world.player.hp = Math.min(world.heroStats.maxHp, world.player.hp + HEAL_AMOUNT);
  } else if (card.kind === 'ichor') {
    world.ichor += ICHOR_AMOUNT;
  } else if (card.kind === 'newWeapon' || card.kind === 'weaponUp' || card.kind === 'evolution') {
    inv.weapons[card.id] = card.to;
    if (card.kind === 'evolution') {
      world.stats.evolved.push(card.id);
      world.events.push({ type: 'evolve', id: card.id });
    }
  } else if (card.kind === 'newPassive' || card.kind === 'passiveUp') {
    inv.passives[card.id] = card.to;
  } else if (card.kind === 'boon') {
    world.boons[card.id] = (world.boons[card.id] ?? 0) + 1;
  }
  world.heroStats = computeStats(HERO, inv.passives, world.shop, world.boons);
  if (card.kind === 'boon' && card.id === 'bigHp') world.player.hp = world.heroStats.maxHp;
  if (card.kind === 'boon' && card.id === 'smallHp') world.player.hp = Math.min(world.heroStats.maxHp, world.player.hp + BOONS.smallHp.per.maxHp);
}

// Applies a chosen card and closes one pending level-up, or one pending Matriarch chest for a big boon.
export function applyCard(world, card) {
  const queue = card.big ? 'pendingBossChests' : 'pendingLevelUps';
  if (world[queue] <= 0) return; // a stray pick must not push the queue below zero
  grantCard(world, card);
  world[queue] -= 1;
  if (world.pendingLevelUps === 0 && world.pendingBossChests === 0) world.state = 'playing';
}
