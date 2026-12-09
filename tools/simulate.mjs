// CLI: node tools/simulate.mjs --bot circle --seeds 1,2,3 [--mortal]
// Prints one table per seed. Headless only; no files are written.
import { runSim, BOTS } from './sim.js';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const bot = opt('--bot') ?? 'circle';
const rawSeeds = (opt('--seeds') ?? '1').split(',');
const mortal = args.includes('--mortal');

if (!BOTS[bot]) {
  console.error(`unknown bot "${bot}". Use one of: ${Object.keys(BOTS).join(', ')}`);
  process.exit(1);
}

const badSeed = rawSeeds.find((s) => !/^\d+$/.test(s));
if (badSeed !== undefined) {
  console.error(`invalid --seeds "${badSeed}": use integers like 1,2,3`);
  process.exit(1);
}
const seeds = rawSeeds.map(Number);

const fmtSec = (s) => (s === null ? '-' : `${s.toFixed(1)} s`);

for (const seed of seeds) {
  const r = runSim({ seed, bot, mortal, minutes: 8, dt: 1 / 60 });
  const mode = mortal ? 'mortal' : 'invincible';
  const minutes = r.levelAt.map((_, i) => i + 1);
  console.log(`\n### seed ${seed} | bot ${bot} | ${mode}\n`);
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
