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

// Her birth in a run, drawn over the frozen game picture (drawCutscene's backdrop). Every layer is anchored to the spot
// she comes out of; the body is cut at the ground line while it rises (clip).
const CRACK = { src: 'birth-crack', depth: 1, anchored: true };
const BODY = { src: 'birth-matriarch', depth: 1, anchored: true };
const IN_GAME = { src: 'birth-ingame', depth: 1, anchored: true }; // her as the game draws her, faded in at the end
const LIP = { src: 'birth-lip', depth: 1, anchored: true };
const DUST = { src: 'birth-dust', depth: 1, anchored: true };
const WHOLE = { x: 640, y: 360, zoom: 1 };
const NEAR_SPOT = { x: 640, y: 390, zoom: 1.35, anchored: true };
const ON_HER = { x: 640, y: 352, zoom: 1.7, anchored: true };
const CLOSER = { x: 640, y: 352, zoom: 1.86, anchored: true };
const KICK = { x: 640, y: 352, zoom: 1.45, anchored: true }; // the camera is thrown back by the blast

export const CUTSCENES = {
  bossBirth: {
    sounds: [
      { at: 0.1, id: 'rumble' },
      { at: 1.6, id: 'rumble', rate: 0.8 },
      { at: 1.9, id: 'burrow', rate: 0.7 },
      { at: 3.9, id: 'inhale' },
    ],
    shots: [
      {
        dur: 1.6,
        in: 'cut',
        caption: null,
        shake: [0.2, 1.4, 6],
        camera: { from: WHOLE, to: NEAR_SPOT },
        layers: [
          with_(CRACK, { from: { alpha: 0, scale: 0.2 }, to: { alpha: 1, scale: 1 }, span: [0.1, 0.8] }),
          with_(LIP, { from: { alpha: 0, dy: 16 }, to: { alpha: 1, dy: 0 }, span: [0.6, 0.95] }),
        ],
      },
      {
        dur: 2.6,
        in: 'cut',
        caption: 'THE MATRIARCH AWAKENS',
        shake: [0, 1.9, 13],
        camera: { from: NEAR_SPOT, to: ON_HER },
        layers: [
          CRACK,
          with_(BODY, { from: { dy: 200 }, to: { dy: 0 }, span: [0, 0.6], clip: 455 }),
          LIP,
          with_(DUST, { from: { alpha: 1, scale: 0.6 }, to: { alpha: 0, scale: 1.4 }, span: [0, 0.75] }),
        ],
      },
      {
        dur: 0.4, // she draws herself in before the blast
        in: 'cut',
        caption: null,
        shake: [0, 0.8, 7],
        camera: { from: ON_HER, to: CLOSER },
        layers: [
          CRACK,
          with_(BODY, { from: { dy: 0, scale: 1 }, to: { dy: 10, scale: 0.88 }, over: true }),
          LIP,
        ],
      },
      {
        dur: 1.3, // the blast: the fight starts
        in: 'cut',
        out: 'cut',
        caption: null,
        burst: [0, 1.15],
        shake: [0, 1.15, 32],
        camera: { from: KICK, to: WHOLE },
        layers: [
          with_(CRACK, { from: { alpha: 1 }, to: { alpha: 0 }, span: [0.35, 1] }),
          with_(BODY, { from: { alpha: 1, scale: 1.18 }, to: { alpha: 0, scale: 1 }, span: [0, 0.45], over: true }),
          with_(IN_GAME, { from: { alpha: 0, scale: 1.18 }, to: { alpha: 1, scale: 1 }, span: [0, 0.3], over: true }),
          with_(LIP, { from: { alpha: 1 }, to: { alpha: 0 }, span: [0.35, 1] }),
          with_(DUST, { from: { alpha: 1, scale: 0.9 }, to: { alpha: 0, scale: 2.1 }, span: [0, 0.65] }),
        ],
      },
    ],
  },

  intro: {
    sounds: [
      { at: 0.5, id: 'abyss' },
      { at: 1.9, id: 'eyeOpen', rate: 0.8 },
      { at: 5.2, id: 'skitter' },
      { at: 8, id: 'abyss', rate: 0.9 },
      { at: 10, id: 'ink' },
      { at: 10.5, id: 'abyss', rate: 0.85 },
      { at: 12.6, id: 'heart' },
      { at: 13.8, id: 'heart' },
      { at: 15, id: 'ink' },
      { at: 16.2, id: 'eyeOpen', rate: 1.25 },
      { at: 16.9, id: 'abyss', rate: 1.2 },
      { at: 19.8, id: 'title' },
    ],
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
    sounds: [
      { at: 0.3, id: 'rumble', rate: 0.8 },
      { at: 3.4, id: 'title', rate: 0.9 },
    ],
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
    sounds: [
      { at: 0, id: 'slam', rate: 0.8 },
      { at: 0.3, id: 'sink' },
      { at: 2.5, id: 'ink' },
    ],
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
    sounds: [
      { at: 0.4, id: 'sink' },
      { at: 4.5, id: 'ink' },
      { at: 5, id: 'skitter', rate: 0.8 },
      { at: 9.5, id: 'abyss' },
      { at: 11, id: 'eyeOpen', rate: 0.8 },
    ],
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
    sounds: [
      { at: 0.4, id: 'sink', rate: 0.9 },
      { at: 4, id: 'ink' },
      { at: 4.6, id: 'skitter' },
      { at: 9.2, id: 'heart' },
      { at: 10.4, id: 'heart' },
      { at: 11.6, id: 'heart' },
      { at: 13.5, id: 'ink' },
      { at: 14, id: 'eyeOpen', rate: 0.65 },
    ],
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
