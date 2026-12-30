// The Matriarch (8:00 boss). hp is tuned with `node tools/simulate.mjs --bossrush`; the boss ignores hpScale.
// height is the drawn height in world units; radius is her hit size (the body around the eye, not the tentacles).
// attacks: seconds and world units. Phases 2 and 3 divide every time by speedUp, except lock.
// An aimed warning goes after the hero for `follow` seconds, then stays put for `lock` seconds, and the blow lands. It
// follows slower than he runs at base speed (150), so one who keeps running always gets out: tests/bossaim.test.js.
export const BOSS = {
  at: 480, hp: 4080,
  shopHp: 0.5, // this much more with the full shop, in step with the levels bought: a hero with every upgrade felled her in 10 seconds
  rushHp: 0.9, // Boss Rush gives a weaker ready-made build, and the shop adds nothing there, so the best times stay fair
  speed: 90, damage: 30, radius: 88, height: 302, victoryDelay: 1.5,
  // How much harder than in a normal run her hits land, and her trick in each phase (game/endless.js bossTrick).
  hit: { hard: 1.2, bossrush: 1.2 },
  tricks: {
    normal: [null, null, 'doubleSweep'],
    hard: ['doubleSweep', 'bruteBrood', 'doubleBurrow'],
    bossrush: [null, 'doubleSweep', 'doubleBurrow'],
  },
  attacks: {
    pause: 1.2, // between attacks; she walks only during it
    eye: { x: 11, y: -19 }, // sweep origin, relative to her centre; x mirrors with facing
    phaseAt: [0.66, 0.33], // share of max hp at or below which phase 2, then phase 3, starts
    speedUp: 1.25,
    cycles: [
      ['sweep', 'brood', 'slam'],
      ['sweep', 'brood', 'slam', 'slam'],
      ['sweep', 'brood', 'slam', 'slam', 'sweep'],
    ],
    sweep: { follow: 0.6, followTurn: 1.6, lock: 0.7, time: 1.2, len: 700, width: 34, turn: Math.PI / 2, damage: 26, reach: 17 },
    brood: { prep: 0.7, count: 12, gap: 50, birthCd: 0.5 }, // crawlers on a ring: her radius + gap; no hit for birthCd after spawn
    // The warning disc (r) is the area that hurts, and the blow lands when it ends. The ring (rMax) is only visual.
    slam: { follow: 0.7, followSpeed: 115, lock: 0.75, time: 0.35, r: 100, rMax: 130, width: 28, damage: 32 },
    // She sinks (buried: no hits, no contact), then the disc goes after the hero; range and every are the trigger.
    burrow: { range: 600, every: 6, sink: 0.5, follow: 0.7, followSpeed: 115, lock: 0.75, r: 100, damage: 32 },
  },
  // Where the Matriarch's birth cutscene puts her: offset from the hero, mirrored by facing (game/boss.js birthSpot).
  birth: { dx: 215, dy: -40, up: 260 }, // up: on a portrait screen there is no room at the side, so she comes out above him
  // Endless: she returns every `every` seconds; each round adds to her hp and to her hits (round n: 1 + rate * (n - 1)).
  // The tricks from round 2 (game/endless.js): the short warning before doubleSweep's second pass, and the brutes of bruteBrood.
  endless: {
    every: 300, delay: 5, hpPerRound: 0.45, damagePerRound: 0.15, sweepAgainWarn: 0.5, broodBrutes: 4,
    // Extra multiplier of the horde per minute past BOSS.at (game/endless.js hordeScale), tuned with
    // `node tools/simulate.mjs --endless`: a full-shop run reaches 20:00 about half of the time.
    horde: { hpPerMinute: 0.6, damagePerMinute: 0.4 },
  },
};
