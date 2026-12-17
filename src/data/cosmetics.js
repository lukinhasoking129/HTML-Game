// Hero capes. swap maps the exact colours of the hero's SVG text to the cape colours; unlock is the achievement that opens it.
export const COLORS = Object.freeze({
  bone: {
    name: 'Bone',
    unlock: 'firstEvolution',
    swap: { '#078095': '#aaa386', '#085a6c': '#857e65', '#0d315a': '#5a5442', '#0a1b2c': '#1d1a12' },
  },
  wine: {
    name: 'Wine',
    unlock: 'thousandKills',
    swap: { '#078095': '#9c4658', '#085a6c': '#762f42', '#0d315a': '#4d1d2e', '#0a1b2c': '#1e0a12' },
  },
  abyss: {
    name: 'Abyss',
    unlock: 'fullShop',
    swap: {
      '#078095': '#585366', '#085a6c': '#423e4e', '#0d315a': '#2b2835', '#0a1b2c': '#0a090e',
      '#3fc4c0': '#e8353f', '#0f4f4d': '#5c121a', '#8f3e48': '#c4202c',
    },
  },
  oldGold: {
    name: 'Old Gold',
    unlock: 'hardWin',
    swap: { '#078095': '#b09338', '#085a6c': '#85692a', '#0d315a': '#57431d', '#0a1b2c': '#1d1608' },
  },
});

// The colour id saved as equipped, when it is a known colour and its achievement is earned; otherwise null.
export function equippedColor(save) {
  const id = save.cosmetics?.color;
  if (typeof id !== 'string' || !Object.hasOwn(COLORS, id)) return null;
  return Object.hasOwn(save.achievements, COLORS[id].unlock) ? id : null;
}

// Hero accessories: pieces drawn on the head (their files are listed in assets/parts/hero.json). unlock is the achievement that opens it.
export const ACCESSORIES = Object.freeze({
  boneCrown: { name: 'Bone Crown', unlock: 'fourPassives' },
  horns: { name: 'Horns', unlock: 'endless20' },
});

// The accessory id saved as equipped, when it is a known accessory and its achievement is earned; otherwise null.
export function equippedAccessory(save) {
  const id = save.cosmetics?.accessory;
  if (typeof id !== 'string' || !Object.hasOwn(ACCESSORIES, id)) return null;
  return Object.hasOwn(save.achievements, ACCESSORIES[id].unlock) ? id : null;
}

// Hero effects: a strike or a trail drawn with the hero. unlock is the achievement that opens it.
export const EFFECTS = Object.freeze({
  wineClaw: { name: 'Wine Claw', unlock: 'eliteSlayer' },
  inkTrail: { name: 'Ink Trail', unlock: 'allEvolutions' },
  boneBurst: { name: 'Bone Burst', unlock: 'bareWin' },
});

// The effect id saved as equipped, when it is a known effect and its achievement is earned; otherwise null.
export function equippedEffect(save) {
  const id = save.cosmetics?.effect;
  if (typeof id !== 'string' || !Object.hasOwn(EFFECTS, id)) return null;
  return Object.hasOwn(save.achievements, EFFECTS[id].unlock) ? id : null;
}

// Replaces each #rrggbb that swap lists (any letter case) in one pass; the rest of the text stays as it is.
export function recolor(svgText, swap) {
  if (!swap) return svgText;
  return svgText.replace(/#[0-9a-f]{6}\b/gi, (hex) => {
    const key = hex.toLowerCase();
    return Object.hasOwn(swap, key) ? swap[key] : hex;
  });
}
