// Game rules: traffic, pickups, speed, scoring, state machine.
//
// Steering, nitro and pickups keep the numbers of the 2D build; speed, traffic
// and everything else that gets harder comes from levels.js. The renderer only
// ever reads this state.

import { SEGLEN, LANE_X, UNITS_PER_M, CAR_COLORS, rnd, clamp } from './config.js';
import { track, buildTrack, findSegment } from './track.js';
import { Snd } from './audio.js';
import { steerAxis, boostHeld, brakeHeld } from './input.js';
import { drive, newDrive } from './drive.js';
import * as UI from './ui.js';
import * as FX from './fx.js';
import { $, t, LANG } from './i18n.js';
import { difficulty, levelLen, LEVEL_NOTE } from './levels.js';
import { CARS, topCar, carLabel } from './cars.js';

export const ST = { MENU: 0, COUNT: 1, PLAY: 2, CRASH: 3, OVER: 4, PAUSE: 5 };

export const G = {
  state: ST.MENU, prevState: ST.MENU,
  pos: 0, playerX: 0, speed: 0, ...newDrive(), wreck: null, bumpT: 0, knock: 0,
  distM: 0, coinCount: 0, nearMisses: 0, nmScore: 0,
  combo: 0, comboT: 0, maxCombo: 0,
  nitro: 40, boosting: false, shield: false,
  crashT: 0, shake: 0, t: 0, hitstopT: 0,
  countT: 0, lastCount: 0,
  topKmh: 0, kmh: 0, pickupT: 8,
  offroad: false, braking: false,
  cars: [], coins: [], pickups: [],
  level: 1, levelStart: 0, levelEnd: levelLen(1), diff: difficulty(1, 0),
  fever: 0, graceT: 0, oncomingT: 0, coinRun: 0, coinRunT: 0, recordPassed: false,
  bestLevel: +localStorage.getItem('vr_bestlevel') || 1,
  car: 0,
  best: +localStorage.getItem('vr_best') || 0,
  bestScore: +localStorage.getItem('vr_bestscore') || 0,
};

// the saved car, or the best one already earned
G.car = Math.min(+(localStorage.getItem('vr_car') ?? Infinity), topCar(G.bestLevel));
Snd.setCar(CARS[G.car].id);

const FEVER_T = 6;        // seconds of overdrive after a full ×8 combo
let driftTipAt = 0;       // metres until the drift hint shows again
const COMBO_T = 4;        // seconds to land the next near miss

export function maxSpeed() { return G.diff.speed * (G.boosting ? 1.45 : 1); }
export const scoreNow = () => Math.floor(G.distM) + G.coinCount * 50 + G.nmScore;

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
function laneBusy(z, lx) {
  for (const c of G.cars) if (!c.fly && Math.abs(gap(c.z, z)) < SEGLEN * 9 && Math.abs(c.x - lx) < 0.5) return true;
  return false;
}
const anyLane = () => LANE_X[(Math.random() * 3) | 0];

