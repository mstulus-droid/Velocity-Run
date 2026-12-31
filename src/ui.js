// Everything that touches the DOM: HUD readouts, title screen, garage, the
// result card, the flash on a crash.

import { $, t, num, LANG } from './i18n.js';
import { CARS, LOOKS, carLabel, engineOf } from './cars.js';
import { clamp, UNITS_PER_M } from './config.js';
import { prize, LEVEL_NOTE } from './levels.js';
import { MEDAL, stakeOf } from './races.js';
import { save, owns, PARTS, PART_MAX, partLevel, partPrice, statsOf, powerOf, ratingOf, classOf, withPart, jobGoal, jobPay, trial, trialPrice, lookOf, gotLook, nextGoal, record } from './save.js';
import { talkBefore, bossCar } from './rivals.js';
import { POWERS, LAPS, RUMBLES, CUP, KEY_COUNT } from './rumble.js';
import { icon, powerIcon } from './icons.js';
import { STAGES, CLASSES, cupOpen, cupRun, cupTable } from './cup.js';
import { outline } from './minimap.js';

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
export const TURN = 620;              // ms the still of the other world takes to open; the same as in index.html
/** Turn to a side: the still opens over a world that is still the old one. */
export function turnMenu(side) { $('menu').dataset.side = side; }
/** The side G is on, with its world running behind it. */
export function showMenu(G) {
  const m = $('menu').dataset;
  m.side = G.side; m.live = G.side === 'rumble' ? 'rumble' : 'race';
  if (G.side === 'rumble') showRumble(G); else showRace(G);
  showCars(G);
}
function showRace(G) {
  const L = G.level, R = G.race, best = save.best[R.id], endless = R.mode === 'knockout';
  $('raceLevel').textContent = t('level') + ' ' + L;
  $('raceMode').textContent = t('md_' + R.mode);
  $('raceCity').textContent = cityName(R.zone);
  $('raceRule').textContent = ruleOf(R, stakeOf(L, save.wallet));
  say($('raceTalk'), talkBefore(R), true);
  $('raceInfo').replaceChildren(...[endless ? '' : fmtDist(R.len), R.rivals ? t('opponents').replace('{n}', R.rivals) : '', t(R.mode === 'clock' ? 'prizeGold' : 'prizeFor').replace('{n}', num(prize(L, 1)))].filter(Boolean).map((text) => el('span', '', text)));
  $('raceBest').textContent = [starText(save.stars[L] || 0), best && t('bestTime').replace('{t}', fmtTime(best))].filter(Boolean).join('  ');
  $('raceBest').title = t('starHow');
  $('btnPrev').disabled = L <= 1; $('btnUp').disabled = L >= G.bestLevel;
  $('btnPrev').setAttribute('aria-label', t('levelDown')); $('btnUp').setAttribute('aria-label', t('levelUp'));
  $('jobs').replaceChildren(...save.jobs.map(jobLine));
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
let tab = 'cars', part = PARTS[0], kind = 'paint', onPick = () => {};
/** Show one page of the garage: 'cars', 'parts' or 'looks'. */
export function shopTab(name) {
  tab = name;
  for (const b of $('tabs').children) { b.classList.toggle('on', b.dataset.tab === name); b.setAttribute('aria-selected', b.dataset.tab === name); }
  $('shopOv').dataset.tab = name;
  onPick(name === 'parts' ? part : name === 'looks' ? kind : 'cars');
  $(name).querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  $('shopInfo').scrollTop = 0;
}
/** The part of the screen the garage's panels leave to the car. */
export function shopView() {
  const top = $('shopTop').getBoundingClientRect().bottom, info = $('shopInfo').getBoundingClientRect(), beside = innerWidth > innerHeight;
  const x = beside ? info.right : 0, bottom = beside ? $('strip').getBoundingClientRect().top : info.top;
  return { x, y: top, w: Math.max(innerWidth - x, 60), h: Math.max(bottom - top, 60) };
}

export function buildShop(on) {
  onPick = on.onPick;
  for (const b of $('tabs').children) b.onclick = () => shopTab(b.dataset.tab);
  CARS.forEach((c, i) => {
    const b = el('button', 'tile');
    b.style.setProperty('--c', hex(c.color));
    b.append(el('i'), el('b', '', c.name), el('small'));
    b.onclick = () => on.onCar(i);
    $('cars').append(b);
  });
  const tile = (page, name, pick) => {
    const b = el('button', 'tile');
    b.append(icon(name), el('b'), el('small'));
    b.onclick = () => { pick(name); onPick(name); };
    $(page).append(b);
    return b;
  };
  for (const id of PARTS) tile('parts', id, (name) => { part = name; }).dataset.part = id;
  for (const id of Object.keys(LOOKS)) tile('looks', id, (name) => { kind = name; }).dataset.look = id;
  $('btnBuyPart').onclick = () => on.onBuy(part);
  $('strip').addEventListener('wheel', (e) => { $(tab).scrollLeft += e.deltaY + e.deltaX; }, { passive: true });      // a mouse has no other way along the tiles
  $('opts').onclick = (e) => { const b = e.target.closest('button'); if (b) on.onLook(kind, [...$('opts').children].indexOf(b)); };
}

const STATS = [['statTop', (s) => (s.top - 0.94) / 0.28], ['statAccel', (s) => 0.12 + Math.log2(s.accel * (1 + s.turbo) * (1 + 0.02 * s.gearbox)) / 2.6],
  ['statBrake', (s) => 0.2 + Math.log2(s.brake) / 3], ['statGrip', (s) => 0.2 + Math.log2(s.grip * (1 + s.aero * 0.5)) / 2.2], ['statNimble', (s) => (s.nimble * s.grip ** 0.3 - 0.5) / 0.9], ['statSafe', (s) => (1.35 - s.hurt) / 1.1]];

/** The car on show, how it drives, what it costs, and what can still be fitted. */
export function showCars(G) {
  const car = CARS[G.car], mine = owns(car), buy = $('btnBuyCar'), dear = (price) => save.wallet < price;
  $('carName').textContent = car.name;
  [...$('cars').children].forEach((b, i) => {
    const c = CARS[i], have = owns(c);
    mark(b, i === G.car); b.classList.toggle('locked', !have);
    b.setAttribute('aria-label', carLabel(c, LANG) + (have ? ' (' + t('mine') + ')' : ' (' + num(c.price) + ')'));
    b.lastChild.textContent = have ? '✓ ' + t('mine') : coins(c.price);
  });
  $('carState').textContent = mine ? t('mine') : dear(car.price) ? t('lacking').replace('{n}', num(car.price - save.wallet)) : '';
  buy.style.display = mine ? 'none' : '';
  buy.textContent = t('buyCar') + ' ' + coins(car.price);
  buy.disabled = dear(car.price);

  // the workshop: what the next stage of the chosen part does to this car
  const n = partLevel(part), price = partPrice(part), next = tab === 'parts' && price !== undefined ? withPart(part) : undefined;
  const rating = ratingOf(car), hp = powerOf(car), more = (value, after) => value + (after > value ? ' ▸ ' + after : '');
  $('carClass').textContent = classOf(rating); $('carClass').dataset.c = classOf(rating);
  $('carFacts').textContent = [t('rating') + ' ' + more(rating, next && ratingOf(car, next)), more(hp, next && powerOf(car, next)) + ' ' + t('hp'), ...(tab === 'cars' ? [engineOf(car, LANG), car.year] : [])].join(' · ');
  $('carReal').textContent = t('realCar').replace('{v}', car.vmax).replace('{t}', comma(String(car.t100))).replace('{m}', num(car.mass)).replace('{d}', t(car.drive));
  const now = statsOf(car), then = next ? statsOf(car, next) : now;
  $('stats').replaceChildren(...STATS.map(([key, f]) => {
    const row = el('div', 'stat', t(key)), bar = el('i');
    bar.style.setProperty('--v', clamp(f(now), 0.05, 1)); bar.style.setProperty('--w', clamp(f(then), 0.05, 1));
    row.append(bar);
    return row;
  }));
  $('shopWallet').textContent = $('menuWallet').textContent = coins(save.wallet);
  for (const b of $('parts').children) {
    const id = b.dataset.part, have = partLevel(id), cost = partPrice(id);
    mark(b, id === part);
    b.children[1].textContent = t('pt_' + id);
    b.lastChild.replaceChildren(...Array.from({ length: PART_MAX }, (_, i) => el('i', i < have ? 'on' : '')));
    b.setAttribute('aria-label', t('pt_' + id) + ', ' + t('stage') + ' ' + have + '/' + PART_MAX + (cost === undefined ? '' : ' (' + num(cost) + ')'));
  }
  $('partName').textContent = t('pt_' + part); $('partWhat').textContent = t('pd_' + part);
  $('stages').replaceChildren(...t('st_' + part).map((name, i) => el('li', i < n ? 'on' : i === n ? 'next' : '', name)));
  const fit = $('btnBuyPart');
  fit.textContent = price === undefined ? t('full') : dear(price) ? t('lacking').replace('{n}', num(price - save.wallet)) : t('buy') + ' ' + coins(price);
  fit.disabled = price === undefined || dear(price);
  showLooks(car, mine);
}
const mark = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };

