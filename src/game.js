// Game rules: the race (grid, rivals, finish, prize), traffic, pickups, speed,
// style points, state machine. Steering, gearbox and drift are in drive.js, the
// other drivers in rivals.js, everything that gets harder in levels.js. The
// renderer only ever reads this state.

import { SEGLEN, ROADW, LANE_X, UNITS_PER_M, CAR_COLORS, KINDS, rnd, clamp } from './config.js';
import { track, buildTrack, findSegment, sideLimits, closedLane } from './track.js';
import { Snd } from './audio.js';
import { input, steerAxis, gasHeld, boostHeld, brakeHeld, powerHeld } from './input.js';
import { drive, newDrive, slippery } from './drive.js';
import { newRivals, updateRivals, spinOut, touching, placeOf, talkAfter, BUMP } from './rivals.js';
import { settle, spanOf, wreckCar, driftOff } from './solid.js';
import { save, store, statsOf, settleJobs, winBoss, owns, partLevel, chosenCar, chooseCar, undress, addStars, streakShare, STAR_SHARE, noteTry, meet } from './save.js';
import * as UI from './ui.js';
import { openDay } from './dayboard.js';
import * as FX from './fx.js';
import { setMap, updateMap } from './minimap.js';
import { t, LANG } from './i18n.js';
import { difficulty, prize, PODIUM } from './levels.js';
import { raceOf, zoneNow, KO_FIRST, KO_EVERY, CHECKPOINT, MEDAL, legTime, stakeOf, DAILY_TANK, dailyPay } from './races.js';
import { newRumble, updateRumble, usePower, slide, lapNow, LAPS, riverNear, RUMBLES, CUP } from './rumble.js';
import { cupScore, leaveCup, cupRun, picked, STAGES } from './cup.js';
import { stage } from './attract.js';
import { newTrace, trace, loadGhost, saveGhost, ghostTime } from './ghost.js';
import { CARS } from './cars.js';

export const ST = { MENU: 0, COUNT: 1, PLAY: 2, CRASH: 3, OVER: 4, PAUSE: 5, ARRIVE: 6 };

export const G = {
  state: ST.MENU, prevState: ST.MENU,
  side: 'home',                     // the title screen: still to choose, or on the side of the 'race' or the 'rumble'
  pos: 0, playerX: 0, speed: 0, ...newDrive(), wreck: null, bumpT: 0, knock: 0,
  distM: 0, coinCount: 0, nearMisses: 0, nmScore: 0,
  combo: 0, comboT: 0, maxCombo: 0,
  nitro: 0, shotT: 0, boosting: false, shield: false,      // nitro: bottles left, the last one may be part full
  rivals: [], place: 1, raceT: 0, finishT: 0, raceLen: 4000,
  race: null, storm: false, tank: 0,       // which race (races.js); the rain has broken; bottles this car can hold
  clock: 0, cp: 1, koT: 0, stake: 0,       // seconds left and the next checkpoint; seconds to the next knockout; money on the duel
  ghost: null, trace: null,                // the best run so far, and this one being noted down
  rank: 1, failed: false, title: '',       // how it ended: the place that is paid for, out of time, and the headline
  calmT: 0,                         // thinner traffic for a while after a wreck
  draft: 0, rampT: 0, jumped: 0,
  crashT: 0, crashFor: 1, shake: 0, t: 0, hitstopT: 0,
  countT: 0, lastCount: 0, held: false, gasHeld: false, launch: false, idleT: 0,
  topKmh: 0, kmh: 0, pickupT: 8,
  offroad: false, braking: false,
  cars: [], coins: [], pickups: [],
  stat: {}, stats: null,
  level: 1, diff: difficulty(1, 0),
  rum: null, wiggle: 0, powerKey: false,   // the rumble (rumble.js), the car's yaw on oil, and whether its button was down
  fever: 0, graceT: 0, oncomingT: 0, coinRun: 0, coinRunT: 0,
  bestLevel: +localStorage.getItem('vr_bestlevel') || 1,      // the highest level open
  car: 0,
};

G.level = G.bestLevel;
G.race = raceOf(G.level);
const myCar = () => CARS.indexOf(chosenCar());
G.car = myCar();
G.stats = statsOf(CARS[G.car]);
Snd.setCar(CARS[G.car].id);

const FEVER_T = 4;        // seconds of overdrive after a full ×8 combo
let driftTipAt = 0;       // metres until the drift hint shows again; twice in a race is enough
const PHOTO = 0.25;       // seconds between two cars at the line that make it a photo finish
const COMBO_T = 4;        // seconds to land the next near miss
const SHOT_T = 1.8;       // seconds one nitro bottle lasts; once opened it cannot be shut
const COIN = 2;           // money per coin
const GRID_X = -0.42;     // the player's place on the grid: last row, left

/** Nitro is fitted in the garage and only comes back through bold driving, never by itself. */
function addNitro(bottles) {
  const before = Math.floor(G.nitro);
  G.nitro = Math.min(G.tank, G.nitro + bottles);
  if (Math.floor(G.nitro) > before) Snd.bottle();
}

/** The road at progress p of this race; on a circuit it belongs to the racers alone. */
const road = (race, p) => ({ ...difficulty(race.level, p), ...(race.mode === 'rumble' && { cars: 0, oncomingEvery: 0, rampEvery: 0 }) });

export function maxSpeed() { return G.diff.speed * G.stats.top * (G.boosting ? 1.45 : G.rum?.hunt || 1); }

/* ---------- spawning ---------- */
export function wrapDz(z) {
  let dz = z - G.pos;
  if (dz < -track.length / 2) dz += track.length;
  if (dz > track.length / 2) dz -= track.length;
  return dz;
}
/** Signed distance from track position a to b, game units. */
function gap(a, b) {
  let d = b - a;
  if (d < -track.length / 2) d += track.length;
  if (d > track.length / 2) d -= track.length;
  return d;
}
function laneBusy(z, lx, self) {
  if (closedLane(z, lx, 12)) return true;
  for (const c of G.cars) if (c !== self && !c.fly && Math.abs(gap(c.z, z)) < SEGLEN * 9 && Math.abs(c.x - lx) < 0.5) return true;
  for (const r of G.rivals) if (Math.abs(gap((G.pos + r.dz + track.length) % track.length, z)) < SEGLEN * 7 && Math.abs(r.x - lx) < 0.5) return true;
  return false;
}
const anyLane = () => LANE_X[(Math.random() * 3) | 0];

const everyday = Object.keys(KINDS).filter((k) => KINDS[k].often).flatMap((k) => Array(KINDS[k].often).fill(k));
const rescue = Object.keys(KINDS).filter((k) => KINDS[k].rescue);
const pick = (list) => list[(Math.random() * list.length) | 0];
/** What the car is: sets its size and paint. */
function dress(c, kind) {
  c.kind = kind; c.halfW = KINDS[kind].halfW;
  c.color = KINDS[kind].color ?? pick(CAR_COLORS);
  // the visible car is longer than the crash window: how far back it still has a flank
  c.tail = ((2600 + KINDS[kind].len) / 600 - 1.4) * 0.85 * SEGLEN;
}

