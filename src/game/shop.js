// Buying and refunding shop upgrades. Pure logic on the save object: no storage, no DOM.
import { SHOP, SHOP_ORDER } from '../data/shop.js';
import { grantAchievement, isShopFull } from '../core/save.js';

// Price of reaching `nextLevel`; every level costs the same step, so level n costs cost × n.
export function costOf(id, nextLevel) {
  return SHOP[id].cost * nextLevel;
}

// Spends Ichor for one level. Returns false (and changes nothing) when unknown, maxed or unaffordable.
export function buy(save, id) {
  const def = SHOP[id];
  if (!def) return false;
  const level = save.shop[id] ?? 0;
  if (level >= def.maxLevel) return false;
  const price = costOf(id, level + 1);
  if (!(save.ichor >= price)) return false;
  save.ichor -= price;
  save.shop[id] = level + 1;
  return true;
}

// Buys one level, then grants fullShop if this purchase filled the shop. Returns the id granted, or null.
// grantAchievement returns false once it has been paid, so Refund all and a second full shop pay nothing.
export function buyAndCheck(save, id) {
  if (!buy(save, id)) return null;
  return isShopFull(save.shop) && grantAchievement(save, 'fullShop') ? 'fullShop' : null;
}

// Gives back every Ichor spent on the shop and zeroes the levels. Returns the amount refunded.
export function refundAll(save) {
  let total = 0;
  for (const id of SHOP_ORDER) {
    const level = save.shop[id] ?? 0;
    for (let n = 1; n <= level; n++) total += costOf(id, n);
    save.shop[id] = 0;
  }
  save.ichor += total;
  return total;
}
