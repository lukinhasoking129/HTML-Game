import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBossRush } from '../tools/sim.js';

// Circle bot (invincible) beats the Boss Rush and the Matriarch's fight lasts 45-150 s (the spec band).
// Seeds 3 and 5 are the two that run fastest in wall-clock time (warm run); the others are checked by the CLI table.
for (const seed of [3, 5]) {
  test(`circle bot, seed ${seed}: Boss Rush won, Matriarch fight 45-150 s`, () => {
    const r = runBossRush({ seed, bot: 'circle', dt: 1 / 60 });
    assert.equal(r.result, 'won');
    assert.equal(r.hpLeft, 0);
    assert.ok(r.fight >= 45 && r.fight <= 150, `fight ${r.fight} s`);
  });
}
