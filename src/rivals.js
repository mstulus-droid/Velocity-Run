// The other drivers. Five of them line up ahead of the player and race to the
// same finish line through the same traffic.
//
// `dist` is how far each one has come, in game units from the player's place on
// the grid, so it can be compared with G.distM directly; `dz` is the distance
// ahead of the player this frame. Bumpers touch when |dz| < BUMP.

import { SEGLEN, UNITS_PER_M, clamp, rnd } from './config.js';
import { CARS } from './cars.js';
import { RIVALS, rivalPace } from './levels.js';

export const BUMP = 870;
const SIDE = 0.53;            // lane units between two cars touching door to door
const SIGHT = SEGLEN * 185;   // further ahead than this nobody sees them: no traffic, just a slower pace
const NAMES = ['Bima', 'Sekar', 'Raka', 'Tiara', 'Dewa', 'Laras', 'Gilang', 'Nila', 'Jati', 'Wulan'];
const PAINT = [0xf2f2f0, 0xf0b400, 0x19a84a, 0xe0301e, 0x2a6cff, 0xff6fb0, 0x20c8c8, 0x7a30e0, 0x15161a, 0xff7a1a];
const shuffled = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

/** The grid: fastest car in front, everybody ahead of the player. */
export function newRivals(level) {
  const names = shuffled(NAMES), paint = shuffled(PAINT);
  const best = Math.min(2 + Math.floor(level * 0.7), CARS.length - 1);       // later races bring dearer cars
  return Array.from({ length: RIVALS }, (_, i) => ({
    name: names[i], color: paint[i], car: CARS[Math.max(0, best - i)], pace: rivalPace(level, i),
    dist: (RIVALS - i) * 1500, dz: 0, x: i % 2 ? -0.42 : 0.42, vx: 0, v: 0, aim: 0, thinkT: 0, yaw: 0,
    boostT: 0, boostIn: rnd(5, 14), bottles: Math.min(level - 1, 5), spin: null, beside: false, braking: false, time: 0, voice: i % 2,
  }));
}

/** Knocked out of its line: spins, loses most of its speed, then drives on. */
export function spinOut(r, dir) {
  r.spin = { t: 0, rate: dir * rnd(7, 10) };
  r.vx = dir * rnd(0.6, 1.1); r.boostT = 0;
}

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

/** Everything a rival has to steer round: { gap ahead of it, x, v, halfW, car }. */
function inFront(r, G, traffic) {
  const list = [];
  for (const c of traffic) {
    const gap = c.dz - r.dz;
    if (gap > -1100 && gap < 9000) list.push({ gap, x: c.car.x, v: c.car.speed, halfW: c.car.halfW, car: c.car });
  }
  for (const o of G.rivals) {
    const gap = o.dist - r.dist;
    if (o !== r && gap > -900 && gap < 5000) list.push({ gap, x: o.x, v: o.v, halfW: 0.27 });
  }
  if (r.dz < 900 && r.dz > -5000) list.push({ gap: -r.dz, x: G.playerX, v: G.speed, halfW: 0.27 });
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
    if (r.bottles > 0 && (r.boostIn -= dt) <= 0) { r.bottles--; r.boostT = rnd(1.2, 2); r.boostIn = rnd(8, 16); }
    if (r.boostT > 0) { r.boostT -= dt; want *= 1.2; }
    r.braking = false;

    if (r.spin) {
      const s = r.spin;
      s.t += dt; r.v *= Math.exp(-dt * 0.7); r.yaw += s.rate * dt; s.rate *= Math.exp(-dt * 1.8);
      if (s.t > 1) {                                       // catch it: nose down the road again
        r.yaw += (Math.round(r.yaw / 6.2832) * 6.2832 - r.yaw) * Math.min(1, dt * 9);
        if (s.t > 1.5) { r.spin = null; r.yaw = 0; }
      }
      r.vx *= Math.exp(-dt * 2);
    } else {
      const ahead = seen ? inFront(r, G, traffic) : [];
      if ((r.thinkT -= dt) <= 0) { r.thinkT = 0.1; r.aim = clearest(r, ahead); }
      for (const c of ahead) {
        if (c.gap <= -100 || c.gap > 1300 + Math.max(r.v - c.v, 0) * 0.2 || Math.abs(c.x - r.x) > c.halfW + 0.27) continue;
        if (c.car && c.gap < 280) {                        // too late to brake
          if (r.v - c.v > 2200) {
            c.car.wreck ??= { yaw: 0, spin: rnd(-4, 4), vx: rnd(-0.5, 0.5) };
            spinOut(r, Math.sign(r.x - c.x) || 1); r.v *= 0.55;
            break;
          }
          r.v = Math.min(r.v, Math.max(c.v, 0));
        }
        want = Math.min(want, Math.max(c.v, 0) + Math.max(c.gap - 900, 0) * 2.5); r.braking = true;
      }
      const pull = want > r.v ? cruise * (0.9 - 0.45 * Math.min(r.v / cruise, 1)) * (r.boostT > 0 ? 1.8 : 1) : cruise * 2;
      r.v += clamp((want - r.v) * 4, -pull, pull) * dt;
      const turn = clamp((r.aim - r.x) * 5, -1.5, 1.5) * Math.min(1, r.v / 2500);
      r.vx += (turn - r.vx) * Math.min(1, dt * 9);
      if (!r.spin) r.yaw = -r.vx * 0.06;
    }
    r.x = clamp(r.x + r.vx * dt, -1.27, 1.27);
    r.dist += r.v * dt; r.dz += r.v * dt;
    if (!r.time && r.dist >= finish) r.time = G.raceT;
  }
  // nobody drives through anybody
  const R = G.rivals;
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j], over = SIDE - Math.abs(a.x - b.x);
    if (Math.abs(a.dist - b.dist) > BUMP || over <= 0) continue;
    const s = (Math.sign(a.x - b.x) || 1) * over * 0.5 * Math.min(1, dt * 10);
    a.x += s; b.x -= s;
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
export const placeOf = (G) => 1 + G.rivals.filter((r) => r.time || r.dist > G.distM * UNITS_PER_M).length;
