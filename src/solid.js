// Cars are solid. Every vehicle on the road is a turned rectangle the size it is
// drawn; whoever touches trades momentum by weight and is pushed apart, so
// nobody ends up inside anybody. What a touch means for the race (a wreck, a
// takedown, a scrape) is still up to game.js.
//
// Measured in render units along the road: x to the right, z ahead of the
// player's car, both from the middle of the body.

import { CAR, KINDS, ROADW, Z_STRETCH, clamp, rnd } from './config.js';
import { WALL_IN, closedLane } from './track.js';
import { spinsNear } from './rivals.js';

/** How far ahead of its logical place a kind of traffic is drawn: bumpers then touch at dz = 280 game units. */
export const drawnAhead = (kind) => (CAR.length + KINDS[kind].len) / 2 - 840;
export const RACER_W = 0.265;                 // half the width of the player's and the rivals' cars, lane units
const BOUNCE = 0.15, GAP = 6;                 // how springy; what is left between two bodies afterwards
const HARD = 6600, SWIPE = 2900;              // closing speed (render units/s) that wrecks a car: into its ends, into its flank
const WEIGHT = { truck: 5, bus: 6, fire: 6, ramp: 6, van: 1.6, ambulance: 1.8, suv: 1.4, pickup: 1.5 };
const weigh = (kind) => WEIGHT[kind] ?? 1.2;
const NEAR = 38000;                           // game units ahead that are looked at

/** Half the width of the road a turned car takes up, lane units. */
export const spanOf = (c) => {
  const yaw = c.wreck?.yaw ?? (c.spin ? c.yaw : 0);
  return (c.halfW ?? RACER_W) * Math.abs(Math.cos(yaw)) + ((c.kind ? KINDS[c.kind].len : CAR.length) / 2 / ROADW) * Math.abs(Math.sin(yaw));
};

/** Out of control: it spins, then rolls to the shoulder and stays there (see `drift` below). */
export function wreckCar(c, spin, vx) {
  c.wreck ??= { yaw: 0, spin: 0, vx: 0, t: 0, side: 0, turned: false };
  Object.assign(c.wreck, { spin: spin / Math.sqrt(weigh(c.kind)), vx, t: 0 });
  c.signal = 0; c.braking = false;
}

/**
 * A wreck moves by what is left of its momentum, and always ends up on the
 * shoulder with its nose along the road: whatever happened, the lanes are free
 * again two seconds later. `hurry`: it is part of a pile that closes the road.
 */
const PARKED = 1.3;
export function driftOff(c, dt, cars) {
  const w = c.wreck, out = Math.abs(c.x) >= PARKED - 0.02;
  w.t += dt;
  if (!w.side) {                                       // the nearer edge, or where the last one stands so that the other side stays free
    const mate = cars.find((o) => o !== c && o.wreck?.side && Math.abs(o.x) > 1.1 && Math.abs(o.z - c.z) < 3000);
    w.side = mate?.wreck.side ?? (Math.sign(c.x + w.vx * 0.3) || 1);
    if (closedLane(c.z, 0.66 * w.side, 60)) w.side = -w.side;
  }
  // two deep in front of its shoulder: over to the other one
  if (w.t > 0.4 && !w.turned && !out && cars.some((o) => o !== c && o.wreck && Math.abs(o.z - c.z) < 1500 && o.x * w.side > c.x * w.side + 0.3 && o.x * w.side < PARKED - 0.05)) {
    w.turned = true;
    if (!closedLane(c.z, -0.66 * w.side, 60)) w.side = -w.side;
  }
  w.spin *= Math.exp(-dt * (w.t < 0.5 ? 1.5 : 5));
  w.yaw += w.spin * dt;
  if (w.t > 0.5 || w.hurry) w.yaw += (Math.round(w.yaw / Math.PI) * Math.PI - w.yaw) * Math.min(1, dt * (w.hurry ? 9 : 5));
  const want = out ? 0 : w.side * (w.hurry ? 3 : 1.3);
  w.vx += (want - w.vx) * Math.min(1, dt * (w.t > 0.3 || w.hurry ? 6 : 1));
  c.x += clamp(w.vx * dt, -PARKED - c.x, PARKED - c.x);
  // it keeps rolling as long as it is on the lanes
  const roll = out ? 0 : 1300 + (w.t > 0.5 ? 2000 * Math.abs(c.x) : 0);      // side by side: the outer one goes first, the other files in behind it
  c.speed += (roll - c.speed) * (1 - Math.exp(-dt * (out ? 4 : c.speed > roll ? 1.6 : 4)));
  w.hurry = false;
}

