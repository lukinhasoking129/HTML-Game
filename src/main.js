// Entry point: sizes the canvas, loads the sprites, runs the loop and switches the screens.
import { computeZoom, createCamera, followCamera } from './core/camera.js';
import { createKeyboard } from './core/input.js';
import { readPad, pollPad, createRepeat, repeatFire } from './core/gamepad.js';
import { startLoop } from './core/loop.js';
import { createWorld, stepWorld } from './game/world.js';
import { createTimeFx, hitstop, slowmo, tickTime, isSlow } from './fx/timefx.js';
import { createFx, fxEvents, updateFx, stepTrail } from './fx/fxworld.js';
import { loadSettings, saveSettings } from './core/settings.js';
import { SAVE_KEY, defaultSave, loadSave, writeSave } from './core/save.js';
import { takeMovedSave } from './core/movedsave.js';
import { spawnEnemy } from './game/enemies.js';
import { runProgress, bankRun, doubleIchor } from './game/results.js';
import { buyAndCheck, refundAll } from './game/shop.js';
import { achievementNotice, liveDue, liveGrants } from './game/achievements.js';
import { spawnTitleCrowd, updateTitleCrowd } from './game/titlecrowd.js';
import { applyCard, canReroll, levelCards, rerollCards } from './game/levelup.js';
import { reviveByAd } from './game/player.js';
import { createAds } from './ads/ads.js';
import { createSimulatedAds } from './ads/simulated.js';
import { applyOwnership, countRun, interstitialDue, interstitialShown } from './ads/policy.js';
import { backAction, connectAppShell, isNativeApp } from './core/appshell.js';
import { loadSprites, createSpriteCache } from './render/sprites.js';
import { loadRig, loadEliteRigs, createPuppetCache } from './render/puppet.js';
import { drawFrame, drawHeroPreview } from './render/draw.js';
import { drawCutscene, stageFit } from './render/cutscene.js';
import { cutsceneAt, layersOf, soundsBetween } from './game/cutscene.js';
import { birthSpot, finishBirth } from './game/boss.js';
import { birthOrigin } from './render/cutscenebirth.js';
import { createMenuScene, menuScale } from './render/menuscene.js';
import { loadLayers, rasterize, maxZoom } from './render/cutsceneart.js';
import { CUTSCENES } from './data/cutscenes.js';
import { snapshotPrev, lerpIn, lerpOut } from './render/interp.js';
import { MAX_ALIVE } from './data/waves.js';
import { openEvolved, starterOf } from './data/starters.js';
import { COLORS, equippedColor, equippedAccessory, equippedEffect } from './data/cosmetics.js';
import { createAudio } from './audio/engine.js';
import { createCues, cuesFor, heartDue } from './audio/cues.js';
import { createSoundtrack } from './audio/soundtrack.js';
import { make, setUiSound, formatTime } from './ui/dom.js';
import { setupBossRush } from './game/bossrush.js';
import { setupEndless } from './game/endless.js';
import * as title from './ui/title.js';
import * as startScreen from './ui/start.js';
import * as cutsceneScreen from './ui/cutscene.js';
import * as hud from './ui/hud.js';
import { joystick } from './ui/joystick.js';
import { moveFocus, nudgeRange } from './ui/focusnav.js';
import { chestToastText, deathCause } from './ui/labels.js';
import * as cards from './ui/cards.js';
import * as pause from './ui/pause.js';
import * as settingsScreen from './ui/settings.js';
import * as gameover from './ui/gameover.js';
import * as deathScreen from './ui/death.js';
import * as reviveScreen from './ui/revive.js';
import { drawKillerEye } from './render/herodeath.js';
import { DEATH, DEATH_BEATS, RISE, RISE_SKIP_AFTER, RISE_ZOOM, deathScene, riseScene, riseTime, settleDeath, settleTime } from './game/herodeath.js';
import * as upgrades from './ui/upgrades.js';
import * as achievements from './ui/achievements.js';
import * as toast from './ui/toast.js';
import * as wardrobe from './ui/wardrobe.js';
import * as starter from './ui/starter.js';
import * as credits from './ui/credits.js';
import * as saveData from './ui/savedata.js';
import * as saveChoice from './ui/savechoice.js';
import { createCloudSave } from './cloud/cloudsave.js';
import * as howto from './ui/howto.js';
import * as debug from './ui/debug.js';

const SPRITE_NAMES = [
  'enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter', 'enemy-matriarch',
  'floor', 'gem-small', 'gem-medium', 'gem-large',
  'item-heal', 'item-magnet', 'item-chest', 'item-ichor', 'item-bomb', 'bone-shard',
];
const HERO_SPRITES = ['hero', 'hero-blink']; // take the chosen cape colour; the other sprites and rigs are never recoloured
const RIG_NAMES = ['enemy-crawler', 'enemy-flyer', 'enemy-brute', 'enemy-spitter']; // paper puppets: the enemy types listed here are drawn from their parts, not their sprite
// URL switches: ?debug=1 shows the debug panel, ?seed=N fixes the seed (N >= 0), ?stress=1 starts stress runs,
// ?mode=bossrush puts the focus on the Boss Rush button of the title and skips the opening screen (it does not start the run by itself).
const params = new URLSearchParams(window.location.search);
const debugOn = params.get('debug') === '1';
const stressOn = params.get('stress') === '1';
const bossRushFocus = params.get('mode') === 'bossrush';
const seedParam = Number.parseInt(params.get('seed'), 10);
const fixedSeed = Number.isInteger(seedParam) && seedParam >= 0 ? seedParam : null;
// ?cutscene=win, hard, rush or rushwin plays that scene right after the opening click (to review it); anything else plays the intro.
const INTRO_BY_PARAM = new Map([['win', 'win'], ['hard', 'hardWin'], ['rush', 'rushIntro'], ['rushwin', 'rushWin']]);
const INTRO_ID = INTRO_BY_PARAM.get(params.get('cutscene')) ?? 'intro';
// ?ads=test turns on the ads and the store with stand-ins (src/ads/simulated.js). Without a service nothing about them is shown.
const adsOn = params.get('ads') === 'test';
// ?cloud=test turns on the save in the player's account with a stand-in (src/cloud/simulated.js).
const cloudOn = params.get('cloud') === 'test';
const liveMusic = params.get('music') === 'live'; // ?music=live: the generated music everywhere

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');
toast.mount(ui); // achievement cards: one box for the whole session, over every screen

// Debug timing: frames and update/draw milliseconds in the current 1 s window.
const perf = { frames: 0, updateWork: 0, drawWork: 0, since: performance.now(), fps: 0, ms: 0, update: 0, draw: 0 };