/** (Re)enter a car into traffic, by default somewhere past the visible road. */
let lastPlaced = null;
function placeCar(c, zMin = SEGLEN * 185, zMax = SEGLEN * 400) {
  const D = G.diff;
  const mate = lastPlaced;
  const beside = mate && mate !== c && !mate.fly && Math.random() < D.convoy && wrapDz(mate.z) > SEGLEN * 185 ? LANE_X.find((l) => !laneBusy(mate.z, l)) : undefined;
  const convoy = beside !== undefined;
  let z, lx;
  if (convoy) {                       // side by side with the previous car
    z = mate.z;
    lx = beside;
  } else {
    for (let i = 0; i < 24; i++) { z = (G.pos + rnd(zMin, zMax)) % track.length; lx = anyLane(); if (!laneBusy(z, lx)) break; }
  }
  if (closedLane(z, lx, 12)) lx = 0;
  const truck = Math.random() < D.truck, called = !truck && !convoy && Math.random() < D.rescue && !G.cars.some((o) => KINDS[o.kind]?.rescue);
  Object.assign(c, {
    z, x: lx, tx: lx,
    cruise: convoy ? mate.cruise : D.speed * rnd(0.40, 0.58) * (truck ? 0.75 : called ? 1.25 : 1),
    passed: false, along: false, grazed: false, wreck: null, braking: false, changeT: rnd(2, 7), signal: 0, blink: 0, yieldT: 0, fly: null, wobble: Math.random() * 6.28,
  });
  dress(c, truck ? pick(['truck', 'truck', 'bus']) : pick(called ? rescue : everyday));
  c.speed = c.cruise;
  lastPlaced = convoy ? null : c;     // pairs only, never a wall of three
  return c;
}
function spawnOncoming() {
  const lx = G.diff.oncomingAnyLane ? anyLane() : LANE_X[2];
  if (closedLane(G.pos, lx, 340)) return;               // it would have to come through the road works
  const v = -G.diff.speed * 0.3;
  G.cars.push({
    z: (G.pos + SEGLEN * 330) % track.length, x: lx, tx: lx, oncoming: true,
    cruise: v, speed: v, passed: false, grazed: false, signal: 0, blink: 0, yieldT: 0, fly: null, wobble: 0,
  });
  dress(G.cars[G.cars.length - 1], 'sedan');
  FX.pop('⚠ ' + t('wrongWay') + ' ⚠', 0.34, '#ff5a4d', 1.3);
  Snd.warn();
}

/** A car carrier with its ramp down: drive up it and over the traffic. */
function spawnRamp() {
  const z = (G.pos + SEGLEN * 230) % track.length, lx = LANE_X.find((l) => !laneBusy(z, l));
  if (lx === undefined) return;
  const c = placeCar({});
  Object.assign(c, { z, x: lx, tx: lx, cruise: G.diff.speed * 0.4, speed: G.diff.speed * 0.4, changeT: Infinity, extra: true });
  dress(c, 'ramp');
  G.cars.push(c);
  lastPlaced = null;
}

/**
 * Never let traffic close the whole road. Cars that will reach the player
 * within `slack` seconds of each other form a group; if no gap wide enough to
 * drive through is left between them, the last ordinary car of the group
 * speeds up, which delays its arrival and opens the gap. Wrecks and rivals in a
 * spin count too; a wreck that is in the way rolls off the road faster.
 * What is abreast right now is a group as well, however differently it moves: a
 * rival spinning past a wreck used to close the road with nobody told to clear it.
 */
const ABREAST = 1300;     // game units between two that leave no way through on the slant
const MIN_GAP = 0.18;     // lane units of clear steering room
function freeRoom(group, z) {
  const blocks = group.map(({ c }) => [c.x - spanOf(c) - 0.28, c.x + spanOf(c) + 0.28]);
  for (const l of [LANE_X[0], LANE_X[2]]) if (closedLane(z, l, 4)) blocks.push([l - 0.57, l + 0.57]);
  blocks.sort((a, b) => a[0] - b[0]);
  let at = -1.05, best = 0;
  for (const [l, r] of blocks) { best = Math.max(best, l - at); at = Math.max(at, r); }
  return Math.max(best, 1.05 - at);
}
function keepRoadOpen() {
  const vp = Math.max(G.speed, G.diff.speed * 0.6);
  const due = [];
  for (const c of G.cars) {
    const dz = wrapDz(c.z);
    if (c.fly || dz < 0 || dz > SEGLEN * 190) continue;
    due.push({ c, dz, at: dz / Math.max(vp - c.speed, 500) });
  }
  for (const r of G.rivals) if (r.spin && r.dz > 0 && r.dz < SEGLEN * 190) due.push({ c: r, dz: r.dz, at: r.dz / Math.max(vp - r.v, 500) });
  due.sort((a, b) => a.at - b.at);
  for (let i = 0; i < due.length; i++) {
    const first = due[i], group = due.filter((o, j) => (j >= i && o.at - first.at < G.diff.slack) || ((first.c.wreck || first.c.spin) && Math.abs(o.dz - first.dz) < ABREAST));
    if (group.length < 2 || freeRoom(group, (G.pos + vp * due[i].at) % track.length) >= MIN_GAP) continue;
    for (const { c } of group) if (c.wreck) c.wreck.hurry = true; else if (c.spin) { c.spin.t = Math.max(c.spin.t, 1); c.spin.aside = true; }      // a rival catches its spin at once
    const last = group.findLast(({ c }) => c.kind && c.kind !== 'ramp' && !c.oncoming && !c.wreck);
    if (last) last.c.yieldT = 0.4;
  }
}

function flyCar(c, dt) {
  const f = c.fly;
  f.t += dt; f.y += f.vy * dt; f.vy -= 9000 * dt; c.x = clamp(c.x + f.vx * dt, -1.3, 1.3);
  c.z = (c.z + c.speed * dt) % track.length;
  if (f.y <= 0 && f.vy < 0) { c.fly = null; wreckCar(c, f.spin * 0.4, f.vx * 0.4); c.wreck.yaw = f.spin * f.t; }      // down again, and out of the race
}

function driveCar(c, dt) {
  const D = G.diff;
  if (c.wreck) { driftOff(c, dt, G.cars); c.z = (c.z + c.speed * dt + track.length) % track.length; return; }
  if (!c.oncoming) {
    /* speed: hold the cruise, tuck in behind a slower car, or hurry to open a gap */
    let want = c.cruise;
    if (c.yieldT > 0) { c.yieldT -= dt; want = Math.max(want, D.speed * 0.72); }
    let dodge = false, round = false;      // out of the way at any price; round a wreck as soon as there is room
    for (const o of G.cars) {
      if (o === c || o.fly || Math.abs(o.x - c.x) > 0.5) continue;
      const g = gap(c.z, o.z);
      if (o.oncoming && !o.wreck) { if (g > 0 && g < SEGLEN * 75) dodge = true; }
      else if (o.wreck && g > 0 && g < SEGLEN * 45) { round = true; want = Math.min(want, Math.max(o.speed, 0) + Math.max(g - SEGLEN * 8, 0) * 1.2); }
      else if (g > 0 && g < SEGLEN * 8) want = Math.min(want, o.speed * (g < SEGLEN * 6 ? 0.92 : 1));
    }
    if (closedLane(c.z, c.x, 60)) {        // road works ahead: out of this lane, or wait until there is room
      const w = track.works.find((o) => Math.abs(o.lane - c.x) < 0.4 && gap(c.z, o.to * SEGLEN) > 0), room = gap(c.z, w.from * SEGLEN) - SEGLEN * 9;
      dodge = !laneBusy(c.z, 0, c) && !closedLane(c.z, 0, 12);
      want = Math.min(want, Math.max(room * 0.6, dodge ? 400 : 0));      // no speeding up before it is out of the lane
      if (dodge && c.tx) { c.tx = 0; c.signal = 0; c.changeT = rnd(2.5, 7); c.blink = -Math.sign(w.lane); }
    }
    c.braking = want < c.speed * 0.93;
    c.speed += (want - c.speed) * Math.min(1, dt * 2.5);

    /* lane changes are always announced with a blinker */
    const settled = Math.abs(c.tx - c.x) < 0.02;
    const beside = LANE_X.filter((l) => Math.abs(l - c.tx) > 0.1 && Math.abs(l - c.tx) < 0.7);
    const free = (dodge || round) && settled ? beside.find((l) => !laneBusy(c.z, l) && !closedLane(c.z, l, 12)) : undefined;
    if (free !== undefined || (dodge && settled)) {
      c.tx = free ?? beside[0];
      c.signal = 0; c.changeT = rnd(2.5, 7); c.blink = Math.sign(c.tx - c.x);
    } else if (c.signal > 0) {
      c.signal -= dt;
      // keep blinking rather than cut across the player's nose
      const dz = wrapDz(c.z);
      const cutsIn = dz > -SEGLEN * 6 && dz < Math.max(G.speed - c.speed, 0) * 0.8 && Math.abs(c.next - G.playerX) < 0.62;
      if (c.signal <= 0 && cutsIn) c.signal = 0.05;
      else if (c.signal <= 0 && !laneBusy(c.z, c.next) && !closedLane(c.z, c.next, 60)) c.tx = c.next;
    } else if (settled) {
      c.changeT -= dt;
      if (c.changeT <= 0) {
        c.changeT = rnd(2.5, 7);
        const opts = beside.filter((l) => !laneBusy(c.z, l) && !closedLane(c.z, l, 60) && !G.cars.some((o) => o.oncoming && Math.abs(o.x - l) < 0.5));
        if (opts.length && Math.random() < D.laneChange) {
          c.next = opts[(Math.random() * opts.length) | 0];
          c.signal = D.signalT; c.blink = Math.sign(c.next - c.x);
        }
      }
    }
    const rate = dt * (dodge || round ? 0.9 : D.lateral);
    c.x += clamp(c.tx - c.x, -rate, rate);
  }
  c.z += c.speed * dt;
  if (c.z >= track.length) c.z -= track.length;
  if (c.z < 0) c.z += track.length;
}

