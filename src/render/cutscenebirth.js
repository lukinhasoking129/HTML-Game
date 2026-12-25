import { BOSS } from '../data/boss.js';

// Pure geometry for the frozen game picture in the Matriarch birth cutscene. Stage units are 1280 x 720 (see cutscene.js).
const STAGE_W = 1280;
const STAGE_H = 720;
const PICTURE_H = 545; // the 2.35:1 band between the letterbox bars

// The box of a cw x ch capture on the stage, centred, keeping its proportion: it covers the whole width (cropped above
// and below), or, on an ultra wide screen, the whole height of the picture (cropped at the sides).
export function fitBackdropBox(cw, ch) {
  const s = Math.max(STAGE_W / cw, PICTURE_H / ch);
  const w = cw * s;
  const h = ch * s;
  return { x: (STAGE_W - w) / 2, y: (STAGE_H - h) / 2, w, h };
}

// Where the camera may be so that the picture band stays inside the box.
export function holdCamera(cam, box) {
  const hold = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const hw = STAGE_W / 2 / cam.zoom;
  const hh = PICTURE_H / 2 / cam.zoom;
  return { x: hold(cam.x, box.x + hw, box.x + box.w - hw), y: hold(cam.y, box.y + hh, box.y + box.h - hh), zoom: cam.zoom };
}

// A world point seen by the capture (cw x ch device px, camera at camX, camY, zoom zd) as a stage point inside box.
export function projectToStage(worldX, worldY, camX, camY, zd, cw, ch, box) {
  const devX = (worldX - camX) * zd + cw / 2;
  const devY = (worldY - camY) * zd + ch / 2;
  return {
    x: box.x + (devX / cw) * box.w,
    y: box.y + (devY / ch) * box.h,
  };
}

// The birth script is drawn for a 1920 x 1080 capture, where 1 world unit is 2/3 of a stage unit.
const DESIGN_UNIT = 2 / 3;
// How tall she stands on the stage when the camera is closest (the picture between the bars is about 545), and the
// zoom that close-up adds in the script (1 -> 1.7).
const CLOSE_HEIGHT = 340;
const SCRIPT_PUSH = 0.7;

// The origin cutsceneAt takes for the birth scene: her spot on the stage, the size of the design (so she matches her
// size in the capture) and how much more or less the camera has to close in on this screen.
export function birthOrigin(worldX, worldY, camX, camY, zd, cw, ch) {
  const box = fitBackdropBox(cw, ch);
  const { x, y } = projectToStage(worldX, worldY, camX, camY, zd, cw, ch, box);
  const unit = (zd * box.w) / cw;
  const push = Math.max(0, (CLOSE_HEIGHT / (BOSS.height * unit) - 1) / SCRIPT_PUSH);
  return { x, y, scale: unit / DESIGN_UNIT, push };
}