/** (Re)enter a car into traffic, by default somewhere past the visible road. */
let lastPlaced = null;
function placeCar(c, zMin = SEGLEN * 185, zMax = SEGLEN * 400) {
  const D = G.diff;
  const mate = lastPlaced;
  const convoy = mate && mate !== c && !mate.fly && Math.random() < D.convoy && wrapDz(mate.z) > SEGLEN * 185;
  let z, lx;
  if (convoy) {                       // side by side with the previous car
    z = mate.z;
    lx = LANE_X.find((l) => !laneBusy(z, l)) ?? anyLane();
  } else {
    for (let i = 0; i < 6; i++) { z = (G.pos + rnd(zMin, zMax)) % track.length; lx = anyLane(); if (!laneBusy(z, lx)) break; }
  }
  const truck = Math.random() < D.truck;
  Object.assign(c, {
    z, x: lx, tx: lx, truck, halfW: truck ? 0.34 : 0.27,
    cruise: convoy ? mate.cruise : D.speed * rnd(0.30, 0.48) * (truck ? 0.75 : 1),
    color: CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0],
    passed: false, along: false, wreck: null, braking: false, changeT: rnd(2, 7), signal: 0, blink: 0, yieldT: 0, fly: null, wobble: Math.random() * 6.28,
  });
  c.speed = c.cruise;
  lastPlaced = convoy ? null : c;     // pairs only, never a wall of three
  return c;
}
function spawnOncoming() {
  const lx = G.diff.oncomingAnyLane ? anyLane() : LANE_X[2];
  const v = -G.diff.speed * 0.3;
  G.cars.push({
    z: (G.pos + SEGLEN * 330) % track.length, x: lx, tx: lx, oncoming: true, truck: false, halfW: 0.27,
    cruise: v, speed: v, color: 0xf2f2ff, passed: false, signal: 0, blink: 0, yieldT: 0, fly: null, wobble: 0,
  });
  FX.pop('⚠ ' + t('wrongWay') + ' ⚠', 0.34, '#ff5a4d', 1.3);
  Snd.warn();
}

/**
 * Never let traffic close the whole road. Cars that will reach the player
 * within `slack` seconds of each other form a group; if no gap wide enough to
 * drive through is left between them, the last ordinary car of the group
 * speeds up, which delays its arrival and opens the gap.
 */
const MIN_GAP = 0.18;     // lane units of clear steering room
function freeRoom(group) {
  const blocks = group.map((o) => [o.c.x - o.c.halfW - 0.28, o.c.x + o.c.halfW + 0.28]).sort((a, b) => a[0] - b[0]);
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
    due.push({ c, at: dz / Math.max(vp - c.speed, 500) });
  }
  due.sort((a, b) => a.at - b.at);
  for (let i = 0; i < due.length; i++) {
    const group = [];
    for (let j = i; j < due.length && due[j].at - due[i].at < G.diff.slack; j++) group.push(due[j]);
    if (group.length < 2 || freeRoom(group) >= MIN_GAP) continue;
    for (let j = group.length - 1; j >= 0; j--) if (!group[j].c.oncoming) { group[j].c.yieldT = 0.4; break; }
  }
}

