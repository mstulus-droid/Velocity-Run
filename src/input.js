// Keyboard + touch state. Steering is read by the game loop; the one-shot keys
// (start, pause, mute) fire callbacks handed in by main.js.

import { clamp } from './config.js';
import { Snd } from './audio.js';
import { $ } from './i18n.js';

export const input = {
  arrows: localStorage.getItem('vr_steer') === 'panah',           // touch: steer with two buttons instead of dragging the screen
  left: false, right: false, gas: false, boost: false, brake: false,
  auto: matchMedia('(hover:none),(pointer:coarse)').matches,      // touch: no finger left for the throttle, so it stays down
  mouseX: null, aheadX: null,                                     // where the mouse is, and where it was when the race began
  touchId: null, touchStartX: 0, touchCurX: 0, boostTouch: false, brakeTouch: false,
};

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
export function gasHeld() { return input.gas || input.auto; }

/** Asking for a perfect start: the key, or on touch the big button. */
export function launchHeld() { return input.gas || (input.auto && input.boostTouch); }

/** -1..1, where the mouse looks. Ahead is wherever it was at the start; the screen's edge is a full turn of the head. */
export function lookAxis() {
  if (input.mouseX === null || input.auto) return 0;
  input.aheadX ??= input.mouseX;
  const d = input.mouseX - input.aheadX, k = Math.abs(d) / Math.max(d > 0 ? innerWidth - input.aheadX : input.aheadX, 1);
  return Math.sign(d) * clamp((k - 0.08) / 0.8, 0, 1);
}

export function boostHeld() { return input.boost || input.boostTouch; }

export function brakeHeld() { return input.brake || input.brakeTouch; }

export function initInput({ canvas, onStart, onTogglePause, onToggleMute }) {
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;            // a name is being typed
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
    if (e.code === 'KeyW') { input.gas = true; input.auto = false; }
    if (e.code === 'KeyS') input.brake = true;
    if (e.code === 'Space') input.boost = true;
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { Snd.ensure(); onStart(); }
    if (e.key === 'p' || e.key === 'P' || e.code === 'Escape') onTogglePause();
    if (e.key === 'm' || e.key === 'M') onToggleMute();
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
    if (e.code === 'KeyW') input.gas = false;
    if (e.code === 'KeyS') input.brake = false;
    if (e.code === 'Space') { input.boost = false; e.preventDefault(); }      // or it clicks the button that was used last
  });
  // the release of a key goes to whichever window has the focus by then
  addEventListener('blur', () => { input.left = input.right = input.gas = input.boost = input.brake = false; });

  canvas.addEventListener('pointerdown', (e) => {
    Snd.ensure();
    if (e.pointerType === 'mouse') return;                 // the mouse looks around, see lookAxis
    input.auto = true;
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

  // Each button follows its own finger, so letting go of the steering drag
  // (or the other button) never releases it.
  const hold = (id, key) => {
    const b = $(id);
    let finger = null;
    const set = (on) => { input[key] = on; b.classList.toggle('held', on); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); finger = e.pointerId; set(true); });
    const release = (e) => { if (e.pointerId === finger) { finger = null; set(false); } };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
  };
  // the two arrows are one pad: the thumb may slide from one to the other
  const pad = $('arrows'), [left, right] = pad.children;
  let thumb = null;
  const lean = (dir) => { input.left = dir < 0; input.right = dir > 0; left.classList.toggle('held', dir < 0); right.classList.toggle('held', dir > 0); };
  const aim = (e) => { const b = pad.getBoundingClientRect(); lean(e.clientX - (b.left + b.width / 2)); };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); thumb = e.pointerId; input.auto = true; aim(e); });
  addEventListener('pointermove', (e) => { if (e.pointerId === thumb) aim(e); });
  const lift = (e) => { if (e.pointerId === thumb) { thumb = null; lean(0); } };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);

  hold('btnNitro', 'boostTouch');
  hold('btnBrake', 'brakeTouch');
}
