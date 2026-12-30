// The other drivers. Five of them line up ahead of the player and race to the
// same finish line through the same traffic.
//
// `dist` is how far each one has come, in game units from the player's place on
// the grid, so it can be compared with G.distM directly; `dz` is the distance
// ahead of the player this frame. Bumpers touch when |dz| < BUMP.

import { SEGLEN, UNITS_PER_M, clamp, rnd } from './config.js';
import { CARS } from './cars.js';
import { rivalPace } from './levels.js';
import { save, record, mercy } from './save.js';
import { track } from './track.js';
import { spanOf, wreckCar } from './solid.js';

export const BUMP = 870;
const DUEL = 0.05;           // a duel only counts when it is won: that one drives this much slower, and more from the second duel on
const SIDE = 0.53;            // lane units between two cars touching door to door
const SIGHT = SEGLEN * 185;   // further ahead than this nobody sees them: no traffic, just a slower pace
/** The regulars. Everybody has their own paint, and a dearer car in every city. */
const DRIVERS = [
  { name: 'Bima', color: 0xf2f2f0 }, { name: 'Sekar', color: 0xf0b400 }, { name: 'Raka', color: 0x19a84a }, { name: 'Tiara', color: 0xe0301e }, { name: 'Dewa', color: 0x2a6cff },
  { name: 'Laras', color: 0xff6fb0 }, { name: 'Gilang', color: 0x20c8c8 }, { name: 'Nila', color: 0x7a30e0 }, { name: 'Jati', color: 0x15161a }, { name: 'Wulan', color: 0xff7a1a },
];
/** The regular who has beaten the player most often, net of the times it went the other way. */
export function nemesis() {
  const lead = ({ name }) => { const [won, lost] = record(name); return lost - won; };
  const worst = DRIVERS.reduce((a, d) => (lead(d) > lead(a) ? d : a));
  return lead(worst) > 0 ? worst : null;
}
/** Who drives in this race, fastest first. Both races of a city have the same five; the nemesis comes along everywhere, and is the one in a duel. */
export function crewOf({ level, rivals, crew }) {
  if (crew) return crew.map((name) => DRIVERS.find((d) => d.name === name));      // a cup keeps the five it began with
  const from = Math.floor((level - 1) / 2) * 3, five = Array.from({ length: 5 }, (_, i) => DRIVERS[(from + i) % DRIVERS.length]), foe = nemesis();
  if (foe && !five.includes(foe)) five[1] = foe;
  return rivals === 1 ? [foe ?? five[0]] : five.slice(0, rivals);
}
/* ---------- what they say: { who, key }, the words are in i18n.js ----------
   Only what has really happened between them and the player. */
const WORKSHOP = 'Pakde';                     // his board stands by every road
/** Before the race: the champion, the one in the duel, or whoever has the most to say. */
export function talkBefore(race) {
  if (race.mode === 'daily') return null;
  if (race.mode === 'clock') return { who: WORKSHOP, key: 'ta_clock' };
  if (race.boss) return { who: race.boss.name, key: save.bosses.includes(race.boss.id) ? 'ta_again' : 'ta_' + race.boss.id };
  const crew = crewOf(race), foe = nemesis(), who = (crew.includes(foe) ? foe : crew[0]).name, [won, lost] = record(who);
  return { who, key: race.mode === 'duel' ? 'ta_duel' : !(won + lost) ? 'ta_new' : lost > won ? 'ta_ahead' : won > lost ? 'ta_behind' : 'ta_even' };
}
/** After it: `next` is the one just ahead of the player or, for the winner, just behind, `gap` seconds away. */
export function talkAfter({ race, beat, won, failed, first, next, gap, stake }) {
  if (race.mode === 'clock') return { who: WORKSHOP, key: failed ? 'tz_late' : 'tz_time' };
  if (race.boss && !save.bosses.includes(race.boss.id)) return { who: race.boss.name, key: 'tz_keys' };
  if (won) return { who: race.boss.name, key: won.had ? 'tz_bonus' : 'tz_car' };
  if (race.boss) return { who: race.boss.name, key: beat ? 'tz_twice' : 'tz_even' };
  if (race.mode === 'duel') return { who: next, key: first ? 'tz_duelWon' : stake ? 'tz_duelLost' : 'tz_lost' };
  return { who: next, key: first ? (gap < 1 ? 'tz_close' : 'tz_clear') : gap < 1 ? 'tz_nearly' : 'tz_lost' };
}

/** A champion who lost the car to the player has had to find another one. */
export function bossCar(boss) {
  const i = CARS.findIndex((c) => c.id === boss.car);
  return CARS[!save.bosses.includes(boss.id) ? i : i + 3 < CARS.length ? i + 3 : i - 1];
}