function driveCar(c, dt) {
  const D = G.diff;
  if (c.wreck) {                      // the car the player ran into: shoved ahead, spinning to a stop
    const w = c.wreck;
    w.yaw += w.spin * dt; w.spin *= Math.exp(-dt * 2.2);
    c.x += w.vx * dt; w.vx *= Math.exp(-dt * 2.5);
    c.speed *= Math.exp(-dt * 1.6);
    c.z = (c.z + c.speed * dt) % track.length;
    return;
  }
  if (!c.oncoming) {
    /* speed: hold the cruise, tuck in behind a slower car, or hurry to open a gap */
    let want = c.cruise;
    if (c.yieldT > 0) { c.yieldT -= dt; want = Math.max(want, D.speed * 0.72); }
    let dodge = false;
    for (const o of G.cars) {
      if (o === c || o.fly || Math.abs(o.x - c.x) > 0.5) continue;
      const g = gap(c.z, o.z);
      if (o.oncoming) { if (g > 0 && g < SEGLEN * 75) dodge = true; }
      else if (g > 0 && g < SEGLEN * 8) want = Math.min(want, o.speed * (g < SEGLEN * 6 ? 0.92 : 1));
    }
    c.braking = want < c.speed * 0.93;
    c.speed += (want - c.speed) * Math.min(1, dt * 2.5);

    /* lane changes are always announced with a blinker */
    const settled = Math.abs(c.tx - c.x) < 0.02;
    const beside = LANE_X.filter((l) => Math.abs(l - c.tx) > 0.1 && Math.abs(l - c.tx) < 0.7);
    if (dodge && settled) {
      c.tx = beside.find((l) => !laneBusy(c.z, l)) ?? beside[0];
      c.signal = 0; c.changeT = rnd(2.5, 7); c.blink = Math.sign(c.tx - c.x);
    } else if (c.signal > 0) {
      c.signal -= dt;
      // keep blinking rather than cut across the player's nose
      const dz = wrapDz(c.z);
      const cutsIn = dz > -SEGLEN * 6 && dz < Math.max(G.speed - c.speed, 0) * 0.8 && Math.abs(c.next - G.playerX) < 0.62;
      if (c.signal <= 0 && cutsIn) c.signal = 0.05;
      else if (c.signal <= 0 && !laneBusy(c.z, c.next)) c.tx = c.next;
    } else if (settled) {
      c.changeT -= dt;
      if (c.changeT <= 0) {
        c.changeT = rnd(2.5, 7);
        const opts = beside.filter((l) => !laneBusy(c.z, l) && !G.cars.some((o) => o.oncoming && Math.abs(o.x - l) < 0.5));
        if (opts.length && Math.random() < D.laneChange) {
          c.next = opts[(Math.random() * opts.length) | 0];
          c.signal = D.signalT; c.blink = Math.sign(c.next - c.x);
        }
      }
    }
    const rate = dt * (dodge ? 0.9 : D.lateral);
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
  c.passed = true;                    // no near-miss reward for a hit
  if (G.bumpT > 0) return;
  G.bumpT = 0.3;
  G.speed *= 0.86; G.knock = dir; G.shake = Math.max(G.shake, 9);
  if (G.fever <= 0) { G.combo = 0; G.comboT = 0; UI.setCombo(0); }
  Snd.scrape();
  FX.sparksAt(c.z, (G.playerX + c.x) / 2, 18, -dir);
}

/** Punt a car into the air (overdrive, or the shield taking a hit). */
function launch(c) {
  const dir = Math.sign(c.x - G.playerX) || (Math.random() < 0.5 ? -1 : 1);
  c.fly = { t: 0, y: 0, vy: rnd(4200, 5600), vx: dir * rnd(1.6, 2.6), spin: dir * rnd(5, 9) };
  c.speed = G.speed * 1.12; c.passed = true; c.signal = 0;
  FX.burstAtTrack(c.z, c.x, 22, '255,190,11');
}

function spawnCoinRow() {
  let li = (Math.random() * 3) | 0;
  const slalom = Math.random() < 0.45;
  let dir = Math.random() < 0.5 ? -1 : 1;
  const startDz = rnd(SEGLEN * 70, SEGLEN * 150);
  const n = 4 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) {
    G.coins.push({ z: (G.pos + startDz + i * SEGLEN * 2.2) % track.length, x: LANE_X[li], taken: false, spin: Math.random() * 6.28 });
    if (slalom && i % 2 === 1) { li += dir; if (li < 0 || li > 2) { dir *= -1; li += dir * 2; } }
  }
}
function spawnPickup() {
  const z = (G.pos + rnd(SEGLEN * 90, SEGLEN * 170)) % track.length;
  const lx = LANE_X[(Math.random() * 3) | 0];
  if (laneBusy(z, lx)) return;
  G.pickups.push({ z, x: lx, kind: Math.random() < 0.55 ? 'nitro' : 'shield', taken: false });
}

/* ---------- flow ---------- */
export function toMenu() {
  G.state = ST.MENU;
  G.level = 1; G.fever = 0; G.coins = []; G.pickups = [];
  UI.show('menu', true); UI.show('overOv', false); UI.show('pauseOv', false);
  UI.hudOn(false);
  $('menuBest').textContent = G.bestScore + ' pts · ' + UI.fmtDist(G.best);
  UI.showCars(CARS, G.bestLevel, G.car);
  Snd.stopEngine();
}

export function setCar(i) {
  G.car = i;
  localStorage.setItem('vr_car', i);
  Snd.setCar(CARS[i].id);
  UI.showCars(CARS, G.bestLevel, i);
}

