// Text and icon lookups for the UI: chest toast, HUD slot row, card icons. Pure logic: no DOM.
import { ITEMS } from '../data/items.js';
import { WEAPONS, EVOLVED_LEVEL } from '../data/weapons.js';

export { EVOLVED_LEVEL }; // kept for existing importers; the value lives in data/weapons.js

const HUD_SLOTS_PER_KIND = 4;

// Name and icon of a weapon at a level; EVOLVED_LEVEL is the evolution.
export function weaponName(id, level) {
  return level >= EVOLVED_LEVEL ? WEAPONS[id].evolution.name : WEAPONS[id].name;
}

export function weaponIconSrc(id, level) {
  return level >= EVOLVED_LEVEL ? `assets/icons/${WEAPONS[id].evolution.id}.svg` : `assets/icons/${id}.svg`;
}

// Two lines: the item the chest granted, then the ichor it added.
export function chestToastText(card) {
  const head = card.kind === 'heal' || card.kind === 'ichor' ? card.name : `${card.name} LV ${card.to}`;
  return [`CHEST · ${head}`, `+${ITEMS.chest.ichor} ICHOR`];
}

const BOSS_BLOWS = {
  burrow: 'The Matriarch rose beneath you',
  slam: 'Crushed by the Matriarch\'s sickle',
  sweep: 'Burned by the Matriarch\'s gaze',
  contact: 'Crushed by the Matriarch\'s body',
};
const FOE_BLOWS = { crawler: 'Torn apart by', flyer: 'Slashed by', brute: 'Crushed by', spitter: 'Bitten by' };

// One line that says what killed the hero (world.death, set by damagePlayer).
export function deathCause(death) {
  if (death?.by === 'shot') return 'Melted by a Spitter\'s acid';
  const foe = death?.foe;
  if (!foe) return 'The abyss took you';
  if (foe.boss) return BOSS_BLOWS[death.by];
  const name = foe.type[0].toUpperCase() + foe.type.slice(1);
  return `${FOE_BLOWS[foe.type]} ${foe.elite ? 'an elite' : 'a'} ${name}`;
}

// 4 weapon slots, then 4 passive slots. Owned items in insertion order; empty slots are null.
export function hudSlots(inventory) {
  const owned = (table, kind) => Object.entries(table)
    .filter(([, level]) => level > 0)
    .slice(0, HUD_SLOTS_PER_KIND)
    .map(([id, level]) => ({ id, level, kind }));
  const weapons = owned(inventory.weapons, 'weapon');
  const passives = owned(inventory.passives, 'passive');
  const pad = (list) => [...list, ...Array(HUD_SLOTS_PER_KIND - list.length).fill(null)];
  return [...pad(weapons), ...pad(passives)];
}

// Heal and ichor cards have no icon of their own; they use the pickup art. An evolution card uses the evolved icon.
// A boon card carries its own icon path (from data/passives.js).
export function cardIconSrc(card) {
  if (card.kind === 'boon') return card.icon;
  if (card.kind === 'heal') return 'assets/item-heal.svg';
  if (card.kind === 'ichor') return 'assets/item-ichor.svg';
  if (card.kind === 'evolution') return weaponIconSrc(card.id, card.to);
  return `assets/icons/${card.id}.svg`;
}