/**
 * Door to door: the two cars were already side by side when they touched, so
 * it is a shove, not a wreck. Costs speed and the combo, and throws the car
 * back the way it came, which may well be into something worse.
 */
function sideswipe(c) {
  const dir = Math.sign(G.playerX - c.x) || 1;
  G.playerX = c.x + dir * (c.halfW + 0.285);
  G.vx = dir * 1.5;
  c.passed = c.grazed = true;         // no near-miss reward for a hit
  if (G.bumpT > 0) return;
  G.bumpT = 0.3;
  G.speed *= 0.86; G.knock = dir; G.shake = Math.max(G.shake, 9);
  if (G.fever <= 0) { G.combo = 0; G.comboT = 0; UI.setCombo(0); }
  G.stat.cleanM = G.distM;
  Snd.scrape(-dir);
  FX.sparksAt(c.z, (G.playerX + c.x) / 2, 18, -dir);
}

/** Punt a car into the air (overdrive, or the shield taking a hit). */
function launch(c) {
  const dir = Math.sign(c.x - G.playerX) || (Math.random() < 0.5 ? -1 : 1);
  c.fly = { t: 0, y: 0, vy: rnd(4200, 5600), vx: dir * rnd(0.9, 1.6), spin: dir * rnd(5, 9) };
  c.speed = G.speed * 1.12; c.passed = true; c.signal = 0;
  FX.burstAtTrack(c.z, c.x, 22, '255,190,11');
}

/** Off the end of a carrier's ramp. Heights in render units. */
const JUMP = { vy: 5700, g: 9500 };
function jump() {
  G.air = { y: 0, vy: JUMP.vy, t: 0 }; G.jumped = 0; G.drift = 0;
  G.stat.jumps++; G.shake = Math.max(G.shake, 7);
  Snd.jump();
}
function land() {
  G.air = null; G.graceT = Math.max(G.graceT, 0.8);      // whatever is underneath gets shoved, not hit
  G.shake = Math.max(G.shake, 13); G.landed = true;
  const gain = 200 + 150 * G.jumped;
  G.nmScore += gain; addNitro(0.15);
  FX.pop(t('jump') + (G.jumped ? ' ×' + G.jumped : '') + '  +' + gain, 0.44, '#ffffff', 1.5);
  Snd.land();
}

function spawnCoinRow() {
  let li = (Math.random() * 3) | 0;
  const slalom = Math.random() < 0.45;
  let dir = Math.random() < 0.5 ? -1 : 1;
  const startDz = rnd(SEGLEN * 70, SEGLEN * 150);
  const n = 4 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const z = (G.pos + startDz + i * SEGLEN * 2.2) % track.length;
    if (!closedLane(z, LANE_X[li])) G.coins.push({ z, x: LANE_X[li], taken: false, spin: Math.random() * 6.28 });
    if (slalom && i % 2 === 1) { li += dir; if (li < 0 || li > 2) { dir *= -1; li += dir * 2; } }
  }
}
function spawnPickup() {
  const z = (G.pos + rnd(SEGLEN * 90, SEGLEN * 170)) % track.length;
  const lx = LANE_X[(Math.random() * 3) | 0];
  if (laneBusy(z, lx)) return;
  const kind = G.rum || Math.random() < 0.6 ? 'nitro' : 'shield';
  if (kind === 'nitro' && !G.tank) return;       // nowhere to put it
  G.pickups.push({ z, x: lx, kind, taken: false });
}

/* ---------- what stands on the road: cones and boards of road works, crates on a short cut ---------- */
const CUT_GAIN = 1.3;     // metres of race per metre driven on a short cut
function hazards() {
  const near = [];
  for (const o of track.things) {
    const dz = wrapDz(o.z);
    if (o.fly) { if (dz < -SEGLEN * 45) o.fly = null; continue; }      // back in its place for the next lap
    if (dz > -SEGLEN * 45 && dz < SEGLEN * 185) near.push({ o, dz });
  }
  for (const { o, dz } of near) {
    const cone = o.kind === 'cone', swept = G.speed / 40;
    const r = G.rivals.find((c) => Math.abs(c.dz - dz) < 400 && Math.abs(c.x - o.x) < o.halfW + 0.2);
    if (r) { o.fly = { t: G.t, v: r.v, dir: Math.sign(o.x - r.x) || 1 }; if (!cone) r.v *= 0.75; continue; }
    if (G.air || dz > SEGLEN * 1.4 || dz < -SEGLEN * 0.5 - swept || Math.abs(G.playerX - o.x) > o.halfW + 0.26) continue;
    o.fly = { t: G.t, v: G.speed, dir: Math.sign(o.x - G.playerX) || (Math.random() < 0.5 ? -1 : 1) };
    if (cone) { G.speed *= 0.985; G.shake = Math.max(G.shake, 4); Snd.cone(o.fly.dir); continue; }
    Snd.smash(); FX.sparksAt(o.z, o.x, 16, o.fly.dir);
    G.shake = Math.max(G.shake, 13);
    if (G.fever > 0 || G.graceT > 0) continue;
    if (G.shield) { G.shield = false; UI.setShield(false); FX.pop(t('shieldSaved'), 0.42, '#00f5ff', 1.2); continue; }
    G.speed *= 0.6; G.stat.cleanM = G.distM;
    G.combo = 0; G.comboT = 0; UI.setCombo(0);
  }
}
/** Say what is coming up, once. */
function announce() {
  for (const [list, key, color] of [[track.works, 'works', '#ffb020'], [track.cuts, 'shortcut', '#3dffb0']]) for (const w of list) {
    const d = wrapDz(w.from * SEGLEN) / SEGLEN;
    if (w.told || d < 30 || d > 125) continue;
    w.told = true;
    const right = (w.side ?? w.lane) > 0;
    FX.pop(t(key).replace('{side}', t(right ? 'right' : 'left')), 0.34, color, 2);
  }
}

/* ---------- flow ---------- */
/** The title screen, on the side last driven unless told otherwise. */
export function toMenu(side = G.race.mode === 'rumble' ? 'rumble' : 'race') {
  // walking out of a race is losing it: the podiums in a row are over, and money on the table stays there
  if ([ST.PLAY, ST.CRASH].includes(G.state === ST.PAUSE ? G.prevState : G.state) && !['daily', 'rumble'].includes(G.race.mode)) { save.streak = 0; store(); }
  if ([ST.PLAY, ST.CRASH].includes(G.state === ST.PAUSE ? G.prevState : G.state) && G.race.cup !== undefined) leaveCup(G);
  G.state = ST.MENU;
  undress();                                           // only looked at in the garage
  if (!owns(CARS[G.car]) || G.race.mode === 'daily') setCar(myCar());
  G.storm = false; G.ghost = null;
  G.speed = 0; G.wreck = null; G.slip = 0; G.boosting = false; G.shotT = 0; G.shield = false; G.fever = 0; G.coins = []; G.pickups = []; G.air = null; G.wiggle = 0; G.chased = false;
  for (const id of ['overOv', 'pauseOv', 'shopOv', 'dayOv']) UI.show(id, false);
  UI.show('menu', true);
  UI.hudOn(false);
  setScene(side);
  Snd.quiet(false); Snd.stopEngine(); Snd.music('menu');
}

