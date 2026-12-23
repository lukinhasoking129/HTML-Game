// Cutscene scripts (v2). Stage units are 1280 x 720, as in tools/generate_cutscene_art.py; each layer draws assets/cutscenes/<src>.svg.
// shot.in: 'fade' (from black), 'ink' (ink blot over the change) or 'cut'. Camera (640, 360, zoom 1) shows the approved still frames.
// shot.tint: [from, to], how much red light covers the picture (Hard ending).
// The horde layers carry their own eyes, so no shot adds the loose eye pairs (state.eyes) on top.
// Landmarks: the mother-eye at (644, 545), the Watcher on its ledge at (835, 325), the Matriarch's eye in the Boss Rush frame at (950, 245).

// Frame 1 (the abyss), back to front. dy/alpha changes go on top with with().
const SKY = { src: 'intro-sky', depth: 0.3 };
const DEEP = { src: 'intro-wall-deep', depth: 0.45 };
const FAR = { src: 'intro-wall-far', depth: 0.6 };
const EYE = ['matriarch-eye', 'matriarch-lid-top', 'matriarch-lid-bottom', 'matriarch-glow'];
const LIGHT = { src: 'intro-light', depth: 0.8 };
const FOG = { src: 'intro-fog', depth: 0.9 };
const MID = { src: 'intro-wall-mid', depth: 1 };
const WATCHER = { src: 'watcher-silhouette', depth: 1 };
const NEAR = { src: 'intro-wall-near', depth: 1.3 };

const HARD_LIGHT = { src: 'hard-light', depth: 0.8 };
const HORDE_FAR = { src: 'horde-far', depth: 0.75 }; // behind the mother-eye
const HORDE_NEAR = { src: 'horde-near', depth: 1.1 }; // in front of the middle wall
const SHUT = { src: 'matriarch-shut', depth: 0.8 }; // the mother-eye closed (same place as matriarch-eye)

const with_ = (layer, extra) => ({ ...layer, ...extra });
const LIDS = [{ src: 'matriarch-lid-top', depth: 0.8 }, { src: 'matriarch-lid-bottom', depth: 0.8 }];
const OPEN_EYE = [{ src: 'matriarch-eye', depth: 0.8 }, ...LIDS, { src: 'matriarch-glow', depth: 0.8 }];
const SHUT_EYE = [SHUT, ...LIDS];

// The mother-eye shutting: the open eye fades into the closed one, its glow goes out.
const shutting = [
  with_(SHUT, { from: { alpha: 0 }, to: { alpha: 1 }, span: [0.15, 0.6] }),
  { src: 'matriarch-eye', depth: 0.8, from: { alpha: 1 }, to: { alpha: 0 }, span: [0.15, 0.6] },
  ...LIDS,
  { src: 'matriarch-glow', depth: 0.8, from: { alpha: 1 }, to: { alpha: 0 }, span: [0.1, 0.5] },
];

// Frame 2 (the Watcher's eye seen through its hood), back to front: the nearer the sheet, the more it moves.
const HOODS = [
  { src: 'watcher-eye-close', depth: 0.85 },
  { src: 'watcher-dust', depth: 1 },
  { src: 'watcher-hood-1', depth: 0.9 },
  { src: 'watcher-hood-2', depth: 1 },
  { src: 'watcher-hood-3', depth: 1.1 },
  { src: 'watcher-hood-4', depth: 1.2 },
  { src: 'watcher-hood-5', depth: 1.35 },
  { src: 'watcher-hood-6', depth: 1.5 },
];

const RED_HOODS = HOODS.filter((l) => l.src.startsWith('watcher-hood'));

// Frame 3 (Boss Rush), back to front.
const BACKLIGHT = { src: 'rush-backlight', depth: 0.3 };
const MATRIARCH = { src: 'rush-matriarch', depth: 0.9 };
const FLOOR = { src: 'rush-floor', depth: 1.1 };
const RUSH_WATCHER = { src: 'rush-watcher', depth: 1.1 };