let world = createWorld({
  seed: fixedSeed ?? 1,
  view: { w: window.innerWidth, h: window.innerHeight, zoom: computeZoom(window.innerWidth, window.innerHeight), dpr: 1 },
});
let dpr = 1;
let sprites = null; // loaded below
let cache = null; // created after the sprites load
let rigs = new Map(); // puppet rigs by enemy type; empty when they did not load, so the sprites are drawn
let heroRig = null; // the hero's paper puppet; null when it did not load, so the hero sprite is drawn
let bossRig = null; // the Matriarch's paper puppet; null when it did not load, so her sprite is drawn (not in RIG_NAMES: her death stays as it was)
let eliteRigs = null; // the same foes in their elite look, once they arrive; null draws the plain ones with the flame
let puppets = null; // { cache, rigs, elites, hero, boss }: the puppet cache at the current DPR
let debrisPieces = {}; // piece ids per puppet type, for the pieces that fly off a kill
let pendingChestToast = null; // kept while a level-up screen covers the HUD; the last chest wins
let tf = createTimeFx(); // hit-stop and slow-motion timers, real seconds
let slowStarted = false; // level-up slow motion already started for the current level-up
let victorySlow = false; // the Matriarch's slow motion already started for this run
let mode = 'title'; // the screen on show; resize() below already reads it
let cutId = 'intro', cutT = 0, cutThen = 'title'; // the cutscene on screen: its id, its time, and the screen after it ('title', 'gameover' or 'run')
let deathT = 0; // seconds since the hero died: the frozen scene and his end play in the 'death' mode, before the game over
let riseT = 0, riseRetry = false; // seconds since the run was started: he comes up out of the ink in the 'rise' mode, then the run begins; shorter on a Retry
let eyeSince = 0; // performance.now() when the game over opened
let leftInRise = false; // the window lost the focus during it: the run then opens paused
let sceneEnded = false; // a scene has just given way to the run: the Escape that skipped it must not pause it
let skipRoar = false; // the cutscene already played her roar: the event at the end stays silent
let cutBirth = null; // while her birth plays: { spot (world), backdrop (the frozen picture), origin (cutsceneAt) }
let inRun = false; // the world is a run, not the title's crowd: it chooses the music
let runMode = 'normal'; // 'normal', 'bossrush' or 'endless'; Retry keeps the mode
let hardOn = false; // the title's Hard switch: session only, not saved; applies to normal runs
let fx = createFx(); // particles, decals, numbers and shake; reset with each run and on the title
const menuScene = createMenuScene(); // the abyss behind the menus
let cutArt = null; // the cutscene layers, once they arrive: the scenes and the menu's backdrop use them
let settingsFrom = 'title'; // the screen Settings was opened from
let menuT = 0; // seconds the menus have been up
let menuMood = null; // the mode in focus on the title: 'bossRush', 'endless' or null
let menuLook = null; // where the mouse is, -1 to 1 from the middle of the window; null on touch screens
const coarsePointer = matchMedia('(pointer: coarse)').matches; // touch screen: the opening prompt says "Tap"
// A player sent from the old address brings the save in the link. It comes in before anything reads the storage.
if (location.hash.startsWith('#save=')) {
  try {
    takeMovedSave(location.hash, window.localStorage);
  } catch {
    // storage blocked: nothing to keep it in
  }
  history.replaceState(null, '', location.pathname + location.search);
}
// Options are read each frame, so the settings screen can change them live.
let settings;
try {
  settings = loadSettings(window.localStorage);
} catch {
  settings = loadSettings({ getItem() { return null; } }); // storage blocked: defaults
}
const audio = createAudio(); // silent until the first gesture unlocks it
let cues = createCues(); // per-run sound rules: sound limits, gem ladder, heartbeat
let music = null; // created once the audio context exists
audio.setVolumes(settings);
document.documentElement.classList.toggle('ag-reduced-motion', settings.reducedMotion);
const fpsEl = make('div', 'ag-fps'); // outside #ui, so it stays above the screen veils
fpsEl.setAttribute('aria-hidden', 'true');
fpsEl.hidden = !settings.showFps;
document.body.append(fpsEl);
setUiSound((id, rate) => audio.play(id, rate));
// The music makes room for the Matriarch's roar and for her death.
function playCue(c) {
  if (c.id === 'bossIntro') music?.dip(2.2);
  if (c.id === 'bossDeath') music?.dip(3.2);
  audio.play(c.id, c.rate, c.pan);
}
if (debugOn) window.__audio = audio;

// Progress is read again before every change, so an older copy never overwrites newer settings.
// memSave is the last save this session; it is read back when the storage is blocked or a write failed.
let memSave = null;
let lastWriteOk = true;

function readSave() {
  try {
    window.localStorage.getItem(SAVE_KEY); // throws when storage is blocked; loadSave would hide that
    if (lastWriteOk) return loadSave(window.localStorage);
  } catch {
    // storage blocked: the session copy below
  }
  return memSave ? structuredClone(memSave) : defaultSave();
}

// Storage blocked: progress lasts for this session only.
function persist(save) {
  memSave = structuredClone(save);
  try {
    lastWriteOk = writeSave(window.localStorage, save);
  } catch {
    lastWriteOk = false;
  }
  cloud.changed();
}

// The save in the player's account. The Android app has the real one, in a file the site never loads.
async function loadAccount() {
  try {
    if (isNativeApp()) return (await import('./cloud/playgames.js')).createPlayGamesAccount();
    return cloudOn ? (await import('./cloud/simulated.js')).createSimulatedAccount() : null;
  } catch {
    return null;
  }
}
const cloud = createCloudSave({
  account: await loadAccount(),
  storage: () => window.localStorage,
  read: readSave,
  write: persist,
  onChange: (state) => {
    if (mode === 'savedata') saveData.update(state);
    askWhichSave();
  },
});
let consentOpen = false; // the consent form is over the title

// Over the title only, like the consent form, and after it.
function askWhichSave() {
  if (mode === 'title' && !consentOpen && !ads.busy && cloud.choiceDue()) show('savechoice');
}

async function chooseSave(side) {
  const done = await cloud.choose(side);
  if (!done) return false;
  if (side === 'cloud') wearSaved();
  if (mode === 'savechoice') show('title');
  return true;
}

// The account first: if its copy cannot be deleted, everything stays, so nothing is left behind without the player knowing.
async function deleteEverything() {
  if (!['none', 'off', 'signedOut'].includes(cloud.state) && !(await cloud.remove())) return false;
  const { noAdsPurchased } = readSave();
  persist({ ...defaultSave(), noAdsPurchased });
  applySettings(readSave().settings);
  wearSaved();
  return true;
}

// Ads and the purchase that removes them. While one is open the game under it is silent and takes no input.
// The Android app has the real ones, in a file the site never loads.
const nativeAds = isNativeApp() ? await import('./ads/native.js').then((m) => m.createNativeAds(), () => null) : null;
const ads = createAds({ ...(nativeAds ?? (adsOn ? createSimulatedAds(document.body) : {})), onBusy: coverGame });
let focusUnderAd = null;
const NO_AD = 'The ad did not finish, so there is no reward.';

function swallowKey(e) {
  e.stopImmediatePropagation(); // keys still work on the ad's own buttons; releases go through, so no key stays held
}

function coverGame(on) {
  if (on) focusUnderAd = document.activeElement;
  ui.inert = on;
  audio.setVolumes(on ? { ...settings, muted: true } : settings);
  window[on ? 'addEventListener' : 'removeEventListener']('keydown', swallowKey, true);
  if (!on && focusUnderAd?.isConnected) focusUnderAd.focus({ preventScroll: true });
}

// Plays an ad for a reward and pays it if it was watched. The run remembers when, so no forced ad follows close behind.
async function rewarded(pay, refuse) {
  if (ads.busy) return;
  const run = world;
  const seen = await ads.reward();
  if (world !== run) return;
  if (!seen) {
    refuse();
    return;
  }
  run.lastAdAt = run.time;
  pay();
}

// The reroll button of the level-up cards: the free one first, then one for an ad on each card screen. Null: no button.
function rerollOption(dealt, adUsed) {
  if (!ads.enabled || !canReroll(world, dealt)) return null;
  const deal = (used) => show('levelup', { hand: { cards: rerollCards(world, dealt), adUsed: used } });
  if (world.rerolls > 0) {
    return { label: 'Free reroll', ad: false, onClick: () => { world.rerolls -= 1; deal(adUsed); } };
  }
  if (adUsed || !ads.canReward()) return null;
  return {
    label: 'Watch ad: reroll',
    ad: true,
    onClick: () => rewarded(() => deal(true), () => show('levelup', { hand: { cards: dealt, adUsed }, notice: NO_AD })),
  };
}