/** Drive behind the title screen where this side belongs: through the city of the level, or on the circuit that is picked. */
export function setScene(side) {
  const circuit = track.circuit;
  G.side = side; G.sideT = G.t;
  G.race = side === 'rumble' ? picked(G.bestLevel, save.rum) : raceOf(G.level);
  if (side === 'rumble' ? circuit !== G.race.circuit : circuit || !track.length) {
    buildTrack(G.race);
    G.pos = side === 'rumble' ? RUMBLES[save.rum === CUP ? STAGES[cupRun(G.bestLevel).i] : save.rum].view * SEGLEN : 0;
  }
  stage(G);
  UI.showMenu(G);
}

/** Take car i out; one that is not paid for is only shown. */
export function setCar(i) {
  bringOut(i);
  if (owns(CARS[i])) chooseCar(CARS[i]);
  UI.showCars(G);
}

function bringOut(i, fitted) {
  G.car = i;
  undress();
  G.stats = statsOf(CARS[i], fitted);
  Snd.setCar(CARS[i].id);
}
/** The race of the day: everybody gets the same car as it left the factory, plus two bottles. */
const lent = (id) => (id === 'tank' ? DAILY_TANK : 0);
export function showDaily(race) { G.race = race; bringOut(CARS.findIndex((c) => c.id === race.car), lent); }

/** Choose which race to drive next, among the levels already open. */
export function setLevel(level) {
  G.level = clamp(level, 1, G.bestLevel); G.race = raceOf(G.level);
  if (G.state === ST.MENU) setScene(G.side === 'home' ? 'home' : 'race');
}

const newStat = () => ({ near: 0, tight: 0, coins: 0, drift: 0, jumps: 0, sling: 0, over: 0, down: 0, fever: 0, clean: 0, first: 0, cleanM: 0, wrecks: 0 });

export function newGame(race = raceOf(G.level)) {
  const daily = race.mode === 'daily', clock = race.mode === 'clock', rumble = race.mode === 'rumble';
  if (daily) showDaily(race); else if (!owns(CARS[G.car])) setCar(myCar());
  G.race = race; G.storm = false;
  buildTrack(race);
  G.cars = []; G.coins = []; G.pickups = [];
  FX.clearFx();
  G.pos = 0; G.playerX = GRID_X; G.speed = 0; Object.assign(G, newDrive()); G.wreck = null; G.bumpT = 0; G.knock = 0; driftTipAt = 0;
  G.distM = 0; G.raceLen = race.len; G.raceT = 0;
  G.rivals = newRivals(race); G.place = race.rivals + 1; G.failed = false; G.rank = 1;
  G.stats = statsOf(CARS[G.car], daily ? lent : undefined); G.stat = newStat();
  G.rum = rumble ? newRumble(G) : null; G.wiggle = 0; G.powerKey = true; if (rumble) driftTipAt = Infinity; else setMap(false);
  UI.setPower(null, rumble); UI.setAlert('');
  G.diff = road(race, 0); G.wet = slippery(G);
  G.koT = KO_FIRST; G.cp = 1; G.clock = clock ? legTime(G.diff.speed) + 4 : 0; G.stake = race.mode === 'duel' ? stakeOf(race.level, save.wallet) : 0;
  if (G.stake) { save.wallet -= G.stake; store(); }
  G.trace = newTrace(); G.trace.was[2] = G.playerX; G.ghost = race.mode === 'knockout' || rumble ? null : loadGhost(race.id);
  G.calmT = 0; G.draft = 0; G.rampT = 9;
  G.coinCount = 0; G.nearMisses = 0; G.nmScore = 0;
  G.combo = 0; G.comboT = 0; G.maxCombo = 0;
  G.nitro = G.tank = daily ? DAILY_TANK : partLevel('tank'); G.shotT = 0; G.boosting = false; G.shield = false;
  G.crashT = 0; G.shake = 0; G.hitstopT = 0; G.topKmh = 0; G.kmh = 0; G.pickupT = 8;
  G.offroad = false; G.braking = false; G.held = G.gasHeld = true; G.launch = false; G.idleT = 0;
  input.aheadX = input.mouseX;
  G.fever = 0; G.graceT = 0; G.oncomingT = 6; G.coinRun = 0; G.coinRunT = 0;
  lastPlaced = null;
  for (let i = 0; i < G.diff.cars; i++) G.cars.push(placeCar({}, SEGLEN * 110, SEGLEN * 400));
  for (let i = 0; i < 4; i++) spawnCoinRow();
  for (const id of ['menu', 'overOv', 'pauseOv', 'shopOv', 'dayOv']) UI.show(id, false);
  UI.hudOn(true);
  UI.setCombo(0); UI.setShield(false); UI.setFever(false);
  UI.levelBanner(race, G.stake);
  if ('ontouchstart' in window) UI.show('touchHint', true);
  G.countT = 3.0; G.lastCount = 4;
  G.state = ST.COUNT;
  hud();
  Snd.ensure();
  Snd.startEngine(G.rivals, !!track.wild); Snd.music('race', race.level);
}

/** Is somebody about to come past? Close behind us, or there within moments; once seen, kept in sight a little longer. */
function chased() {
  if (G.rum?.lookT > 0) return true;                 // our oil is back there
  if (![ST.PLAY, ST.CRASH, ST.PAUSE].includes(G.state)) return false;
  const more = G.chased ? 1.5 : 1;
  return G.rivals.some((r) => { const gap = -r.dz; return !r.out && gap > 0 && (gap < 2800 * more || (gap < 7000 * more && gap < (r.v - G.speed) * 2.5 * more)); });
}

const raceProgress = () => clamp(G.race.mode === 'knockout' ? G.raceT / (KO_FIRST + KO_EVERY * (G.rivals.length - 1)) : G.distM / G.raceLen, 0, 1);
const running = () => G.rivals.filter((r) => !r.out);

/** The part of the rules only some races have. True when the race, or this drive, ended there. */
function rules(dt) {
  const R = G.race;
  trace(G.trace, G.raceT, G.distM, G.playerX);
  if (R.stormAt && !G.storm && raceProgress() >= R.stormAt) { G.storm = true; FX.pop(t('storm'), 0.34, '#8fd0ff', 2); }
  if (R.mode === 'rumble') {
    const was = G.state, press = powerHeld();
    if (press && !G.powerKey && was === ST.PLAY) usePower(G);
    G.powerKey = press;
    updateRumble(G, dt, struck);
    return G.state !== was;
  }
  if (R.mode === 'knockout') {
    const before = Math.ceil(G.koT);
    G.koT -= dt;
    if (G.koT > 0) { if (Math.ceil(G.koT) < before && before <= 6 && G.place > running().length) Snd.count(); return false; }
    G.koT += KO_EVERY;
    if (G.place > running().length) { finish(); return true; }
    const last = running().reduce((a, r) => (r.dist < a.dist ? r : a));
    last.out = G.raceT;
    FX.pop(t('koOut').replace('{name}', last.name), 0.36, '#ffb020', 1.8); Snd.shield();
    if (!running().length) { finish(); return true; }
  } else if (R.mode === 'clock') {
    const before = Math.ceil(G.clock);
    G.clock -= dt;
    if (G.distM >= G.cp * CHECKPOINT && G.cp * CHECKPOINT < G.raceLen) {
      const more = legTime(G.diff.speed);
      G.cp++; G.clock += more; Snd.bottle();
      FX.pop(t('moreTime').replace('{n}', Math.round(more)), 0.36, '#3dffb0', 1.6);
    } else if (Math.ceil(G.clock) < before && before <= 6) Snd.count();
    if (G.clock <= 0) { G.clock = 0; G.failed = true; finish(); return true; }
  }
  return false;
}

