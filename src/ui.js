// Everything that touches the DOM: HUD readouts, title screen, workshop, the
// end-of-run cards, the flash on a crash.

import { $, t, num, LANG } from './i18n.js';
import { CARS, carLabel } from './cars.js';
import { clamp } from './config.js';
import { ZONES, LAST_LEVEL, ROUTE_LEN, levelStart, zoneIndex } from './levels.js';
import { save, PARTS, PART_MAX, partLevel, partPrice, statsOf, jobGoal, jobPay } from './save.js';

export const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1).replace('.', LANG === 'en' ? '.' : ',') + ' km' : Math.floor(m) + ' m');
const cityName = (z) => (LANG === 'en' ? z.en : z.id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function show(id, on) { $(id).classList.toggle('on', on); }

export function hudOn(on) {
  $('lvlBanner').classList.remove('on'); $('radio').classList.remove('on'); $('touchHint').classList.remove('on');
  $('hud').classList.toggle('on', on);
}

const replay = (e) => { e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };   // restart a CSS animation

/* ---------- title screen ---------- */
let pickCity = () => {};
export function onPickCity(fn) { pickCity = fn; }

export function showMenu(G) {
  const route = $('route');
  route.replaceChildren(...ZONES.map((z, i) => {
    const b = el('button', i === G.from ? 'on' : '');
    b.disabled = i > save.zone;
    b.append(el('i'), el('span', '', cityName(z)));
    b.onclick = () => pickCity(i);
    return b;
  }), el('b', 'cross', '✚'));
  route.style.setProperty('--at', save.zone / ZONES.length);
  $('play').textContent = G.from ? t('carryOn').replace('{c}', cityName(ZONES[G.from])) : t('play');
  $('shiftNo').textContent = t('shift') + G.shift;
  $('jobs').replaceChildren(...save.jobs.map(jobLine));
  $('menuBest').textContent = num(G.bestScore);
  $('menuWallet').textContent = '⬤ ' + num(save.wallet);
  showCars(G);
}
const jobText = (id, goal) => t('jb_' + id).replace('{n}', goal);
function jobLine(id) {
  const li = el('li', '', jobText(id, jobGoal(id)));
  li.append(el('b', '', '⬤ ' + jobPay(id)));
  return li;
}

/* ---------- workshop ---------- */
export function buildShop({ onCar, onBuy }) {
  CARS.forEach((c, i) => {
    const b = el('button');
    b.style.setProperty('--c', '#' + c.color.toString(16).padStart(6, '0'));
    b.append(el('i'));
    b.onclick = () => onCar(i);
    $('cars').append(b);
  });
  for (const id of PARTS) {
    const row = el('div', 'part'), text = el('div');
    text.append(el('b'), el('span'));
    const pips = el('div', 'pips');
    for (let i = 0; i < PART_MAX; i++) pips.append(el('i'));
    const buy = el('button', 'btn');
    buy.onclick = () => onBuy(id);
    row.append(text, pips, buy);
    row.dataset.part = id;
    $('parts').append(row);
  }
}

const STATS = [['statTop', (s) => (s.top - 0.94) / 0.24], ['statAccel', (s) => (s.accel - 0.7) / 0.95], ['statGrip', (s) => (s.grip - 0.65) / 1], ['statSafe', (s) => (1.35 - s.hurt) / 1.1]];

/** Which car, how it drives, and what can still be fitted to it. */
export function showCars(G) {
  const car = CARS[G.car];
  $('carName').textContent = $('menuCar').textContent = carLabel(car, LANG);
  [...$('cars').children].forEach((b, i) => {
    const open = CARS[i].level <= G.bestLevel;
    const need = CARS[i].level > LAST_LEVEL ? t('lockedEnd') : t('lockedAt').replace('{l}', CARS[i].level);
    b.disabled = !open;
    b.classList.toggle('on', i === G.car);
    b.title = open ? carLabel(CARS[i], LANG) : need;
    b.setAttribute('aria-label', carLabel(CARS[i], LANG) + (open ? '' : ' (' + need + ')'));
    b.firstChild.textContent = open ? '' : CARS[i].level > LAST_LEVEL ? '✚' : CARS[i].level;
  });
  const next = CARS.find((c) => c.level > G.bestLevel);
  $('nextCar').textContent = next ? next.name + ': ' + (next.level > LAST_LEVEL ? t('lockedEnd') : t('lockedAt').replace('{l}', next.level)) : '';
  const now = statsOf(car);
  $('stats').replaceChildren(...STATS.map(([key, f]) => {
    const row = el('div', 'stat', t(key)), bar = el('i');
    bar.style.setProperty('--v', clamp(f(now), 0.05, 1));
    row.append(bar);
    return row;
  }));
  $('shopWallet').textContent = '⬤ ' + num(save.wallet);
  $('menuWallet').textContent = '⬤ ' + num(save.wallet);
  for (const row of $('parts').children) {
    const id = row.dataset.part, n = partLevel(id), price = partPrice(id);
    row.querySelector('b').textContent = t('pt_' + id);
    row.querySelector('span').textContent = t('pd_' + id);
    [...row.querySelector('.pips').children].forEach((p, i) => p.classList.toggle('on', i < n));
    const b = row.querySelector('button');
    b.textContent = price === undefined ? t('full') : '⬤ ' + num(price);
    b.setAttribute('aria-label', t('buy') + ' ' + t('pt_' + id));
    b.disabled = price === undefined || price > save.wallet;
  }
}

/* ---------- HUD ---------- */
export function setCombo(n) {
  const cb = $('combo');
  if (n <= 0) { cb.classList.remove('on'); return; }
  cb.textContent = 'COMBO ×' + n;
  replay(cb);
}

export function setFever(on) {
  $('hud').classList.toggle('fever', on);
  if (on) $('lvlBanner').classList.remove('on');   // OVERDRIVE takes the stage
}

/** The mirror: up while a hunter is behind, red while it is about to ram. */
export function setHunt(h) {
  $('hud').classList.toggle('hunted', !!h);
  $('mirror').classList.toggle('danger', !!h && h.flash);
}

/** A new city or level; the note says what is new on the road. */
export function levelBanner(title, bonus, noteKey) {
  const b = $('lvlBanner');
  b.querySelector('b').textContent = title;
  b.querySelector('i').textContent = '+' + num(bonus);
  b.querySelector('span').textContent = noteKey ? t(noteKey) : '';
  replay(b);
}

let radioT = 0;
/** Dispatch speaks: a subtitle that stays long enough to be read at speed. */
export function radio(text) {
  $('radioText').textContent = text;
  replay($('radio'));
  clearTimeout(radioT);
  radioT = setTimeout(() => $('radio').classList.remove('on'), 2200 + text.length * 48);
}

/** The heart took a knock. */
export function hurt(points) {
  if (points < 1) return;
  $('hurtBy').textContent = '−' + points;
  replay($('hurtBy'));
}
export const coin = () => replay($('hCoins'));

export function setShield(on) { $('shieldIco').classList.toggle('on', on); }

// The HUD is refreshed every frame; only touch the DOM when a value changes.
const shown = {};
function put(key, value, write) {
  if (shown[key] === value) return;
  shown[key] = value;
  write(value);
}

export function updateHud({ score, coins, kmh, nitro, boosting, level, levelP, left, gear, comboP, cargo, draft }) {
  const text = (id, v) => put(id, v, () => { $(id).textContent = v; });
  text('hScore', num(score));
  text('hCoins', '⬤ ' + coins);
  const next = level === LAST_LEVEL ? t('hospital') : level % 2 ? t('level') + ' ' + (level + 1) : cityName(ZONES[zoneIndex(level + 1)]);
  text('hLevel', t('toCity').replace('{m}', left > 1000 ? fmtDist(left) : Math.ceil(left / 10) * 10 + ' m').replace('{c}', next));
  put('kmh', Math.round(kmh), (v) => { $('speedVal').firstChild.textContent = v; });
  text('hGear', gear);
  put('nitro', Math.round(nitro), (v) => { $('nitroFill').style.transform = `scaleX(${v / 100})`; });
  put('draft', Math.round(draft * 20) / 20, (v) => { $('draftFill').style.transform = `scaleX(${v})`; });
  put('levelP', Math.round(levelP * 200) / 200, (v) => { $('lvlFill').style.transform = `scaleX(${v})`; });
  put('comboP', Math.round(comboP * 100) / 100, (v) => { $('combo').style.setProperty('--left', v); });
  put('cargo', Math.ceil(cargo), (v) => {
    $('heartVal').textContent = v + '%';
    const h = $('heart');
    h.style.setProperty('--beat', (0.42 + 0.0058 * v).toFixed(2) + 's');     // the weaker, the faster it beats
    h.classList.toggle('low', v < 30); h.classList.toggle('mid', v >= 30 && v < 60);
  });
  const b = $('btnNitro');
  b.classList.toggle('boost', boosting);
  b.classList.toggle('ready', !boosting && nitro > 25);
}

export function flash(strength = 0.35) {
  const fl = $('flash');
  fl.style.transition = 'none';
  fl.style.opacity = strength;
  requestAnimationFrame(() => { fl.style.transition = 'opacity .6s'; fl.style.opacity = 0; });
}

/* ---------- end of a run ---------- */
function paid(list, s) {
  list.replaceChildren(...s.jobs.map((j) => {
    const li = el('li', '', '✓ ' + jobText(j.id, j.goal));
    li.append(el('b', '', '+' + j.pay));
    return li;
  }));
}

export function showGameOver(s) {
  countUp($('finalScore'), s.score);
  $('finalBest').textContent = num(s.bestScore);
  $('finalDist').textContent = fmtDist(s.dist);
  $('finalNM').textContent = s.nearMisses;
  $('finalCombo').textContent = '×' + s.maxCombo;
  $('finalTop').textContent = Math.round(s.topKmh) + ' km/h';
  // how far along the route it ended, and what is left
  $('roadMap').style.setProperty('--p', clamp(s.distM / ROUTE_LEN, 0, 1));
  $('roadMap').replaceChildren(el('i', 'fill'), ...ZONES.slice(1).map((z, i) => {
    const d = el('i', 'stop' + (zoneIndex(s.level) > i ? ' on' : ''));
    d.style.left = (levelStart(i * 2 + 3) / ROUTE_LEN) * 100 + '%';
    return d;
  }), el('i', 'here'));
  $('roadLeft').textContent = t('toCity').replace('{m}', fmtDist(Math.max(0, ROUTE_LEN - s.distM))).replace('{c}', t('hospital'));
  paid($('jobsDone'), s);
  $('finalPay').textContent = '⬤ +' + num(s.pay + s.jobs.reduce((n, j) => n + j.pay, 0));
  $('finalWallet').textContent = '⬤ ' + num(s.wallet);
  $('newCar').classList.toggle('on', !!s.unlocked);
  if (s.unlocked) $('newCar').textContent = t('newCar') + ': ' + carLabel(s.unlocked, LANG);
  $('vrNewBest').classList.toggle('on', s.isBest);
  show('overOv', true);
  hudOn(false);
}

/** The heart arrived. */
export function showEnding(s) {
  $('endCargo').textContent = s.cargo + '%';
  countUp($('endScore'), s.score);
  $('endPay').textContent = '⬤ +' + num(s.pay + s.jobs.reduce((n, j) => n + j.pay, 0));
  paid($('endJobs'), s);
  $('endCar').classList.toggle('on', !!s.unlocked);
  if (s.unlocked) $('endCar').textContent = t('newCar') + ': ' + carLabel(s.unlocked, LANG);
  show('endOv', true);
  hudOn(false);
}

function countUp(e, to) {
  const t0 = performance.now();
  const step = (now) => {
    const p = clamp((now - t0) / 900, 0, 1);
    e.textContent = num(to * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  step(t0);
}
