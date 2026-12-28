// Keyboard + touch state. Steering is read by the game loop; the one-shot keys
// (start, pause, mute) fire callbacks handed in by main.js.

import { clamp } from './config.js';
import { Snd } from './audio.js';
import { $ } from './i18n.js';

export const input = {
  arrows: localStorage.getItem('vr_steer') === 'panah',           // touch: steer with two buttons instead of dragging the screen
  left: false, right: false, gas: false, boost: false, brake: false, power: false,
  touch: false,                                                   // played with the fingers: the pedals are on the screen, see byTouch
  mouseX: null, aheadX: null,                                     // where the mouse is, and where it was when the race began
  touchId: null, touchStartX: 0, touchCurX: 0, gasTouch: false, boostTouch: false, brakeTouch: false, powerTouch: false,
};
function byTouch(on) { input.touch = on; document.body.classList.toggle('touch', on); }

/* A finger can steer a little or a lot, a key is only up or down: so how long it is
   held says how much. A tap nudges the car, holding on winds up to full lock.
   With the brake on it is full lock at once: that is a drift, or an emergency. */
const TAP = 0.35, WIND = 0.25;       // where the wheel goes at first, and seconds from there to full lock
let keyDir = 0, keyT = 0;
/** -1..1 steering from whichever device is being used; call it once per step of dt seconds. */
export function steerAxis(dt) {
  const dir = +input.right - +input.left;
  keyT = dir === keyDir ? keyT + dt : 0; keyDir = dir;
  let s = brakeHeld() ? dir : dir * Math.min(1, TAP + (1 - TAP) * (keyT / WIND) ** 1.5);
  if (input.touchId !== null) s = clamp((input.touchCurX - input.touchStartX) / (innerWidth * 0.12), -1, 1);
  return clamp(s, -1, 1);
}

/** The throttle pedal. */
export function gasHeld() { return input.gas || input.gasTouch; }

/** -1..1, where the mouse looks. Ahead is wherever it was at the start; the screen's edge is a full turn of the head. */
export function lookAxis() {
  if (input.mouseX === null || input.touch) return 0;
  input.aheadX ??= input.mouseX;
  const d = input.mouseX - input.aheadX, k = Math.abs(d) / Math.max(d > 0 ? innerWidth - input.aheadX : input.aheadX, 1);
  return Math.sign(d) * clamp((k - 0.08) / 0.8, 0, 1);
}

export function boostHeld() { return input.boost || input.boostTouch; }

/** The button that uses what came out of a box (rumble.js). */
export function powerHeld() { return input.power || input.powerTouch; }

export function brakeHeld() { return input.brake || input.brakeTouch; }

export function initInput({ canvas, onStart, onTogglePause, onToggleMute }) {
  byTouch(matchMedia('(hover:none),(pointer:coarse)').matches);
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;            // a name is being typed
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
    if (e.code === 'KeyW') { input.gas = true; byTouch(false); }
    if (e.code === 'KeyS') input.brake = true;
    if (e.code === 'Space') input.boost = true;
    if (e.code === 'KeyE') input.power = true;
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { Snd.ensure(); onStart(); }
    if (e.key === 'p' || e.key === 'P' || e.code === 'Escape') onTogglePause();
    if (e.key === 'm' || e.key === 'M') onToggleMute();
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
    if (e.code === 'KeyW') input.gas = false;
    if (e.code === 'KeyS') input.brake = false;
    if (e.code === 'KeyE') input.power = false;
    if (e.code === 'Space') { input.boost = false; e.preventDefault(); }      // or it clicks the button that was used last
  });
  // the release of a key goes to whichever window has the focus by then
  addEventListener('blur', () => { input.left = input.right = input.gas = input.boost = input.brake = input.power = false; });

  canvas.addEventListener('pointerdown', (e) => {
    Snd.ensure();
    if (e.pointerType === 'mouse') return;                 // the mouse looks around, see lookAxis
    byTouch(true);
    if (input.touchId === null && !input.arrows) {
      input.touchId = e.pointerId;
      input.touchStartX = e.clientX;
      input.touchCurX = e.clientX;
    }
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') input.mouseX = e.clientX;
    if (e.pointerId === input.touchId) {
      input.touchCurX = e.clientX;
      $('touchHint').classList.remove('on');
    }
  });
  const endTouch = (e) => { if (e.pointerId === input.touchId) input.touchId = null; };
  addEventListener('pointerup', endTouch);
  addEventListener('pointercancel', endTouch);

  // the two arrows are one pad: the thumb may slide from one to the other
  const pad = $('arrows'), [left, right] = pad.children;
  let thumb = null;
  const lean = (dir) => { input.left = dir < 0; input.right = dir > 0; left.classList.toggle('held', dir < 0); right.classList.toggle('held', dir > 0); };
  const aim = (e) => { const b = pad.getBoundingClientRect(); lean(e.clientX - (b.left + b.width / 2)); };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); thumb = e.pointerId; byTouch(true); aim(e); });
  addEventListener('pointermove', (e) => { if (e.pointerId === thumb) aim(e); });
  const lift = (e) => { if (e.pointerId === thumb) { thumb = null; lean(0); } };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);

  // gas, brake and nitro: every finger works the one nearest to it and may slide to another.
  // The nitro and the power keep the gas down, or reaching for it would mean lifting off.
  const pedals = $('pedals'), feet = new Map(), KEYS = { btnGas: 'gasTouch', btnBrake: 'brakeTouch', btnNitro: 'boostTouch', btnPower: 'powerTouch' };
  const nearest = (e) => {
    const far = (b) => { const r = b.getBoundingClientRect(); return r.width ? Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)) : Infinity; };
    return [...pedals.children].reduce((a, b) => (far(b) < far(a) ? b : a)).id;
  };
  const press = () => {
    const down = new Set(feet.values());
    if (down.has('btnNitro') || down.has('btnPower')) down.add('btnGas');
    for (const [id, key] of Object.entries(KEYS)) { input[key] = down.has(id); $(id).classList.toggle('held', down.has(id)); }
  };
  const step = (e) => { const id = nearest(e); if (feet.get(e.pointerId) !== id) { feet.set(e.pointerId, id); press(); } };
  pedals.addEventListener('pointerdown', (e) => { e.preventDefault(); if (e.pointerType !== 'mouse') byTouch(true); step(e); });
  addEventListener('pointermove', (e) => { if (feet.has(e.pointerId)) step(e); });
  const off = (e) => { if (feet.delete(e.pointerId)) press(); };
  addEventListener('pointerup', off);
  addEventListener('pointercancel', off);
}
