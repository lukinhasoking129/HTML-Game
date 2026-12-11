// Passive upgrades and the hero stats they produce. Pure data and logic.
import { SHOP, SHOP_ORDER } from './shop.js';

// per[stat] is added for each passive level. speed and pickupRadius are fractions of
// the base value; damageMul and areaMul are added to 1; armor and regen are flat.
export const PASSIVES = {
  thickHide: { id: 'thickHide', name: 'Thick Hide', blurb: 'Take 1 less damage per hit.', maxLevel: 5, per: { armor: 1 } },
  quickTendrils: { id: 'quickTendrils', name: 'Quick Tendrils', blurb: 'Move 8% faster.', maxLevel: 5, per: { speed: 0.08 } },
  abyssalPull: { id: 'abyssalPull', name: 'Abyssal Pull', blurb: 'Pull XP from farther away.', maxLevel: 5, per: { pickupRadius: 0.25 } },
  sharpBone: { id: 'sharpBone', name: 'Sharp Bone', blurb: 'Deal 10% more damage.', maxLevel: 5, per: { damageMul: 0.1 } },
  manyEyes: { id: 'manyEyes', name: 'Many Eyes', blurb: 'Weapons hit 10% wider.', maxLevel: 5, per: { areaMul: 0.1 } },
  hunger: { id: 'hunger', name: 'Hunger', blurb: 'Regenerate 0.3 HP per second.', maxLevel: 5, per: { regen: 0.3 } },
};

// Full hero stats from the base HERO, the owned passive levels and the shop levels (shop: id → level).
export function computeStats(hero, passives, shop = {}) {
  const total = (key) => {
    let sum = 0;
    for (const id in passives) sum += (PASSIVES[id].per[key] ?? 0) * passives[id];
    for (const id of SHOP_ORDER) sum += (SHOP[id].per[key] ?? 0) * (shop[id] ?? 0);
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
  };
}
