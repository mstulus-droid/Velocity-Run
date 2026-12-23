// What is kept between runs besides the records: money, workshop parts, the
// furthest city, and the three jobs on the board.

import { ZONES } from './levels.js';

const KEY = 'vr_save';
const fresh = () => ({ wallet: 0, parts: {}, zone: 0, delivered: 0, jobs: ['near', 'coins', 'jumps'], tiers: {}, lastJob: '', tips: {} });

function read() {
  try {
    return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch (e) {
    console.warn('save unreadable, starting fresh', e);
    return fresh();
  }
}
export const save = read();
export function store() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { console.warn('save not stored', e); }
}

/* ---------- workshop ---------- */
export const PART_MAX = 5;
const PRICES = [60, 160, 380, 800, 1500];
export const PARTS = ['engine', 'grip', 'tank', 'damper', 'magnet'];
export const partLevel = (id) => save.parts[id] || 0;
export const partPrice = (id) => PRICES[partLevel(id)];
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
    burn: 1 - 0.09 * partLevel('tank'),               // nitro used per second
    hurt: s.hurt * (1 - 0.09 * partLevel('damper')),
    reach: 0.44 + 0.11 * partLevel('magnet'),         // how far to the side coins are picked up
  };
}

/* ---------- jobs: three at a time, each counts one run ---------- */
// id = the counter in G.stat; every time one is done its next goal is higher
const JOBS = {
  near: [10, 25, 45, 80], tight: [3, 8, 16, 30], coins: [25, 50, 90, 150], drift: [3, 8, 15, 25],
  jumps: [1, 3, 5, 8], sling: [2, 6, 12, 20], shaken: [1, 2, 4, 6], down: [1, 2, 3, 5],
  fever: [1, 3, 5, 8], clean: [800, 2000, 4000, 7000], level: [3, 5, 8, 11],
};
const PAY = [40, 90, 180, 320];
const tier = (id) => Math.min(save.tiers[id] || 0, 3);
export const jobGoal = (id) => JOBS[id][tier(id)];
export const jobPay = (id) => PAY[tier(id)];

/** Pay the jobs this run's counters have met and put new ones on the board. */
export function settleJobs(stat) {
  const done = save.jobs.filter((id) => stat[id] >= jobGoal(id)).map((id) => ({ id, goal: jobGoal(id), pay: jobPay(id) }));
  for (const d of done) {
    save.wallet += d.pay;
    save.lastJob = d.id;
    save.tiers[d.id] = (save.tiers[d.id] || 0) + 1;
    const others = Object.keys(JOBS).filter((id) => !save.jobs.includes(id));
    save.jobs[save.jobs.indexOf(d.id)] = others[(Math.random() * others.length) | 0];
  }
  store();
  return done;
}

export function reachZone(i) {
  if (i <= save.zone || i >= ZONES.length) return;
  save.zone = i;
  store();
}

/** True the first time only: tips and introductions that should not repeat. */
export function once(id) {
  if (save.tips[id]) return false;
  save.tips[id] = 1;
  store();
  return true;
}
