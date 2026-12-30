// What is kept between races: money, cars and parts bought, the champions
// beaten, the best time of each race (`best`; `times` is from when every race had
// a new road), and the three jobs on the board.

import { CARS, LOOKS } from './cars.js';

const KEY = 'vr_save';
// keys: golden spanners found (rumble.js); cup: see cup.js
const fresh = () => ({ wallet: 0, parts: {}, cars: null, looks: {}, got: [], times: {}, jobs: ['near', 'coins', 'over'], tiers: {}, bosses: [], daily: {}, best: {}, stars: {}, streak: 0, stuck: [0, 0], vs: {}, rum: 1, keys: [], cup: { k: 0, won: [], run: null } });

function read() {
  try {
    return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch (e) {
    console.warn('save unreadable, starting fresh', e);
    return fresh();
  }
}
export const save = read();
// cars used to open by level and could not be bought: whoever had one keeps it
const OPENED_AT = { i4: 1, v6: 2, i6t: 3, v8: 4, v8f: 5, v10: 6, w12: 7, v12: 9, v8s: 11, f1: 13 };
save.cars ??= Object.keys(OPENED_AT).filter((id) => OPENED_AT[id] <= (+localStorage.getItem('vr_bestlevel') || 1));
export function store() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { console.warn('save not stored', e); }
}

/* ---------- garage ---------- */
export const owns = (car) => save.cars.includes(car.id);
/** The car last driven, if it is paid for; otherwise the best one that is. */
export function chosenCar() {
  const id = localStorage.getItem('vr_car'), old = Object.keys(OPENED_AT)[id];      // it used to be a number in the list of ten
  return CARS.find((c) => c.id === (old ?? id) && owns(c)) ?? CARS.findLast(owns);
}
export const chooseCar = (car) => localStorage.setItem('vr_car', car.id);
export function buyCar(car) {
  if (owns(car) || car.price > save.wallet) return false;
  save.wallet -= car.price;
  save.cars.push(car.id);
  store();
  return true;
}
export const PART_MAX = 5;
const PRICES = [120, 400, 1200, 3200, 8000], TANKS = [600, 1400, 3200, 7000, 15000];      // each stage is a few races' worth when its time comes; the first tank costs about a car
export const PARTS = ['engine', 'turbo', 'gearbox', 'grip', 'aero', 'brake', 'tank', 'damper', 'magnet'];
export const partLevel = (id) => save.parts[id] || 0;
const fitted = partLevel;
export const partPrice = (id) => (id === 'tank' ? TANKS : PRICES)[partLevel(id)];
export function buyPart(id) {
  const price = partPrice(id);
  if (price === undefined || price > save.wallet) return false;
  save.wallet -= price;
  save.parts[id] = partLevel(id) + 1;
  store();
  return true;
}
/** The chosen car with the workshop parts on it, or with whatever `partLevel` says. */
export function statsOf(car, partLevel = fitted) {
  const s = car.stat;
  return {
    ...s,
    top: s.top * (1 + 0.012 * partLevel('engine')),
    accel: s.accel * (1 + 0.05 * partLevel('engine')), tune: 1 + 0.05 * partLevel('engine'),
    grip: s.grip * (1 + 0.05 * partLevel('grip')),
    hurt: s.hurt * (1 - 0.09 * partLevel('damper')),
    turbo: 0.06 * partLevel('turbo'),                 // extra pull once it has spooled up
    spools: partLevel('turbo') > 0 || !!car.turbo, electric: !!car.electric, gears: car.gears, shift: car.shift,
    gearbox: partLevel('gearbox'),
    brake: s.brake * (1 + 0.14 * partLevel('brake')),
    aero: s.down + 0.06 * partLevel('aero'),                   // extra grip at full speed
    reach: 0.44 + 0.11 * partLevel('magnet'),         // how far to the side coins are picked up
  };
}

/** Horsepower with the workshop parts on, for the garage. */
export const powerOf = (car, level = fitted) => Math.round(car.hp * (1 + 0.06 * level('engine') + 0.06 * level('turbo')));
/** One number for how fast a car is round a race, parts included: 100 as the first car leaves the factory, 999 for everything at its best. */
export function ratingOf(car, level = fitted) {
  const s = statsOf(car, level);
  const v = (s.top - 1) * 2.2 + Math.log2(car.stat.accel) * 0.11 + (s.tune - 1) * 0.45 + s.turbo * 0.45 + (s.grip - 1) * 0.2 + s.aero * 0.15 + s.gearbox * 0.012 + (s.brake - 1) * 0.04 + level('tank') * 0.02;
  return Math.min(999, Math.round(100 + v * 610));
}
const CLASSES = [[430, 'S'], [330, 'A'], [230, 'B'], [140, 'C'], [0, 'D']];
export const classOf = (rating) => CLASSES.find(([from]) => rating >= from)[1];
/** The same car with one more stage of `id` fitted. */
export const withPart = (id) => (p) => partLevel(p) + (p === id ? 1 : 0);

