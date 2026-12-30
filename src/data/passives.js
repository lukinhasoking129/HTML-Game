// Passive upgrades and the hero stats they produce. Pure data and logic.
import { SHOP, SHOP_ORDER } from './shop.js';

// per[stat] is added for each passive level. speed and pickupRadius are fractions of
// the base value; damageMul, areaMul and haste are added to 1; armor, regen and critChance are flat.
// from: seconds into the run before which it is not offered, as it would change nothing about the first foes.
export const PASSIVES = {
  thickHide: { id: 'thickHide', name: 'Thick Hide', blurb: 'Take 1 less damage per hit.', maxLevel: 5, per: { armor: 1 } },
  quickTendrils: { id: 'quickTendrils', name: 'Quick Tendrils', blurb: 'Move 8% faster.', maxLevel: 5, per: { speed: 0.08 } },
  abyssalPull: { id: 'abyssalPull', name: 'Abyssal Pull', blurb: 'Pull XP from farther away.', maxLevel: 5, per: { pickupRadius: 0.25 } },
  sharpBone: { id: 'sharpBone', name: 'Sharp Bone', blurb: 'Deal 10% more damage.', maxLevel: 5, per: { damageMul: 0.1 }, from: 90 },
  manyEyes: { id: 'manyEyes', name: 'Many Eyes', blurb: 'Weapons hit 10% wider.', maxLevel: 5, per: { areaMul: 0.1 } },
  hunger: { id: 'hunger', name: 'Hunger', blurb: 'Regenerate 0.3 HP per second.', maxLevel: 5, per: { regen: 0.3 } },
  racingPulse: { id: 'racingPulse', name: 'Racing Pulse', blurb: 'Weapons strike 6% faster.', maxLevel: 5, per: { haste: 0.06 } },
  weakSpots: { id: 'weakSpots', name: 'Weak Spots', blurb: '6% chance to deal double damage.', maxLevel: 5, per: { critChance: 0.06 }, from: 90 },
};

// Endless rewards: they stack without limit. big ones come from the Matriarch's chest, small ones from level-ups.
export const BOONS = {
  smallDamage: { id: 'smallDamage', name: 'Whetted Bone', text: '+3% damage.', icon: 'assets/icons/sharpBone.svg', big: false, per: { damageMul: 0.03 } },
  smallHp: { id: 'smallHp', name: 'Thick Blood', text: '+5 max HP.', icon: 'assets/icons/thickHide.svg', big: false, per: { maxHp: 5 } },
  smallSpeed: { id: 'smallSpeed', name: 'Restless Limbs', text: 'Move 2% faster.', icon: 'assets/icons/quickTendrils.svg', big: false, per: { speed: 0.02 } },
  bigDamage: { id: 'bigDamage', name: 'Abyssal Wrath', text: '+15% damage.', icon: 'assets/icons/sharpBone.svg', big: true, per: { damageMul: 0.15 } },
  bigHp: { id: 'bigHp', name: 'Dark Heart', text: '+30 max HP and full heal.', icon: 'assets/icons/hunger.svg', big: true, per: { maxHp: 30 } },
  bigArea: { id: 'bigArea', name: 'Wide Gaze', text: 'Weapons hit 10% wider.', icon: 'assets/icons/manyEyes.svg', big: true, per: { areaMul: 0.1 } },
};

// Full hero stats from the base HERO, the owned passive levels, the shop levels (shop: id → level)
// and the endless boons (boons: id → count).
export function computeStats(hero, passives, shop = {}, boons = {}) {
  const total = (key) => {
    let sum = 0;
    for (const id in passives) sum += (PASSIVES[id].per[key] ?? 0) * passives[id];
    for (const id of SHOP_ORDER) sum += (SHOP[id].per[key] ?? 0) * (shop[id] ?? 0);
    for (const id in boons) sum += (BOONS[id].per[key] ?? 0) * boons[id];
    return sum;
  };
  return {
    ...hero,
    maxHp: hero.maxHp + total('maxHp'),
    speed: hero.speed * (1 + total('speed')),
    pickupRadius: hero.pickupRadius * (1 + total('pickupRadius')),
    armor: hero.armor + total('armor'),
    regen: hero.regen + total('regen'),
    damageMul: 1 + total('damageMul'),
    areaMul: 1 + total('areaMul'),
    haste: 1 + total('haste'), // how fast the weapons' clocks run
    critChance: total('critChance'), // chance of a double hit, per foe hit
  };
}
