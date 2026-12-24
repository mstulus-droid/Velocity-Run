// Everything that touches the DOM: HUD readouts, title screen, garage, the
// result card, the flash on a crash.

import { $, t, num, LANG } from './i18n.js';
import { CARS, LOOKS, carLabel } from './cars.js';
import { clamp, UNITS_PER_M } from './config.js';
import { RIVALS, raceLen, prize, zoneOf } from './levels.js';
import { save, owns, PARTS, PART_MAX, partLevel, partPrice, statsOf, jobGoal, jobPay, trial, trialPrice, lookOf, gotLook } from './save.js';

const comma = (text) => (LANG === 'en' ? text : text.replace('.', ','));
const fmtDist = (m) => (m >= 1000 ? comma((m / 1000).toFixed(1)) + ' km' : Math.max(0, Math.ceil(m / 10) * 10) + ' m');
/** 83.42 -> 1:23,4 */
const fmtTime = (s) => Math.floor(s / 60) + ':' + comma((Math.floor((s % 60) * 10) / 10).toFixed(1).padStart(4, '0'));
const coins = (n) => '⬤ ' + num(n);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const cityName = (z) => (LANG === 'en' ? z.en : z.id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function show(id, on) { $(id).classList.toggle('on', on); }

export function hudOn(on) {
  $('lvlBanner').classList.remove('on'); $('touchHint').classList.remove('on');
  $('hud').classList.toggle('on', on);
}

const replay = (e) => { e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };   // restart a CSS animation

/* ---------- title screen ---------- */
export function showMenu(G) {
  const L = G.level, best = save.times[L];
  $('raceLevel').textContent = t('level') + ' ' + L;
  $('raceCity').textContent = cityName(zoneOf(L));
  $('raceInfo').replaceChildren(...[fmtDist(raceLen(L)), t('opponents').replace('{n}', RIVALS), t('prizeFor').replace('{n}', num(prize(L, 1)))].map((text) => el('span', '', text)));
  $('raceBest').textContent = best ? t('bestTime').replace('{t}', fmtTime(best)) : '';
  $('btnPrev').disabled = L <= 1; $('btnUp').disabled = L >= G.bestLevel;
  $('btnPrev').setAttribute('aria-label', t('levelDown')); $('btnUp').setAttribute('aria-label', t('levelUp'));
  $('jobs').replaceChildren(...save.jobs.map(jobLine));
  showCars(G);
}
const jobText = (id, goal) => t('jb_' + id).replace('{n}', goal);
function jobLine(id) {
  const li = el('li', '', jobText(id, jobGoal(id)));
  li.append(el('b', '', '⬤ ' + jobPay(id)));
  return li;
}

/* ---------- garage ---------- */
/** Show one page of the garage: 'cars', 'parts' or 'looks'. */
export function shopTab(name) {
  for (const b of $('tabs').children) { b.classList.toggle('on', b.dataset.tab === name); b.setAttribute('aria-selected', b.dataset.tab === name); }
  for (const p of document.querySelectorAll('.page')) p.hidden = p.id !== 'tab-' + name;
  document.querySelector('#shopOv .panel').scrollTop = 0;
}

export function buildShop({ onCar, onBuy, onLook }) {
  for (const b of $('tabs').children) b.onclick = () => shopTab(b.dataset.tab);
  for (const [kind, list] of Object.entries(LOOKS)) {
    const row = el('div', 'look'), opts = el('div', 'opts');
    row.dataset.look = kind;
    row.append(el('div', 'lookName'), opts);
    list.forEach(({ v }, i) => {
      const b = el('button', typeof v === 'string' && v !== 'rainbow' ? 'word' : 'dot');
      b.append(el('i'));
      if (v === 'rainbow') b.classList.add('rainbow'); else if (typeof v === 'number') b.style.setProperty('--c', hex(v));
      b.onclick = () => onLook(kind, i);
      opts.append(b);
    });
    $('looks').append(row);
  }
  CARS.forEach((c, i) => {
    const b = el('button');
    b.style.setProperty('--c', hex(c.color));
    b.append(el('i'), el('span'));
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

const STATS = [['statTop', (s) => (s.top - 0.94) / 0.28], ['statAccel', (s) => (s.accel * (1 + s.turbo) * (1 + 0.02 * s.gearbox) - 0.7) / 1.6], ['statGrip', (s) => (s.grip * (1 + s.aero * 0.5) * (0.85 + 0.15 * s.brake) - 0.65) / 1.5], ['statSafe', (s) => (1.35 - s.hurt) / 1.1]];

/** The car on show, how it drives, what it costs, and what can still be fitted. */
export function showCars(G) {
  const car = CARS[G.car], mine = owns(car), buy = $('btnBuyCar');
  $('carName').textContent = $('menuCar').textContent = carLabel(car, LANG);
  [...$('cars').children].forEach((b, i) => {
    const c = CARS[i], have = owns(c);
    b.classList.toggle('on', i === G.car); b.classList.toggle('locked', !have);
    b.setAttribute('aria-label', carLabel(c, LANG) + (have ? ' (' + t('mine') + ')' : ' (' + num(c.price) + ')'));
    b.lastChild.textContent = have ? '✓' : c.price >= 1000 ? comma(String(c.price / 1000)) + (LANG === 'en' ? 'k' : 'rb') : c.price;
  });
  $('carState').textContent = mine ? t('mine') : save.wallet < car.price ? t('lacking').replace('{n}', num(car.price - save.wallet)) : '';
  buy.style.display = mine ? 'none' : '';
  buy.textContent = t('buyCar') + ' ' + coins(car.price);
  buy.disabled = save.wallet < car.price;
  const now = statsOf(car);
  $('stats').replaceChildren(...STATS.map(([key, f]) => {
    const row = el('div', 'stat', t(key)), bar = el('i');
    bar.style.setProperty('--v', clamp(f(now), 0.05, 1));
    row.append(bar);
    return row;
  }));
  showLooks(car, mine);
  $('shopWallet').textContent = $('menuWallet').textContent = coins(save.wallet);
  for (const row of $('parts').children) {
    const id = row.dataset.part, n = partLevel(id), price = partPrice(id);
    row.querySelector('b').textContent = t('pt_' + id);
    row.querySelector('span').textContent = t('pd_' + id);
    [...row.querySelector('.pips').children].forEach((p, i) => p.classList.toggle('on', i < n));
    const b = row.querySelector('button');
    b.textContent = price === undefined ? t('full') : coins(price);
    b.setAttribute('aria-label', t('buy') + ' ' + t('pt_' + id));
    b.disabled = price === undefined || price > save.wallet;
  }
}

const COLOURED = ['paint', 'rim', 'glow', 'flame'];
function showLooks(car, mine) {
  const look = lookOf(car);
  for (const row of $('looks').children) {
    const kind = row.dataset.look, list = LOOKS[kind], i = look[kind], had = gotLook(kind, i), coloured = COLOURED.includes(kind);
    row.hidden = kind === 'wing' && !!car.wing;
    const name = coloured ? '' : ': ' + t('lk_' + list[i].v);
    row.firstChild.replaceChildren(el('b', '', t('lk_' + kind) + name), el('small', '', had ? '' : coins(list[i].price)));
    [...row.lastChild.children].forEach((b, k) => {
      b.classList.toggle('on', k === i); b.classList.toggle('got', gotLook(kind, k));
      b.setAttribute('aria-label', t('lk_' + kind) + ' ' + (coloured ? k : t('lk_' + list[k].v)) + (gotLook(kind, k) ? '' : ' (' + num(list[k].price) + ')'));
      if (!coloured) b.firstChild.textContent = t('lk_' + list[k].v);
      else if (!k) { b.style.setProperty('--c', kind === 'paint' ? hex(car.color) : 'transparent'); b.firstChild.textContent = kind === 'paint' ? '' : '✕'; }
    });
  }
  const price = trialPrice(), b = $('btnBuyLook');
  $('lookBar').hidden = !Object.keys(trial).length;
  $('lookNote').textContent = !mine ? t('buyFirst') : price > save.wallet ? t('lacking').replace('{n}', num(price - save.wallet)) : t('justTrying');
  b.textContent = t('buy') + ' ' + coins(price);
  b.disabled = !mine || price > save.wallet;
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

/** Before the start: which race this is; the note says what is new on the road. */
export function levelBanner(level, zone, noteKey) {
  const b = $('lvlBanner');
  b.querySelector('b').textContent = t('level') + ' ' + level;
  b.querySelector('i').textContent = cityName(zone);
  b.querySelector('span').textContent = noteKey ? t(noteKey) : '';
  replay(b);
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

export function updateHud({ place, of, near, time, coins: money, kmh, nitro, tank, starting, boosting, left, gear, comboP, draft, dots, me, danger }) {
  const text = (id, v) => put(id, v, () => { $(id).textContent = v; });
  put('place', place, (v) => { $('hPlace').firstChild.textContent = 'P' + v; $('hPlace').classList.toggle('podium', v <= 3); replay($('hPlace')); });
  text('hOf', '/' + of);
  text('hCoins', coins(money));
  text('hTime', fmtTime(time));
  text('hNear', near ? (near.dz > 0 ? '▲ ' : '▼ ') + near.name + ' ' + Math.round(Math.abs(near.dz) / UNITS_PER_M) + ' m' : '');
  text('hLeft', t('toFinish').replace('{m}', fmtDist(left)));
  put('kmh', Math.round(kmh), (v) => { $('speedVal').firstChild.textContent = v; });
  text('hGear', gear);
  put('nitro', tank + ':' + nitro.toFixed(2), () => [...$('bottles').children].forEach((b, i) => { b.hidden = i >= tank; b.style.setProperty('--f', clamp(nitro - i, 0, 1)); }));
  put('draft', Math.round(draft * 20) / 20, (v) => { $('draftFill').style.transform = `scaleX(${v})`; });
  put('comboP', Math.round(comboP * 100) / 100, (v) => { $('combo').style.setProperty('--left', v); });
  const marks = $('lvlBar').children;                          // five rivals, then the player
  [...dots, me].forEach((p, i) => put('dot' + i, Math.round(p * 400) / 4, (v) => { marks[i].style.left = v + '%'; }));
  put('danger', danger, (v) => $('hud').classList.toggle('chased', v));      // the mirror: up while somebody is right behind
  const b = $('btnNitro');
  b.classList.toggle('boost', boosting);
  b.classList.toggle('ready', starting || (!boosting && nitro >= 1));
  put('nitroKey', LANG + (starting ? 'gas' : tank ? Math.floor(nitro) : 'none'), () => {
    b.classList.toggle('none', !starting && !tank);
    b.firstChild.textContent = t(starting ? 'gas' : 'nitroK'); b.lastChild.textContent = starting || !tank ? '' : '×' + Math.floor(nitro);
  });
}

export function flash(strength = 0.35) {
  const fl = $('flash');
  fl.style.transition = 'none';
  fl.style.opacity = strength;
  requestAnimationFrame(() => { fl.style.transition = 'opacity .6s'; fl.style.opacity = 0; });
}

/* ---------- the result ---------- */
export function showResult(s) {
  $('resPlace').textContent = s.place === 1 ? t('won') : t('placed').replace('{n}', s.place);
  $('resPlace').classList.toggle('podium', s.passed);
  $('resNote').textContent = s.opened ? t('opened').replace('{n}', s.level + 1) : t(s.passed ? 'stillOpen' : 'notYet');
  $('resNote').classList.toggle('good', s.passed);
  $('resTable').replaceChildren(...s.table.map((row, i) => {
    const li = el('li', row.me ? 'me' : '');
    li.append(el('b', '', i + 1), el('span', '', row.me ? t('you') : row.name), el('small', '', row.car.name), el('i', '', i ? '+' + comma((row.time - s.table[0].time).toFixed(1)) : fmtTime(row.time)));
    return li;
  }));
  $('newTime').classList.toggle('on', s.isBest);
  const gain = (name, n) => { const li = el('li', '', name); li.append(el('b', '', '+' + num(n))); return li; };
  $('resPay').replaceChildren(gain(t('rPurse'), s.purse), gain(t('rStyle'), s.style), gain(t('rCoins'), s.coins), ...s.jobs.map((j) => gain('✓ ' + jobText(j.id, j.goal), j.pay)));
  countUp($('resTotal'), s.total);
  $('resWallet').textContent = coins(s.wallet);
  $('finalNM').textContent = s.nearMisses; $('finalCombo').textContent = '×' + s.maxCombo; $('finalTop').textContent = Math.round(s.topKmh) + ' km/h';
  // moving on is the main button once the next level is open
  $('btnNext').style.display = s.passed ? '' : 'none';
  $('btnNext').textContent = t('nextRace').replace('{n}', s.level + 1) + ' ▶';
  $('btnRetry').className = 'btn ' + (s.passed ? 'btn-ghost' : 'btn-primary');
  show('overOv', true);
}

function countUp(e, to) {
  const t0 = performance.now();
  const step = (now) => {
    const p = clamp((now - t0) / 900, 0, 1);
    e.textContent = '⬤ +' + num(to * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  step(t0);
}