// Keeps the store's answer about Remove Ads in the save. True when it changed something.
function keepOwnership(answer) {
  const save = readSave();
  if (!applyOwnership(save, answer)) return false;
  persist(save);
  return true;
}

// Asks the store, with nothing on screen, whether the purchase still stands: a payment may have cleared, or been refunded.
async function syncPurchase() {
  if (keepOwnership(await ads.sync()) && mode === 'settings' && settingsFrom === 'title') show('settings');
}

// The consent form belongs over the title, never over a run. The game under it is not covered: if it never opens, nothing is stuck.
function askConsent() {
  if (mode !== 'title' || !nativeAds?.consent.formDue()) return;
  consentOpen = true;
  nativeAds.consent.showForm().then(() => {
    consentOpen = false;
    askWhichSave();
  });
}

// Continue on the end screen: Retry and Title come up first, and the ad opens over them, so no ad stands between a button and
// what it does, nor right before a run.
async function continueWithAd() {
  gameover.openExits();
  if (!(await ads.interstitial())) return; // none was shown: it stays due
  const save = readSave();
  interstitialShown(save);
  persist(save);
}

// Sizes the bitmap to the window at the current DPR and rebuilds the sprite cache at that DPR.
const CUT_MAX_W = 1440; // canvas px: a scene has a dozen full-screen layers, too much for an integrated GPU above this; CSS scales it up

// The menus are in the abyss; Settings opened from the pause keeps the frozen run behind it.
const MENU_MODES = new Set(['start', 'title', 'starter', 'upgrades', 'achievements', 'wardrobe', 'credits', 'howto', 'savedata', 'savechoice']);
const ESCAPE_MODES = new Set(['settings', 'starter', 'upgrades', 'achievements', 'wardrobe', 'credits', 'savedata', 'savechoice']); // they handle Escape themselves; the pad's B presses it
const inMenu = () => MENU_MODES.has(mode) || (mode === 'settings' && settingsFrom === 'title');