const COLOURED = ['paint', 'rim', 'glow', 'flame'];
function showLooks(car, mine) {
  const look = lookOf(car);
  if (kind === 'wing' && car.wing) kind = 'paint';
  for (const b of $('looks').children) {
    const id = b.dataset.look;
    mark(b, id === kind); b.hidden = id === 'wing' && !!car.wing;
    b.children[1].textContent = t('lk_' + id);
    b.lastChild.textContent = id in trial ? '⬤ ' + num(LOOKS[id][look[id]].price) : '';
  }
  const list = LOOKS[kind], at = look[kind], coloured = COLOURED.includes(kind);
  $('lookName').replaceChildren(el('b', '', t('lk_' + kind) + (coloured ? '' : ': ' + t('lk_' + list[at].v))), el('small', '', gotLook(kind, at) ? '' : coins(list[at].price)));
  $('opts').replaceChildren(...list.filter((o, i) => !o.key || gotLook(kind, i)).map(({ v, price }, i) => {      // what is not for sale stands last, and only once it is won
    const b = el('button', coloured ? 'dot' : 'word'), face = el('i', '', coloured ? '' : t('lk_' + v));
    mark(b, i === at); b.classList.toggle('got', gotLook(kind, i)); b.classList.toggle('rainbow', v === 'rainbow');
    if (coloured && !i && kind !== 'paint') face.textContent = '✕';
    b.style.setProperty('--c', typeof v === 'number' ? hex(v) : kind === 'paint' ? hex(car.color) : 'transparent');
    b.setAttribute('aria-label', t('lk_' + kind) + ' ' + (coloured ? i : t('lk_' + v)) + (gotLook(kind, i) ? '' : ' (' + num(price) + ')'));
    b.append(face);
    return b;
  }));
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
  b.querySelector('b').textContent = race.mode === 'daily' ? t('dayTitle') : race.cup !== undefined ? t('cup') + ' ' + t('cl_' + CLASSES[race.cup].id) : race.mode === 'rumble' ? 'RUMBLE' : t('level') + ' ' + race.level;
  b.querySelector('i').textContent = race.boss ? bossLine(race.boss) : cityName(race.zone) + (race.mode === 'daily' ? '' : ' · ' + (race.mode === 'rumble' ? t('laps').replace('{n}', LAPS) : t('md_' + race.mode)));
  const note = LEVEL_NOTE[race.level];
  b.querySelector('span').textContent = race.mode === 'race' || race.boss ? (note ? t(note) : '') : race.mode === 'daily' ? '' : ruleOf(race, stake);
  replay(b);
}
export const coin = () => replay($('hCoins'));

