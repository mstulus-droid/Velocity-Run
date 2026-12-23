// Everything that touches the DOM: HUD readouts, overlays, the flash on crash.

import { $, t, LANG } from './i18n.js';
import { carLabel } from './cars.js';
import { clamp } from './config.js';

export const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.floor(m) + ' m');

export function show(id, on) { $(id).classList.toggle('on', on); }

export function hudOn(on) { $('lvlBanner').classList.remove('on'); $('hud').classList.toggle('on', on); }

export function setCombo(n) {
  const cb = $('combo');
  if (n <= 0) { cb.classList.remove('on'); return; }
  cb.textContent = 'COMBO ×' + n;
  cb.classList.remove('on');
  void cb.offsetWidth;           // restart the pop animation
  cb.classList.add('on');
}

export function setFever(on) {
  $('hud').classList.toggle('fever', on);
  if (on) $('lvlBanner').classList.remove('on');   // OVERDRIVE takes the stage
}

/** Big "LEVEL n" announcement; the note says what is new on the road. */
export function levelBanner(level, bonus, noteKey) {
  const b = $('lvlBanner');
  b.querySelector('b').textContent = t('level') + ' ' + level;
  b.querySelector('i').textContent = '+' + bonus;
  b.querySelector('span').textContent = noteKey ? t(noteKey) : '';
  b.classList.remove('on');
  void b.offsetWidth;
  b.classList.add('on');
}

/** The garage on the title screen; locked cars show the level they need. */
export function showCars(cars, bestLevel, chosen) {
  $('carName').textContent = carLabel(cars[chosen], LANG);
  [...$('cars').children].forEach((el, i) => {
    const open = cars[i].level <= bestLevel;
    el.disabled = !open;
    el.classList.toggle('on', i === chosen);
    el.setAttribute('aria-label', carLabel(cars[i], LANG) + (open ? '' : ' (' + t('level') + ' ' + cars[i].level + ')'));
    el.querySelector('i').textContent = open ? '' : cars[i].level;
  });
}

export function setShield(on) { $('shieldIco').classList.toggle('on', on); }

// The HUD is refreshed every frame; only touch the DOM when a value changes.
const shown = {};
function put(key, value, write) {
  if (shown[key] === value) return;
  shown[key] = value;
  write(value);
}

export function updateHud({ dist, score, coins, kmh, nitro, boosting, level, levelP, gear, comboP }) {
  const text = (id, v) => put(id, v, () => { $(id).textContent = v; });
  text('hDist', fmtDist(dist));
  text('hScore', score);
  text('hCoins', '⬤ ' + coins);
  text('hLevel', t('level') + ' ' + level);
  put('kmh', Math.round(kmh), (v) => { $('speedVal').innerHTML = v + ' <small>KM/H</small>'; });
  text('hGear', gear);
  put('nitro', Math.round(nitro), (v) => { $('nitroFill').style.width = v + '%'; });
  put('levelP', Math.round(levelP * 200) / 200, (v) => { $('lvlFill').style.transform = `scaleX(${v})`; });
  put('comboP', Math.round(comboP * 100) / 100, (v) => { $('combo').style.setProperty('--left', v); });
  const b = $('btnNitro');
  b.classList.toggle('boost', boosting);
  b.classList.toggle('ready', !boosting && nitro > 25);
}

export function flash() {
  const fl = $('flash');
  fl.style.transition = 'none';
  fl.style.opacity = 0.8;
  requestAnimationFrame(() => { fl.style.transition = 'opacity .6s'; fl.style.opacity = 0; });
}

export function showGameOver(s) {
  countUp($('finalScore'), s.score);
  $('finalBest').textContent = s.bestScore;
  $('finalDist').textContent = fmtDist(s.dist);
  $('finalCoins').textContent = s.coins;
  $('finalNM').textContent = s.nearMisses;
  $('finalCombo').textContent = '×' + s.maxCombo;
  $('finalTop').textContent = Math.round(s.topKmh) + ' km/h';
  $('finalLevel').textContent = s.level;
  $('nextFill').style.setProperty('--p', s.levelP);
  $('nextTxt').textContent = t('toNext').replace('{m}', s.left).replace('{l}', s.level + 1);
  $('newCar').classList.toggle('on', !!s.unlocked);
  if (s.unlocked) $('newCar').textContent = t('newCar') + ': ' + carLabel(s.unlocked, LANG);
  $('vrNewBest').classList.toggle('on', s.isBest);
  show('overOv', true);
  hudOn(false);
  $('touchHint').classList.remove('on');
}

function countUp(el, to) {
  const t0 = performance.now();
  const step = (now) => {
    const p = clamp((now - t0) / 900, 0, 1);
    el.textContent = Math.round(to * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  step(t0);
}