// The canvas backing size: the whole screen in device px, or less in a cutscene and in the menus.
function fitCanvas() {
  let k = 1;
  if (mode === 'cutscene') k = Math.min(1, CUT_MAX_W / (window.innerWidth * dpr));
  else if (inMenu() && cutArt) k = menuScale(window.innerWidth * dpr, window.innerHeight * dpr);
  const w = Math.round(window.innerWidth * dpr * k);
  const h = Math.round(window.innerHeight * dpr * k);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

function resize() {
  dpr = window.devicePixelRatio || 1;
  fitCanvas();
  world.view.w = window.innerWidth;
  world.view.h = window.innerHeight;
  world.view.zoom = computeZoom(window.innerWidth, window.innerHeight);
  world.view.dpr = dpr;
  if (sprites) cache = createSpriteCache(sprites, dpr);
  if (puppets) puppets = { cache: createPuppetCache(rigs, dpr), rigs, elites: eliteRigs, hero: heroRig, boss: bossRig, accessory: puppets.accessory };
}

window.addEventListener('resize', resize);
resize();

const PLAY_MODES = new Set(['rise', 'run', 'levelup', 'death', 'cutscene']); // a key held from the run is often still down here
const keyboard = createKeyboard(window, (code) => (code === 'Space' ? mode === 'run' || mode === 'rise' : PLAY_MODES.has(mode))); // Space presses the buttons elsewhere
const cam = createCamera();
// The input used last: How to play shows the controls for it. A synthetic Escape from the pad is not a key press.
let lastDevice = 'keyboard';
window.addEventListener('keydown', (e) => { if (e.isTrusted) lastDevice = 'keyboard'; });
window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') lastDevice = 'touch'; });
window.addEventListener('pointermove', (e) => {
  menuLook = e.pointerType === 'mouse' ? { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 } : null;
});
joystick.mount(document.body, canvas); // reacts to touch only; the run reads its push
const padRepeat = { up: createRepeat(), down: createRepeat(), left: createRepeat(), right: createRepeat() };
const MENU_STEPS = [['up', 'prev'], ['down', 'next'], ['left', 'prev'], ['right', 'next']];
let padPrev = { a: false, b: false, start: false }; // last frame's buttons, so a press fires once
// The cape colour's swap table, or null for the plain hero.
function swapOf(colorId) {
  return colorId ? COLORS[colorId].swap : null;
}
// The still pictures of the hero on the menu cards: kind is 'color', 'accessory' or 'effect' (shown on the plain hero),
// or 'worn' for everything he has on. Each colour's pieces load once.
const thumbRigs = new Map();
let thumbCache = null; // a puppet cache at thumbDpr
let thumbDpr = 0;
async function paintThumb(canvas, kind, id = null) {
  const save = readSave();
  const worn = kind === 'worn';
  const color = worn ? equippedColor(save) : kind === 'color' ? id : null;
  const accessory = worn ? equippedAccessory(save) : kind === 'accessory' ? id : null;
  const effect = worn ? equippedEffect(save) : kind === 'effect' ? id : null;
  try {
    if (!thumbRigs.has(color)) thumbRigs.set(color, loadRig('hero', swapOf(color)));
    const hero = await thumbRigs.get(color);
    if (!canvas.isConnected) return; // the screen was left while the pieces loaded
    if (thumbDpr !== dpr) {
      thumbCache = createPuppetCache(new Map(), dpr);
      thumbDpr = dpr;
    }
    drawHeroPreview(canvas, { cache: thumbCache, hero, accessory }, cache, 0.1, true, dpr, effect);
  } catch (err) {
    thumbRigs.delete(color);
    console.error('A hero picture did not load.', err);
  }
}
const startSwap = swapOf(equippedColor(readSave()));
let wornEffect = equippedEffect(readSave()); // the effect drawn with the hero: an EFFECTS id, or null
try {
  const others = await loadSprites(SPRITE_NAMES);
  sprites = new Map([...others, ...(await loadSprites(HERO_SPRITES, startSwap))]);
} catch (err) {
  ui.append(make('p', 'ag-load-error', 'Could not load the game files. Serve the folder over HTTP (see README).'));
  throw err; // stops here: no screens, no loop
}
// Cutscene art loads in the background, so the opening does not wait for it; a scene waits for it (see the cutscene update).
const CUT_ART_WAIT_MS = 4000; // real time a scene waits for its art before it is skipped
let cutArtFailed = false;
let cutRaster = new Map(); // the current scene's layers drawn at screen size
let cutTodo = []; // the current scene's layers still to draw
let cutRasterKey = ''; // the scene and canvas size cutRaster was made for
let cutWaitSince = 0; // performance.now() when the scene started
loadLayers([...new Set(Object.keys(CUTSCENES).flatMap((id) => layersOf(id)))]).then(
  (art) => { cutArt = art; },
  (err) => { cutArtFailed = true; console.error('Cutscene art did not load; the scenes are skipped.', err); },
);
try {
  rigs = new Map((await Promise.all(RIG_NAMES.map((name) => loadRig(name)))).map((rig) => [rig.type, rig]));
} catch (err) {
  console.error('Paper puppets did not load; the enemies are drawn as sprites.', err); // the game runs on sprites
}
try {
  heroRig = await loadRig('hero', startSwap);
} catch (err) {
  console.error('The hero paper puppet did not load; the hero is drawn as a sprite.', err);
}
try {
  bossRig = await loadRig('enemy-matriarch');
} catch (err) {
  console.error('The Matriarch paper puppet did not load; she is drawn as a sprite.', err);
}
cache = createSpriteCache(sprites, dpr);
puppets = { cache: createPuppetCache(rigs, dpr), rigs, elites: eliteRigs, hero: heroRig, boss: bossRig, accessory: equippedAccessory(readSave()) };
// The elites load in the background: the first one comes long after the opening.
if (rigs.size) {
  loadEliteRigs(RIG_NAMES).then(
    (list) => { eliteRigs = list; puppets.elites = list; },
    (err) => { console.error('The elite colours did not load; elites keep the plain ones.', err); },
  );
}
debrisPieces = Object.fromEntries([...rigs].map(([type, rig]) => [type, rig.parts.map((part) => part.id)]));

// The hero in a cape colour (a COLORS id, or null for the plain hero). Each colour is loaded once and kept; when calls
// overlap, the last one asked for wins. If the files fail to load, the hero stays as it was.
const heroFilesByColor = new Map(); // colour id -> { heroSprites: Map of the hero sprites, rig }
let heroRequest = 0;
async function applyHeroColor(colorId) {
  const request = ++heroRequest;
  try {
    if (!heroFilesByColor.has(colorId)) {
      const swap = swapOf(colorId);
      const [heroSprites, rig] = await Promise.all([loadSprites(HERO_SPRITES, swap), loadRig('hero', swap)]);
      heroFilesByColor.set(colorId, { heroSprites, rig });
    }
    if (request !== heroRequest) return;
    const { heroSprites, rig } = heroFilesByColor.get(colorId);
    heroRig = rig;
    puppets.hero = rig;
    for (const name of HERO_SPRITES) sprites.set(name, heroSprites.get(name));
    cache.clear();
  } catch (err) {
    console.error('The hero colour did not load; the hero keeps its colour.', err);
  }
}

// Puts on the hero what the save says, after it was replaced. Hard may be locked in it, so the switch goes off.
function wearSaved() {
  const save = readSave();
  hardOn = false;
  applyHeroColor(equippedColor(save));
  puppets.accessory = equippedAccessory(save);
  wornEffect = equippedEffect(save);
}

// Screens: start -> cutscene -> title -> run <-> paused / levelup -> cutscene (normal and Boss Rush wins; Boss Rush starts with one) -> gameover; a death goes run -> death -> gameover (with ads, run -> revive -> run or death), and the other modes start with rise -> run. The HUD is up in every mode except start, title and gameover.
// Settings comes from the title or the pause; the HUD shows over it only when it comes from the pause.
let hudOn = false;
let coach = null; // the lines of a player's first run (hud.coachLine); null in every other
const HUD_MODES = new Set(['run', 'paused', 'levelup', 'revive', 'death', 'rise']); // hidden while the hero dies or comes in (CSS)

// runAs is only read by the How to play screen; focusId and notice only by the Upgrades screen.
// hand: the cards already dealt on this level-up, { cards, adUsed }; without it new ones are dealt.
function show(next, { focusId = null, runAs = 'normal', notice = null, hand = null } = {}) {
  // A direction still held from the last screen waits for a release, so it does not move focus on the new one.
  for (const r of Object.values(padRepeat)) {
    r.wasHeld = true;
    r.next = Infinity;
  }
  startScreen.unmount();
  cutsceneScreen.unmount();
  title.unmount();
  cards.unmount();
  pause.unmount();
  gameover.unmount();
  deathScreen.unmount();
  reviveScreen.unmount();
  canvas.style.transform = '';
  ui.classList.toggle('ag-scene', next === 'death' || next === 'rise');
  settingsScreen.unmount();
  upgrades.unmount();
  achievements.unmount();
  wardrobe.unmount();
  starter.unmount();
  credits.unmount();
  saveData.unmount();
  saveChoice.unmount();
  howto.unmount();
  const wantHud = next === 'settings' ? settingsFrom === 'paused' : HUD_MODES.has(next);
  if (wantHud && !hudOn) hud.mount(ui, { onPause: pauseIfRunning });
  if (!wantHud && hudOn) hud.unmount();
  hudOn = wantHud;
  hud.setPauseEnabled(next === 'run');
  sceneEnded = next === 'run' && (mode === 'cutscene' || mode === 'rise');
  mode = next;
  menuMood = null;
  if (next === 'gameover') {
    music?.stop();
    audio.play(world.state === 'won' ? 'victory' : 'defeat');
  }
  music?.duck(next !== 'run');

  if (next === 'title') {
    const save = readSave();
    const normal = save.records.normal;
    const endless = save.records.endless;
    title.mount(ui, {
      onPlay: playNormal,
      onBossRush: () => beginRun({ mode: 'bossrush' }),
      onEndless: () => show('starter', { runAs: 'endless' }),
      onUpgrades: () => show('upgrades'),
      onAchievements: () => show('achievements'),
      onWardrobe: () => show('wardrobe'),
      onSettings: openSettings,
      onCredits: () => show('credits'),
      focusBossRush: bossRushFocus,
      animateLogo: !settings.reducedMotion,
      best: normal.bestTime > 0 ? { time: normal.bestTime, kills: normal.bestKills } : null,
      bossRushBest: save.records.bossRush.bestFight,
      endlessUnlocked: Boolean(save.achievements.firstWin),
      endlessBest: endless.bestTime > 0 ? { time: endless.bestTime, bosses: endless.bestBosses } : null,
      hardUnlocked: Boolean(save.achievements.bossRushWin),
      hard: hardOn,
      onHardToggle: (next) => { hardOn = next; },
      onMood: (next) => { menuMood = next; },
      hardBest: save.records.hard.bestTime > 0 ? { time: save.records.hard.bestTime, kills: save.records.hard.bestKills } : null,
      ichor: save.ichor,
    });
    askConsent();
    if (cloud.state === 'signedOut') cloud.check(); // the sign-in of the phone may have ended since
    queueMicrotask(askWhichSave); // the account may have answered before the title; after this show() ends
  }
  if (next === 'upgrades') {
    upgrades.mount(ui, {
      save: readSave(),
      onBuy: (id) => {
        const save = readSave();
        const granted = buyAndCheck(save, id);
        persist(save);
        audio.play('buy');
        show('upgrades', { focusId: id, notice: granted ? achievementNotice(granted) : null });
      },
      onRefund: () => {
        const save = readSave();
        refundAll(save);
        persist(save);
        show('upgrades');
      },
      onBack: () => show('title'),
      focusId,
      notice,
    });
  }
  if (next === 'start') startScreen.mount(ui, { onStart: startFromStart, coarse: coarsePointer });
  if (next === 'death') {
    deathT = 0;
    music?.stop(0.4); // the freeze is silent
    deathScreen.mount(ui, { cause: deathCause(world.death), onDone: () => show('gameover') });
  }
  if (next === 'revive') {
    reviveScreen.mount(ui, {
      canWatch: ads.canReward(),
      notice,
      onWatch: () => rewarded(() => { reviveByAd(world); show('run'); }, () => show('revive', { notice: NO_AD })),
      onDecline: () => show('death'),
    });
  }
  if (next === 'rise') {
    riseT = 0;
    leftInRise = false;
    deathScreen.mount(ui, { skipAfter: RISE_SKIP_AFTER, onDone: endRise });
  }
  if (next === 'cutscene') cutsceneScreen.mount(ui, { onDone: finishCutscene });
  if (next === 'achievements') achievements.mount(ui, { save: readSave(), thumb: paintThumb, onBack: () => show('title') });
  if (next === 'wardrobe') {
    wardrobe.mount(ui, {
      save: readSave(),
      thumb: paintThumb,
      onBack: () => show('title'),
      onPick: (id) => {
        const save = readSave();
        save.cosmetics.color = id;
        persist(save);
        applyHeroColor(id);
      },
      onPickAccessory: (id) => {
        const save = readSave();
        save.cosmetics.accessory = id;
        persist(save);
        puppets.accessory = equippedAccessory(save);
      },
      onPickEffect: (id) => {
        const save = readSave();
        save.cosmetics.effect = id;
        persist(save);
        wornEffect = equippedEffect(save);
      },
    });
  }
  if (next === 'starter') {
    starter.mount(ui, {
      save: readSave(),
      onBack: () => show('title'),
      onPick: (id) => {
        const save = readSave();
        save.startWeapon = id;
        persist(save);
        beginRun({ mode: runAs });
      },
    });
  }
  if (next === 'savedata') {
    saveData.mount(ui, {
      state: cloud.state,
      onConnect: () => cloud.check({ ask: true }),
      onChoose: () => { if (cloud.choice()) show('savechoice'); },
      onDeleteCloud: () => cloud.remove(),
      onDeleteAll: deleteEverything,
      onBack: () => show('settings'),
    });
  }
  if (next === 'savechoice') {
    saveChoice.mount(ui, {
      choice: cloud.choice(),
      onPick: chooseSave,
      onLater: () => { cloud.postpone(); show('title'); },
    });
  }
  if (next === 'credits') credits.mount(ui, { thumb: paintThumb, onBack: () => show('title') });
  if (next === 'howto') {
    howto.mount(ui, {
      device: lastDevice,
      onDone: () => {
        const save = readSave();
        save.seenHowTo = true;
        persist(save);
        startRun({ mode: runAs });
      },
    });
  }
  if (next === 'settings') {
    // The purchase is offered from the title only, never in the middle of a run.
    const store = ads.enabled && settingsFrom === 'title' && {
      owned: readSave().noAdsPurchased,
      price: ads.price(),
      onBuy: async () => {
        const result = await ads.buy();
        keepOwnership(result);
        return result;
      },
      onRestore: async () => {
        const result = await ads.restore();
        keepOwnership(result);
        return result;
      },
      onPrivacy: ads.privacyRequired() ? () => ads.privacy() : null,
    };
    settingsScreen.mount(ui, { settings, onChange: applySettings, onBack: () => show(settingsFrom), store: store || null, onSaveData: settingsFrom === 'title' ? () => show('savedata') : null });
  }
  if (next === 'levelup') {
    const { cards: dealt, adUsed } = hand ?? { cards: levelCards(world), adUsed: false };
    cards.mount(ui, {
      cards: dealt,
      onPick: pick,
      reroll: rerollOption(dealt, adUsed),
      notice,
      heading: world.pendingBossChests > 0 ? "Matriarch's Chest" : 'Level Up',
    });
  }
  if (next === 'paused') {
    pause.mount(ui, { world, onResume: () => show('run'), onSettings: openSettings, onQuit: quitRun });
  }
  if (next === 'gameover') {
    // Boss Rush: the fight runs from the Matriarch's birth (or from 7:30 if she never came) to the end.
    const fightStart = world.bossBornAt ?? world.bossRushStart;
    const fightEnd = world.bossDiedAt ?? world.time; // the same end the simulator uses
    const extra = runMode === 'bossrush'
      ? [['Mode', 'Boss Rush'], ['Fight', formatTime(fightEnd - fightStart)]]
      : runMode === 'endless'
        ? [['Mode', 'Endless'], ['Matriarchs', String(world.bossKills)]]
        : world.hard
          ? [['Mode', 'Hard']]
          : [];
    // bankRun counts a run once, so a second visit to this screen adds nothing.
    const save = readSave();
    const table = { bossrush: save.records.bossRush, endless: save.records.endless }[runMode] ?? (world.hard ? save.records.hard : save.records.normal);
    const progress = runProgress(world, table.bestTime); // before bankRun raises the record
    eyeSince = performance.now();
    if (ads.enabled && !world.banked) countRun(save);
    const { ichorGained, newRecords, newAchievements } = bankRun(save, world);
    persist(save);
    const sinceReward = world.lastAdAt === null ? Infinity : world.time - world.lastAdAt;
    const adNext = interstitialDue(save, { sinceReward }) && ads.canInterstitial();
    toast.announce(newAchievements.filter((id) => !world.liveAchievements.includes(id))); // the ones paid during the run were announced then
    gameover.mount(ui, {
      stats: {
        time: world.time,
        level: world.level,
        kills: world.stats.kills,
        extra,
        ichorGained,
        damage: world.stats.damageByWeapon,
        weaponLevels: { ...world.inventory.weapons },
      },
      newRecords,
      achievements: newAchievements,
      onRetry: () => startRun({ mode: runMode, retry: true }),
      onTitle: toTitle,
      victory: world.state === 'won',
      cause: world.death && deathCause(world.death),
      progress,
      onContinue: adNext ? continueWithAd : null,
      double: ichorGained > 0 && ads.canReward()
        ? {
          onWatch: () => rewarded(() => {
            const latest = readSave();
            const extra = doubleIchor(latest, world);
            persist(latest);
            gameover.doubled(ichorGained + extra);
            gameover.openExits(); // an ad was just seen: the full-screen one waits for another run
          }, () => gameover.notice(NO_AD)),
        }
        : null,
    });
  }
}

// Back to the title with a fresh idle world, so the old run does not stay frozen behind it.
function toTitle() {
  world = createWorld({ seed: fixedSeed ?? 1, view: world.view });
  spawnTitleCrowd(world); // the background enemies live in this title world only
  fx = createFx(); // effects freeze outside runs, so old ones would sit under the title
  cam.x = world.player.x;
  cam.y = world.player.y;
  window.__game = world;
  show('title');
  inRun = false;
  music?.setRun(false);
  music?.setMinute(0); // the title has only the drone; the run's music fades out
  music?.start(); // a no-op while the music already plays; restarts it after a game over
}

// Stress: no spawner, the hero cannot die, and the pool is filled around the hero with Spitters and elites too.
// Keeps MAX_ALIVE foes alive: called at the start and after every step, so kills do not empty the stress run.
function stress(w) {
  w.spawning = false;
  w.invincible = true;
  for (let i = w.enemies.items.length; i < MAX_ALIVE; i++) {
    const a = w.rng.range(0, 2 * Math.PI);
    const d = w.rng.range(200, 900);
    const k = i % 10;
    const type = k < 5 ? 'crawler' : k < 8 ? 'flyer' : k === 8 ? 'spitter' : 'brute';
    spawnEnemy(w, type, w.player.x + Math.cos(a) * d, w.player.y + Math.sin(a) * d, { elite: i < 2 });
  }
}

// 'bossrush' starts the run at 7:30 with the seeded level-20 build (see src/game/bossrush.js); 'endless' repeats the Matriarch.
// retry skips the Boss Rush opening scene, already seen this session, and shortens the start of the other modes.
function startRun({ mode = 'normal', retry = false, teach = false } = {}) {
  runMode = mode;
  const save = readSave();
  world = createWorld({
    seed: fixedSeed ?? ((Date.now() % 2147483647) || 1),
    view: world.view,
    shop: save.shop,
    weapon: starterOf(save), // Boss Rush draws its own build over it
    hard: mode === 'normal' && hardOn,
  });
  if (mode === 'bossrush') setupBossRush(world);
  if (mode === 'endless') setupEndless(world);
  coach = teach ? hud.createCoach(world) : null;
  pendingChestToast = null;
  tf = createTimeFx();
  fx = createFx();
  cues = createCues();
  slowStarted = false;
  victorySlow = false;
  inRun = true;
  music?.stop(0.3); // restart from the beginning
  music?.setRun(true);
  music?.start();
  if (stressOn) stress(world);
  console.info('Abyss Gazer seed', world.seed);
  cam.x = world.player.x;
  cam.y = world.player.y;
  window.__game = world;
  if (mode === 'bossrush' && !retry) playCutscene('rushIntro', 'run'); // the fight starts after the scene; the world stays frozen until then
  else if (mode === 'bossrush' || stressOn) show('run');
  else {
    riseRetry = retry;
    show('rise');
  }
}

function endRise() {
  show(leftInRise ? 'paused' : 'run');
}

function openSettings() {
  settingsFrom = mode;
  show('settings');
}

// The opening screen's first key, click, tap or pad button: the audio unlocks first, then the title opens and its music starts.
function startFromStart() {
  if (mode !== 'start') return;
  onGesture();
  playCutscene(INTRO_ID, 'title');
}

// Plays a cutscene, then shows the screen named by then ('title', 'gameover' or 'run').
function playCutscene(id, then) {
  if (id !== 'bossBirth') cutBirth = null;
  audio.endScene();
  cutId = id;
  cutT = 0;
  cutThen = then;
  cutWaitSince = performance.now();
  show('cutscene');
}

// The Matriarch is due for the first time: the game picture just drawn is frozen and her birth plays over it.
function startBirth() {
  const picture = document.createElement('canvas');
  picture.width = canvas.width;
  picture.height = canvas.height;
  picture.getContext('2d').drawImage(canvas, 0, 0);
  const spot = birthSpot(world);
  const zd = world.view.zoom * world.view.dpr;
  cutBirth = { spot, backdrop: { canvas: picture }, origin: birthOrigin(spot.x, spot.y, cam.x, cam.y, zd, canvas.width, canvas.height) };
  playCutscene('bossBirth', 'run');
}

// Called when the cutscene ends or is skipped; mode guard keeps a late call from changing the screen.
function finishCutscene() {
  if (mode !== 'cutscene') return;
  audio.endScene();
  cutRaster = new Map(); // the layers take a lot of memory; the next scene draws its own
  cutRasterKey = '';
  const born = cutBirth;
  if (born) {
    skipRoar = born.roared === true;
    finishBirth(world, born.spot);
    cutBirth = null;
  }
  if (cutThen === 'gameover') show('gameover');
  else if (cutThen === 'run') show('run');
  else show('title');
  if (born) hud.seenBoss(); // after show(): mounting the HUD resets it
}

// The current scene's layers, drawn once at the size they show at; redone when the scene or the canvas size changes.
const cutKey = () => `${cutId}|${canvas.width}x${canvas.height}`;
const cutReady = () => cutRasterKey === cutKey() && cutTodo.length === 0;

// Makes one layer per frame. The browser only does the work when a layer is first shown, so each one is drawn tiny
// right away (the scene paints over it): without this the scene froze for up to 1.3 s in the middle of a shot.
function stepRaster() {
  if (!cutArt || cutReady()) return;
  if (cutRasterKey !== cutKey()) {
    cutRasterKey = cutKey();
    cutRaster = new Map();
    cutTodo = layersOf(cutId);
  }
  const { scale } = stageFit(canvas.width, canvas.height);
  const { shots } = CUTSCENES[cutId];
  // The birth design is drawn bigger or smaller to match the frozen picture.
  const fit = cutBirth ? cutBirth.origin.scale * Math.max(1, cutBirth.origin.push) : 1;
  const made = rasterize(cutArt, [cutTodo.shift()], (src) => scale * fit * maxZoom(shots, src), (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  });
  for (const [src, layer] of made) {
    ctx.drawImage(layer.canvas, 0, 0, 8, 8);
    cutRaster.set(src, layer);
  }
}

// A player's first Play goes straight into a run with the claw, taught by lines over the game. Later ones pick the
// starting weapon first; Retry keeps the last one.
function playNormal() {
  const save = readSave();
  if (save.seenHowTo) {
    show('starter');
    return;
  }
  save.seenHowTo = true;
  persist(save);
  startRun({ teach: true });
}

// Boss Rush and Endless as a first run go through How to play; later runs start at once.
function beginRun({ mode = 'normal' } = {}) {
  if (readSave().seenHowTo) startRun({ mode });
  else show('howto', { runAs: mode });
}

// Achievements earned mid-run are paid and saved at once (liveGrants), then announced on a card.
function grantLive() {
  const save = readSave();
  const ids = liveGrants(save, world);
  if (ids.length === 0) return;
  persist(save);
  toast.announce(ids);
}

// A weapon evolved for the first time opens as a starting weapon, saved and announced right away.
function openWeapon(id) {
  const save = readSave();
  const fresh = openEvolved(save, [id]);
  persist(save);
  toast.announce(fresh.map((weapon) => ({ weapon })));
}

// Quit from the pause keeps the Ichor but is not a result, so it sets no records.
// Endless always counts as a quit, even after a Matriarch fell: each fall is a round, not a win.
// Normal and Boss Rush: once the Matriarch has fallen, leaving still counts as the win.
function quitRun() {
  const save = readSave();
  bankRun(save, world, { quit: world.mode === 'endless' || world.bossDiedAt == null });
  persist(save);
  toTitle();
}

// Settings screen changes: apply now and save; blocked storage keeps them for this session only.
function applySettings(next) {
  settings = next;
  audio.setVolumes(settings);
  document.documentElement.classList.toggle('ag-reduced-motion', settings.reducedMotion);
  try {
    saveSettings(window.localStorage, settings);
  } catch {
    // Storage blocked: the change still applies for this session.
  }
  fpsEl.hidden = !settings.showFps;
  if (settings.showFps && perf.fps > 0) fpsEl.textContent = `${perf.fps} FPS`; // show now, not after the next 1 s sample
}

// Applies the card, then shows another card screen while the world is still in 'levelup' (a level-up or a chest is pending).
function pick(card) {
  applyCard(world, card);
  show(world.state === 'levelup' ? 'levelup' : 'run');
}

// The death's slow push in, and the way back out at the start: CSS scales the canvas round the hero, so no sprite is painted
// again at every step of the zoom.
const DEATH_PUSH = 0.22;
function zoomCanvas(scale) {
  const { zoom } = world.view;
  canvas.style.transformOrigin = `${window.innerWidth / 2 + (world.player.x - cam.x) * zoom}px ${window.innerHeight / 2 + (world.player.y - cam.y) * zoom}px`;
  canvas.style.transform = `scale(${scale})`;
}

function pauseIfRunning() {
  if (mode === 'run') show('paused');
  if (mode === 'rise') leftInRise = true;
}

// A pad counts as in use when a button or a stick (past the dead zone) is active.
function padActive(raw) {
  if (!raw) return false;
  return Array.from(raw.buttons ?? []).some((b) => b.pressed) || [0, 1].some((i) => Math.abs(raw.axes?.[i] ?? 0) > 0.2);
}

// Keyboard, pad and joystick add up; the length is capped at 1 so a diagonal is not faster.
function moveVector(...sources) {
  let x = 0;
  let y = 0;
  for (const v of sources) {
    x += v.x;
    y += v.y;
  }
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}

// B on a screen that handles Escape itself. Both events go through the document, and the key is cleared at once
// so the loop does not read it a second time.
function pressEscape() {
  for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { code: 'Escape', bubbles: true }));
  keyboard.consume('Escape');
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseIfRunning();
});
window.addEventListener('blur', pauseIfRunning);

