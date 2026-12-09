// Entry point: sizes the canvas, loads the sprites, runs the loop and switches the screens.
import { computeZoom, createCamera, followCamera } from './core/camera.js';
import { createKeyboard } from './core/input.js';
import { startLoop } from './core/loop.js';
import { createWorld, stepWorld } from './game/world.js';
import { applyCard, rollCards } from './game/levelup.js';
import { loadSprites, createSpriteCache } from './render/sprites.js';
import { drawFrame } from './render/draw.js';
import * as title from './ui/title.js';
import * as hud from './ui/hud.js';
import * as cards from './ui/cards.js';
import * as pause from './ui/pause.js';
import * as gameover from './ui/gameover.js';

const SPRITE_NAMES = [
  'hero', 'hero-blink', 'enemy-crawler', 'enemy-flyer', 'enemy-brute',
  'floor', 'gem-small', 'gem-medium', 'gem-large',
];

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');

let world = createWorld({
  seed: 1,
  view: { w: window.innerWidth, h: window.innerHeight, zoom: computeZoom(window.innerWidth, window.innerHeight) },
});
let cache = null; // created after the sprites load

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  world.view.w = window.innerWidth;
  world.view.h = window.innerHeight;
  world.view.zoom = computeZoom(window.innerWidth, window.innerHeight);
  cache?.clear();
}

window.addEventListener('resize', resize);
resize();

const keyboard = createKeyboard();
const cam = createCamera();
const sprites = await loadSprites(SPRITE_NAMES);
cache = createSpriteCache(sprites, window.devicePixelRatio || 1);

// Screens: title -> run <-> paused / levelup -> gameover. The HUD is up in every mode except title and gameover.
let mode = 'title';
let hudOn = false;
const HUD_MODES = new Set(['run', 'paused', 'levelup']);

function show(next) {
  title.unmount();
  cards.unmount();
  pause.unmount();
  gameover.unmount();
  const wantHud = HUD_MODES.has(next);
  if (wantHud && !hudOn) hud.mount(ui);
  if (!wantHud && hudOn) hud.unmount();
  hudOn = wantHud;
  mode = next;

  if (next === 'title') title.mount(ui, { onPlay: startRun });
  if (next === 'levelup') cards.mount(ui, { cards: rollCards(world, 3), onPick: pick });
  if (next === 'paused') pause.mount(ui, { onResume: () => show('run'), onQuit: () => show('title') });
  if (next === 'gameover') {
    gameover.mount(ui, {
      stats: { time: world.time, level: world.level, kills: world.stats.kills },
      onRetry: startRun,
      onTitle: () => show('title'),
    });
  }
}

function startRun() {
  world = createWorld({ seed: (Date.now() % 2147483647) || 1, view: world.view });
  cam.x = world.player.x;
  cam.y = world.player.y;
  window.__game = world;
  show('run');
}

// Applies the card, then shows another roll if more level-ups are pending.
function pick(card) {
  applyCard(world, card);
  show(world.pendingLevelUps > 0 ? 'levelup' : 'run');
}

function pauseIfRunning() {
  if (mode === 'run') show('paused');
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseIfRunning();
});
window.addEventListener('blur', pauseIfRunning);

show('title');

startLoop({
  update(dt) {
    // Drain both keys every step so a press made on another screen cannot pause the run later.
    const esc = keyboard.consume('Escape');
    const p = keyboard.consume('KeyP');
    if ((esc || p) && (mode === 'run' || mode === 'paused')) show(mode === 'run' ? 'paused' : 'run');

    if (mode === 'title') {
      world.player.animT += dt; // the hero breathes behind the title
    } else if (mode === 'run') {
      stepWorld(world, dt, keyboard.vector());
      followCamera(cam, world.player.x, world.player.y, dt);
      if (world.state === 'levelup') show('levelup');
      else if (world.state === 'dead') show('gameover');
    }
  },
  render() {
    drawFrame(ctx, world, cam, world.view, cache, world.time);
    world.events.length = 0;
    if (HUD_MODES.has(mode)) hud.update(world);
  },
});

window.__game = world;
// Test hook for the browser checks: read the mode, or jump to a screen.
window.__ui = { get mode() { return mode; }, setMode: show };
