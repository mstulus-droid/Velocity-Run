// What is kept between races: money, cars and parts bought, the best time of
// each level, and the three jobs on the board.

import { CARS } from './cars.js';

const KEY = 'vr_save';
const fresh = () => ({ wallet: 0, parts: {}, cars: null, times: {}, jobs: ['near', 'coins', 'over'], tiers: {} });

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
const OPENED_AT = [1, 2, 3, 4, 5, 6, 7, 9, 11, 13];
save.cars ??= CARS.filter((c, i) => OPENED_AT[i] <= (+localStorage.getItem('vr_bestlevel') || 1)).map((c) => c.id);
export function store() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { console.warn('save not stored', e); }
}

/* ---------- garage ---------- */
export const owns = (car) => save.cars.includes(car.id);
export function buyCar(car) {
  if (owns(car) || car.price > save.wallet) return false;
  save.wallet -= car.price;
  save.cars.push(car.id);
  store();
  return true;
}
export const PART_MAX = 5;
const PRICES = [60, 160, 380, 800, 1500], TANKS = [600, 900, 1400, 2200, 3500];      // the first tank costs about a car
export const PARTS = ['engine', 'grip', 'tank', 'damper', 'magnet'];
export const partLevel = (id) => save.parts[id] || 0;
export const partPrice = (id) => (id === 'tank' ? TANKS : PRICES)[partLevel(id)];
export function buyPart(id) {
  const price = partPrice(id);
  if (price === undefined || price > save.wallet) return false;
  save.wallet -= price;
  save.parts[id] = partLevel(id) + 1;
  store();
  return true;
}
/** The chosen car with the workshop parts on it. */
export function statsOf(car) {
  const s = car.stat;
  return {
    top: s.top * (1 + 0.012 * partLevel('engine')),
    accel: s.accel * (1 + 0.05 * partLevel('engine')),
    grip: s.grip * (1 + 0.05 * partLevel('grip')),
    hurt: s.hurt * (1 - 0.09 * partLevel('damper')),
    reach: 0.44 + 0.11 * partLevel('magnet'),         // how far to the side coins are picked up
  };
}

/* ---------- jobs: three at a time, each counts one race ---------- */
// id = the counter in G.stat; every time one is done its next goal is higher
const JOBS = {
  near: [6, 10, 15, 22], tight: [2, 4, 7, 10], coins: [12, 20, 30, 40], drift: [2, 5, 8, 12], jumps: [1, 2, 3, 4],
  sling: [2, 4, 6, 9], over: [5, 7, 10, 14], down: [1, 2, 3, 4], fever: [1, 2, 3, 4], clean: [800, 1500, 2500, 3500], first: [1, 1, 1, 1],
};
for (const [i, id] of save.jobs.entries()) if (!JOBS[id]) save.jobs[i] = Object.keys(JOBS).find((k) => !save.jobs.includes(k));      // jobs of older versions are gone
const PAY = [60, 120, 220, 380];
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
