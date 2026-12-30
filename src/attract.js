// What goes on behind the title screen: the player's car on the move with company,
// in the city or on a circuit, and the camera angles it is seen from. Nothing here
// counts for anything; render/world.js draws it the way it draws a race.

import { UNITS_PER_M, SEGLEN, clamp, rnd } from './config.js';
import { track } from './track.js';
import { newRivals } from './rivals.js';

export const CRUISE = 5200;                 // game units a second
const TRAFFIC = ['taxi', 'bus', 'van', 'sedan', 'pickup'];

/** Put the cast on the road for `G.side` ('home', 'race' or 'rumble') and G.race. */
export function stage(G) {
  const rumble = G.side === 'rumble', race = G.race;
  G.distM = 0; G.playerX = 0; G.speed = CRUISE;
  G.rivals = newRivals({ ...race, mode: 'race', rivals: 3 });
  G.rivals.forEach((r, i) => Object.assign(r, { v: CRUISE, menu: i * 2.1, spin: null }));
  G.cars = rumble ? [] : TRAFFIC.map((kind, i) => ({ kind, z: 0, off: 4000 + i * 5200, x: -0.66, tx: -0.66, speed: 3400, color: [0xe8eaee, 0xaab0b8, 0x16181c][i % 3], wobble: i, blink: 0, signal: 0 }));
  G.rum = rumble ? {
    boxes: race.circuit.boxes.flatMap((seg) => [-0.75, -0.25, 0.25, 0.75].map((x) => ({ z: seg * SEGLEN, x, gone: 0 }))),
    oils: [], strikes: [], keys: [], fx: [], rocks: [], surf: [], shieldT: 0, zapT: 0, flash: 0,
    twists: [{ dist: -2400, x: 0.5, v: CRUISE, t: 1.5, soon: Infinity }],
  } : null;
  act(G, 0);
}

/** One step of dt seconds. */
export function act(G, dt) {
  const t = G.t, R = G.rum;
  G.pos = (G.pos + dt * CRUISE) % track.length;
  G.rivals.forEach((r, i) => {
    const was = r.x;
    if (R) {                                 // the camera looks back at them: they come up from behind
      r.dz = [-1500, -2900, -800][i] + 450 * Math.sin(t * 0.5 + r.menu);
      r.x = [0.55, -0.1, -0.72][i] + 0.1 * Math.sin(t * 0.7 + r.menu);
    } else {
      r.dz = [1900, 4100, 6600][i] + 700 * Math.sin(t * 0.33 + r.menu);
      r.x = [0.55, 0.05, 0.6][i] + 0.12 * Math.sin(t * 0.5 + r.menu);
      r.boostT = (t + r.menu * 2) % 9 < 1.6 ? 1 : 0;
    }
    r.yaw = dt ? clamp(((was - r.x) / dt) * 0.12, -0.2, 0.2) : 0;
  });
  for (const c of G.cars) {
    c.off -= (CRUISE - 3400) * dt;
    if (c.off < -7000) c.off += 26000;
    c.z = (((G.pos + c.off) % track.length) + track.length) % track.length;
  }
  if (R) ravage(G, R, dt, t);
}

/** The twister wanders about and throws the car nearest to it; now and then lightning finds another. */
function ravage(G, R, dt, t) {
  const [w] = R.twists, [thrown, struck] = G.rivals;
  w.x = 0.5 + 0.25 * Math.sin(t * 0.6); w.dist = thrown.dz - 500;
  const at = t % 4.6, T = 1.7;
  if (at < T) { thrown.toss = { t: at, T, h: 3000, roll: 0.25 }; thrown.yaw = at * 3.4 * (1 - at / T / 2); } else thrown.toss = null;
  R.flash = Math.max(0, R.flash - dt * 2.2);
  if (struck.zapT > 0) struck.zapT -= dt;
  const s = R.strikes[0];
  if (!s) { if (t % 6 > 5.9) R.strikes.push({ kind: 'bolt', target: struck, by: thrown, t: 0, land: 1.35, x: struck.x, dist: struck.dz, done: false }); return; }
  s.t += dt; s.dist = struck.dz; s.x = struck.x;
  if (!s.done && s.t >= s.land) { s.done = true; R.flash = 0.35; struck.zapT = 1.4; R.fx.push({ kind: 'bolt', z: G.pos + struck.dz, x: struck.x, v: CRUISE }); }
  if (s.t > s.land + 0.7) R.strikes = [];
}

/* ---------- where it is seen from ----------
   from, at: [right, up, forward] of the player's car in render units; to: where `from` has drifted to
   by the end of the shot. The first one of each side is also the angle of the still in assets/menu. */
const SHOTS = {
  race: {
    wide: [
      { from: [1700, 420, -3300], to: [1250, 520, -3700], at: [-300, 900, 4000], fov: 50, roll: 0.06 },
      { from: [-1500, 330, 3300], to: [-1900, 480, 2500], at: [-150, 520, -900], fov: 46, roll: -0.05 },
      { from: [1750, 300, 300], to: [1600, 380, -1300], at: [-500, 520, 1500], fov: 58, roll: 0.04 },
    ],
    tall: [
      { from: [1500, 520, -4700], to: [1100, 650, -5100], at: [250, 700, 4000], fov: 58, roll: 0.05 },
      { from: [-1300, 420, 4600], to: [-1700, 600, 3900], at: [0, 500, -900], fov: 54, roll: -0.05 },
      { from: [-1900, 380, -2600], to: [-1500, 480, -3900], at: [200, 600, 3000], fov: 60, roll: -0.04 },
    ],
  },
  rumble: {
    wide: [
      { from: [-1500, 520, 4300], to: [-1000, 420, 4700], at: [-900, 1300, -1500], fov: 52, roll: -0.05 },
      { from: [900, 330, 3500], to: [1500, 520, 3900], at: [200, 1200, -1500], fov: 56, roll: 0.07 },
      { from: [-700, 2300, 5400], to: [700, 1500, 4700], at: [0, 700, -1800], fov: 48, roll: 0.02 },
    ],
    tall: [
      { from: [-900, 620, 4700], to: [-500, 500, 5100], at: [-450, 1300, -2000], fov: 62, roll: -0.05 },
      { from: [900, 450, 4300], to: [1300, 650, 4700], at: [300, 1300, -2000], fov: 62, roll: 0.06 },
      { from: [-300, 2100, 6000], to: [500, 1500, 5400], at: [0, 900, -1800], fov: 58, roll: 0.02 },
    ],
  },
};
const LONG = 7;                             // seconds a shot lasts
/** The shot after `since` seconds on this side, and how far into it (0..1). Before a choice is made the picture holds still. */
export function shotAt(side, tall, since, calm) {
  const list = SHOTS[side === 'rumble' ? 'rumble' : 'race'][tall ? 'tall' : 'wide'];
  if (side === 'home' || calm) return [list[0], 0.5 - 0.5 * Math.cos(calm ? 0 : since * 0.25)];
  return [list[Math.floor(since / LONG) % list.length], (since % LONG) / LONG];
}
/** How far the picture is moved [right, down], in shares of the screen, to keep the car out from under the words. */
export const shiftOf = (side, tall) => (side === 'home' ? (tall ? [0, -0.2] : [-0.14, 0]) : tall ? [0, side === 'race' ? -0.17 : -0.18] : [side === 'race' ? -0.03 : 0.05, -0.05]);
