// How the player's car moves: engine and gearbox, brakes, tyre grip, drift.
//
// The car has a sideways velocity (`vx`) that the tyres pull towards where the
// wheels point. How fast they manage that is the grip: high on dry asphalt,
// lower in rain, snow and on the verge, and low on purpose in a drift.
// Units: speed in game units/s, sideways in lane units (road half-width = 1).

import { clamp } from './config.js';
import { zoneNow } from './races.js';
import { sideLimits } from './track.js';

/* a six-speed box: top of each gear, as a share of the level's cruising speed.
   Boxes with fewer or more gears divide the same range. */
const SIX = [0, 0.24, 0.44, 0.66, 0.88, 1.12, 1.55];
const BOXES = {};
export const gearsOf = (n) => (BOXES[n] ??= Array.from({ length: n }, (_, i) => {
  const at = ((i + 1) / n) * 6, k = Math.min(Math.floor(at), 5), f = at - k;
  return { top: SIX[k] + (SIX[k + 1] - SIX[k]) * f };
}));
const HELP = 1.8;           // extra pull for a moment after a wreck, or one would cost the race
const STEER_RATE = 2.1;     // sideways speed at full lock
const HANDS = 9, LET_GO = 14;      // how fast the wheel is turned, and unwinds: full locks per second, in the first car

export const newDrive = () => ({
  wheel: 0, steerS: 0, vx: 0, brakeP: 0, gear: 0, shiftT: 0, rpm: 0.2,
  accel: 0,                 // felt acceleration, share of cruising speed per second
  drift: 0, driftT: 0, slip: 0, slipV: 0,   // drift: -1/0/1 direction; slip: body angle to the road, radians
  skid: 0,                  // 0..1, how loudly the tyres complain
  shifted: false, driftEnd: 0,
  spool: 1, blew: false,    // turbo pressure 0..1; blew = it was let off this frame
  air: null,                // { y, vy, t } while the car is off the ground
  wet: 0,                   // 0 dry .. 1 soaked: rain takes a while to make the road slippery
  onCut: false,             // on a short cut
  wall: 0, wallSide: 0,     // how hard the barrier was hit this frame, and which one
});

export const slippery = (G) => (['rain', 'snow'].includes(zoneNow(G).weather) ? 1 : 0);