export function newGame() {
  buildTrack();
  G.cars = []; G.coins = []; G.pickups = [];
  FX.clearFx();
  G.pos = 0; G.playerX = 0; G.speed = 0; Object.assign(G, newDrive()); G.wreck = null; G.bumpT = 0; G.knock = 0; driftTipAt = 150;
  G.distM = 0; G.coinCount = 0; G.nearMisses = 0; G.nmScore = 0;
  G.combo = 0; G.comboT = 0; G.maxCombo = 0;
  G.nitro = 40; G.boosting = false; G.shield = false;
  G.crashT = 0; G.shake = 0; G.hitstopT = 0; G.topKmh = 0; G.kmh = 0; G.pickupT = 8;
  G.offroad = false; G.braking = false;
  G.level = 1; G.levelStart = 0; G.levelEnd = levelLen(1); G.diff = difficulty(1, 0);
  G.fever = 0; G.graceT = 0; G.oncomingT = 4; G.coinRun = 0; G.coinRunT = 0; G.recordPassed = G.best < 300;
  lastPlaced = null;
  for (let i = 0; i < G.diff.cars; i++) G.cars.push(placeCar({}, SEGLEN * 45, SEGLEN * 380));
  for (let i = 0; i < 4; i++) spawnCoinRow();
  spawnPickup();
  UI.show('menu', false); UI.show('overOv', false); UI.show('pauseOv', false);
  UI.hudOn(true);
  UI.setCombo(0); UI.setShield(false); UI.setFever(false);
  $('hBest').textContent = G.bestScore;
  UI.updateHud({ dist: 0, score: 0, coins: 0, kmh: 0, nitro: G.nitro, boosting: false, level: 1, levelP: 0, gear: 1, comboP: 0 });
  if ('ontouchstart' in window) $('touchHint').classList.add('on');
  G.countT = 3.0; G.lastCount = 4;
  G.state = ST.COUNT;
  Snd.ensure(); Snd.startEngine();
}

const levelProgress = () => clamp((G.distM - G.levelStart) / (G.levelEnd - G.levelStart), 0, 1);

function levelUp() {
  G.level++;
  G.levelStart = G.levelEnd; G.levelEnd += levelLen(G.level);
  const bonus = 250 * G.level;
  G.nmScore += bonus; G.nitro = Math.min(100, G.nitro + 35);
  UI.levelBanner(G.level, bonus, LEVEL_NOTE[G.level]);
  FX.celebrate();
  Snd.levelUp();
  const won = CARS.find((c) => c.level === G.level && c.level > G.bestLevel);
  if (won) FX.pop('★ ' + carLabel(won, LANG) + ' ★', 0.5, '#06ffa5', 2.4);
}

function startFever() {
  G.fever = FEVER_T; G.nitro = 100;
  UI.setFever(true);
  FX.pop('OVERDRIVE!', 0.36, '#ffd23f', 2.2);
  Snd.fever();
}

function endGame() {
  G.state = ST.OVER;
  Snd.stopEngine();
  const score = scoreNow();
  const total = Math.floor(G.distM);
  const isBest = score > G.bestScore && score > 0;
  if (isBest) { G.bestScore = score; localStorage.setItem('vr_bestscore', G.bestScore); Snd.best(); }
  if (total > G.best) { G.best = total; localStorage.setItem('vr_best', G.best); }
  const unlocked = topCar(G.level) > topCar(G.bestLevel) ? CARS[topCar(G.level)] : null;
  if (G.level > G.bestLevel) { G.bestLevel = G.level; localStorage.setItem('vr_bestlevel', G.bestLevel); }
  if (unlocked) setCar(topCar(G.level));      // take the new one out straight away
  UI.showGameOver({ level: G.level, left: Math.ceil(G.levelEnd - G.distM), levelP: levelProgress(), unlocked, score, bestScore: G.bestScore, dist: total, coins: G.coinCount, nearMisses: G.nearMisses, maxCombo: G.maxCombo, topKmh: G.topKmh, isBest });
}

