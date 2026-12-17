// CLI: node tools/simulate.mjs --bot circle --seeds 1,2,3 [--mortal] [--shop none|max]
//      node tools/simulate.mjs --bossrush --bot circle --seeds 1,2,3,4,5 [--mortal] [--shop none|max]
//      node tools/simulate.mjs --endless --bot dodger --seeds 1,2 [--minutes 20] [--mortal] [--shop none|max]
//      node tools/simulate.mjs --full [--hard] --bot survivor --seeds 1,2,3 [--mortal] [--shop none|max]
// --shop max buys every shop item to its SHOP_MAX level; none (default) plays without the shop.
// --endless prints one row per seed (rows appear as each seed finishes); --minutes sets its length (default 20).
// --full plays a normal run from 0:00 to the Matriarch's death (or the hero's death, or 15 minutes); one row per seed
// as each finishes, then "won X of Y seeds". --hard plays it on Hard (only with --full).
// Prints one table per seed. Headless only; no files are written.
import { runSim, runBossRush, runEndless, runFull, BOTS } from './sim.js';
import { SHOP_MAX } from '../src/core/save.js';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const bot = opt('--bot') ?? 'circle';
const rawSeeds = (opt('--seeds') ?? '1').split(',');
const mortal = args.includes('--mortal');
const bossrush = args.includes('--bossrush');
const endless = args.includes('--endless');
const full = args.includes('--full');
const hard = args.includes('--hard');
const shopMode = opt('--shop') ?? 'none';
const minutesArg = Number(opt('--minutes') ?? '20');

if (!BOTS[bot]) {
  console.error(`unknown bot "${bot}". Use one of: ${Object.keys(BOTS).join(', ')}`);
  process.exit(1);
}

if (shopMode !== 'none' && shopMode !== 'max') {
  console.error(`unknown --shop "${shopMode}". Use none or max`);
  process.exit(1);
}
const shop = shopMode === 'max' ? SHOP_MAX : {};
const shopTag = shopMode === 'max' ? ' | shop max' : '';

const badSeed = rawSeeds.find((s) => !/^\d+$/.test(s));
if (badSeed !== undefined) {
  console.error(`invalid --seeds "${badSeed}": use integers like 1,2,3`);
  process.exit(1);
}
const seeds = rawSeeds.map(Number);

if (!(Number.isFinite(minutesArg) && minutesArg > 0)) {
  console.error(`invalid --minutes "${opt('--minutes')}": use a positive number like 20`);
  process.exit(1);
}
const minutes = minutesArg;

const fmtSec = (s) => (s === null ? '-' : `${s.toFixed(1)} s`);
const clock = (s) => {
  const t = Math.floor(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

function printFull() {
  const mode = mortal ? 'mortal' : 'invincible';
  const pct = (r) => `${Math.round(r * 100)}%`;
  let won = 0;
  console.log(`\n### Full run | ${hard ? 'hard' : 'normal'} | bot ${bot} | ${mode}${shopTag}\n`);
  console.log(`| Seed | Result | Time | Fight | HP left | Lowest HP | Level | Kills |`);
  console.log(`|---|---|---|---|---|---|---|---|`);
  for (const seed of seeds) {
    const r = runFull({ seed, bot, hard, mortal, dt: 1 / 60, shop });
    if (r.result === 'won') won++;
    const fight = r.fight === null ? '-' : fmtSec(r.fight);
    console.log(`| ${seed} | ${r.result} | ${clock(r.time)} | ${fight} | ${pct(r.hpLeft)} | ${pct(r.lowestHp)} | ${r.level} | ${r.kills} |`);
  }
  console.log(`\nwon ${won} of ${seeds.length} seeds`);
}

function printEndless() {
  const mode = mortal ? 'mortal' : 'invincible';
  let reached = 0;
  console.log(`\n### Endless | bot ${bot} | ${mode}${shopTag} | ${clock(minutes * 60)} run\n`);
  console.log(`| Seed | Reached | Died at | Matriarchs killed | Fight lengths (s) | Level |`);
  console.log(`|---|---|---|---|---|---|`);
  for (const seed of seeds) {
    const r = runEndless({ seed, bot, minutes, mortal, dt: 1 / 60, shop });
    if (r.reached) reached++;
    const lengths = r.fights.map((f) => (f.died === null ? '-' : Math.round(f.died - f.born))).join(', ');
    const died = r.diedAt === null ? '-' : clock(r.diedAt);
    console.log(`| ${seed} | ${r.reached ? 'yes' : 'no'} | ${died} | ${r.bossKills} | ${lengths || '-'} | ${r.level} |`);
  }
  console.log(`\nreached ${clock(minutes * 60)}: ${reached} of ${seeds.length} seeds`);
}

function printBossRush() {
  const mode = mortal ? 'mortal' : 'invincible';
  const fights = [];
  console.log(`\n### Boss Rush | bot ${bot} | ${mode}${shopTag}\n`);
  console.log(`| Seed | Result | Fight | HP left | Build |`);
  console.log(`|---|---|---|---|---|`);
  for (const seed of seeds) {
    const r = runBossRush({ seed, bot, mortal, dt: 1 / 60, shop });
    if (r.fight !== null) fights.push(r.fight);
    const weapons = Object.entries(r.build.weapons).map(([id, lv]) => `${id} ${lv}`).join(', ');
    const passives = Object.entries(r.build.passives).map(([id, lv]) => `${id} ${lv}`).join(', ');
    const hp = r.hpLeft === null ? '-' : Math.round(r.hpLeft);
    console.log(`| ${seed} | ${r.result} | ${fmtSec(r.fight)} | ${hp} | ${weapons}; ${passives} |`);
  }
  if (fights.length) {
    const min = Math.min(...fights);
    const max = Math.max(...fights);
    const avg = fights.reduce((a, b) => a + b, 0) / fights.length;
    console.log(`\n| Fight | Min | Average | Max |`);
    console.log(`|---|---|---|---|`);
    console.log(`| seconds | ${min.toFixed(1)} | ${avg.toFixed(1)} | ${max.toFixed(1)} |`);
  }
}

function printSeeds() {
  for (const seed of seeds) {
    const r = runSim({ seed, bot, mortal, minutes: 8, dt: 1 / 60, shop });
    const mode = mortal ? 'mortal' : 'invincible';
    const minutes = r.levelAt.map((_, i) => i + 1);
    console.log(`\n### seed ${seed} | bot ${bot} | ${mode}${shopTag}\n`);
    console.log(`| Minute | ${minutes.join(' | ')} |`);
    console.log(`|---|${minutes.map(() => '---').join('|')}|`);
    console.log(`| Level | ${r.levelAt.join(' | ')} |`);
    console.log(`\n| First level-up | Died at | Kills |`);
    console.log(`|---|---|---|`);
    console.log(`| ${fmtSec(r.firstLevelUp)} | ${fmtSec(r.diedAt)} | ${r.kills} |`);
    const dmg = Object.entries(r.damageByWeapon).sort((a, b) => b[1] - a[1]);
    if (dmg.length) {
      console.log(`\n| Weapon | Damage |`);
      console.log(`|---|---|`);
      for (const [id, amount] of dmg) console.log(`| ${id} | ${Math.round(amount)} |`);
    }
  }
}

if (full) printFull();
else if (endless) printEndless();
else if (bossrush) printBossRush();
else printSeeds();
