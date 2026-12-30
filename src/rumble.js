// The rumble: laps of a circuit without traffic, boxes on the road, and one power
// at a time out of them. Everybody plays by the same rules, the rivals too, and
// every attack can be got out of:
//
//   bolt     follows its target, then stops turning with it: swerve
//   hammer   comes down on a spot up the road: brake and it lands in front
//   oil      lies there to be seen; whoever slides holds the car with the brake
//   shield   takes one hit of anything
//
// Distances along the road are `dist`, game units from the player's place on the grid (see rivals.js).

import { UNITS_PER_M, SEGLEN, clamp, rnd } from './config.js';
import { ZONES, VALLEY } from './levels.js';
import { track } from './track.js';
import { spinOut } from './rivals.js';
import { Snd } from './audio.js';
import * as FX from './fx.js';
import * as UI from './ui.js';
import { setMap } from './minimap.js';
import { t } from './i18n.js';

/* ---------- the circuit ----------
   road: [enter, hold, leave, curve, height] per piece, see addRoad in track.js.
   Once round is one full turn to the right, so that the bay is where it was every
   lap, the heights add up to nothing, and the segments to a multiple of 24. */
export const BAY = {
  road: [
    [60, 60, 40, 0, 0],                                 // the straight past the line
    [30, 70, 30, 6, 0], [30, 40, 30, 0, 50],            // first bend, up to the chicane
    [20, 25, 20, -5, 0], [20, 25, 20, 5, 0],
    [40, 90, 40, 3.93, 60], [60, 110, 60, 0, -90],      // long bend over the top, down the back straight
    [25, 45, 20, 5.5, -20], [20, 50, 30, 6.5, 0],       // a bend that tightens
    [30, 50, 30, -3, 20], [30, 70, 40, 4.5, -20], [20, 40, 20, 0, 0],
  ],
  tunnel: [560, 640],
  cuts: [{ from: 682, to: 918, side: 1 }],
  boxes: [300, 540, 800, 1130],
};
/* The valley: a figure of eight, one bend to the right and one to the left, that
   crosses itself at a right angle. Under the stone bridge along the river, round
   the bay of the fall, through the mountain, and back over the bridge. The lengths
   were solved for (each loop ends exactly where it began), so do not change one alone. */
export const PINES = {
  road: [
    [30, 60, 30, 0, -10],                                // the straight past the line
    [30, 70, 30, 6.3334, -18], [50, 204, 50, 0, 0],      // down to the river, along it and under the bridge
    [30, 70, 30, -5.4708, 14], [20, 70, 20, -1.5, 16],   // round the fall, up through the mountain
    [25, 70, 25, -6.0787, 20], [20, 14, 20, 3.5, 0], [25, 55, 30, -6.0787, 22],
    [40, 184, 40, 0, 0],                                 // over the bridge
    [30, 55, 20, 5.2779, -24], [15, 20, 15, -2.5, 0], [25, 80, 30, 6.3334, -20],
  ],
  tunnel: [694, 782],
  cuts: [{ from: 1262, to: 1478, side: 1 }],
  boxes: [330, 610, 900, 1150, 1520],
  // segments where the one road passes over the other, the river beside the lower one, and who has pitched a tent
  wild: { over: 1211, under: 408, river: { from: 270, to: 536, side: -1 }, camps: [{ seg: 96, lat: 3.9 }, { seg: 352, lat: 4.2 }, { seg: 604, lat: 4.4 }, { seg: 1010, lat: 4.6 }] },
};
/** How loud the river is at this segment, 0..1: a murmur along it, a roar at the fall. */
export const riverNear = ({ from, to }, seg) => 0.3 * clamp((seg - from - 40) / 30, 0, 1) * clamp((to + 12 - seg) / 12, 0, 1) + 0.7 * Math.exp(-Math.abs(seg - to) / 22);
/** What can be chosen: a circuit and its time of day. The road is what counts for the best time, not the light. */
export const RUMBLES = [
  { id: 'R1', circuit: BAY, when: 'dusk', zone: { ...ZONES[2], id: 'Sirkuit Teluk', en: 'Bay Circuit' }, view: 700 },
  { id: 'R2', circuit: PINES, when: 'day', zone: VALLEY.day, view: 330 },
  { id: 'R2', circuit: PINES, when: 'night', zone: VALLEY.night, view: 330 },
];
export const LINE = 80;             // metres from the player's place on the grid to the line: just past the front row
export const LAPS = 3;
const lapSegs = (c) => c.road.reduce((n, [a, b, d]) => n + a + b + d, 0);
export function rumbleRace(level, pick = 0) {
  const { id, circuit, zone } = RUMBLES[pick];
  return {
    id, mode: 'rumble', level, zone, boss: null, seed: 1, circuit,
    len: LINE + (LAPS * lapSegs(circuit) * SEGLEN) / UNITS_PER_M, rivals: 5, stormAt: 0, works: false, cuts: false,
  };
}
export const lapNow = (G) => clamp(Math.floor(((G.distM - LINE) * UNITS_PER_M) / track.length) + 1, 1, LAPS);