/** What came out of the box, on its button; `on` shows or hides the button itself. */
export function setPower(kind, on) {
  const b = $('btnPower');
  if (on !== undefined) b.hidden = !on;
  b.setAttribute('aria-label', kind ? t('pw_' + kind) : t('pw_none')); b.classList.remove('wait');
  const g = $('gotIt'), put = () => { g.hidden = true; b.classList.toggle('full', !!kind); wear(b, kind); if (kind) replay(b); };
  flight?.cancel(); flight = null;
  if (!kind || g.hidden) return put();
  // it has stopped at ours: it swells over the car, then drops into the button in an arc
  const r = b.getBoundingClientRect(), to = [r.x + r.width / 2, r.y + r.height / 2];
  wear(g, kind); g.classList.add('won');
  flight = g.animate([
    { transform: at(...hover, 1), easing: 'cubic-bezier(.2,1.6,.4,1)' }, { transform: at(...hover, 1.4), offset: 0.38, easing: 'ease-in' },
    { transform: at((hover[0] + to[0]) / 2, Math.min(hover[1], to[1]) - 26, 1.15), offset: 0.7 }, { transform: at(...to, 0.8) },
  ], { duration: 680, fill: 'forwards' });
  flight.onfinish = put;
}
let flight = null, hover = [0, 0];
const at = (x, y, k) => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${k})`;
/** A power's picture, colour and name on the button or on what flies to it. */
function wear(box, kind) {
  box.dataset.kind = kind || '';
  box.firstElementChild.replaceChildren(...(kind ? [powerIcon(kind)] : []));
  box.querySelector('b').textContent = kind ? t('pw_' + kind) : '';
}
/** Out of the box that was hit, at `p` on the screen (0..1), and up over the car. */
export function takePower(p) {
  const g = $('gotIt');
  hover = [innerWidth / 2, innerHeight * 0.45]; g.hidden = false; g.classList.remove('won'); $('btnPower').classList.add('wait');
  flight?.cancel();
  flight = g.animate([{ transform: at((p?.x ?? 0.5) * innerWidth, (p?.y ?? 0.7) * innerHeight, 0.3) }, { transform: at(...hover, 1) }], { duration: 300, easing: 'cubic-bezier(.2,1.5,.4,1)', fill: 'forwards' });
}

/** Still running through what it could be. */
export function rollPower(kind) {
  const g = $('gotIt');
  if (g.dataset.kind === kind) return;
  wear(g, kind); g.querySelector('svg').animate([{ transform: 'translateY(-22%)', opacity: 0.6 }, { transform: 'none', opacity: 1 }], 70);
}
/** The edge of the screen while something is about to land on the player: 'bolt', 'locked', 'bumper' or ''. */
export function setAlert(what) { const h = $('hud'); if (h.dataset.alert !== what) h.dataset.alert = what; }

let pickRumble = () => {}, power = null;
export const onPickRumble = (f) => { pickRumble = f; };
/** The rumble's side: the circuit or the cup, and what each power does and how to get away from it. */
function showRumble(G) {
  const race = G.race, best = save.best[race.id];
  const cup = save.rum === CUP, trophy = el('button', 'track cup'), run = cupRun(race.level);
  const words = el('div'); words.append(el('b', '', t('cup')), el('span', '', t('cupTile').replace('{n}', STAGES.length)));
  trophy.append(icon('cup'), words); trophy.classList.toggle('on', cup); trophy.setAttribute('aria-pressed', cup); trophy.onclick = () => pickRumble(CUP);
  $('rumPick').replaceChildren(...RUMBLES.map(({ circuit, zone, when }, i) => {
    const b = el('button', 'track ' + when), on = i === save.rum;
    b.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${outline(circuit.road)}"/></svg>`;
    b.append(el('b', '', cityName(zone)), el('span', '', t('at_' + when)));
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.onclick = () => pickRumble(i);
    return b;
  }), trophy);
  $('rumCup').hidden = !cup;
  if (cup) {
    $('cupClass').replaceChildren(...CLASSES.map(({ id }, k) => {
      const b = el('button', 'cls', t('cl_' + id)), won = save.cup.won[k];
      if (won <= 3) { const i = icon('cup'); i.classList.add('m' + won); b.prepend(i); }
      mark(b, k === run.k); b.disabled = !cupOpen(k) || (!!run.i && k !== run.k);      // the class stays until the cup is over
      b.onclick = () => { save.cup.k = k; if (save.cup.run) save.cup.run.k = k; pickRumble(CUP); };
      return b;
    }));
    const next = CLASSES.findIndex((_, k) => !cupOpen(k));
    $('cupNow').textContent = run.i ? cupTable(run).map(({ name, pts }, i) => i + 1 + '.\u00a0' + (name || t('you')) + '\u00a0' + pts).join(' · ') : t('cupWhat') + ' ' + (next > 0 ? t('cupLocked').replace('{a}', t('cl_' + CLASSES[next].id)).replace('{b}', t('cl_' + CLASSES[next - 1].id)) : '');
  }
  $('rumKeys').textContent = t('keys').replace('{n}', save.keys.length + '/' + KEY_COUNT) + ' ' + t(save.keys.length < KEY_COUNT && !save.got.includes('paint14') ? 'keysHow' : 'keysAll');
  $('rumName').textContent = cup ? t('cup') + ' ' + t('cl_' + CLASSES[run.k].id) : cityName(race.zone);
  $('rumInfo').replaceChildren(...[cup && t('cupRace').replace('{n}', run.i + 1 + '/' + STAGES.length), cup && cityName(race.zone), t('laps').replace('{n}', LAPS), fmtDist(race.len), t('prizeFor').replace('{n}', num(prize(race.level, 1))), best && t('bestTime').replace('{t}', fmtTime(best))].filter(Boolean).map((x) => el('span', '', x)));
  $('rumList').replaceChildren(...POWERS.map((kind) => {
    const b = el('button', 'pow');
    b.append(powerIcon(kind)); b.dataset.kind = kind; b.setAttribute('aria-label', t('pw_' + kind)); mark(b, kind === power);
    b.onclick = () => { power = kind === power ? null : kind; showRumble(G); };
    return b;
  }));
  $('rumWhat').replaceChildren(...(power ? [el('b', '', t('pw_' + power) + '. '), t('px_' + power)] : [t(document.body.classList.contains('touch') ? 'rumKeysTouch' : 'rumKeys') + ' ' + t('pwHow')]));
}