/** The grid: fastest car in front, everybody ahead of the player. */
export function newRivals(race) {
  const { level, rivals, boss } = race, taken = boss ? [bossCar(boss)] : [];
  let next = Math.min(2 + level + (level % 2), CARS.length - 1);       // later cities bring dearer cars, no two of a kind
  const pickCar = () => { while (taken.includes(CARS[next])) next--; return CARS[Math.max(0, next--)]; };
  const grid = crewOf(race).map((who, i) => ({
    name: who.name, color: who.color, car: boss && !i ? taken[0] : pickCar(), pace: rivalPace(level, i) - (race.mode === 'duel' ? DUEL + 0.03 * Math.min((level - 7) / 8, 1) : 0) - mercy(level),
    dist: (rivals - i) * 1500, dz: 0, x: i % 2 ? -0.42 : 0.42, vx: 0, v: 0, aim: 0, thinkT: 0, yaw: 0,
    boostT: 0, boostIn: rnd(5, 14), bottles: Math.min(level - 1, 5), spin: null, beside: false, braking: false, time: 0, voice: i, boss: null, out: false, power: null, powerIn: 0, tries: 0, shieldT: 0,
  }));
  if (boss) {
    const r = grid[0];
    Object.assign(r, { boss, name: boss.name, color: r.car.color, pace: r.pace + boss.pace });
    if (boss.nitro) { r.bottles = 12; r.boostIn = rnd(4, 7); }
  }
  return grid;
}

/** Knocked out of its line: spins, loses most of its speed, then drives on. */
export function spinOut(r, dir) {
  r.spin = { t: 0, rate: dir * rnd(7, 10) };
  r.vx = dir * rnd(0.6, 1.1); r.boostT = 0;
}

/** One spinning car at a time on a stretch of road: two or three abreast would close it. */
export const spinsNear = (r, rivals) => rivals.some((o) => o !== r && o.spin && Math.abs(o.dz - r.dz) < 3000);

/** The line that stays clear longest, for a car at x doing v. */
function clearest(r, ahead) {
  let least = Infinity, line = r.x;
  for (let x = -0.95; x <= 0.96; x += 0.1) {
    let cost = Math.abs(x - r.x) * 0.5 + Math.abs(x) * 0.08;
    for (const c of ahead) {
      const t = Math.max(c.gap - 700, 0) / Math.max(r.v - c.v, 700);          // when it gets there
      const mine = r.x + clamp(x - r.x, -1.5 * t, 1.5 * t);
      if (Math.abs(c.x - mine) < c.halfW + 0.33) cost += 3 / (t + 0.3);
    }
    if (cost < least) { least = cost; line = x; }
  }
  return line;
}

const wrap = (d) => (d < -track.length / 2 ? d + track.length : d > track.length / 2 ? d - track.length : d);

/** Everything a rival has to steer round: { gap ahead of it, x, v, halfW, car }. */
function inFront(r, G, traffic) {
  const list = [];
  for (const c of traffic) {
    const gap = c.dz - r.dz;
    if (gap > -1100 && gap < 9000) list.push({ gap, x: c.car.x, v: c.car.speed, halfW: spanOf(c.car), car: c.car });
  }
  for (const o of G.rivals) {
    const gap = o.dist - r.dist;
    if (o !== r && gap > -900 && gap < 5000) list.push({ gap, x: o.x, v: o.v, halfW: 0.27 });
  }
  // a closed lane is a long obstacle; it is given some speed so that nobody stops dead in front of it, unable to steer
  for (const w of track.works) {
    const a = wrap(w.from * SEGLEN - G.pos) - r.dz, b = a + (w.to - w.from) * SEGLEN;
    if (a < 9000 && b > 0) list.push({ gap: Math.max(a, 300), x: w.lane, v: 2600, halfW: 0.3 });
  }
  for (const o of G.rum?.oils ?? []) {                      // some see the oil in time, some do not
    const gap = wrap(o.z - G.pos) - r.dz;
    if (o.wary[r.voice] && gap > 0 && gap < 9000) list.push({ gap, x: o.x, v: 0, halfW: 0.14, oil: true });
  }
  for (const o of G.rum?.rocks ?? []) {
    const gap = wrap(o.z - G.pos) - r.dz;
    if (o.wary[r.voice] && gap > 0 && gap < 9000) list.push({ gap, x: o.x, v: 0, halfW: 0.18, oil: true });
  }
  for (const o of G.rum?.surf ?? []) {
    const gap = wrap(o.z - G.pos) - r.dz;
    if (o.wary[r.voice] && gap > -1500 && gap < 9000) list.push({ gap: Math.max(gap - 1500, 100), x: -0.65, v: 2600, halfW: 0.4 });
  }
  if (r.dz < 900 && r.dz > -5000) list.push({ gap: -r.dz, x: G.playerX, v: G.speed, halfW: 0.27, me: true });
  return list;
}