/** Across the line: the road ahead empties, the car rolls out, then the result. */
function finish() {
  G.state = ST.ARRIVE; G.arriveT = 3; G.finishT = G.raceT;
  const { mode, boss } = G.race;
  G.place = placeOf(G); G.wreck = null; G.slip = 0;
  // the clock race pays by the seconds left; whoever loses a duel gets no more than the last on a grid
  G.rank = mode === 'clock' ? (G.failed ? 6 : 1 + MEDAL.filter((s) => G.clock < s).length) : mode === 'duel' && G.place > 1 ? 4 : G.place;
  G.beat = !!boss && !G.rivals.find((r) => r.boss).time;
  if (!G.failed && mode !== 'knockout' && mode !== 'rumble' && !(G.ghost?.time <= G.finishT)) saveGhost(G.race.id, CARS[G.car].id, G.finishT, G.trace);
  G.title = G.failed ? t('timeUp') : mode === 'clock' ? t(['gold', 'silver', 'bronze'][G.rank - 1]) : mode === 'daily' ? t('dayDone')
    : G.place === 1 ? t('won') : mode === 'duel' ? t('duelLost') : t(mode === 'knockout' ? 'knockedOut' : 'placed').replace('{n}', G.place);
  G.air = null; G.boosting = false; G.shotT = 0; G.fever = 0; G.drift = 0; G.wiggle = 0;
  if (G.rum) { Object.assign(G.rum, { strikes: [], twists: [], flash: 0 }); Snd.setTwister(0); }
  G.cars = G.cars.filter((c) => wrapDz(c.z) < 0);
  G.coins = []; G.pickups = [];
  UI.setFever(false); UI.setCombo(0); UI.hudOn(false);
  FX.pop(G.title, 0.36, G.rank <= PODIUM ? '#ffd23f' : '#ffffff', 2.6);
  // a photo finish: whoever crosses within a blink of us is shown in slow motion, with the gap
  const gap = Math.min(...running().map((r) => Math.abs(r.dz))) / Math.max(G.speed, 1);
  if (gap < PHOTO && !G.failed && mode !== 'knockout') { G.hitstopT = 1.1; FX.pop(t('photo').replace('{n}', gap.toFixed(2).replace('.', LANG === 'en' ? '.' : ',')), 0.5, '#8ffcff', 2.6); }
  if (G.rank <= PODIUM) { FX.celebrate(); Snd.fireworks(); }
  Snd.finish(G.rank <= PODIUM); Snd.music('end');
}

/** Bank the race: prize, stake, style, coins, jobs, best time, the champion's car, the next level. */
function result() {
  G.state = ST.OVER;
  Snd.stopEngine();
  G.stat.near = G.nearMisses; G.stat.coins = G.coinCount; G.stat.first = G.place === 1 ? 1 : 0;
  G.stat.clean = Math.max(G.stat.clean, G.distM - G.stat.cleanM);
  const { mode, boss, id, day } = G.race, daily = mode === 'daily', ladder = !daily && mode !== 'rumble', fresh = daily && save.daily.day !== day;
  const purse = daily ? (fresh ? dailyPay(G.bestLevel) : 0) : prize(G.race.level, G.rank), style = Math.floor(G.nmScore / 100), coins = G.coinCount * COIN;
  const stake = G.place === 1 ? G.stake : -G.stake;
  const passed = mode === 'clock' ? !G.failed : mode === 'duel' ? G.place === 1 : G.place <= PODIUM;
  let streak = 0, stars = 0, starPay = 0;
  if (ladder) {
    save.streak = passed ? save.streak + 1 : 0;
    noteTry(G.level, passed);
    streak = save.streak > 1 ? Math.round(purse * streakShare()) : 0;
    stars = !passed ? 0 : G.rank > 1 ? 1 : G.stat.wrecks ? 2 : 3;      // through; won; won without a wreck
    starPay = Math.round(addStars(G.level, stars) * STAR_SHARE * prize(G.level, 1));
  }
  const extra = streak + starPay;
  save.wallet += purse + (stake > 0 ? 2 * stake : 0) + style + coins + extra;      // ours was already on the table
  const old = daily ? (fresh ? undefined : save.daily.time) : save.best[id], timed = !G.failed && mode !== 'knockout', isBest = timed && (!old || G.finishT < old);
  if (daily) save.daily = { day, time: isBest ? +G.finishT.toFixed(2) : old };
  else if (isBest) save.best[id] = +G.finishT.toFixed(2);
  const won = G.beat ? winBoss(boss) : null;
  if (daily) { store(); openDay(G, { time: G.finishT, isBest, purse, style, coins, trace: G.trace }); return; }
  const jobs = settleJobs(G.stat);                     // also stores the save
  const opened = ladder && passed && G.level === G.bestLevel;
  if (opened) { G.bestLevel++; localStorage.setItem('vr_bestlevel', G.bestLevel); }
  // whoever is still on the road is timed by the pace they were going at; a knockout lists when each one dropped out
  const ko = mode === 'knockout';
  const table = G.rivals.map((r) => ({ name: r.name, car: r.car, out: r.out, dist: r.dist, time: r.time || G.raceT + (G.raceLen * UNITS_PER_M - r.dist) / Math.max(r.v, G.diff.speed * 0.6) }));
  table.push({ me: true, car: CARS[G.car], time: G.finishT, out: G.place > 1 && G.raceT, dist: G.distM * UNITS_PER_M });
  table.sort(ko ? (a, b) => (b.out || Infinity) - (a.out || Infinity) || b.dist - a.dist : (a, b) => a.time - b.time);
  const at = table.findIndex((row) => row.me), other = table[at ? at - 1 : 1];
  if (ladder) table.forEach((row, i) => { if (!row.me) meet(row.name, i > at); });
  const cup = G.race.cup === undefined ? null : cupScore(table.map((row) => (row.me ? '' : row.name)));
  save.wallet += cup?.pay ?? 0;
  store();
  UI.showResult({
    talk: ladder && talkAfter({ race: G.race, beat: G.beat, won, failed: G.failed, first: !at, next: other?.name, gap: other ? Math.abs(other.time - table[at].time) : 0, stake: G.stake }),
    car: CARS[G.car], level: G.level, mode, title: G.title, rank: G.rank, clock: G.clock, boss, beat: G.beat, won, passed, opened, table, isBest: isBest && !!old, purse, stake, style, coins, jobs, streak, stars, starPay, cup,
    total: (cup?.pay ?? 0) + purse + stake + extra + (won?.pay ?? 0) + style + coins + jobs.reduce((n, j) => n + j.pay, 0), wallet: save.wallet, topKmh: G.topKmh, nearMisses: G.nearMisses, maxCombo: G.maxCombo,
  });
}

function startFever() {
  G.fever = FEVER_T; G.stat.fever++;
  UI.setFever(true);
  FX.pop('OVERDRIVE!', 0.36, '#ffd23f', 2.2);
  Snd.fever();
}

export function pauseGame() {
  if (G.state !== ST.PLAY && G.state !== ST.COUNT && G.state !== ST.CRASH) return;
  G.prevState = G.state; G.state = ST.PAUSE;
  UI.show('pauseOv', true);
  Snd.quiet(true);
}
export function resumeGame() {
  if (G.state !== ST.PAUSE) return;
  G.state = G.prevState;
  UI.show('pauseOv', false);
  Snd.quiet(false);
}

/** Below this closing speed (some 35 km/h) a touch is only a nudge. */
const NUDGE = 1000;
function crash(c) {
  if (G.speed - c.speed < NUDGE) return;               // settle() makes the two bodies push each other
  if (G.fever > 0) {
    launch(c);
    G.nmScore += 250; G.shake = Math.max(G.shake, 8); G.hitstopT = 0.06;
    Snd.smash(); FX.pop('SMASH +250', 0.46, '#ffd23f', 1.2);
    return;
  }
  if (G.graceT > 0) return;                            // just back on the road: shoves whatever it touches
  if (G.shield) {
    launch(c);
    G.shield = false; UI.setShield(false); G.graceT = 1;
    Snd.smash(); G.shake = 10;
    FX.pop(t('shieldSaved'), 0.42, '#00f5ff', 1.2);
    G.speed *= 0.5;
    return;
  }
  c.passed = true;
  // both cars keep the momentum they had: ours loses most of its speed to the
  // other one and spins away from the point of impact
  const side = Math.sign(G.playerX - c.x) || (Math.random() < 0.5 ? -1 : 1);
  wreckCar(c, side * rnd(3, 5), -side * rnd(0.3, 0.6));
  c.speed = c.oncoming ? G.speed * 0.15 : G.speed * 0.72;
  const tough = 1 - G.stats.hurt * 0.62;               // a stiffer frame keeps more speed and recovers sooner
  struck(side, c.oncoming ? 0.2 : tough);
  FX.ring('#ff5a3c');
  Snd.smash(1);
  UI.flash();
}