export function setShield(on) { $('shieldIco').classList.toggle('on', on); }

// The HUD is refreshed every frame; only touch the DOM when a value changes.
const shown = {};
function put(key, value, write) {
  if (shown[key] === value) return;
  shown[key] = value;
  write(value);
}

export function updateHud({ big, small, good, near, ghost, lap, urgent, ko, time, coins: money, kmh, nitro, tank, needGas, boosting, left, gear, comboP, draft, dots, me, danger }) {
  const text = (id, v) => put(id, v, () => { $(id).textContent = v; });
  put('place', big, (v) => {
    const e = $('hPlace'), was = e.firstChild.textContent;
    e.firstChild.textContent = v;
    if (typeof v !== 'string') return;
    e.classList.toggle('lost', was[0] === 'P' && v > was);      // a place lost drops in red, one gained jumps up in green
    replay(e);
  });
  put('podium', good, (v) => $('hPlace').classList.toggle('podium', v));
  put('urgent', urgent, (v) => $('hud').classList.toggle('urgent', v));
  text('hOf', small);
  text('hCoins', coins(money));
  text('hTime', fmtTime(time));
  text('hNear', near ? (near.dz > 0 ? '▲ ' : '▼ ') + near.name + ' ' + Math.round(Math.abs(near.dz) / UNITS_PER_M) + ' m' : ghost === null ? '' : t('ghost') + ' ' + (ghost > 0 ? '+' : '−') + comma(Math.abs(ghost).toFixed(1)));
  text('hLeft', ko ? t('koIn').replace('{n}', ko) : lap ? t('lap').replace('{n}', lap) : t('toFinish').replace('{m}', fmtDist(left)));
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
  b.classList.toggle('ready', !boosting && nitro >= 1);
  put('nitroKey', tank ? Math.floor(nitro) : 'none', (v) => { b.classList.toggle('none', !tank); b.lastChild.textContent = tank ? '×' + v : ''; });
  put('needGas', needGas, (v) => $('btnGas').classList.toggle('ready', v));
}