export function pauseGame() {
  if (G.state !== ST.PLAY && G.state !== ST.COUNT) return;
  G.prevState = G.state; G.state = ST.PAUSE;
  UI.show('pauseOv', true);
  Snd.setEngine(0); Snd.setTyres(0);
}
export function resumeGame() {
  if (G.state !== ST.PAUSE) return;
  G.state = G.prevState;
  UI.show('pauseOv', false);
}

function crash(c) {
  if (G.fever > 0) {
    launch(c);
    G.nmScore += 250; G.shake = Math.max(G.shake, 8); G.hitstopT = 0.06;
    Snd.smash(); FX.pop('SMASH +250', 0.46, '#ffd23f', 1.2);
    return;
  }
  if (G.graceT > 0) { launch(c); return; }
  if (G.shield) {
    launch(c);
    G.shield = false; UI.setShield(false); G.graceT = 1;
    Snd.smash(); G.shake = 10;
    FX.pop('SHIELD SAVED YOU!', 0.42, '#00f5ff', 1.2);
    G.speed *= 0.5;
    return;
  }
  // both cars keep the momentum they had: ours loses most of its speed to the
  // other one and spins away from the point of impact
  const side = Math.sign(G.playerX - c.x) || (Math.random() < 0.5 ? -1 : 1);
  G.wreck = { yaw: G.slip, spin: -side * rnd(4.5, 7), vx: side * rnd(0.5, 0.9) + G.vx * 0.5 };
  c.wreck = { yaw: 0, spin: side * rnd(3, 5), vx: -side * rnd(0.3, 0.6) };
  c.speed = c.oncoming ? G.speed * 0.15 : G.speed * 0.72;
  G.speed *= c.oncoming ? 0.2 : 0.5;
  G.boosting = false; G.drift = 0;
  G.state = ST.CRASH; G.crashT = 1.7; G.shake = 22; G.combo = 0; G.comboT = 0;
  UI.setCombo(0);
  FX.ring('#ff5a3c');
  Snd.crash(); Snd.stopEngine();
  UI.flash();
  for (let i = 0; i < 46; i++) {
    FX.spark(0.5 + rnd(-0.03, 0.03), 0.72 + rnd(-0.03, 0.03), {
      vx: rnd(-0.6, 0.6), vy: rnd(-1.1, 0.1), life: rnd(0.5, 1.2), r: rnd(2, 7),
      c: Math.random() < 0.5 ? '255,80,30' : '255,190,11', grav: 1.8,
    });
  }
}