/** Our side of it: the car spins off to `side`, keeps this share of its speed, and `time` scales how long it takes to catch it. */
function struck(side, keep, time = 1, toss = 0, twirl = false) {      // `toss`: how high it is thrown; `twirl`: level like a top instead of rolling
  G.wreck = { toss, twirl, side, yaw: G.slip, spin: -side * rnd(4.5, 7), vx: side * rnd(0.5, 0.9) + G.vx * 0.5 };
  G.stat.cleanM = G.distM; G.stat.wrecks++;
  G.speed *= keep;
  G.boosting = false; G.shotT = 0; G.drift = 0;
  G.state = ST.CRASH; G.crashT = G.crashFor = (0.75 + 0.55 * G.stats.hurt) * time; G.draft = 0; G.shake = 22; G.combo = 0; G.comboT = 0;
  UI.setCombo(0);
  for (let i = 0; i < 46; i++) {
    FX.spark(0.5 + rnd(-0.03, 0.03), 0.72 + rnd(-0.03, 0.03), {
      vx: rnd(-0.6, 0.6), vy: rnd(-1.1, 0.1), life: rnd(0.5, 1.2), r: rnd(2, 7),
      c: Math.random() < 0.5 ? '255,80,30' : '255,190,11', grav: 1.8,
    });
  }
}

