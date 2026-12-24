// How the player's car moves: engine and gearbox, brakes, tyre grip, drift.
//
// The car has a sideways velocity (`vx`) that the tyres pull towards where the
// wheels point. How fast they manage that is the grip: high on dry asphalt,
// lower in rain, snow and on the verge, and low on purpose in a drift.
// Units: speed in game units/s, sideways in lane units (road half-width = 1).

import { clamp } from './config.js';
import { zoneOf } from './levels.js';

/* top of each gear and its pull, as a share of the level's cruising speed */
const GEARS = [
  { top: 0.24, pull: 0.92 }, { top: 0.44, pull: 0.68 }, { top: 0.66, pull: 0.52 },
  { top: 0.88, pull: 0.43 }, { top: 1.12, pull: 0.41 }, { top: 1.55, pull: 0.42 },
];
const SHIFT_T = 0.12;       // clutch time: no drive while it lasts
const STEER_RATE = 2.1;     // sideways speed at full lock
const HANDS = 9, LET_GO = 14;      // how fast the wheel is turned, and unwinds: full locks per second
export const WALL_X = 1.29;  // where the car's side meets the barrier

export const newDrive = () => ({
  wheel: 0, steerS: 0, vx: 0, brakeP: 0, gear: 0, shiftT: 0, rpm: 0.2,
  accel: 0,                 // felt acceleration, share of cruising speed per second
  drift: 0, driftT: 0, slip: 0, slipV: 0,   // drift: -1/0/1 direction; slip: body angle to the road, radians
  skid: 0,                  // 0..1, how loudly the tyres complain
  shifted: false, driftEnd: 0,
  spool: 0, blew: false,    // turbo pressure 0..1; blew = it was let off this frame
  air: null,                // { y, vy, t } while the car is off the ground
  wall: 0, wallSide: 0,     // how hard the barrier was hit this frame, and which one
});