// The Back button of the phone.
function goBack() {
  const action = backAction(mode, { covered: ads.busy });
  if (action === 'leave') shell.leave();
  else if (action === 'pause') show('paused');
  else if (action === 'resume') show('run');
  else if (action === 'title') toTitle();
  else if (action === 'escape') pressEscape();
}

const shell = connectAppShell({
  App: isNativeApp() ? globalThis.Capacitor.Plugins?.App : null,
  onBack: goBack,
  onPause: () => {
    pauseIfRunning();
    audio.sleep();
    cloud.flush();
  },
  onResume: () => {
    audio.wake();
    syncPurchase();
    cloud.check();
  },
});

spawnTitleCrowd(world);
if (stressOn) startRun(); // a stress run measures the game, so it skips the menus
else show(bossRushFocus ? 'title' : 'start'); // the Boss Rush link goes straight to the title
if (debugOn) debug.mount(ui);
nativeAds?.start();
nativeAds?.consent.check().then(askConsent);
if (ads.enabled) syncPurchase();
cloud.check();

// Browsers block sound until a gesture, so the audio context is made on the first one.
// The music starts after that; a failed unlock simply leaves the game silent.
function startMusic() {
  if (music || !audio.ctx || !audio.musicBus) return;
  music = createSoundtrack(audio.ctx, audio.musicBus, liveMusic ? { tracks: {} } : {});
  music.setRun(inRun);
  music.duck(mode !== 'run');
  music.start();
}
// Every gesture retries the unlock until it works (a pending one is shared); the listeners go only after success.
function onGesture() {
  audio.unlock().then(() => {
    if (!audio.ctx || audio.ctx.state !== 'running') return;
    for (const type of ['pointerdown', 'pointerup', 'keydown']) window.removeEventListener(type, onGesture);
    startMusic();
  });
}
for (const type of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, onGesture);