export const CUTSCENES = {
  intro: {
    shots: [
      {
        dur: 5,
        in: 'fade',
        caption: 'Beneath the world, the dark keeps an eye.',
        camera: { from: { x: 640, y: 330, zoom: 1 }, to: { x: 644, y: 390, zoom: 1.08 } },
        layers: [
          SKY, DEEP, FAR,
          with_(SHUT, { from: { alpha: 1 }, to: { alpha: 0 }, span: [0.35, 0.8] }),
          { src: 'matriarch-eye', depth: 0.8, from: { alpha: 0 }, to: { alpha: 1 }, span: [0.35, 0.8] },
          ...LIDS,
          { src: 'matriarch-glow', depth: 0.8, from: { alpha: 0 }, to: { alpha: 1 }, span: [0.55, 1] },
          with_(LIGHT, { from: { alpha: 0.3 }, to: { alpha: 1 } }),
          FOG, MID, NEAR,
        ],
      },
      {
        dur: 5,
        in: 'cut',
        caption: 'Every age it wakes, and its brood crawls up to feed.',
        camera: { from: { x: 644, y: 500, zoom: 1.3 }, to: { x: 644, y: 480, zoom: 1.4 } },
        layers: [
          SKY, DEEP, FAR,
          with_(HORDE_FAR, { from: { dy: 90, alpha: 0 }, to: { dy: 0, alpha: 1 }, span: [0, 0.8] }),
          ...OPEN_EYE, LIGHT, FOG, MID,
          with_(HORDE_NEAR, { from: { dy: 140, alpha: 0 }, to: { dy: 0, alpha: 1 }, span: [0.15, 1] }),
          NEAR,
        ],
      },
      {
        dur: 5,
        in: 'ink',
        caption: 'The abyss sends one of its own to close it.',
        camera: { from: { x: 660, y: 400, zoom: 1.05 }, to: { x: 820, y: 350, zoom: 1.3 } },
        layers: [
          SKY, DEEP, FAR, HORDE_FAR, ...OPEN_EYE, LIGHT, FOG, MID, HORDE_NEAR,
          with_(WATCHER, { from: { alpha: 0 }, to: { alpha: 1 }, span: [0, 0.35] }),
          NEAR,
        ],
      },
      {
        dur: 4.5,
        in: 'ink',
        caption: 'Not a warrior. A Watcher. It does not strike: it gazes.',
        camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 640, y: 370, zoom: 1.1 } },
        layers: HOODS,
      },
      {
        dur: 3.5,
        in: 'fade',
        caption: null,
        logo: [0, 1],
        camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 640, y: 360, zoom: 1 } },
        layers: [],
      },
    ],
  },

  rushIntro: {
    shots: [
      {
        dur: 3,
        in: 'fade',
        caption: null,
        shake: [1, 1, 8],
        camera: { from: { x: 930, y: 260, zoom: 1.6 }, to: { x: 940, y: 255, zoom: 1.5 } },
        layers: [BACKLIGHT, MATRIARCH, FLOOR, RUSH_WATCHER],
      },
      {
        dur: 5,
        in: 'cut',
        caption: null,
        camera: { from: { x: 640, y: 360, zoom: 1.06 }, to: { x: 640, y: 360, zoom: 1 } },
        layers: [
          BACKLIGHT, MATRIARCH, FLOOR, RUSH_WATCHER,
          { src: 'rush-title', depth: 1, from: { dx: -60, alpha: 0 }, to: { dx: 0, alpha: 1 }, span: [0.1, 0.45] },
          { src: 'rush-subtitle', depth: 1, from: { dx: -40, alpha: 0 }, to: { dx: 0, alpha: 1 }, span: [0.3, 0.6] },
        ],
      },
    ],
  },

  rushWin: {
    shots: [
      {
        dur: 2.5,
        in: 'cut',
        caption: null,
        shake: [0, 1.2, 14],
        camera: { from: { x: 930, y: 260, zoom: 1.5 }, to: { x: 900, y: 280, zoom: 1.35 } },
        layers: [
          with_(BACKLIGHT, { from: { alpha: 1 }, to: { alpha: 0.6 } }),
          with_(MATRIARCH, { from: { alpha: 1 }, to: { alpha: 0 }, span: [0.15, 0.6] }),
          { src: 'rush-matriarch-dead', depth: 0.9, from: { alpha: 0 }, to: { alpha: 1 }, span: [0.15, 0.6] },
          FLOOR, RUSH_WATCHER,
        ],
      },
      {
        dur: 3.5,
        in: 'ink',
        caption: 'The mother falls. Her brood goes blind.',
        camera: { from: { x: 640, y: 360, zoom: 1.05 }, to: { x: 640, y: 360, zoom: 1 } },
        layers: [
          with_(BACKLIGHT, { from: { alpha: 0.6 }, to: { alpha: 0.25 } }),
          { src: 'rush-matriarch-dead', depth: 0.9, from: { dy: 0, alpha: 1 }, to: { dy: 140, alpha: 0.5 } },
          FLOOR, RUSH_WATCHER,
        ],
      },
    ],
  },

  win: {
    shots: [
      {
        dur: 4.5,
        in: 'fade',
        caption: 'The mother-eye sinks back into the dark.',
        camera: { from: { x: 644, y: 500, zoom: 1.3 }, to: { x: 644, y: 520, zoom: 1.2 } },
        layers: [SKY, DEEP, FAR, ...shutting, LIGHT, FOG, MID, NEAR],
      },
      {
        dur: 5,
        in: 'ink',
        caption: 'Her brood goes blind, and the abyss sleeps.',
        camera: { from: { x: 640, y: 380, zoom: 1.05 }, to: { x: 640, y: 350, zoom: 1 } },
        layers: [
          SKY, DEEP, FAR,
          with_(HORDE_FAR, { from: { dy: 0, alpha: 1 }, to: { dy: 90, alpha: 0 }, span: [0.2, 1] }),
          ...SHUT_EYE,
          with_(LIGHT, { from: { alpha: 0.6 }, to: { alpha: 1 } }),
          FOG, MID,
          with_(HORDE_NEAR, { from: { dy: 0, alpha: 1 }, to: { dy: 140, alpha: 0 }, span: [0.1, 0.9] }),
          WATCHER, NEAR,
        ],
      },
      {
        dur: 5,
        in: 'cut',
        caption: 'But what closes... can open again.',
        camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 640, y: 360, zoom: 1.12 } },
        layers: HOODS,
      },
    ],
  },

  hardWin: {
    shots: [
      {
        dur: 4,
        in: 'fade',
        caption: 'The mother-eye sinks, and this time it stays shut.',
        tint: [0, 0.7],
        camera: { from: { x: 644, y: 500, zoom: 1.3 }, to: { x: 644, y: 520, zoom: 1.2 } },
        layers: [
          SKY, DEEP, FAR, ...shutting,
          with_(LIGHT, { from: { alpha: 1 }, to: { alpha: 0 }, span: [0.4, 1] }),
          with_(HARD_LIGHT, { from: { alpha: 0 }, to: { alpha: 1 }, span: [0.4, 1] }),
          FOG, MID, NEAR,
        ],
      },
      {
        dur: 5,
        in: 'ink',
        caption: 'Her brood turns, looking for a new eye.',
        tint: [0.7, 0.7],
        camera: { from: { x: 640, y: 380, zoom: 1 }, to: { x: 760, y: 380, zoom: 1.12 } },
        layers: [
          SKY, DEEP, FAR,
          with_(HORDE_FAR, { from: { dy: 90, alpha: 0 }, to: { dy: 0, alpha: 1 }, span: [0, 0.7] }),
          ...SHUT_EYE, HARD_LIGHT, FOG, MID,
          with_(HORDE_NEAR, { from: { dy: 140, alpha: 0 }, to: { dy: 0, alpha: 1 }, span: [0.1, 0.8] }),
          WATCHER, NEAR,
        ],
      },
      {
        dur: 4.5,
        in: 'cut',
        caption: 'The abyss cannot sleep without one.',
        tint: [0.7, 0.7],
        camera: { from: { x: 835, y: 345, zoom: 1.45 }, to: { x: 835, y: 350, zoom: 1.55 } },
        layers: [SKY, DEEP, FAR, HORDE_FAR, ...SHUT_EYE, HARD_LIGHT, FOG, MID, HORDE_NEAR, WATCHER, NEAR],
      },
      {
        dur: 4,
        in: 'ink',
        caption: 'The Watcher gazes back. The abyss is its own now.',
        camera: { from: { x: 640, y: 360, zoom: 1 }, to: { x: 640, y: 365, zoom: 1.15 } },
        layers: [
          { src: 'watcher-eye-close', depth: 0.85 },
          { src: 'watcher-eye-red', depth: 0.85, from: { alpha: 0 }, to: { alpha: 1 }, span: [0.1, 0.5] },
          ...RED_HOODS,
        ],
      },
    ],
  },
};