export function flash(strength = 0.35) {
  const fl = $('flash');
  fl.style.transition = 'none';
  fl.style.opacity = strength;
  requestAnimationFrame(() => { fl.style.transition = 'opacity .6s'; fl.style.opacity = 0; });
}

/* ---------- the result ---------- */
export function showResult(s) {
  const { cup } = s, medal = cup?.over && ['gold', 'silver', 'bronze'][cup.place - 1];
  const failed = { clock: 'clockFail', duel: 'duelFail' }[s.mode] ?? 'notYet', rumble = s.mode === 'rumble', podium = s.mode !== 'clock' && s.mode !== 'duel' && !rumble;
  $('overOv').classList.toggle('rumble', rumble);
  $('resPlace').textContent = medal ? t('cup') + ' ' + t(medal) + '!' : s.title;
  $('resPlace').classList.toggle('podium', s.passed);
  $('resNote').textContent = [
    cup && t(cup.over ? 'cupOver' : 'cupAfter').replace('{c}', t('cl_' + CLASSES[cup.k].id)).replace('{n}', cup.place).replace('{r}', cup.race + '/' + STAGES.length),
    cup?.opened && t('cupOpened').replace('{c}', t('cl_' + CLASSES[cup.k + 1].id)),
    s.won && t(s.won.had ? 'bossPaid' : 'carWon').replace('{name}', s.boss.name).replace('{car}', s.won.car.name),
    s.boss && !s.beat && !save.bosses.includes(s.boss.id) && t('bossAhead').replace('{name}', s.boss.name),
    s.opened ? t('opened').replace('{n}', s.level + 1) : !s.passed && !rumble ? t(failed) : podium && !s.won ? t('stillOpen') : '',
  ].filter(Boolean).join(' ');
  $('resNote').classList.toggle('good', s.passed);
  say($('resTalk'), s.talk);
  $('resStars').replaceChildren(...[...starText(s.stars)].map((c, i) => { const e = el('i', c === '★' ? 'got' : '', c); e.style.setProperty('--i', i); return e; }));
  $('resStars').setAttribute('aria-label', s.stars + '/3');
  $('starHow').textContent = s.stars < 3 && !rumble ? t('starHow') : '';
  // what the money is for: the next part or car, and how far off it is
  const goal = nextGoal(s.car);
  $('goal').hidden = !goal;
  if (goal) {
    const left = goal.price - s.wallet;
    $('goalText').textContent = t(left > 0 ? 'goalLeft' : 'goalNow').replace('{car}', goal.car?.name ?? t('pt_' + goal.part) + ': ' + t('st_' + goal.part)[partLevel(goal.part)]).replace('{n}', num(left)).replace('⬤ ', '⬤\u00a0');
    $('goal').style.setProperty('--p', clamp(s.wallet / goal.price, 0, 1));
  }
  // against the clock there is nobody to list: the medals instead, and which one it was
  const medals = [['gold', '≥ ' + MEDAL[0]], ['silver', '≥ ' + MEDAL[1]], ['bronze', '> 0']].map(([key, left], i) => {
    const li = el('li', s.rank === i + 1 ? 'me' : '');
    li.append(el('b', '', i + 1), el('span', '', t(key)), el('small', '', t('timeLeft') + ' ' + left + ' ' + t('sec')), el('i', '', s.rank === i + 1 ? comma(s.clock.toFixed(1)) : ''));
    return li;
  });
  const gap = (row, i) => (s.mode === 'knockout' ? (row.out ? fmtTime(row.out) : '✓') : i ? '+' + comma((row.time - s.table[0].time).toFixed(1)) : fmtTime(row.time));
  $('resTable').replaceChildren(...s.mode === 'clock' ? medals : cup ? cup.table.map(({ name, gain, pts }, i) => {      // in a cup the points are what counts
    const li = el('li', name ? '' : 'me'); li.style.setProperty('--i', i);
    li.append(el('b', '', i + 1), el('span', '', name || t('you')), el('small', '', '+' + gain), el('i', '', pts + ' ' + t('pts')));
    return li;
  }) : s.table.map((row, i) => {
    const li = el('li', row.me ? 'me' : '');
    li.style.setProperty('--i', i);
    li.append(el('b', '', i + 1), el('span', '', row.me ? t('you') : row.name), el('small', '', row.car.name), el('i', '', gap(row, i)));
    return li;
  }));
  $('newTime').classList.toggle('on', s.isBest);
  const gain = (name, n) => { const li = el('li', '', name); li.append(el('b', '', (n < 0 ? '−' : '+') + num(Math.abs(n)))); return li; };
  $('resPay').replaceChildren(gain(t('rPurse'), s.purse), ...(cup?.pay ? [gain(t('cup'), cup.pay)] : []), ...(s.streak ? [gain(t('rStreak').replace('{n}', save.streak), s.streak)] : []), ...(s.starPay ? [gain(t('rStar'), s.starPay)] : []), ...(s.stake ? [gain(t('rStake'), s.stake)] : []), ...(s.won?.pay ? [gain(t('rBoss'), s.won.pay)] : []), gain(t('rStyle'), s.style), gain(t('rCoins'), s.coins), ...s.jobs.map((j) => gain('✓ ' + jobText(j.id, j.goal), j.pay)));
  countUp($('resTotal'), s.total);
  $('resWallet').textContent = coins(s.wallet);
  $('finalNM').textContent = s.nearMisses; $('finalCombo').textContent = '×' + s.maxCombo; $('finalTop').textContent = Math.round(s.topKmh) + ' km/h';
  // moving on is the main button once the next level is open
  $('btnNext').style.display = s.passed && !rumble ? '' : 'none';
  $('btnNext').textContent = t('nextRace').replace('{n}', s.level + 1) + ' ▶';
  $('btnRetry').textContent = !cup ? t('again') : cup.over ? t('cupAgain') : t('cupNext').replace('{n}', cup.race + 1 + '/' + STAGES.length) + ' ▶';
  $('btnRetry').className = 'btn ' + (s.passed && !rumble ? 'btn-ghost' : 'btn-primary');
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