/** Advance the car by dt. Leaves one-frame events in `shifted`, `blew` and `driftEnd`. */
export function drive(G, dt, { steer, gas, brake, topSpeed, curve, slope, stat }) {
  const cruise = G.diff.speed;
  const flying = G.air !== null;
  const v0 = G.speed;
  G.shifted = false; G.blew = false; G.driftEnd = 0;
  // a key is all or nothing, hands are not: the wheel turns at a steady rate and the car leans into it
  const hands = (Math.abs(steer) > Math.abs(G.wheel) && steer * G.wheel >= 0 ? HANDS : LET_GO) * stat.nimble * dt;
  G.wheel += clamp(steer - G.wheel, -hands, hands);
  G.steerS += (G.wheel - G.steerS) * Math.min(1, dt * 20);
  gas ||= G.shotT > 0;                      // nitro pushes by itself
  G.brakeP += ((brake ? 1 : 0) - G.brakeP) * Math.min(1, dt * (brake ? 9 : 14));
  const edge = sideLimits(G.pos, G.playerX);
  const offroad = Math.abs(G.playerX) > 1.05 && !edge.inside && !edge.open;
  G.onCut = edge.inside;

  /* ---------- drift: brake and turn hard to break the rear loose, hold the steer to keep it ----------
     Driven rear wheels let go easily, four driven ones less, driven front wheels hardly at all. */
  if (!G.drift && brake && Math.abs(G.steerS) > Math.min(0.55 / stat.tail, 0.9) && !flying && G.speed > cruise * 0.45 && !offroad) {
    G.drift = Math.sign(G.steerS); G.driftT = 0;
  }
  if (G.drift) {
    G.driftT += dt;
    if (steer * G.drift < 0.15 || G.speed < cruise * 0.38 || offroad) {
      G.driftEnd = offroad ? 0 : G.driftT;
      G.drift = 0;
    }
  }
  // the tail swings on a slightly loose spring, so it fishtails once on the way out; more of it with the weight over the rear wheels
  const wantSlip = G.drift * (0.34 + 0.2 * G.brakeP) * stat.tail;
  G.slipV += ((wantSlip - G.slip) * 85 - G.slipV * 11 * stat.settle) * dt;
  G.slip += G.slipV * dt;

  /* ---------- engine, gearbox, brakes ---------- */
  // a motor needs no gears: it pulls like a six-speed that never pauses
  const rel = G.speed / cruise, GEARS = gearsOf(stat.electric ? 6 : stat.gears);
  if (stat.electric) G.gear = GEARS.findIndex((x) => rel <= x.top || x === GEARS.at(-1));
  else if (G.shiftT > 0) G.shiftT -= dt;
  else if (rel > GEARS[G.gear].top && G.gear < GEARS.length - 1) { G.gear++; G.shiftT = stat.shift * (1 - 0.15 * stat.gearbox); G.shifted = true; }
  else if (G.gear > 0 && rel < GEARS[G.gear - 1].top * 0.84) { G.gear--; G.shiftT = stat.shift * 0.5; }
  const g = GEARS[G.gear];
  G.rpm += (clamp(rel / (stat.electric ? 1.5 : g.top), 0.18, 1) - G.rpm) * Math.min(1, dt * 16);
  // the turbo needs a second or two on the throttle, and loses its breath at every lift
  if (brake || !gas || flying || G.shifted) { G.blew = stat.spools && !stat.electric && G.spool > 0.55; G.spool *= G.shifted ? 0.6 : 1 - Math.min(1, dt * 9); }
  else G.spool += (1 - G.spool) * Math.min(1, dt * 0.9);

  const x = G.speed / topSpeed;
  let a = 0;
  if (!gas) a = (-0.07 - 0.16 * rel) * stat.coast;         // rolling, the engine and the wind holding it back
  else if (x < 1) a = stat.pull(rel / stat.top) * (G.calmT > 0 ? HELP : 1) * (G.gear < 3 ? 1 + 0.05 * stat.gearbox : 1) * (1 + stat.turbo * G.spool - stat.lag * (1 - G.spool)) * stat.tune * (G.boosting ? 3.4 : 1) * (1 - x ** 3) * (G.shiftT > 0 ? 0.1 : 1);   // drive minus air drag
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
  G.wet += (slippery(G) - G.wet) * Math.min(1, dt * 0.5);
  const spd = Math.min(1, G.speed / topSpeed), held = 1 + stat.aero * spd * spd, hold = stat.grip * held;      // the wind presses it down
  const grip = flying ? 1.5 : (offroad ? 6 : G.drift ? 5.5 / stat.tail : 15 - 4 * G.wet) * hold * stat.nimble;
  const turn = G.steerS * STEER_RATE * (0.7 + 0.3 * hold) * stat.nimble ** 0.7 * (0.45 + 0.55 * spd) * (G.drift ? 0.85 : 1);
  G.vx += (turn - G.vx) * Math.min(1, dt * grip);
  // bends throw the car outwards; a drift into the bend holds it on the line
  const push = ((curve * spd * spd * G.diff.pull) / hold ** 1.5) * (G.drift && G.drift === Math.sign(curve) ? 0.45 : 1);
  G.playerX += (flying ? G.vx : G.vx - push) * dt;
  // concrete barriers either side: the car rubs along them and bounces off
  G.wall = 0;
  const past = Math.max(G.playerX - edge.hi, edge.lo - G.playerX);
  if (past > 0 && edge.soft) { G.playerX = clamp(G.playerX, edge.lo, edge.hi); G.vx *= 0.5; }
  else if (past > 0) {
    const side = G.playerX > edge.hi ? 1 : -1;
    G.wall = Math.max(past > 0.1 ? 1.3 : 0.2, G.vx * side); G.wallSide = side;      // far past it = straight into the end of the divider
    G.playerX = side > 0 ? edge.hi : edge.lo; G.vx = -side * Math.min(G.wall * 0.4, 0.7);
    G.speed -= Math.min(G.speed, cruise * (0.05 * G.wall + 0.5 * dt));
  }

  G.skid = flying ? 0 : clamp(Math.max(
    Math.abs(G.slip) * 2.4,
    G.brakeP > 0.8 && rel > 0.4 ? 0.75 : 0,
    rel < 0.2 && gas && !stat.awd && !G.brakeP ? 0.9 : 0,      // wheelspin off the line; four driven wheels just go
    Math.abs(turn - G.vx) * 0.45 * spd,             // scrub from a violent flick
  ), 0, 1);
  G.offroad = offroad;
  G.braking = G.brakeP > 0.3;
  return spd;
}