/** Advance everybody by dt. `traffic` is [{ dz, car }] around the player. */
export function updateRivals(G, traffic, dt) {
  const cruise = G.diff.speed, me = G.distM * UNITS_PER_M, finish = G.raceLen * UNITS_PER_M;
  for (const r of G.rivals) {
    r.dz = r.dist - me;
    const D = r.dz / UNITS_PER_M, seen = Math.abs(r.dz) < SIGHT;
    // the field stays together: leaders ease off a little, stragglers push
    const band = D > 40 ? 1 - Math.min((D - 40) / 900, 0.14) : 1 + clamp((-D - 15) / 500, 0, 0.16);
    let want = cruise * r.pace * band * (seen ? 1 : 0.97);
    if (r.bottles > 0 && (r.boostIn -= dt) <= 0) { r.bottles--; r.boostT = rnd(1.2, 2); r.boostIn = r.boss?.nitro ? rnd(4, 8) : rnd(8, 16); }
    if (r.boostT > 0) { r.boostT -= dt; want *= 1.2; }
    if (r.out) want = Math.min(want, cruise * 0.35);
    r.braking = false;

    if (r.spin) {
      const s = r.spin;
      s.t += dt; r.v *= Math.exp(-dt * 0.7); r.yaw += s.rate * dt; s.rate *= Math.exp(-dt * 1.8);
      if (s.t > 1) {                                       // catch it: nose down the road again
        r.yaw += (Math.round(r.yaw / 6.2832) * 6.2832 - r.yaw) * Math.min(1, dt * 9);
        if (s.t > 1.5) { r.spin = null; r.yaw = 0; }
      }
      r.vx *= Math.exp(-dt * 2);
      if (s.aside) r.vx += (Math.sign(r.x) * 1.4 - r.vx) * Math.min(1, dt * 8);      // slides to its own edge when it is part of what closes the road
    } else {
      const ahead = seen ? inFront(r, G, traffic) : [];
      if ((r.thinkT -= dt) <= 0) { r.thinkT = 0.1; r.aim = clearest(r, ahead); }
      // a champion's habits, as long as they do not end in the back of a truck
      if (r.charge) r.aim = r.charge.x;                    // behind the bumper it goes for somebody, see rumble.js
      const near = r.boss && ((r.boss.shove && Math.abs(r.dz) < 1500) || (r.boss.block && r.dz > 900 && r.dz < 4500));
      if (near && ahead.every((c) => c.me || c.gap > 3500 || Math.abs(c.x - G.playerX) > c.halfW + 0.36)) r.aim = clamp(G.playerX, -0.95, 0.95);
      for (const c of r.charge ? [] : ahead) {
        if (c.oil || c.gap <= -100 || c.gap > 1300 + Math.max(r.v - c.v, 0) * 0.2 || Math.abs(c.x - r.x) > c.halfW + 0.27) continue;
        if (c.car && c.gap < 280) {                        // too late to brake
          if (r.v - c.v > 2200) {
            wreckCar(c.car, rnd(-4, 4), rnd(-0.5, 0.5));
            if (!spinsNear(r, G.rivals)) spinOut(r, Math.sign(r.x - c.x) || 1);
            r.v *= 0.55;
            break;
          }
          r.v = Math.min(r.v, Math.max(c.v, 0));
        }
        want = Math.min(want, Math.max(c.v, 0) + Math.max(c.gap - 900, 0) * 2.5); r.braking = true;
      }
      const s = r.car.stat, x = Math.min(r.v / (cruise * r.pace * 1.2), 1);        // their cars pull, stop and turn like ours do
      const pull = cruise * (want > r.v ? s.pull(x) * (1 - x ** 3) * (r.boostT > 0 ? 3.4 : 1) : 1.7 * s.brake);
      r.v += r.charge ? (r.charge.v - r.v) * Math.min(1, dt * 2.5) : clamp((want - r.v) * 4, -pull, pull) * dt;
      const turn = clamp((r.aim - r.x) * 5, -1.5, 1.5) * Math.min(1, r.v / 2500);
      r.vx += (turn - r.vx) * Math.min(1, dt * 9 * s.nimble * s.grip);
      if (!r.spin) r.yaw = -r.vx * 0.06;
    }
    r.x = clamp(r.x + r.vx * dt, -1.27, 1.27);
    r.dist += r.v * dt; r.dz += r.v * dt;
    if (!r.time && r.dist >= finish) r.time = G.raceT;
  }
}

/** How a rival touches the player: 'behind' (we ran into its tail), 'ahead' (it ran into ours), 'side' or null. */
export function touching(r, playerX) {
  const along = Math.abs(r.dz) < BUMP, was = r.beside;
  r.beside = along;
  if (!along || Math.abs(r.x - playerX) >= SIDE) return null;
  return was ? 'side' : r.dz > 0 ? 'behind' : 'ahead';
}

/** 1 = leading. */
export const placeOf = (G) => 1 + G.rivals.filter((r) => !r.out && (r.time || r.dist > G.distM * UNITS_PER_M)).length;