function overlap(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (Math.abs(dz) > a.far + b.far || Math.abs(dx) > a.far + b.far) return null;
  let least = Infinity, nx = 0, nz = 0;
  for (const q of [a, b]) for (const [ax, az] of [[-q.sin, q.cos], [q.cos, q.sin]]) {
    const ext = (p) => p.hl * Math.abs(-p.sin * ax + p.cos * az) + p.hw * Math.abs(p.cos * ax + p.sin * az);
    const at = dx * ax + dz * az, d = ext(a) + ext(b) - Math.abs(at);
    if (d <= 0) return null;
    if (d < least) { least = d; const s = Math.sign(at) || 1; nx = ax * s; nz = az * s; }
  }
  // only a corner caught: slide off sideways instead of pushing the other one down the road
  const wide = (p) => p.hw * Math.abs(p.cos) + p.hl * Math.abs(p.sin), over = wide(a) + wide(b) - Math.abs(dx);
  if (Math.abs(nz) > 0.7 && over < 0.8 * Math.min(a.hw, b.hw)) return { d: over, nx: Math.sign(dx) || 1, nz: 0 };
  return { d: least, nx, nz };
}

/** How high a car thrown by a power is right now. */
export const tossY = ({ t, T, h }) => { const up = Math.min(t / T, 1); return 4 * up * (1 - up) * h; };
const shape = (b, yaw, len) => { b.sin = Math.sin(yaw); b.cos = Math.cos(yaw); b.hl = len / 2; b.far = Math.hypot(b.hl, b.hw); return b; };

/** Everybody on this stretch of road. */
function bodies(G, wrapDz) {
  const list = [], yaw = G.wreck ? G.wreck.yaw : -(G.steerS * 0.08 + G.vx * 0.045 + G.slip);
  list.push(shape({ me: true, x: G.playerX * ROADW, z: 0, y: G.air?.y ?? 0, h: 760, hw: RACER_W * ROADW, m: 1.3, vx: (G.wreck ? G.wreck.vx : G.vx) * ROADW, vz: G.speed * Z_STRETCH }, yaw, CAR.length));
  for (const r of G.rivals) if (r.dz < NEAR && r.dz > -NEAR) {
    list.push(shape({ r, x: r.x * ROADW, z: r.dz * Z_STRETCH, y: r.toss ? tossY(r.toss) : 0, h: 760, hw: RACER_W * ROADW, m: 1.3, vx: r.vx * ROADW, vz: r.v * Z_STRETCH }, r.yaw, CAR.length));
  }
  for (const c of G.cars) {
    const dz = wrapDz(c.z);
    if (dz > NEAR || dz < -NEAR) continue;
    const f = c.fly, K = KINDS[c.kind], w = c.wreck;
    list.push(shape({
      c, x: c.x * ROADW, z: dz * Z_STRETCH + drawnAhead(c.kind), y: f ? Math.max(f.y, 0) : 0, h: K.h, hw: c.halfW * ROADW, m: weigh(c.kind),
      vx: (f ? f.vx : w ? w.vx : 0) * ROADW, vz: c.speed * Z_STRETCH,
    }, w ? w.yaw : f ? f.spin * f.t : -clamp((c.tx - c.x) * 0.6, -0.12, 0.12) * 0.8, K.len));
  }
  return list.sort((a, b) => a.z - b.z);
}

/**
 * Push apart whoever touches. `onBump(other, force, side)` is told when the
 * player's car was part of it: force = closing speed in game units/s.
 */