/* ---------- the powers ---------- */
export const POWERS = ['bolt', 'oil', 'hammer', 'shield'];
const ROW = [-0.75, -0.25, 0.25, 0.75], REACH = 0.3, BACK_IN = 2.5;      // a row of boxes; how near takes one; seconds until it is back
export const LOCK = 0.7;                                                 // seconds until the bolt stops following
const BOLT = 1.35, BOLT_W = 0.4;                                         // when it strikes, and how far beside it is safe
const HAMMER = 1.25, HAMMER_R = 1350, HAMMER_FAR = 11000;                // when it lands, how far round it hits, how far it can be thrown
const OIL_LIFE = 30, OIL_W = 0.2, SHIELD_T = 10;
const EVEN = 1.03;                                                       // the fastest rival's pace, as a share of what the player's car can do
const ROLL = 0.65;                                                        // seconds a box takes to say what is in it
export const TOSS = 0.95;                                                // seconds a car is in the air after a hit
const PEACE = 8;                                                         // seconds the player is left alone between two attacks

/** Set up a rumble for the grid in G. The rivals' pace follows the car in the garage more than the level: with powers about, a close race is the fun of it. */
export function newRumble(G) {
  G.rivals.forEach((r, i) => { r.pace = 0.25 * r.pace + 0.75 * (EVEN * G.stats.top - 0.02 * i); });
  const { boxes: rows, cuts } = G.race.circuit, boxes = rows.flatMap((seg) => ROW.map((x) => ({ z: seg * SEGLEN, x, gone: 0 })));
  for (const c of cuts) boxes.push({ z: (c.from + 118) * SEGLEN, x: c.side * 2.24, gone: 0 });      // and one for taking the short cut
  setMap(true, G.rivals, LINE);
  return { boxes, oils: [], strikes: [], fx: [], mine: null, rollT: 0, zapT: 0, shieldT: 0, peaceAt: 14, lap: 1, flash: 0, slideT: 0, slideDir: 1, hits: 0 };
}

const me = (G) => G.distM * UNITS_PER_M;
const distOf = (G, c) => (c ? c.dist : me(G)), xOf = (G, c) => (c ? c.x : G.playerX);      // a rival, or null for the player
/** How far ahead of the player a place on the track is, the short way round. */
const ahead = (G, z) => { const d = (((z - G.pos) % track.length) + track.length) % track.length; return d > track.length / 2 ? d - track.length : d; };

/** Something to be seen: drawn by render/rumble.js in the next frame. Without a car it is a place, `dist` along the road. */
function show(G, kind, c, dist = distOf(G, c), x = xOf(G, c)) {
  const list = G.rum.fx;
  list.push({ kind, z: G.pos + dist - me(G), x, v: c === undefined ? 0 : c ? c.v : G.speed });
  if (list.length > 24) list.shift();                       // nobody is looking
}

/** Whoever is furthest back gets the weapons, the leader what keeps others off. */
function draw(place, n) {
  const back = (place - 1) / n, weights = [0.7 + 2 * back, 2 - 1.5 * back, 0.7 + 1.5 * back, 1.6 - 0.8 * back];
  let r = Math.random() * weights.reduce((a, b) => a + b);
  return POWERS[Math.max(0, weights.findIndex((w) => (r -= w) < 0))];
}

/** The car to throw at: the next one ahead, or for whoever leads the one behind. `undefined`: nobody near enough. */
function victim(G, by, far) {
  const from = distOf(G, by), all = [null, ...G.rivals].filter((c) => c !== by && !c?.time);
  const near = all.map((c) => ({ c, d: distOf(G, c) - from })).filter(({ d }) => Math.abs(d) < far).sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
  return (near.find(({ d }) => d > 0) ?? near[0])?.c;
}