/* ---------- per-frame update ---------- */
export function update(dt) {
  G.t += dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);

  if (G.state === ST.COUNT) {
    G.countT -= dt;
    // blipping the throttle on the line, then spinning the tyres just before GO
    G.rpm = 0.35 + 0.4 * Math.abs(Math.sin(G.t * 5)); G.skid = G.countT < 0.9 ? 1 : 0;
    Snd.setEngine(G.rpm); Snd.setTyres(G.skid * 0.6);
    const n = Math.ceil(G.countT);
    if (n < G.lastCount && n > 0) { G.lastCount = n; Snd.count(); }
    if (G.countT <= 0) { G.state = ST.PLAY; Snd.go(); FX.pop('GO!', 0.4, '#06ffa5', 2); }
    FX.updateFx(dt);
    return;
  }

  if (G.state === ST.CRASH) {
    G.crashT -= dt;
    dt *= G.crashT > 1.35 ? 0.35 : 1;                 // the impact itself in slow motion
    const w = G.wreck;
    G.speed = Math.max(0, G.speed - dt * 2600);
    w.yaw += w.spin * dt; w.spin *= Math.exp(-dt * 2);
    G.playerX = clamp(G.playerX + w.vx * dt, -1.9, 1.9); w.vx *= Math.exp(-dt * 2);
    G.skid = G.speed > 300 ? 1 : 0;
    G.pos = (G.pos + G.speed * dt) % track.length;
    for (const c of G.cars) if (!c.fly) driveCar(c, dt);
    FX.updateFx(dt);
    if (G.crashT <= 0) endGame();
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
  G.diff = difficulty(G.level, levelProgress());

  G.boosting = (boostHeld() && G.nitro > 0) || G.fever > 0;
  if (G.boosting && !wasBoosting) Snd.nitroGo();
  if (G.boosting && G.fever <= 0) G.nitro = Math.max(0, G.nitro - 30 * dt);

  const seg = findSegment(G.pos);
  const spdPct = drive(G, dt, { steer: steerAxis(), brake: brakeHeld(), topSpeed: maxSpeed(), curve: seg.curve });
  if (G.bumpT > 0) G.bumpT -= dt;
  if (G.shifted) Snd.shift(G.gear > 1);
  if (G.driftEnd > 0.45) {
    const held = Math.min(G.driftEnd, 3), gain = Math.round(held * 20) * 10 * (G.fever > 0 ? 2 : 1);
    G.nmScore += gain; G.nitro = Math.min(100, G.nitro + held * 12);
    G.speed += G.diff.speed * 0.05;                   // the tyres bite and fling the car out
    FX.pop('DRIFT +' + gain, 0.52, '#8ffcff', 1.2);
    driftTipAt = Infinity; localStorage.setItem('vr_drifted', '1');
  }
  if (G.distM > driftTipAt) {
    driftTipAt = G.distM + 900;
    if (!localStorage.getItem('vr_drifted')) FX.pop(t('driftTip'), 0.26, '#8ffcff', 1.5);
  }
  if (!G.boosting) G.nitro = Math.min(100, G.nitro + (spdPct > 0.7 ? 2.5 : 1.2) * dt);

  if (G.offroad) {
    G.shake = Math.max(G.shake, 3.5);
  }

  G.pos += G.speed * dt;
  while (G.pos >= track.length) G.pos -= track.length;
  G.distM += (G.speed * dt) / UNITS_PER_M;
  G.kmh = (G.speed / UNITS_PER_M) * 3.6;
  G.topKmh = Math.max(G.topKmh, G.kmh);
  if (G.distM >= G.levelEnd) levelUp();
  if (!G.recordPassed && G.distM > G.best) {
    G.recordPassed = true;
    FX.pop('★ ' + t('recordPass') + ' ★', 0.3, '#ffd23f', 1.7); FX.ring('#ffd23f'); Snd.mile();
  }

  if (G.comboT > 0 && G.fever <= 0) {
    G.comboT -= dt;
    if (G.comboT <= 0) { G.combo = 0; UI.setCombo(0); }
  }

  /* traffic */
  const target = G.diff.cars;
  while (G.cars.length < target) G.cars.push(placeCar({}));
  if (G.diff.oncomingEvery) {
    G.oncomingT -= dt;
    if (G.oncomingT <= 0) { spawnOncoming(); G.oncomingT = G.diff.oncomingEvery * rnd(0.8, 1.3); }
  }
  keepRoadOpen();
  for (const c of G.cars) {
    if (c.fly) {
      const f = c.fly;
      f.t += dt; f.y += f.vy * dt; f.vy -= 9000 * dt; c.x += f.vx * dt;
      c.z = (c.z + c.speed * dt) % track.length;
      if (f.t > 1.4) c.done = true;
      continue;
    }
    driveCar(c, dt);
    const dz = wrapDz(c.z);

    // `swept` widens the window by this frame's travel so that a fast closing
    // speed on a slow device can't step clean through a car
    const swept = c.passed ? 0 : Math.max(0, (G.speed - c.speed) * dt);
    if (dz > -SEGLEN * 0.5 - swept && dz < SEGLEN * 1.4 && Math.abs(G.playerX - c.x) < c.halfW + 0.28) {
      if (c.along && G.fever <= 0) { sideswipe(c); continue; }
      crash(c);
      if (G.state === ST.CRASH) return;
      continue;
    }

    c.along = dz > -SEGLEN * 0.5 && dz < SEGLEN * 1.4;
    if (!c.passed && dz < -SEGLEN * 0.5) {
      c.passed = true;
      const d = Math.abs(G.playerX - c.x);
      if (d < 0.98 && Math.abs(G.playerX) < 1.05) {
        const tight = d - c.halfW - 0.28 < 0.05;       // paint-scraping distance
        G.nearMisses++;
        G.combo = Math.min(G.combo + 1, 8); G.comboT = COMBO_T; G.maxCombo = Math.max(G.maxCombo, G.combo);
        const gain = 100 * G.combo * (tight ? 2 : 1) * (c.oncoming ? 2 : 1) * (G.fever > 0 ? 2 : 1);
        G.nmScore += gain;
        G.nitro = Math.min(100, G.nitro + (tight ? 22 : 14));
        G.hitstopT = tight ? 0.2 : 0.12; G.shake = Math.max(G.shake, tight ? 6 : 4);
        Snd.whoosh(); Snd.tick(G.combo);
        FX.pop((tight ? t('tight') : 'NEAR MISS') + ' ×' + G.combo + '  +' + gain, 0.46, tight ? '#ff7ad0' : '#ffbe0b', tight ? 1.4 : 1.1);
        FX.sideStreak(Math.sign(c.x - G.playerX), tight);
        UI.setCombo(G.combo);
        if (G.combo === 8 && G.fever <= 0) startFever();
      }
    }

    if (dz < -SEGLEN * 22) c.done = true;
  }
  // finished cars rejoin far ahead, unless the level now wants fewer of them
  let normal = 0;
  G.cars = G.cars.filter((c) => {
    if (c.done && (c.oncoming || normal >= target)) return false;
    if (!c.oncoming) normal++;
    if (c.done) { c.done = false; placeCar(c); }
    return true;
  });

  /* coins */
  if (G.coinRunT > 0) G.coinRunT -= dt;
  if (G.coins.length < 14) spawnCoinRow();
  for (const c of G.coins) {
    const dz = wrapDz(c.z);
    if (!c.taken && dz > -SEGLEN * 0.4 && dz < SEGLEN * 1.4 && Math.abs(G.playerX - c.x) < 0.44) {
      c.taken = true; G.coinCount++;
      G.coinRun = G.coinRunT > 0 ? G.coinRun + 1 : 0; G.coinRunT = 1.2;
      if (G.fever > 0) G.nmScore += 50;
      G.nitro = Math.min(100, G.nitro + 5);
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
    if (!p.taken && dz > -SEGLEN * 0.4 && dz < SEGLEN * 1.4 && Math.abs(G.playerX - p.x) < 0.5) {
      p.taken = true;
      if (p.kind === 'nitro') { G.nitro = 100; Snd.nitroGo(); FX.pop('NITRO FULL!', 0.45, '#00f5ff', 1.2); }
      else { G.shield = true; UI.setShield(true); Snd.shield(); FX.pop('SHIELD', 0.45, '#06ffa5', 1.2); }
    }
    if (dz < -SEGLEN * 10) p.taken = true;
  }
  G.pickups = G.pickups.filter((p) => !p.taken);

  UI.updateHud({ dist: G.distM, score: scoreNow(), coins: G.coinCount, kmh: G.kmh, nitro: G.nitro, boosting: G.boosting, level: G.level, levelP: levelProgress(), gear: G.gear + 1, comboP: G.fever > 0 ? G.fever / FEVER_T : G.comboT / COMBO_T });
  Snd.setEngine(G.rpm, G.boosting, 1 - G.brakeP); Snd.setTyres(G.offroad ? 0 : G.skid, G.offroad ? spdPct : 0);

  FX.updateFx(dt);
}