/* ---------- per-frame update ---------- */
export function update(dt) {
  if (!(dt > 0)) return;          // two frames with the same timestamp: nothing moved, and rates per second would be 0/0
  G.t += dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);

  if (G.state === ST.COUNT) {
    G.countT -= dt;
    // the throttle answers on the line already; the tyres spin just before GO
    const press = gasHeld();
    G.rpm += ((press ? 0.85 + 0.08 * Math.sin(G.t * 23) : 0.3) - G.rpm) * Math.min(1, dt * 8); G.skid = press && G.countT < 0.9 ? 1 : 0;
    Snd.setEngine(G.rpm); Snd.setTyres(G.skid * 0.6); Snd.setPlace(zoneNow(G), false, 1);
    for (const r of G.rivals) r.dz = r.dist;
    Snd.setRivals(G, G.t);
    if (press && !G.gasHeld && G.countT < 0.4) G.launch = true;     // on the gas right as the light turns: a perfect start
    G.gasHeld = press; G.held = boostHeld();
    const n = Math.ceil(G.countT);
    if (n < G.lastCount && n > 0) { G.lastCount = n; Snd.count(); }
    if (G.countT <= 0) {
      G.state = ST.PLAY; Snd.go();
      if (G.launch) { G.speed = G.diff.speed * 0.2; Snd.overrun(); FX.pop(t('launch'), 0.4, '#ffd23f', 2); } else FX.pop('GO!', 0.4, '#06ffa5', 2);
    }
    FX.updateFx(dt);
    return;
  }

  if (G.state === ST.CRASH) {
    G.crashT -= dt;
    dt *= G.crashFor - G.crashT < 0.35 ? 0.35 : 1;                 // the impact itself in slow motion
    const w = G.wreck;
    G.speed = Math.max(G.diff.speed * 0.2, G.speed - dt * 5000);
    w.yaw += w.spin * dt; w.spin *= Math.exp(-dt * 2);
    if (G.crashT < 0.6) {                      // catch the spin: back to pointing down the road
      const home = Math.round(w.yaw / 6.2832) * 6.2832;
      w.yaw += (home - w.yaw) * Math.min(1, dt * 9); w.spin *= 0.8;
    }
    const edge = sideLimits(G.pos, G.playerX);
    G.playerX = clamp(G.playerX + w.vx * dt, edge.lo, edge.hi); w.vx *= Math.exp(-dt * 2);
    G.skid = G.speed > 300 ? 1 : 0;
    G.pos = (G.pos + G.speed * dt) % track.length;
    G.distM += (G.speed * dt) / UNITS_PER_M;
    for (const c of G.cars) if (!c.fly) driveCar(c, dt); else flyCar(c, dt);
    keepRoadOpen();
    G.raceT += dt; race(dt); touch();
    if (rules(dt)) return;
    Snd.setEngine(0.3); Snd.setTyres(G.skid, 0, 0.3);
    FX.updateFx(dt);
    if (G.crashT <= 0) {
      G.state = ST.PLAY; G.wreck = null; G.graceT = 1.6; G.calmT = 4;
      G.slip = G.slipV = G.vx = G.drift = 0;
    }
    return;
  }

  if (G.state === ST.ARRIVE) {
    if (G.hitstopT > 0) { G.hitstopT -= dt; dt *= 0.25; }
    G.arriveT -= dt; G.raceT += dt;                          // the clock runs on for those still racing; the player's is kept
    G.speed = Math.max(G.diff.speed * 0.25, G.speed - dt * G.diff.speed * 0.3); G.steerS *= 0.9; G.vx = 0; G.slip *= 0.9;
    G.playerX += (clamp(G.playerX, -0.66, 0.66) - G.playerX) * Math.min(1, dt * 2);
    G.rpm += (0.45 - G.rpm) * Math.min(1, dt * 1.5);
    G.pos = (G.pos + G.speed * dt) % track.length; G.distM += (G.speed * dt) / UNITS_PER_M;
    race(dt); touch();
    Snd.setEngine(G.rpm, false, 0.1); Snd.setTyres(0, 0, G.speed / 11000); Snd.setPlace(zoneNow(G), false, 1); Snd.setSiren(0);
    FX.updateFx(dt);
    if (G.arriveT <= 0) result();
    return;
  }
  if (G.state !== ST.PLAY) { FX.updateFx(dt); return; }

  if (G.hitstopT > 0) { G.hitstopT -= dt; dt *= 0.3; }   // brief slow-mo on a near miss

  const wasBoosting = G.boosting;
  if (G.graceT > 0) G.graceT -= dt;
  if (G.fever > 0) {
    G.fever -= dt;
    if (G.fever <= 0) { G.fever = 0; G.graceT = 1; G.combo = 0; G.comboT = 0; UI.setCombo(0); UI.setFever(false); }
  }
  G.diff = road(G.race, raceProgress());
  G.raceT += dt;

  const press = boostHeld();
  if (G.shotT > 0) G.shotT -= dt;
  else if (press && !G.held) {
    if (G.nitro >= 1) { G.nitro--; G.shotT = SHOT_T; }
    else { Snd.empty(); FX.pop(t(G.tank ? 'emptyTank' : 'noTank'), 0.5, '#cfd6e6', 1.1); }
  }
  G.held = press;
  G.boosting = G.shotT > 0 || G.fever > 0;
  if (G.boosting && !wasBoosting) Snd.nitroGo();

  const seg = findSegment(G.pos);
  const gas = gasHeld();
  if (gas || G.speed > G.diff.speed * 0.1) G.idleT = 0;
  else if ((G.idleT += dt) > 0.8) { G.idleT = -1; FX.pop(t(input.touch ? 'gasTipTouch' : 'gasTip'), 0.4, '#ffffff', 1.6); }      // it does not drive itself
  const spdPct = drive(G, dt, { steer: slide(G, dt, steerAxis(dt), brakeHeld()), gas, brake: brakeHeld(), topSpeed: maxSpeed(), curve: seg.curve, slope: (seg.y - seg.y0) / SEGLEN, stat: G.stats });
  if (G.wiggle) G.skid = Math.max(G.skid, 0.7);
  if (G.bumpT > 0) G.bumpT -= dt;
  if (G.air) {
    const a = G.air;
    a.t += dt; a.y += a.vy * dt; a.vy -= JUMP.g * dt;
    if (a.y <= 0) land();
  }
  if (G.wall) {
    FX.sparksAt(G.pos + SEGLEN, G.playerX + G.wallSide * 0.28, G.wall > 0.6 ? 22 : 3, -G.wallSide);
    G.shake = Math.max(G.shake, 3 + 5 * Math.min(G.wall, 1.5));
    if (G.wall > 0.6 && G.bumpT <= 0) { G.bumpT = 0.4; G.knock = -G.wallSide; G.stat.cleanM = G.distM; Snd.scrape(G.wallSide); }
  }
  if (G.shifted) Snd.shift(G.gear > 1, G.boosting);
  if (G.blew) Snd.blow();
  if (G.driftEnd > 0.45) {
    const held = Math.min(G.driftEnd, 3), gain = Math.round(held * 20) * 10 * (G.fever > 0 ? 2 : 1);
    G.stat.drift += held;
    G.nmScore += gain; addNitro(held * 0.1);
    G.speed += G.diff.speed * 0.05;                   // the tyres bite and fling the car out
    FX.pop('DRIFT +' + gain, 0.52, '#8ffcff', 1.2);
    driftTipAt = Infinity; localStorage.setItem('vr_drifted', '1');
  }
  if (G.distM > driftTipAt + 150) {
    driftTipAt = driftTipAt ? Infinity : 900;
    if (!localStorage.getItem('vr_drifted')) FX.pop(t('driftTip'), 0.36, '#8ffcff', 1.5);
  }

  if (G.offroad) {
    G.shake = Math.max(G.shake, 3.5);
  }

  const step = G.speed * dt * (G.onCut ? CUT_GAIN : 1);
  G.pos += step;
  while (G.pos >= track.length) G.pos -= track.length;
  G.distM += step / UNITS_PER_M;
  // the clock on the dash is this car's own: flat out it reads what the real one does. The workshop, a
  // slipstream and the nitro add far more speed here than they would on a road, so past that it climbs slower
  const car = CARS[G.car], flat = G.speed / (G.diff.speed * car.stat.top);
  G.kmh = car.vmax * (flat < 1 ? flat : 1 + (flat - 1) * 0.45);
  G.topKmh = Math.max(G.topKmh, G.kmh);
  G.stat.clean = Math.max(G.stat.clean, G.distM - G.stat.cleanM);
  if (G.distM >= G.raceLen) { finish(); return; }
  if (rules(dt)) return;
  announce(); hazards();

  if (G.comboT > 0 && G.fever <= 0) {
    G.comboT -= dt;
    if (G.comboT <= 0) { G.combo = 0; UI.setCombo(0); }
  }

  /* traffic */
  if (G.calmT > 0) G.calmT -= dt;
  // the road breathes: thinner after a wreck, so tension has somewhere to fall back to
  const target = Math.round(G.diff.cars * (G.calmT > 0 ? 0.7 : 1));
  if (G.diff.rampEvery) {
    G.rampT -= dt;
    if (G.rampT <= 0) { spawnRamp(); G.rampT = G.diff.rampEvery * rnd(0.8, 1.3); }
  }
  let slip = 0;                         // how deep in another car's slipstream, 0..1
  while (G.cars.length < target) G.cars.push(placeCar({}));
  if (G.diff.oncomingEvery) {
    G.oncomingT -= dt;
    if (G.oncomingT <= 0) { spawnOncoming(); G.oncomingT = G.diff.oncomingEvery * rnd(0.8, 1.3); }
  }
  keepRoadOpen();
  for (const c of G.cars) {
    if (c.fly) { flyCar(c, dt); continue; }
    driveCar(c, dt);
    const dz = wrapDz(c.z);
    c.done = dz < -SEGLEN * 40;        // kept a while for the rivals behind to deal with

    // `swept` widens the window by this frame's travel so that a fast closing
    // speed on a slow device can't step clean through a car
    const swept = c.passed ? 0 : Math.max(0, (G.speed - c.speed) * dt);
    const over = Math.abs(G.playerX - c.x) < spanOf(c) + 0.28;
    if (G.air) {
      if (!c.passed && dz < SEGLEN) { c.passed = true; if (over) G.jumped++; }
      continue;
    }
    if (over && !c.wreck && !c.oncoming && dz > SEGLEN * 1.4 && dz < SEGLEN * 24) slip = Math.max(slip, 1 - dz / (SEGLEN * 26));
    // past the crash window but its flank is still there: no cutting in through it
    if (over && c.passed && !c.wreck && dz <= -SEGLEN * 0.5 && dz > -c.tail && G.graceT <= 0) { sideswipe(c); continue; }
    if (!c.passed && dz > -SEGLEN * 0.5 - swept && dz < SEGLEN * 1.4 && over) {
      if (c.kind === 'ramp' && !c.along && Math.abs(G.playerX - c.x) < 0.36) { c.passed = true; jump(); continue; }
      if (c.along && G.fever <= 0) { sideswipe(c); continue; }
      crash(c);
      if (G.state === ST.CRASH) { touch(); return; }
      continue;
    }

    c.along = dz > -SEGLEN * 0.5 && dz < SEGLEN * 1.4;
    if (!c.passed && dz < -SEGLEN * 0.5) {
      c.passed = true;
      const d = Math.abs(G.playerX - c.x);
      if (d < 0.98 && Math.abs(G.playerX) < 1.05 && !c.wreck) {
        const tight = d - c.halfW - 0.28 < 0.05;       // paint-scraping distance
        G.nearMisses++; if (tight) G.stat.tight++;
        G.combo = Math.min(G.combo + 1, 8); G.comboT = COMBO_T; G.maxCombo = Math.max(G.maxCombo, G.combo);
        const gain = 100 * G.combo * (tight ? 2 : 1) * (c.oncoming ? 2 : 1) * (G.fever > 0 ? 2 : 1);
        G.nmScore += gain;
        addNitro(tight ? 0.12 : 0.07);
        G.hitstopT = tight ? 0.2 : 0.12; G.shake = Math.max(G.shake, tight ? 6 : 4);
        Snd.pass(c.kind, Math.sign(c.x - G.playerX), tight); Snd.combo(G.combo);
        FX.pop((tight ? t('tight') : 'NEAR MISS') + ' ×' + G.combo + '  +' + gain, 0.46, tight ? '#ff7ad0' : '#ffbe0b', tight ? 1.4 : 1.1);
        FX.sideStreak(Math.sign(c.x - G.playerX), tight);
        UI.setCombo(G.combo);
        if (G.combo === 8 && G.fever <= 0) startFever();
      } else Snd.pass(c.kind, Math.sign(c.x - G.playerX), false);
    }
  }

  race(dt); touch();
  for (const r of G.rivals) if (!r.spin && r.dz > BUMP && r.dz < SEGLEN * 26 && Math.abs(G.playerX - r.x) < 0.5) slip = Math.max(slip, 1 - r.dz / (SEGLEN * 28));

  /* slipstream: sit behind a car, then pull out late and be flung past it */
  if (slip > 0) G.draft = Math.min(1, G.draft + dt * (0.7 + 2.4 * slip));
  else {
    if (G.draft > 0.5 && Math.abs(G.vx) > 0.5 && !G.air) {
      const gain = Math.round(12 * G.draft) * 10 * Math.max(1, G.combo);
      G.stat.sling++; G.nmScore += gain; addNitro(0.12 * G.draft);
      G.speed += G.diff.speed * 0.13 * G.draft;
      FX.pop(t('sling') + ' +' + gain, 0.58, '#9fe8ff', 1.1);
      Snd.sling();
      G.draft = 0;
    }
    G.draft = Math.max(0, G.draft - dt * 2);
  }

  // finished cars rejoin far ahead, unless the level now wants fewer of them
  let normal = 0;
  G.cars = G.cars.filter((c) => {
    if (c.done && (c.oncoming || c.extra || normal >= target)) return false;
    if (!c.oncoming) normal++;
    if (c.done) { c.done = false; placeCar(c); }
    return true;
  });

  /* coins */
  if (G.coinRunT > 0) G.coinRunT -= dt;
  if (G.coins.length < 14) spawnCoinRow();
  for (const c of G.coins) {
    const dz = wrapDz(c.z);
    if (!c.taken && dz > -SEGLEN * 0.4 && dz < SEGLEN * 1.4 && Math.abs(G.playerX - c.x) < G.stats.reach && !G.air) {
      c.taken = true; G.coinCount++; UI.coin();
      G.coinRun = G.coinRunT > 0 ? G.coinRun + 1 : 0; G.coinRunT = 1.2;
      if (G.fever > 0) G.nmScore += 50;
      Snd.coin(Math.min(G.coinRun, 8));
      FX.burstAtTrack(c.z, c.x, 7, '255,215,94');
    }
    if (dz < -SEGLEN * 10) c.taken = true;
  }
  G.coins = G.coins.filter((c) => !c.taken);

  /* pickups */
  G.pickupT -= dt;
  if (G.pickups.length < 1 && G.pickupT <= 0) { spawnPickup(); G.pickupT = rnd(10, 18); }
  for (const p of G.pickups) {
    const dz = wrapDz(p.z);
    if (!p.taken && !G.air && dz > -SEGLEN * 0.4 && dz < SEGLEN * 1.4 && Math.abs(G.playerX - p.x) < 0.5) {
      p.taken = true;
      if (p.kind === 'nitro') { addNitro(1); FX.pop('NITRO +1', 0.45, '#00f5ff', 1.2); }
      else { G.shield = true; UI.setShield(true); Snd.shield(); FX.pop(t('shield'), 0.45, '#06ffa5', 1.2); }
    }
    if (dz < -SEGLEN * 10) p.taken = true;
  }
  G.pickups = G.pickups.filter((p) => !p.taken);

  hud();
  const load = G.air ? 0.3 : G.shiftT > 0 || G.braking || !(gas || G.boosting) ? 0.05 : G.boosting ? 1 : clamp(0.6 + G.accel * 1.3, 0.1, 1);
  if (!G.stats.electric && G.load > 0.7 && load < 0.2 && G.rpm > 0.55 && G.shiftT <= 0) Snd.overrun();      // off the throttle at high revs: it spits
  G.load = load;
  Snd.setEngine(G.rpm, G.boosting, load);
  Snd.setTyres(G.offroad || G.air ? 0 : G.skid, G.offroad ? spdPct : 0, G.speed / 13000);
  const call = G.cars.find((c) => KINDS[c.kind].rescue && !c.fly && !c.wreck);
  Snd.setSiren(call ? clamp(1 - Math.abs(wrapDz(call.z)) / 14000, 0, 1) : 0, call ? call.x - G.playerX : 0);
  Snd.setPlace(zoneNow(G), !!seg.tunnel, clamp(1 - G.distM / 120, 0, 1), track.wild ? riverNear(track.wild.river, (G.pos / SEGLEN) % track.segments.length) : 0);
  Snd.setRoom(!!seg.tunnel);
  Snd.setRain(zoneNow(G).weather === 'rain' && !seg.tunnel ? 1 : 0);
  Snd.setRivals(G, G.t);

  FX.updateFx(dt);
}