/** Use `kind` for `by`. False when there is nobody to use it on. */
function fire(G, by, kind) {
  const R = G.rum;
  if (kind === 'shield') {
    show(G, 'shield', by);
    if (by) by.shieldT = SHIELD_T; else { G.shield = true; R.shieldT = SHIELD_T; UI.setShield(true); Snd.shield(); }
    return true;
  }
  if (kind === 'oil') {
    const gap = distOf(G, by) - 1300 - me(G);
    if (by && gap > -1000 && gap < 5000) return false;         // not right in front of the player's nose: it has to be seen first
    R.oils.push({ z: (((G.pos + gap) % track.length) + track.length) % track.length, x: xOf(G, by), by, t: 0, wary: G.rivals.map(() => Math.random() < 0.6) });
    show(G, 'splash', undefined, me(G) + gap, xOf(G, by));
    if (!by) Snd.oil();
    return true;
  }
  const target = victim(G, by, kind === 'bolt' ? 40000 : HAMMER_FAR);
  if (target === undefined) return false;
  if (target === null) {
    if (G.raceT < R.peaceAt || G.graceT > 0) return false;
    R.peaceAt = G.raceT + PEACE;
    FX.pop(t(kind === 'bolt' ? 'boltComing' : 'hammerComing'), 0.34, '#ff6a4d', 1.7); Snd.warn();
  } else if (target.power === 'shield' && Math.random() < 0.6) { target.power = null; target.shieldT = 3; }
  const v = target ? target.v : G.speed;
  show(G, 'throw', by);
  R.strikes.push({ kind, by, target, t: 0, land: kind === 'bolt' ? BOLT : HAMMER, x: clamp(xOf(G, target), -2.6, 2.6), dist: distOf(G, target) + (kind === 'hammer' ? v * HAMMER : 0), done: false });
  return true;
}

export function usePower(G) {
  const R = G.rum, kind = R.mine;
  if (R.rollT > 0) return;                                   // the box has not made up its mind
  if (!kind) { Snd.empty(); return; }
  if (!fire(G, null, kind)) { FX.pop(t('noTarget'), 0.45, '#cfd6e6', 1.1); return; }
  R.mine = null; UI.setPower(null);
}

/** It lands on somebody. `hurt(side, keep, seconds)` wrecks the player's car. */
function hit(G, c, kind, by, hurt) {
  const R = G.rum, side = Math.random() < 0.5 ? -1 : 1;
  if (!c) {
    if (G.graceT > 0) return;
    if (G.shield) { G.shield = false; UI.setShield(false); G.graceT = 0.6; show(G, 'block', null); FX.ring('#7fe9ff'); Snd.block(); FX.pop(t('blocked'), 0.42, '#00f5ff', 1.3); return; }
    if (kind === 'oil') { R.slideT = 1.5; R.slideDir = side; G.stat.cleanM = G.distM; FX.pop(t('sliding'), 0.42, '#ffb020', 1.3); return; }
    FX.pop(t(kind === 'bolt' ? 'boltHit' : 'hammerHit').replace('{name}', by.name), 0.42, '#ff6a4d', 1.3);
    if (kind === 'bolt') R.zapT = 1.1;
    hurt(side, kind === 'bolt' ? 0.55 : 0.45, kind === 'bolt' ? 0.75 : 1, kind === 'bolt' ? 500 : 1250);
    UI.flash(0.25);
    return;
  }
  if (c.shieldT > 0) { c.shieldT = 0; show(G, 'block', c); if (!by) { Snd.block(); FX.pop(t('blockedBy').replace('{name}', c.name), 0.42, '#9fe8ff', 1.2); } return; }
  if (!c.spin) spinOut(c, side);
  c.v *= kind === 'oil' ? 0.75 : 0.55;
  if (kind !== 'oil') c.toss = { t: 0, h: kind === 'bolt' ? 800 : 2100, roll: kind === 'bolt' ? 0 : side };
  if (kind === 'bolt') c.zapT = 1.4;
  if (by) return;
  if (Math.abs(c.dz) < 12000) G.hitstopT = 0.12;             // a blink of slow motion to enjoy it
  R.hits++; G.stat.down++; G.nmScore += 500;
  FX.pop(t('gotThem').replace('{name}', c.name) + ' +500', 0.42, '#ffd23f', 1.4);
}

/** The steering as the car obeys it: hardly at all on oil, sooner again with the brake on. */
export function slide(G, dt, steer, brake) {
  const R = G.rum;
  if (!R || R.slideT <= 0) { G.wiggle = 0; return steer; }
  R.slideT -= dt * (brake ? 3 : 1);
  G.speed -= G.speed * 0.3 * dt;
  const sway = R.slideDir * Math.sin(R.slideT * 9);
  G.wiggle = sway * 0.5 * clamp(R.slideT * 2, 0, 1);
  return clamp(steer * 0.3 + sway * 0.9, -1, 1);
}

