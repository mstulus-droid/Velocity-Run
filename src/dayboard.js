// The race of the day: its panel, and the talk with the server that keeps the
// board (functions/api/daily.js). Without a connection the race still runs,
// only the board stays empty.

import { $, t, num, LANG } from './i18n.js';
import { CARS, carLabel } from './cars.js';
import { save } from './save.js';
import { today, NAME_MAX, NAME_OK } from './daily.js';
import { dailyRace, dailyPay } from './races.js';
import { el, coins, fmtDist, fmtTime, cityName } from './ui.js';

const API = '/api/daily';
let day = today(), run = null, unsent = null;       // the server's word for a run that has started; a time that did not get through

async function ask(method, body) {
  const r = await fetch(API, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(9000) });
  const answer = await r.json();
  if (!r.ok) throw Object.assign(new Error(answer.error), { refused: r.status < 500 && r.status !== 429 });
  return answer;
}
/** Known to the server only, so that nobody else can overwrite this player's time. */
function player() {
  let id = localStorage.getItem('vr_player');
  if (!id) localStorage.setItem('vr_player', (id = crypto.randomUUID()));
  return id;
}
const nameNow = () => $('dayName').value.trim().replace(/\s+/g, ' ');

export const currentDaily = () => dailyRace(day);

/** Ask for a run just before the start; the race does not wait for the answer. False when the name will not do. */
export function beginRun() {
  if (nameNow() && !NAME_OK.test(nameNow())) { say('dayBadName'); return false; }
  localStorage.setItem('vr_name', nameNow());
  run = nameNow() ? ask('POST', { day }).catch((e) => { console.warn('daily run', e.message); return null; }) : null;
  return true;
}

/** `result`: what the race that just ended brought, or nothing when it is only being looked at. */
export function openDay(G, result, onDay) {
  const race = G.race;
  $('dayName').maxLength = NAME_MAX;
  $('dayName').value = localStorage.getItem('vr_name') ?? t('driver') + ' ' + (1000 + Math.floor(Math.random() * 9000));
  $('dayDate').textContent = new Date(day + 'T12:00:00Z').toLocaleDateString(LANG === 'en' ? 'en-GB' : 'id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  $('dayInfo').replaceChildren(...[cityName(race.zone), carLabel(CARS.find((c) => c.id === race.car), LANG), fmtDist(race.len)].map((x) => el('span', '', x)));
  $('dayTime').textContent = result ? fmtTime(result.time) : '';
  $('dayTime').hidden = !result;
  const best = save.daily.day === day ? t('bestTime').replace('{t}', fmtTime(save.daily.time)) : t('dayPay').replace('{n}', num(dailyPay(G.bestLevel)));
  $('dayBest').textContent = result ? '+' + coins(result.purse + result.style + result.coins) + (result.isBest ? ' · ' + t('dayNew') : ' · ' + best) : best;
  $('dayStart').textContent = '▶ ' + t(result ? 'again' : 'play');
  $('dayAgain').hidden = true;
  $('dayOv').classList.add('on');
  if (result?.isBest && run) send({ player: player(), name: nameNow(), ms: Math.round(result.time * 1000), d: result.trace.d });
  else board(onDay);
}

const say = (key) => { $('dayMsg').textContent = key ? t(key) : ''; };

async function board(onDay, mine) {
  if (!mine) say('dayLoading');
  try {
    const b = await ask('GET');
    if (b.day !== day && onDay) { day = b.day; onDay(); return; }        // this device's calendar is off, or it is past midnight
    $('dayList').replaceChildren(...b.top.map((row, i) => {
      const li = el('li', mine && mine.rank === i + 1 ? 'me' : '');
      li.append(el('b', '', i + 1), el('span', '', row.name), el('i', '', fmtTime(row.ms / 1000)));
      return li;
    }));
    if (mine) $('dayMsg').textContent = t('dayRank').replace('{n}', num(mine.rank)).replace('{m}', num(b.count));
    else say(b.top.length ? '' : 'dayFirst');
  } catch (e) { console.warn('daily board', e.message); if (!mine) $('dayList').replaceChildren(); say(mine ? '' : 'dayOffline'); }
}

async function send(time) {
  unsent = null; say('daySending'); $('dayAgain').hidden = true;
  const got = await run;
  if (!got) { await board(); say('dayFail'); return; }
  try {
    board(null, await ask('PUT', { run: got.run, ...time }));
  } catch (e) {
    console.warn('daily time', e.message);
    if (e.message === 'name') { unsent = time; say('dayBadName'); }
    else if (e.refused) { await board(); say('dayRefused'); }
    else { unsent = time; say('dayFail'); }
    $('dayAgain').hidden = !unsent;
  }
}
export function sendAgain() {
  if (!unsent) return;
  localStorage.setItem('vr_name', nameNow());
  send({ ...unsent, name: nameNow() });
}