export function settle(G, wrapDz, spinOut, onBump) {
  const list = bodies(G, wrapDz);
  for (let round = 0; round < 14; round++) {
    let touched = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (b.z - a.z > a.far + 2400) break;             // sorted: nobody further on reaches back this far (a bus is 2,300 from its middle)
      if (a.y > b.y + b.h * 0.8 || b.y > a.y + a.h * 0.8) continue;
      if (G.air && ((a.me && b.c?.kind === 'ramp') || (b.me && a.c?.kind === 'ramp'))) continue;      // on its way up it
      const hit = overlap(a, b);
      if (!hit) continue;
      touched = true;
      if (round === 0) impulse(G, a, b, hit, spinOut, onBump);
      // the player's car is the origin of z: along the road it is always the other one that gives way
      const ax = 1 / a.m, bx = 1 / b.m, az = a.me ? 0 : ax, bz = b.me ? 0 : bx, d = hit.d + GAP;
      const k = d / (hit.nx * hit.nx * (ax + bx) + hit.nz * hit.nz * (az + bz) + 1e-6);
      const left = move(a, -hit.nx * k * ax, -hit.nz * k * az), right = move(b, hit.nx * k * bx, hit.nz * k * bz);
      if (left) move(b, -left, 0); if (right) move(a, -right, 0);        // one of them has its back to the barrier
    }
    if (!touched) break;
  }
  for (const b of list) if (b.moved) {
    if (b.me) G.playerX = b.x / ROADW;
    else if (b.r) { b.r.x = b.x / ROADW; b.r.dist += b.dz / Z_STRETCH; b.r.dz += b.dz / Z_STRETCH; }
    else { b.c.x = b.x / ROADW; b.c.z += b.dz / Z_STRETCH; }
  }
}

/** Move a body, as far as the barriers let it. @returns how much of dx was left over */
function move(b, dx, dz) {
  const wall = (WALL_IN * ROADW) - b.hw * Math.abs(b.cos) - b.hl * Math.abs(b.sin) * 0.8;
  const x = b.me && Math.abs(b.x) > wall ? b.x + dx : clamp(b.x + dx, Math.min(-wall, b.x), Math.max(wall, b.x)), over = b.x + dx - x;
  b.x = x; b.z += dz; b.dz = (b.dz || 0) + dz; b.moved = true;
  return over;
}

function impulse(G, a, b, hit, spinOut, onBump) {
  const closing = (a.vx - b.vx) * hit.nx + (a.vz - b.vz) * hit.nz;
  if (closing <= 0) return;
  const j = ((1 + BOUNCE) * closing) / (1 / a.m + 1 / b.m), ends = Math.abs(hit.nz) > 0.7;
  for (const [q, s] of [[a, -1], [b, 1]]) {
    const dvx = (s * j * hit.nx) / q.m / ROADW, dvz = (s * j * hit.nz) / q.m / Z_STRETCH;
    if (q.me) {
      G.speed = Math.max(0, G.speed + dvz * (dvz < 0 && G.graceT > 0 ? 0.3 : 1));       // just back on the road: it bulldozes a little
      if (G.wreck) G.wreck.vx += dvx; else G.vx += dvx;
    } else if (q.r) {
      q.r.v = Math.max(0, q.r.v + dvz); q.r.vx += dvx;
      if (ends && closing > HARD * 1.2 && !q.r.spin && !a.me && !b.me && !spinsNear(q.r, G.rivals)) spinOut(q.r, Math.sign(q.x - (q === a ? b : a).x) || 1);
    } else {
      const c = q.c;
      c.speed += dvz;
      if (c.fly) { c.fly.vx += dvx; continue; }
      if (c.wreck) { c.wreck.vx += dvx; continue; }
      if (closing > (ends ? HARD : SWIPE) && c.kind !== 'ramp') wreckCar(c, (Math.sign(q.x - (q === a ? b : a).x) || 1) * rnd(2, 5), dvx);
    }
  }
  if (a.me || b.me) onBump(a.me ? b : a, closing / Z_STRETCH, a.me ? hit.nx : -hit.nx);
}
