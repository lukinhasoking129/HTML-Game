// Entry point: sizes the canvas, loads the sprites and runs the playable loop.
import { computeZoom, createCamera, followCamera } from './core/camera.js';
import { createKeyboard } from './core/input.js';
import { startLoop } from './core/loop.js';
import { createWorld, stepWorld } from './game/world.js';
import { loadSprites, createSpriteCache } from './render/sprites.js';
import { drawFrame } from './render/draw.js';

const SPRITE_NAMES = [
  'hero', 'hero-blink', 'enemy-crawler', 'enemy-flyer', 'enemy-brute',
  'floor', 'gem-small', 'gem-medium', 'gem-large',
];

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');
ui.textContent = ''; // the title comes in Task 9

const world = createWorld({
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

startLoop({
  update(dt) {
    stepWorld(world, dt, keyboard.vector());
    followCamera(cam, world.player.x, world.player.y, dt);
  },
  render() {
    drawFrame(ctx, world, cam, world.view, cache, world.time);
    world.events.length = 0;
  },
});

window.__game = world;
