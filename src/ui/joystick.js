// Floating touch joystick: the ring appears where a finger lands and vanishes when it lifts.
// Browser only. The maths is in src/core/touch.js.
import { make } from './dom.js';
import { joystickVector, inJoystickZone } from '../core/touch.js';

const RADIUS = 60;
const KNOB = 48;

let ring = null;
let knob = null;
let drag = null; // { id, ox, oy } while one finger is down
let vec = { x: 0, y: 0 };
let cleanup = null;

function show(ox, oy, v) {
  ring.style.left = `${ox - RADIUS}px`;
  ring.style.top = `${oy - RADIUS}px`;
  ring.style.display = 'block';
  knob.style.left = `${ox + v.x * RADIUS - KNOB / 2}px`;
  knob.style.top = `${oy + v.y * RADIUS - KNOB / 2}px`;
  knob.style.display = 'block';
}

function hide() {
  drag = null;
  vec = { x: 0, y: 0 };
  if (ring) ring.style.display = 'none';
  if (knob) knob.style.display = 'none';
}

function unmount() {
  cleanup?.();
  cleanup = null;
  ring?.remove();
  knob?.remove();
  ring = null;
  knob = null;
  hide();
}

export const joystick = {
  // target: the element that takes the touches (the game stage). root: where the ring and knob are drawn.
  mount(root, target) {
    unmount();
    const oldTouchAction = target.style.touchAction;
    target.style.touchAction = 'none'; // a finger on the stage must not scroll or zoom the page

    ring = make('div');
    knob = make('div');
    ring.style.cssText = `position:fixed;display:none;pointer-events:none;z-index:5;box-sizing:border-box;width:${RADIUS * 2}px;height:${RADIUS * 2}px;border:2px solid rgba(255,255,255,0.35);border-radius:50%;background:rgba(0,0,0,0.15)`;
    knob.style.cssText = `position:fixed;display:none;pointer-events:none;z-index:6;width:${KNOB}px;height:${KNOB}px;border-radius:50%;background:rgba(255,255,255,0.4)`;
    root.append(ring, knob);

    const onDown = (e) => {
      if (drag || e.pointerType !== 'touch') return; // one finger moves; a mouse does not summon it
      const r = target.getBoundingClientRect();
      // HUD buttons (the pause button) sit over the stage: a tap on them is not a push.
      const blocked = Array.from(document.querySelectorAll('.ag-pause-btn'), (b) => {
        const br = b.getBoundingClientRect();
        return { x: br.left - r.left, y: br.top - r.top, w: br.width, h: br.height };
      });
      if (!inJoystickZone(e.clientX - r.left, e.clientY - r.top, r.width, r.height, blocked)) return;
      drag = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      vec = { x: 0, y: 0 };
      show(drag.ox, drag.oy, vec);
    };
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      vec = joystickVector({ x: drag.ox, y: drag.oy }, { x: e.clientX, y: e.clientY }, RADIUS, 0.15);
      show(drag.ox, drag.oy, vec);
    };
    const onUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      hide();
    };

    target.addEventListener('pointerdown', onDown);
    // Window-level, so a finger that slides off the stage still ends the push.
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    // A lost focus or a hidden tab can end the touch without a pointerup: drop the push so it does not stick.
    const onHidden = () => {
      if (document.hidden) hide();
    };
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', onHidden);
    cleanup = () => {
      target.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', onHidden);
      target.style.touchAction = oldTouchAction;
    };
  },

  // Current push, each axis from -1 to 1 (length at most 1). Zero when no finger is down.
  vector() {
    return { ...vec };
  },

  unmount,
};
