// Heal, magnet, ichor and chest pickups: dropped by kills, pulled in and collected by the hero. Pure logic.
import { ITEMS } from '../data/items.js';
import { grantCard, rollCards } from './levelup.js';
import { pullToward } from './pickups.js';

export function spawnItem(world, kind, x, y) {
  const it = world.items.spawn();
  if (!it) return null;
  it.kind = kind;
  it.x = x;
  it.y = y;
  it.radius = ITEMS[kind].radius;
  it.speed = 0;
  it.pulled = false;
  return it;
}

// Each drop is an independent roll. Chests are not dropped by kills.
export function rollDrops(world, x, y) {
  for (const kind of ['heal', 'magnet', 'ichor']) {
    if (world.rng.chance(ITEMS[kind].chance)) spawnItem(world, kind, x, y);
  }
}

function collect(world, it) {
  if (it.kind === 'heal') {
    world.player.hp = Math.min(world.heroStats.maxHp, world.player.hp + ITEMS.heal.heal);
  } else if (it.kind === 'magnet') {
    for (const g of world.gems.items) g.pulled = true;
  } else if (it.kind === 'ichor') {
    world.ichor += ITEMS.ichor.value;
  } else if (it.kind === 'chest') {
    world.ichor += ITEMS.chest.ichor;
    const card = rollCards(world, 1)[0];
    grantCard(world, card);
    world.events.push({ type: 'chest', card });
  } else if (it.kind === 'bigChest') {
    world.pendingBossChests++;
    if (world.state === 'playing') world.state = 'levelup'; // never overrides 'dead' or 'won'
  }
  world.events.push({ type: 'item', kind: it.kind });
}

// Walks backwards so release() is safe, same as updateGems.
export function updateItems(world, dt) {
  const p = world.player;
  const items = world.items.items;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    const dist = Math.hypot(p.x - it.x, p.y - it.y);
    if (!it.pulled && dist <= world.heroStats.pickupRadius) it.pulled = true;
    if (it.pulled) pullToward(it, p, dt);

    if (Math.hypot(p.x - it.x, p.y - it.y) < p.radius + it.radius) {
      collect(world, it);
      world.items.release(it);
    }
  }
}