/** Beaten for the first time, a champion hands over the car; whoever already has one gets money. */
export function winBoss(boss) {
  if (save.bosses.includes(boss.id)) return null;
  save.bosses.push(boss.id);
  const car = CARS.find((c) => c.id === boss.car), had = owns(car), pay = had ? Math.round(car.price * 0.25) : 0;
  if (!had) save.cars.push(car.id);
  save.wallet += pay;
  return { car, had, pay };
}

/* ---------- reasons to go again ---------- */
export const STAR_SHARE = 0.25, STREAK_MAX = 5;       // a star won for the first time, as a share of the first prize; the streak stops paying more here
/** Races in a row that opened the next level: each adds a tenth to the prize. */
export const streakShare = () => 0.1 * Math.min(save.streak, STREAK_MAX);
/** `save.stuck` = [level, failures there in a row]. From the second one on the others ease off a little, up to 10%, until the level is passed. */
export function noteTry(level, passed) { save.stuck = [level, passed ? 0 : save.stuck[0] === level ? save.stuck[1] + 1 : 1]; }
export const mercy = (level) => (save.stuck[0] === level ? 0.0125 * Math.min(Math.max(save.stuck[1] - 1, 0), 8) : 0);
/** Book `n` stars for this level; returns how many of them are new. */
export function addStars(level, n) {
  const gained = Math.max(0, n - (save.stars[level] || 0));
  if (gained) save.stars[level] = n;
  return gained;
}
/** The cheapest car that is dearer than anything in the garage. */
const nextCar = () => CARS.slice(CARS.findLastIndex(owns) + 1)[0] ?? CARS.find((c) => !owns(c));
/** What the money is for: that car, or the workshop stage that does most for its price, whichever costs less. */
export function nextGoal(car) {
  const now = ratingOf(car), worth = (id) => (ratingOf(car, withPart(id)) - now) / partPrice(id);
  const part = PARTS.filter(partPrice).sort((a, b) => worth(b) - worth(a))[0], next = nextCar();
  return part && !(next?.price < partPrice(part)) ? { part, price: partPrice(part) } : next && { car: next, price: next.price };
}

/* ---------- the others remember: name -> [times the player finished ahead, times behind] ---------- */
export const record = (name) => save.vs[name] ?? [0, 0];
export function meet(name, beaten) { (save.vs[name] ??= [0, 0])[beaten ? 0 : 1]++; }

/* ---------- looks: options are bought once, worn per car ---------- */
export const trial = {};                              // tried on in the garage, not paid for: kind -> option
export const gotLook = (kind, i) => (!LOOKS[kind][i].price && !LOOKS[kind][i].key) || save.got.includes(kind + i);
/** kind -> option for this car, with what is being tried on. */
export const lookOf = (car) => ({ ...Object.fromEntries(Object.keys(LOOKS).map((k) => [k, 0])), ...save.looks[car.id], ...trial });
export const undress = () => { for (const k in trial) delete trial[k]; };
export function wear(car, kind, i) {
  delete trial[kind];
  if (!owns(car) || !gotLook(kind, i)) { trial[kind] = i; return; }
  (save.looks[car.id] ??= {})[kind] = i;
  store();
}
export const trialPrice = () => Object.entries(trial).reduce((n, [k, i]) => n + (gotLook(k, i) ? 0 : LOOKS[k][i].price), 0);
export function buyLook(car) {
  const price = trialPrice();
  if (!owns(car) || price > save.wallet) return false;
  save.wallet -= price;
  for (const [k, i] of Object.entries(trial)) { if (!gotLook(k, i)) save.got.push(k + i); wear(car, k, i); }
  return true;
}

/* ---------- jobs: three at a time, each counts one race ---------- */
// id = the counter in G.stat; every time one is done its next goal is higher
const JOBS = {
  near: [6, 10, 15, 22], tight: [2, 4, 7, 10], coins: [12, 20, 30, 40], drift: [2, 5, 8, 12], jumps: [1, 2, 3, 4],
  sling: [2, 4, 6, 9], over: [5, 7, 10, 14], down: [1, 2, 3, 4], fever: [1, 2, 3, 4], clean: [800, 1500, 2500, 3500], first: [1, 1, 1, 1],
};
for (const [i, id] of save.jobs.entries()) if (!JOBS[id]) save.jobs[i] = Object.keys(JOBS).find((k) => !save.jobs.includes(k));      // jobs of older versions are gone
const PAY = [100, 250, 600, 1200];
const tier = (id) => Math.min(save.tiers[id] || 0, 3);
export const jobGoal = (id) => JOBS[id][tier(id)];
export const jobPay = (id) => PAY[tier(id)];

/** Pay the jobs this race's counters have met and put new ones on the board. */
export function settleJobs(stat) {
  const done = save.jobs.filter((id) => stat[id] >= jobGoal(id)).map((id) => ({ id, goal: jobGoal(id), pay: jobPay(id) }));
  for (const d of done) {
    save.wallet += d.pay;
    save.tiers[d.id] = (save.tiers[d.id] || 0) + 1;
    const others = Object.keys(JOBS).filter((id) => !save.jobs.includes(id));
    save.jobs[save.jobs.indexOf(d.id)] = others[(Math.random() * others.length) | 0];
  }
  store();
  return done;
}