export function updateRumble(G, dt, hurt) {
  const R = G.rum, cars = [null, ...G.rivals], here = me(G), order = cars.map((c) => distOf(G, c)).sort((a, b) => b - a);
  const lap = lapNow(G);
  if (lap !== R.lap) {
    R.lap = lap;
    for (const c of track.cuts) c.told = false;
    FX.pop(lap === LAPS ? t('lastLap') : t('lap').replace('{n}', lap + '/' + LAPS), 0.36, lap === LAPS ? '#ffd23f' : '#ffffff', 1.9); FX.ring(lap === LAPS ? '#ffd23f' : '#ffffff'); Snd.bottle();
  }
  R.flash = Math.max(0, R.flash - dt * 2.2); R.zapT = Math.max(0, R.zapT - dt);
  if (R.rollT > 0) {                                         // the button runs through the powers and stops at ours
    R.rollT -= dt;
    if (R.rollT > 0) UI.rollPower(POWERS[Math.floor(R.rollT * 15) % POWERS.length]);
    else if (R.mine) { UI.setPower(R.mine); Snd.shield(); FX.pop(t('pw_' + R.mine), 0.46, '#ffd23f', 1.3); }
  }
  if (R.shieldT > 0 && (R.shieldT -= dt) <= 0 && G.shield) { G.shield = false; UI.setShield(false); }

  for (const b of R.boxes) {
    if (b.gone > 0) { b.gone -= dt; continue; }
    const at = here + ahead(G, b.z);
    for (const c of cars) {
      const d = at - distOf(G, c), v = c ? c.v : G.speed;
      if (d > 280 || d < -100 - v * dt || Math.abs(xOf(G, c) - b.x) > REACH || c?.time || (c ? c.power : R.mine)) continue;
      b.gone = BACK_IN; show(G, 'box', undefined, at, b.x);
      const kind = draw(1 + order.indexOf(distOf(G, c)), G.rivals.length);
      if (c) { c.power = kind; c.powerIn = rnd(1.5, 6); c.tries = 0; } else {
        R.mine = kind; R.rollT = ROLL; Snd.bottle();
      }
      break;
    }
  }

  for (const r of G.rivals) {
    if (r.shieldT > 0) r.shieldT -= dt;
    if (r.zapT > 0) r.zapT -= dt;
    if (r.toss && (r.toss.t += dt) > TOSS) { r.toss = null; show(G, 'land', r); }
    if (!r.power || r.spin || r.time || (r.powerIn -= dt) > 0) continue;
    if (fire(G, r, r.power) || ++r.tries > 8) r.power = null; else r.powerIn = 1;
  }

  for (const o of R.oils) {
    o.t += dt;
    const at = here + ahead(G, o.z);
    for (const c of cars) {
      const d = at - distOf(G, c), v = c ? c.v : G.speed;
      if (o.t > OIL_LIFE || (c === o.by && o.t < 2) || d > 250 || d < -250 - v * dt || Math.abs(xOf(G, c) - o.x) > OIL_W + 0.18 || (!c && G.air)) continue;
      show(G, 'splash', undefined, at, o.x); hit(G, c, 'oil', o.by, hurt); o.t = Infinity;
    }
  }
  R.oils = R.oils.filter((o) => o.t < OIL_LIFE);

  for (const s of R.strikes) {
    s.t += dt;
    if (s.kind === 'bolt') { s.dist = distOf(G, s.target); if (s.t < LOCK) s.x = xOf(G, s.target); }
    if (s.done || s.t < s.land) continue;
    s.done = true; show(G, s.kind, undefined, s.dist, s.x);
    const near = clamp(1 - Math.abs(s.dist - here) / 40000, 0, 1), pan = clamp(s.x - G.playerX, -1, 1) * 0.5;
    let safe = !s.target;                                       // it was meant for the player, who is still out from under it
    if (s.kind === 'bolt') {
      Snd.thunder(near, pan); R.flash = 0.5 * near;
      if (Math.abs(xOf(G, s.target) - s.x) < BOLT_W) { safe = false; hit(G, s.target, 'bolt', s.by, hurt); }
    } else {
      Snd.anvil(near, pan); G.shake = Math.max(G.shake, 16 * near ** 4);
      for (const c of cars) if (c !== s.by && Math.abs(distOf(G, c) - s.dist) < HAMMER_R && Math.abs(xOf(G, c) - s.x) < 0.8) { if (!c) safe = false; hit(G, c, 'hammer', s.by, hurt); }
    }
    if (safe) FX.pop(t('dodged'), 0.42, '#06ffa5', 1.3);
  }
  R.strikes = R.strikes.filter((s) => s.t < s.land + 0.7);
  const coming = R.strikes.find((s) => !s.target && !s.done);
  UI.setAlert(!coming ? '' : coming.kind === 'bolt' && coming.t > LOCK ? 'locked' : coming.kind);
}
