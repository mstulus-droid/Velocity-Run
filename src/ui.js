// Everything that touches the DOM: HUD readouts, title screen, garage, the
// result card, the flash on a crash.

import { $, t, num, LANG } from './i18n.js';
import { CARS, LOOKS, carLabel, engineOf } from './cars.js';
import { clamp, UNITS_PER_M } from './config.js';
import { prize, LEVEL_NOTE } from './levels.js';
import { MEDAL, stakeOf } from './races.js';
import { save, owns, PARTS, PART_MAX, partLevel, partPrice, statsOf, powerOf, ratingOf, classOf, withPart, jobGoal, jobPay, trial, trialPrice, lookOf, gotLook, nextCar, record } from './save.js';
import { talkBefore, bossCar } from './rivals.js';

const comma = (text) => (LANG === 'en' ? text : text.replace('.', ','));
export const fmtDist = (m) => (m >= 1000 ? comma((m / 1000).toFixed(1)) + ' km' : Math.max(0, Math.ceil(m / 10) * 10) + ' m');
/** 83.42 -> 1:23,4 */
export const fmtTime = (s) => Math.floor(s / 60) + ':' + comma((Math.floor((s % 60) * 10) / 10).toFixed(1).padStart(4, '0'));
export const coins = (n) => '⬤ ' + num(n);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
export const cityName = (z) => (LANG === 'en' ? z.en : z.id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function show(id, on) { $(id).classList.toggle('on', on); }

export function hudOn(on) {
  $('lvlBanner').classList.remove('on'); $('touchHint').classList.remove('on');
  $('hud').classList.toggle('on', on);
}

const replay = (e) => { e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };   // restart a CSS animation

/* ---------- title screen ---------- */
export function showMenu(G) {
  const L = G.level, R = G.race, best = save.best[R.id], endless = R.mode === 'knockout';
  $('raceLevel').textContent = t('level') + ' ' + L;
  $('raceCity').textContent = cityName(R.zone) + ' · ' + t('md_' + R.mode);
  $('raceRule').textContent = ruleOf(R, stakeOf(L, save.wallet));
  say($('raceTalk'), talkBefore(R), true);
  $('raceInfo').replaceChildren(...[endless ? '' : fmtDist(R.len), R.rivals ? t('opponents').replace('{n}', R.rivals) : '', t(R.mode === 'clock' ? 'prizeGold' : 'prizeFor').replace('{n}', num(prize(L, 1)))].filter(Boolean).map((text) => el('span', '', text)));
  $('raceBest').textContent = [starText(save.stars[L] || 0), best && t('bestTime').replace('{t}', fmtTime(best))].filter(Boolean).join('  ');
  $('raceBest').title = t('starHow');
  $('btnPrev').disabled = L <= 1; $('btnUp').disabled = L >= G.bestLevel;
  $('btnPrev').setAttribute('aria-label', t('levelDown')); $('btnUp').setAttribute('aria-label', t('levelUp'));
  $('jobs').replaceChildren(...save.jobs.map(jobLine));
  showCars(G);
}
/** Somebody's words, and before a race how things stand between them and the player. */
function say(e, talk, tally) {
  e.hidden = !talk;
  if (!talk) return;
  const [won, lost] = record(talk.who);
  e.replaceChildren(el('q', '', t(talk.key)), el('b', '', talk.who + (tally && won + lost ? ' (' + t('tally').replace('{w}', won).replace('{l}', lost) + ')' : '')));
}
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
/** One line on what is special about this race; nothing for a plain one. */
function ruleOf({ mode, boss }, stake) {
  if (!boss) return mode === 'race' ? '' : mode === 'duel' && !stake ? t('ru_duelFree') : t('ru_' + mode).replace('{n}', num(stake));
  const car = CARS.find((c) => c.id === boss.car);
  return bossLine(boss) + '. ' + (save.bosses.includes(boss.id) ? t('bossBeaten').replace('{car}', bossCar(boss).name) : t(owns(car) ? 'bossMoney' : 'bossCar').replace('{car}', car.name).replace('{n}', num(car.price * 0.25)));
}
const bossLine = (boss) => t('bossIs').replace('{name}', boss.name).replace('{trait}', t(boss.trait));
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
    text.append(el('b'), el('span'), el('small'));
    const pips = el('div', 'pips');
    for (let i = 0; i < PART_MAX; i++) pips.append(el('i'));
    const buy = el('button', 'btn');
    buy.onclick = () => onBuy(id);
    row.append(text, pips, buy);
    row.dataset.part = id;
    $('parts').append(row);
  }
}

