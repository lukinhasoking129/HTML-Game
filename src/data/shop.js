// Upgrade shop: permanent hero bonuses bought with Ichor. Pure data.
// per[stat] is added for each level: maxHp is flat, speed/pickupRadius/damageMul/regen follow the passives' rules.
export const SHOP = {
  vitality: { id: 'vitality', name: 'Vitality', blurb: '+10 max HP.', maxLevel: 5, cost: 50, per: { maxHp: 10 } },
  swiftness: { id: 'swiftness', name: 'Swiftness', blurb: '+5% move speed.', maxLevel: 5, cost: 60, per: { speed: 0.05 } },
  power: { id: 'power', name: 'Power', blurb: '+5% damage.', maxLevel: 5, cost: 80, per: { damageMul: 0.05 } },
  magnetism: { id: 'magnetism', name: 'Magnetism', blurb: '+10% pickup radius.', maxLevel: 3, cost: 40, per: { pickupRadius: 0.1 } },
  recovery: { id: 'recovery', name: 'Recovery', blurb: '+0.2 HP per second.', maxLevel: 3, cost: 70, per: { regen: 0.2 } },
  secondChance: { id: 'secondChance', name: 'Second Chance', blurb: 'Revive once per run at half HP and push foes away.', maxLevel: 1, cost: 500, per: {} },
};

export const SHOP_ORDER = ['vitality', 'swiftness', 'power', 'magnetism', 'recovery', 'secondChance'];