/** Advance the car by dt. Leaves one-frame events in `shifted`, `blew` and `driftEnd`. */
export function drive(G, dt, { steer, gas, brake, topSpeed, curve, slope, stat }) {
  const cruise = G.diff.speed;
  const flying = G.air !== null;
  const v0 = G.speed;
  G.shifted = false; G.blew = false; G.driftEnd = 0;
  // a key is all or nothing, hands are not: the wheel turns at a steady rate and the car leans into it
  const hands = (Math.abs(steer) > Math.abs(G.wheel) && steer * G.wheel >= 0 ? HANDS : LET_GO) * dt;
  G.wheel += clamp(steer - G.wheel, -hands, hands);
  G.steerS += (G.wheel - G.steerS) * Math.min(1, dt * 20);
  gas ||= G.shotT > 0;                      // nitro pushes by itself
  G.brakeP += ((brake ? 1 : 0) - G.brakeP) * Math.min(1, dt * (brake ? 9 : 14));
  const offroad = Math.abs(G.playerX) > 1.05;

  /* ---------- drift: brake and turn hard to break the rear loose, hold the steer to keep it ---------- */
  if (!G.drift && brake && Math.abs(G.steerS) > 0.55 && !flying && G.speed > cruise * 0.45 && !offroad) {
    G.drift = Math.sign(G.steerS); G.driftT = 0;
  }
  if (G.drift) {
    G.driftT += dt;
    if (steer * G.drift < 0.15 || G.speed < cruise * 0.38 || offroad) {
      G.driftEnd = offroad ? 0 : G.driftT;
      G.drift = 0;
    }
  }
  // the tail swings on a slightly loose spring, so it fishtails once on the way out
  const wantSlip = G.drift * (0.34 + 0.2 * G.brakeP);
  G.slipV += ((wantSlip - G.slip) * 85 - G.slipV * 11) * dt;
  G.slip += G.slipV * dt;

  /* ---------- engine, gearbox, brakes ---------- */
  const rel = G.speed / cruise;
  if (stat.electric) G.gear = GEARS.findIndex((x) => rel <= x.top || x === GEARS.at(-1));      // one gear: the same pull, no pauses
  else if (G.shiftT > 0) G.shiftT -= dt;
  else if (rel > GEARS[G.gear].top && G.gear < GEARS.length - 1) { G.gear++; G.shiftT = SHIFT_T * (1 - 0.15 * stat.gearbox); G.shifted = true; }
  else if (G.gear > 0 && rel < GEARS[G.gear - 1].top * 0.84) { G.gear--; G.shiftT = SHIFT_T * 0.5; }
  const g = GEARS[G.gear];
  G.rpm += (clamp(rel / (stat.electric ? 1.5 : g.top), 0.18, 1) - G.rpm) * Math.min(1, dt * 16);
  // the turbo needs a second or two on the throttle, and loses its breath at every lift
  if (brake || !gas || flying || G.shifted) { G.blew = stat.spools && !stat.electric && G.spool > 0.55; G.spool *= G.shifted ? 0.6 : 1 - Math.min(1, dt * 9); }
  else G.spool += (1 - G.spool) * Math.min(1, dt * 0.9);

  const x = G.speed / topSpeed;
  let a = 0;
  if (!gas) a = -0.07 - 0.16 * rel;         // rolling, the engine holding it back
  else if (x < 1) a = g.pull * (G.gear < 3 ? 1 + 0.05 * stat.gearbox : 1) * (1 + stat.turbo * G.spool) * stat.accel * (G.boosting ? 2.1 : 1) * (1 - x ** 4) * (G.shiftT > 0 ? 0.1 : 1);   // drive minus air drag
  else a = -(x - 1) * 2.2 - 0.05;                                                             // coasting back down
  a -= clamp(slope * 0.12, -0.08, 0.08);    // hills: slower up, faster down, and the revs follow
  if (flying) a = -0.05;                    // wheels off the ground: no drive, no brakes
  a *= 1 - G.brakeP;
  if (!flying) a -= G.brakeP * (G.drift ? 0.3 : 1.45 * stat.brake);
  if (G.drift) a -= 0.1;
  if (offroad && rel > 0.42) a -= 1;
  G.speed = Math.max(G.speed + a * cruise * dt, 0);
  G.accel += ((G.speed - v0) / (cruise * dt) - G.accel) * Math.min(1, dt * 14);

  /* ---------- tyres ---------- */
  const weather = zoneOf(G.level).weather;
  const wet = weather === 'rain' || weather === 'snow';
  const spd = Math.min(1, G.speed / topSpeed), held = 1 + stat.aero * spd * spd;      // the wind presses it down
  const grip = flying ? 1.5 : (offroad ? 6 : G.drift ? 5.5 : wet ? 11 : 15) * stat.grip * held;
  const turn = G.steerS * STEER_RATE * (0.7 + 0.3 * stat.grip * held) * (0.45 + 0.55 * spd) * (G.drift ? 0.85 : 1);
  G.vx += (turn - G.vx) * Math.min(1, dt * grip);
  // bends throw the car outwards; a drift into the bend holds it on the line
  const push = ((curve * spd * spd * G.diff.pull) / held ** 1.5) * (G.drift && G.drift === Math.sign(curve) ? 0.45 : 1);
  G.playerX += (flying ? G.vx : G.vx - push) * dt;
  // concrete barriers either side: the car rubs along them and bounces off
  G.wall = 0;
  if (Math.abs(G.playerX) > WALL_X) {
    const side = Math.sign(G.playerX);
    G.wall = Math.max(0.2, G.vx * side); G.wallSide = side;
    G.playerX = side * WALL_X; G.vx = -side * Math.min(G.wall * 0.4, 0.7);
    G.speed -= Math.min(G.speed, cruise * (0.05 * G.wall + 0.5 * dt));
  }

  G.skid = flying ? 0 : clamp(Math.max(
    Math.abs(G.slip) * 2.4,
    G.brakeP > 0.8 && rel > 0.4 ? 0.75 : 0,
    rel < 0.2 && a > 0.4 ? 0.9 : 0,                 // wheelspin off the line
    Math.abs(turn - G.vx) * 0.45 * spd,             // scrub from a violent flick
  ), 0, 1);
  G.offroad = offroad;
  G.braking = G.brakeP > 0.3;
  return spd;
}