const STATS = [['statTop', (s) => (s.top - 0.94) / 0.28], ['statAccel', (s) => 0.12 + Math.log2(s.accel * (1 + s.turbo) * (1 + 0.02 * s.gearbox)) / 2.6],
  ['statBrake', (s) => 0.2 + Math.log2(s.brake) / 3], ['statGrip', (s) => 0.2 + Math.log2(s.grip * (1 + s.aero * 0.5)) / 2.2], ['statNimble', (s) => (s.nimble * s.grip ** 0.3 - 0.5) / 0.9], ['statSafe', (s) => (1.35 - s.hurt) / 1.1]];

/** The car on show, how it drives, what it costs, and what can still be fitted. */
export function showCars(G) {
  const car = CARS[G.car], mine = owns(car), buy = $('btnBuyCar');
  $('carName').textContent = $('menuCar').textContent = car.name;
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
  const now = statsOf(car), rating = ratingOf(car), hp = powerOf(car);
  $('carClass').textContent = classOf(rating); $('carClass').dataset.c = classOf(rating);
  $('carFacts').textContent = [t('rating') + ' ' + rating, num(hp) + ' ' + t('hp'), engineOf(car, LANG), car.year].join(' · ');
  $('carReal').textContent = t('realCar').replace('{v}', car.vmax).replace('{t}', comma(String(car.t100))).replace('{m}', num(car.mass)).replace('{d}', t(car.drive));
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
    // the stage on offer and what it does to this car
    const next = price === undefined ? null : withPart(id), more = next && [ratingOf(car, next) - rating, powerOf(car, next) - hp];
    row.querySelector('small').textContent = (next ? t('stage') + ' ' + (n + 1) + ': ' : '') + t('st_' + id)[next ? n : n - 1]
      + (next ? (more[1] ? ', +' + more[1] + ' ' + t('hp') : '') + (more[0] ? ', ' + t('rating').toLowerCase() + ' +' + more[0] : '') : '');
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

/** Before the start: which race this is, and its rules or what is new on the road. */
export function levelBanner(race, stake) {
  const b = $('lvlBanner');
  b.querySelector('b').textContent = race.mode === 'daily' ? t('dayTitle') : t('level') + ' ' + race.level;
  b.querySelector('i').textContent = race.boss ? bossLine(race.boss) : cityName(race.zone) + (race.mode === 'daily' ? '' : ' · ' + t('md_' + race.mode));
  const note = LEVEL_NOTE[race.level];
  b.querySelector('span').textContent = race.mode === 'race' || race.boss ? (note ? t(note) : '') : race.mode === 'daily' ? '' : ruleOf(race, stake);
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

export function updateHud({ big, small, good, near, ghost, urgent, ko, time, coins: money, kmh, nitro, tank, starting, boosting, left, gear, comboP, draft, dots, me, danger }) {
  const text = (id, v) => put(id, v, () => { $(id).textContent = v; });
  put('place', big, (v) => { $('hPlace').firstChild.textContent = v; if (typeof v === 'string') replay($('hPlace')); });
  put('podium', good, (v) => $('hPlace').classList.toggle('podium', v));
  put('urgent', urgent, (v) => $('hud').classList.toggle('urgent', v));
  text('hOf', small);
  text('hCoins', coins(money));
  text('hTime', fmtTime(time));
  text('hNear', near ? (near.dz > 0 ? '▲ ' : '▼ ') + near.name + ' ' + Math.round(Math.abs(near.dz) / UNITS_PER_M) + ' m' : ghost === null ? '' : t('ghost') + ' ' + (ghost > 0 ? '+' : '−') + comma(Math.abs(ghost).toFixed(1)));
  text('hLeft', ko ? t('koIn').replace('{n}', ko) : t('toFinish').replace('{m}', fmtDist(left)));
  put('kmh', Math.round(kmh), (v) => { $('speedVal').firstChild.textContent = v; });
  text('hGear', gear);
  put('nitro', tank + ':' + nitro.toFixed(2), () => [...$('bottles').children].forEach((b, i) => { b.hidden = i >= tank; b.style.setProperty('--f', clamp(nitro - i, 0, 1)); }));
  put('draft', Math.round(draft * 20) / 20, (v) => { $('draftFill').style.transform = `scaleX(${v})`; });
  put('comboP', Math.round(comboP * 100) / 100, (v) => { $('combo').style.setProperty('--left', v); });
  const marks = $('lvlBar').children;                          // five rivals, then the player
  for (let i = 0; i < 6; i++) put('dot' + i, i === 5 ? Math.round(me * 400) / 4 : dots[i] == null ? null : Math.round(dots[i] * 400) / 4, (v) => { marks[i].hidden = v === null; marks[i].style.left = v + '%'; });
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
  const failed = { clock: 'clockFail', duel: 'duelFail' }[s.mode] ?? 'notYet', podium = s.mode !== 'clock' && s.mode !== 'duel';
  $('resPlace').textContent = s.title;
  $('resPlace').classList.toggle('podium', s.passed);
  $('resNote').textContent = [
    s.won && t(s.won.had ? 'bossPaid' : 'carWon').replace('{name}', s.boss.name).replace('{car}', s.won.car.name),
    s.boss && !s.beat && !save.bosses.includes(s.boss.id) && t('bossAhead').replace('{name}', s.boss.name),
    s.opened ? t('opened').replace('{n}', s.level + 1) : !s.passed ? t(failed) : podium && !s.won ? t('stillOpen') : '',
  ].filter(Boolean).join(' ');
  $('resNote').classList.toggle('good', s.passed);
  say($('resTalk'), s.talk);
  $('resStars').textContent = starText(s.stars);
  $('resStars').setAttribute('aria-label', s.stars + '/3');
  $('starHow').textContent = s.stars < 3 ? t('starHow') : '';
  // what the money is for: the next car, and how far off it is
  const goal = nextCar();
  $('goal').hidden = !goal;
  if (goal) {
    const left = goal.price - s.wallet;
    $('goalText').textContent = t(left > 0 ? 'goalLeft' : 'goalNow').replace('{car}', goal.name).replace('{n}', num(left)).replace('⬤ ', '⬤\u00a0');
    $('goal').style.setProperty('--p', clamp(s.wallet / goal.price, 0, 1));
  }
  // against the clock there is nobody to list: the medals instead, and which one it was
  const medals = [['gold', '≥ ' + MEDAL[0]], ['silver', '≥ ' + MEDAL[1]], ['bronze', '> 0']].map(([key, left], i) => {
    const li = el('li', s.rank === i + 1 ? 'me' : '');
    li.append(el('b', '', i + 1), el('span', '', t(key)), el('small', '', t('timeLeft') + ' ' + left + ' ' + t('sec')), el('i', '', s.rank === i + 1 ? comma(s.clock.toFixed(1)) : ''));
    return li;
  });
  const gap = (row, i) => (s.mode === 'knockout' ? (row.out ? fmtTime(row.out) : '✓') : i ? '+' + comma((row.time - s.table[0].time).toFixed(1)) : fmtTime(row.time));
  $('resTable').replaceChildren(...s.mode === 'clock' ? medals : s.table.map((row, i) => {
    const li = el('li', row.me ? 'me' : '');
    li.append(el('b', '', i + 1), el('span', '', row.me ? t('you') : row.name), el('small', '', row.car.name), el('i', '', gap(row, i)));
    return li;
  }));
  $('newTime').classList.toggle('on', s.isBest);
  const gain = (name, n) => { const li = el('li', '', name); li.append(el('b', '', (n < 0 ? '−' : '+') + num(Math.abs(n)))); return li; };
  $('resPay').replaceChildren(gain(t('rPurse'), s.purse), ...(s.streak ? [gain(t('rStreak').replace('{n}', save.streak), s.streak)] : []), ...(s.starPay ? [gain(t('rStar'), s.starPay)] : []), ...(s.stake ? [gain(t('rStake'), s.stake)] : []), ...(s.won?.pay ? [gain(t('rBoss'), s.won.pay)] : []), gain(t('rStyle'), s.style), gain(t('rCoins'), s.coins), ...s.jobs.map((j) => gain('✓ ' + jobText(j.id, j.goal), j.pay)));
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
    e.textContent = '⬤ ' + (to < 0 ? '−' : '+') + num(Math.abs(to) * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  step(t0);
}