startLoop({
  update(dt) {
    snapshotPrev(world, cam);
    const t0 = performance.now();
    const raw = pollPad();
    const pad = readPad(raw);
    if (padActive(raw)) lastDevice = 'gamepad';
    const padOn = !ads.busy; // under an ad the pad does nothing
    const aPress = padOn && pad.a && !padPrev.a;
    const bPress = padOn && pad.b && !padPrev.b;
    const startPress = padOn && pad.start && !padPrev.start;
    padPrev = { a: pad.a, b: pad.b, start: pad.start };
    // The press that opens the title is spent here: the title focuses Play, and that press must not also click it in this step.
    const openedTitle = mode === 'start' && (aPress || bPress || startPress);
    if (openedTitle) startScreen.press();
    // Repeat state advances every step; show() blocks a direction held across a screen change until it is released.
    const menuSteps = MENU_STEPS.filter(([name]) => repeatFire(padRepeat[name], pad[name], dt));
    // Drain both keys every step so a press made on another screen cannot pause the run later.
    const esc = keyboard.consume('Escape');
    const p = keyboard.consume('KeyP');
    if ((esc || p || startPress) && !sceneEnded && (mode === 'run' || mode === 'paused')) show(mode === 'run' ? 'paused' : 'run');
    sceneEnded = false;
    if (mode !== 'run') {
      if (menuSteps.length > 0) { // one step per frame, so a diagonal moves once
        const [name, dir] = menuSteps[0];
        // Left and right change a focused slider in Settings; everywhere else they move focus as up and down do.
        const changed = mode === 'settings' && (name === 'left' || name === 'right') && nudgeRange(document.activeElement, dir);
        if (!changed) moveFocus(ui, dir);
      }
      if (aPress && !openedTitle) {
        const el = document.activeElement;
        if ((el?.tagName === 'BUTTON' || el?.type === 'checkbox') && ui.contains(el)) el.click();
      }
      if (bPress) {
        if (mode === 'paused') show('run');
        else if (ESCAPE_MODES.has(mode)) pressEscape();
      }
    }
    if (keyboard.consume('KeyM')) {
      settings.muted = !settings.muted;
      try {
        saveSettings(window.localStorage, settings);
      } catch {
        // Storage blocked: the mute still applies for this session.
      }
      audio.setVolumes(settings);
    }

    if (inMenu()) {
      menuT += dt;
      menuScene.update(dt, menuT, { look: menuLook, mood: menuMood, hard: hardOn && mode !== 'start', awake: mode !== 'start', still: settings.reducedMotion });
    }
    if (mode === 'title' || mode === 'wardrobe') {
      world.player.animT += dt; // the hero breathes behind the title
      if (!settings.reducedMotion) updateTitleCrowd(world, dt); // still with reduced motion
    } else if (mode === 'run') {
      const k = tickTime(tf, dt);
      if (k > 0) stepWorld(world, dt * k, moveVector(keyboard.vector(), pad, joystick.vector()), { ignoreLevelUp: isSlow(tf) });
      if (!stressOn && liveDue(world)) grantLive(); // only when a condition may have changed; the save is not read every frame
      if (k > 0 && wornEffect === 'inkTrail' && world.player.moving) stepTrail(fx, world.player.x, world.player.y, settings.reducedMotion);
      if (stressOn && k > 0) stress(world);
      updateFx(fx, dt * k, dt); // effects freeze in hit-stop; the shake still fades in real time
      if (world.victoryT > 0 && !victorySlow) {
        slowmo(tf, 1.5); // the Matriarch's death: slow-mo lasts the victory delay, then the victory screen
        victorySlow = true;
      }
      followCamera(cam, world.player.x, world.player.y, dt);
      music?.setMinute(world.time / 60);
      music?.setBoss(!!world.boss);
      if (world.state === 'dead') {
        show(!world.adRevived && ads.canReward() ? 'revive' : 'death'); // death beats a pending level-up
      } else if (world.state === 'won' || (victorySlow && !isSlow(tf))) {
        world.state = 'won'; // the screen covers the end of the slow-mo ramp, so the cut is hidden
        // Normal runs and Boss Rush play their ending first; Endless goes straight to the victory screen. It beats a pending level-up too.
        if (runMode === 'normal') playCutscene(world.hard ? 'hardWin' : 'win', 'gameover');
        else if (runMode === 'bossrush') playCutscene('rushWin', 'gameover');
        else show('gameover');
      } else if (world.state === 'levelup') {
        if (!slowStarted) {
          slowmo(tf);
          slowStarted = true;
        }
        if (!isSlow(tf)) {
          slowStarted = false;
          show('levelup');
        }
      }
    } else if (mode === 'death') {
      const before = deathT;
      deathT += dt;
      const k = settleTime(world.death, deathT, dt);
      settleDeath(world, k);
      updateFx(fx, k, dt); // the effects freeze with the world; the shake still fades
      if (DEATH_BEATS.some((at) => before < at && deathT >= at)) audio.play('heart');
      if (before < DEATH.shut && deathT >= DEATH.shut) audio.play('death', 0.5); // he goes under
      if (aPress || bPress || startPress) deathScreen.press();
      else if (deathScene(deathT, settings.reducedMotion).done) show('gameover');
    } else if (mode === 'rise') {
      const at = (real) => (settings.reducedMotion ? real : riseTime(real, riseRetry));
      const before = at(riseT);
      riseT += dt;
      world.player.animT += dt; // he breathes; nothing else in the world moves yet
      updateFx(fx, dt, dt);
      const now = at(riseT);
      if (before < RISE.eye && now >= RISE.eye) audio.play('heart');
      if (before < RISE.fling && now >= RISE.fling) world.events.push({ type: 'revivePush', x: world.player.x, y: world.player.y }); // the thud and the shake of the arms opening
      if (aPress || bPress || startPress) deathScreen.press();
      else if (riseScene(now, settings.reducedMotion).done) endRise();
    } else if (mode === 'cutscene') {
      // The world is frozen while a scene plays. The scene clock waits for its art; no art in time (or a failed load) ends the scene.
      if (cutReady()) {
        for (const s of soundsBetween(cutId, cutT, cutT + dt)) audio.playScene(s.id, s.rate);
        cutT += dt;
      } else if (!cutArt && (cutArtFailed || performance.now() - cutWaitSince > CUT_ART_WAIT_MS)) finishCutscene();
      if (aPress || bPress || startPress) cutsceneScreen.press();
      if (cutsceneAt(cutId, cutT, settings.reducedMotion, cutBirth?.origin).done) finishCutscene();
    }
    perf.updateWork += performance.now() - t0;
  },
  render(alpha) {
    const t0 = performance.now();
    if ((window.devicePixelRatio || 1) !== dpr) resize(); // browser zoom or a monitor change without a resize event
    fitCanvas(); // a scene starting or ending changes the size
    lerpIn(world, cam, alpha);
    if (mode === 'cutscene') {
      const cs = cutsceneAt(cutId, cutT, settings.reducedMotion, cutBirth?.origin);
      if (cutBirth && !settings.shake) cs.shake = 0; // this one plays over the run, where the player turned shaking off
      if (cutBirth && cs.burst && !cutBirth.roared) { // her roar lands on the blast, not when the run resumes
        cutBirth.roared = true;
        for (const c of cuesFor(cues, [{ type: 'bossIntro' }], performance.now() / 1000)) playCue(c);
      }
      stepRaster();
      drawCutscene(ctx, cutReady() ? cutRaster : new Map(), cs, canvas.width, canvas.height, cutT, settings.reducedMotion, cutBirth?.backdrop);
      // the Skip delay counts real time too, so Skip works while the art is still loading
      cutsceneScreen.update(cs, Math.max(cutT, (performance.now() - cutWaitSince) / 1000), { bar: stageFit(window.innerWidth, window.innerHeight).bar });
    } else if (inMenu() && !cutArtFailed) { // without the art, the menus keep the arena floor behind them
      menuScene.step(ctx, cutArt, canvas.width, canvas.height);
      menuScene.draw(ctx, canvas.width, canvas.height, menuT, settings.reducedMotion);
    } else {
      // The game over keeps the last picture of the death behind it.
      const still = settings.reducedMotion;
      let scene = null;
      if (mode === 'rise') scene = riseScene(still ? riseT : riseTime(riseT, riseRetry), still);
      else if (world.death && (mode === 'death' || mode === 'gameover')) scene = deathScene(mode === 'death' ? deathT : Infinity, still);
      if (scene) scene.red = world.hard;
      if (mode === 'death' || mode === 'rise') {
        deathScreen.update(mode === 'rise' ? riseT : deathT);
      }
      let { view } = world;
      if (mode === 'death') zoomCanvas(1 + DEATH_PUSH * (scene?.push ?? 0));
      if (mode === 'rise' && !still) {
        // Close up the picture is painted at that size, so it is sharp; only the quick way back is the canvas scaled.
        if (scene.pull === 0) view = { ...view, zoom: view.zoom * RISE_ZOOM };
        else zoomCanvas(RISE_ZOOM + (1 - RISE_ZOOM) * scene.pull);
      }
      drawFrame(ctx, world, cam, view, cache, world.player.animT, fx, {
        scene,
        shake: settings.shake && (mode === 'run' || mode === 'death' || mode === 'rise'), // no tremor under the pause or the card screen
        numbers: settings.damageNumbers,
        reducedMotion: settings.reducedMotion,
        atmosphere: settings.atmosphere,
        coarse: coarsePointer,
        puppets,
        effect: wornEffect,
      });
    }
    if (mode === 'run' && world.bossBirthPending) startBirth(); // the canvas holds this frame, and the camera matches it
    const eyeCanvas = gameover.eye();
    if (eyeCanvas) drawKillerEye(eyeCanvas, { death: world.death, t: (performance.now() - eyeSince) / 1000, red: world.hard, still: settings.reducedMotion, dpr, cache, puppets });
    const previewCanvas = wardrobe.preview();
    if (mode === 'wardrobe' && previewCanvas) drawHeroPreview(previewCanvas, puppets, cache, world.player.animT, settings.reducedMotion, dpr, wornEffect);
    lerpOut(world, cam);
    // Sounds for this frame's events and the low-hp heartbeat; both run before the events are cleared.
    const soundNow = performance.now() / 1000;
    const heard = skipRoar ? world.events.filter((ev) => ev.type !== 'bossIntro') : world.events;
    skipRoar = false; // her bossIntro is in this very frame's events
    const ear = { x: world.player.x, half: world.view.w / 2 / world.view.zoom };
    for (const c of cuesFor(cues, heard, soundNow, Math.random, ear)) playCue(c);
    if (mode === 'run' && heartDue(cues, soundNow, world.player.hp / world.heroStats.maxHp)) audio.play('heart');
    for (const ev of world.events) {
      if (ev.type === 'evolve') openWeapon(ev.id);
      if (ev.type === 'chest') pendingChestToast = chestToastText(ev.card);
      // No hit-stop after the card pick: the micro-pause would run on the card screen.
      // Hit-stop only on elite kills and the bomb: on every hurt or brute kill it fired often enough to read as lag.
      if (world.state === 'playing' && ((ev.type === 'kill' && ev.elite) || ev.type === 'bomb')) hitstop(tf);
    }
    fxEvents(fx, world.events, world, { numbers: settings.damageNumbers, pieces: debrisPieces, effect: wornEffect, reducedMotion: settings.reducedMotion });
    world.events.length = 0;
    if (mode === 'run' && pendingChestToast !== null) {
      hud.toast(pendingChestToast);
      pendingChestToast = null;
    }
    if (hudOn) {
      hud.update(world);
      hud.coach(hud.coachLine(world, lastDevice, coach));
    }
    perf.drawWork += performance.now() - t0;
    perf.frames++;

    const now = performance.now();
    if (now - perf.since >= 1000) {
      perf.fps = Math.round((perf.frames * 1000) / (now - perf.since));
      perf.update = perf.updateWork / perf.frames;
      perf.draw = perf.drawWork / perf.frames;
      perf.ms = perf.update + perf.draw;
      perf.frames = 0;
      perf.updateWork = 0;
      perf.drawWork = 0;
      perf.since = now;
      fpsEl.textContent = `${perf.fps} FPS`;
      if (debugOn) window.__debugStats = { fps: perf.fps, ms: perf.ms, update: perf.update, draw: perf.draw };
    }
    if (debugOn) {
      debug.update({
        fps: perf.fps,
        ms: perf.ms,
        enemies: world.enemies.count,
        gems: world.gems.count,
        seed: world.seed,
        invincible: world.invincible,
      });
    }
  },
});

window.__game = world;
// Test hook for the browser checks: read the mode, jump to a screen, or play a cutscene and jump to a time in it.
window.__ui = { get mode() { return mode; }, setMode: show, playCutscene, seekCutscene: (t) => { cutT = t; }, announceAchievement: (...ids) => toast.announce(ids) };