/** The other cars' side of a frame: they drive, places change, doors touch. */
function race(dt) {
  const traffic = G.cars.filter((c) => !c.fly).map((c) => ({ dz: wrapDz(c.z), car: c }));
  updateRivals(G, traffic, dt);
  if (G.state === ST.ARRIVE) return;
  const before = G.place;
  G.place = placeOf(G);
  if (G.place < before) {
    G.stat.over += before - G.place;
    if (G.place === 1) FX.pop(t('lead'), 0.4, '#06ffa5', 2);
    Snd.overtake(G.place === 1);
  }
  if (G.state !== ST.PLAY || G.air) return;
  for (const r of G.rivals) contact(r, dt);
}

/** Nobody inside anybody; a knock on our own car is heard and felt. */
function touch() {
  settle(G, wrapDz, spinOut, (other, force, side) => {
    if (force < 250 || G.bumpT > 0) return;
    const dir = Math.sign(other.x / ROADW - G.playerX) || 1;
    G.bumpT = 0.3; G.knock = -dir * Math.min(1, Math.abs(side) + 0.2); G.shake = Math.max(G.shake, Math.min(4 + force / 500, 16));
    if (force > 2200) Snd.smash(clamp((force - 2200) / 6000, 0, 1), dir); else Snd.scrape(dir, force / 2200);
    FX.sparksAt(G.pos + clamp(other.z / 3, -400, 500), (G.playerX + other.x / ROADW) / 2, Math.min(8 + force / 200, 30), dir);
  });
}

/** Paint is traded: nudges, shoves, and with nitro in their boot, takedowns. */
function contact(r, dt) {
  const how = touching(r, G.playerX);
  if (!how || r.spin) return;
  const dir = Math.sign(G.playerX - r.x) || 1, fresh = G.bumpT <= 0;
  if (how === 'behind') {
    if (G.boosting) { takedown(r, -dir); return; }
    r.dist += BUMP - r.dz; r.v = Math.max(r.v, G.speed * 0.98); G.speed = Math.min(G.speed, r.v * 0.93);
  } else if (how === 'ahead') {
    r.dist -= BUMP + r.dz; r.v = Math.min(r.v, G.speed * 0.9);
  } else {
    G.playerX += dir * (0.53 - Math.abs(G.playerX - r.x)) * Math.min(1, dt * 12);
    if (fresh) {
      if (Math.abs(r.x) > 1.05 && Math.sign(r.x) === -dir) { takedown(r, -dir); return; }      // nowhere left to go but the barrier
      const push = Math.max(0, -G.vx * dir);               // whoever leans in harder wins the line
      r.vx = -dir * (0.7 + push * 0.8); G.vx = dir * 0.6; G.speed *= 0.98;
    }
  }
  if (!fresh) return;
  G.bumpT = 0.35; G.knock = dir; G.shake = Math.max(G.shake, 7);
  Snd.scrape(-dir);
  FX.sparksAt(G.pos + Math.max(r.dz, 0) * 0.5, (G.playerX + r.x) / 2, 16, -dir);
}
function takedown(r, dir) {
  spinOut(r, dir); r.v = Math.max(r.v, G.speed * 0.8);
  G.stat.down++; G.nmScore += 800; addNitro(0.35);
  G.shake = 13; G.hitstopT = 0.26; G.bumpT = 0.5; G.speed *= 0.97;
  FX.pop(t('takedown') + ' +800', 0.42, '#ffd23f', 1.8); FX.ring('#ffd23f');
  FX.sparksAt(G.pos + 500, (G.playerX + r.x) / 2, 30, dir);
  Snd.smash();
}

function hud() {
  if (G.rum) updateMap(G);
  const clock = G.race.mode === 'clock', ko = G.race.mode === 'knockout';
  // who to chase: the one just in front, or for the leader the one just behind
  const near = G.rivals.filter((r) => !r.time && !r.out && (G.place === 1 ? r.dz <= 0 : r.dz > 0)).sort((a, b) => Math.abs(a.dz) - Math.abs(b.dz))[0];
  UI.updateHud({
    ...(clock ? { big: Math.ceil(G.clock), small: ' ' + t('sec'), good: G.clock > MEDAL[1] } : { big: G.rivals.length ? 'P' + G.place : '', small: G.rivals.length ? '/' + (running().length + 1) : '', good: G.place <= Math.min(PODIUM, G.rivals.length) }),
    near, ghost: G.ghost && !near && G.distM > 30 ? G.raceT - ghostTime(G.ghost, G.distM) : null,
    lap: G.rum ? lapNow(G) + '/' + LAPS : '',
    urgent: clock ? G.clock < 6 : ko && G.place > running().length, ko: ko ? Math.ceil(G.koT) : 0,
    time: G.raceT, coins: G.coinCount * COIN, kmh: G.kmh, nitro: G.nitro, tank: G.tank, needGas: G.state === ST.COUNT || G.idleT !== 0, boosting: G.boosting, left: G.raceLen - G.distM,
    gear: G.stats.electric ? 'D' : G.gear + 1, comboP: G.fever > 0 ? G.fever / FEVER_T : G.comboT / COMBO_T, draft: G.draft,
    // a knockout has no line to be near to: the bar shows 300 m either way
    dots: G.rivals.map((r) => (r.out ? null : clamp(ko ? 0.5 + r.dz / UNITS_PER_M / 600 : r.dist / UNITS_PER_M / G.raceLen, 0, 1))), me: ko ? 0.5 : raceProgress(), danger: G.chased = chased(),
  });
}
