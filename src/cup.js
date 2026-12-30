// The cup: the circuits of the rumble one after the other, against the same five
// drivers, with points for every place. Three classes; winning one opens the
// next. Half a cup is kept (`save.cup.run`), so it can be finished another day.

import { save, store } from './save.js';
import { prize } from './levels.js';
import { crewOf } from './rivals.js';
import { CUP, rumbleRace } from './rumble.js';

/** Which circuits, by their place in RUMBLES: each of them once, the valley by day. */
export const STAGES = [0, 1, 3];
export const POINTS = [10, 8, 6, 4, 2, 1];
/** even: the fastest rival's pace as a share of what the player's car can do; peace: seconds between two attacks on the player; pay: times the first prize of a race. */
export const CLASSES = [{ id: 'rookie', even: 1.035, peace: 10, pay: 1 }, { id: 'pro', even: 1.08, peace: 8, pay: 1.5 }, { id: 'legend', even: 1.11, peace: 6, pay: 2 }];
const AGAIN = 0.4;                                 // of the prize money for a cup already won as well as this

export const cupOpen = (k) => !k || save.cup.won[k - 1] === 1;
/** The cup being driven, or the one that would begin now. `pts`: name -> points, the player's under ''. */
export const cupRun = (level) => save.cup.run ?? { k: save.cup.k, level, names: crewOf({ level, rivals: 5 }).map((d) => d.name), i: 0, pts: {} };
export function cupRace(level, begin) {
  const run = cupRun(level), { even, peace } = CLASSES[run.k];
  if (begin) { save.cup.run = run; store(); }
  return { ...rumbleRace(run.level, STAGES[run.i]), cup: run.k, crew: run.names, even, peace };
}

/** What was picked on the rumble's side of the title screen: a circuit or the cup. */
export const picked = (level, pick, begin) => (pick === CUP ? cupRace(level, begin) : rumbleRace(level, pick));

/** Everybody's points before the next race, best first. */
export const cupTable = (run) => Object.entries(run.pts).map(([name, pts]) => ({ name, pts })).sort((a, b) => b.pts - a.pts);

/** Book a race: the names in the order they finished. After the last one the cup is paid out and over. */
export function cupScore(order) {
  const { cup } = save, run = cup.run, { k } = run;
  order.forEach((name, i) => { run.pts[name] = (run.pts[name] ?? 0) + POINTS[i]; });
  run.i++;
  // level on points: whoever did better in the last race
  const table = order.map((name, i) => ({ name, gain: POINTS[i], pts: run.pts[name] })).sort((a, b) => b.pts - a.pts || b.gain - a.gain);
  const place = 1 + table.findIndex((r) => !r.name), out = { table, place, k, race: run.i, over: run.i === STAGES.length, pay: 0, opened: false };
  if (out.over) {
    const best = cup.won[k] ?? 6;
    if (place <= 3) out.pay = Math.round((prize(run.level, place) * CLASSES[k].pay * (place < best ? 1 : AGAIN)) / 5) * 5;
    out.opened = place === 1 && best > 1 && k + 1 < CLASSES.length;
    cup.won[k] = Math.min(best, place); cup.run = null;
  }
  store();
  return out;
}
/** Walking out of a race of the cup is coming last in it. */
export const leaveCup = (G) => cupScore([...[...G.rivals].sort((a, b) => b.dist - a.dist).map((r) => r.name), '']);
