// The Matriarch (8:00 boss). hp is tuned in T7; the boss ignores hpScale.
// height is the drawn height in world units; radius is her hit size (the body around the eye, not the tentacles).
// attacks: seconds and world units. Phases 2 and 3 divide every time by speedUp.
export const BOSS = {
  at: 480, hp: 6000, speed: 40, damage: 25, radius: 65, height: 224, victoryDelay: 1.5,
  attacks: {
    pause: 1.2, // between attacks; she walks only during it
    eye: { x: 8, y: -14 }, // sweep origin, relative to her centre; x mirrors with facing
    phaseAt: [0.66, 0.33], // share of max hp at or below which phase 2, then phase 3, starts
    speedUp: 1.25,
    cycles: [
      ['sweep', 'brood', 'slam'],
      ['sweep', 'brood', 'slam', 'slam'],
      ['sweep', 'brood', 'slam', 'slam', 'sweep'],
    ],
    sweep: { warn: 1, time: 1.2, len: 700, width: 34, turn: Math.PI / 2, damage: 20, reach: 17 },
    brood: { prep: 0.4, count: 12, gap: 50 }, // crawlers on a ring: her radius + gap
    slam: { warn: 0.8, time: 0.6, r: 130, rMax: 300, width: 28, damage: 25, reach: 14 },
  },
};
