// Heal, magnet, ichor, bomb and chest pickups: dropped by kills, pulled in and collected by the hero. Pure logic.
import { ITEMS } from '../data/items.js';
import { HARD } from '../data/waves.js';
import { visibleRect } from '../core/camera.js';
import { applyDamage } from './combat.js';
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

// Each drop is an independent roll. Chests are not dropped by kills. Bombs fall in Endless only, at most one per gap.
export function rollDrops(world, x, y) {
  for (const kind of ['heal', 'magnet', 'ichor']) {
    const less = kind === 'heal' && world.hard ? HARD.heal : 1;
    if (world.rng.chance(ITEMS[kind].chance * less)) spawnItem(world, kind, x, y);
  }
  if (world.mode === 'endless' && world.time >= world.nextBombAt && world.rng.chance(ITEMS.bomb.chance)) {
    if (spawnItem(world, 'bomb', x, y)) world.nextBombAt = world.time + ITEMS.bomb.gap;
  }
}

// Every foe whose body shows on screen dies, with its usual drops. The Matriarch loses a share of her max hp and keeps
// at least 1; under the ground she takes nothing, as from any weapon.
function detonate(world) {
  const p = world.player;
  const r = visibleRect(p, world.view.w, world.view.h, world.view.zoom);
  let bossHit = null;
  for (const e of world.enemies.items.slice()) {
    if (e.x + e.radius < r.x0 || e.x - e.radius > r.x1 || e.y + e.radius < r.y0 || e.y - e.radius > r.y1) continue;
    if (!e.boss) {
      applyDamage(world, e, e.hp, null);
      continue;
    }
    const amount = applyDamage(world, e, Math.min(e.maxHp * ITEMS.bomb.bossShare, e.hp - 1), null);
    if (amount > 0) bossHit = { x: e.x, y: e.y, amount };
  }
  world.events.push({ type: 'bomb', x: p.x, y: p.y, bossHit });
}

function collect(world, it) {
  if (it.kind === 'heal') {
    world.player.hp = Math.min(world.heroStats.maxHp, world.player.hp + ITEMS.heal.heal);
  } else if (it.kind === 'magnet') {
    for (const g of world.gems.items) g.pulled = true;
  } else if (it.kind === 'ichor') {
    world.ichor += ITEMS.ichor.value;
  } else if (it.kind === 'bomb') {
    detonate(world);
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
