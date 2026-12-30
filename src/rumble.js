// The rumble: laps of a circuit without traffic, boxes on the road, and one power
// at a time out of them. Everybody plays by the same rules, the rivals too, and
// every attack can be got out of:
//
//   bolt     follows its target, then stops turning with it: swerve
//   hammer   comes down on a spot up the road: brake and it lands in front
//   oil      lies there to be seen; whoever slides holds the car with the brake
//   twister  runs up the road after the cars ahead, then keeps its line: move over
//   wave     goes out all round whoever sets it off, after a warning: brake, fall back
//   shield   takes one hit of anything
//
// Distances along the road are `dist`, game units from the player's place on the grid (see rivals.js).

import { UNITS_PER_M, SEGLEN, clamp, rnd } from './config.js';
import { ZONES, VALLEY, prize } from './levels.js';
import { track } from './track.js';
import { spinOut } from './rivals.js';
import { Snd } from './audio.js';
import * as FX from './fx.js';
import * as UI from './ui.js';
import { setMap } from './minimap.js';
import { save, store, gotLook } from './save.js';
import { LOOKS } from './cars.js';
import { t, num } from './i18n.js';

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
  keys: [[600, -1.2], [858, 2.24], [1040, 1.2]],      // golden spanners, [segment, across]: on the shoulder of the tunnel, up the short cut, on the inside of a bend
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
  keys: [[408, -1.2], [740, 1.2], [1418, 2.24]],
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
export const CUP = RUMBLES.length;  // what `save.rum` is when the cup (cup.js) is chosen rather than a circuit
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

/* ---------- golden spanners ----------
   Out of the way on purpose, each found once and for all; the last one brings a paint that money cannot buy. */
const KEYS = RUMBLES.reduce((all, { id, circuit }) => ({ ...all, [id]: circuit.keys }), {});
export const KEY_COUNT = Object.values(KEYS).flat().length;
export const GOLD = LOOKS.paint.findIndex((o) => o.key);
const keysLeft = (id) => KEYS[id].map(([seg, x], i) => ({ id: id + ':' + i, z: seg * SEGLEN, x })).filter((k) => !save.keys.includes(k.id));
function findKeys(G, here, dt) {
  for (const k of G.rum.keys) {
    const d = ahead(G, k.z);
    if (d > 280 || d < -100 - G.speed * dt || Math.abs(G.playerX - k.x) > REACH) continue;
    G.rum.keys = G.rum.keys.filter((o) => o !== k);
    const pay = prize(G.race.level, 1) / 4;
    save.keys.push(k.id); save.wallet += pay;
    const all = save.keys.length === KEY_COUNT && !gotLook('paint', GOLD);
    if (all) save.got.push('paint' + GOLD);
    store();
    show(G, 'box', undefined, here + d, k.x); Snd.cash(true); FX.ring('#ffd23f');
    FX.pop(all ? t('allKeys') : t('keyFound').replace('{n}', save.keys.length + '/' + KEY_COUNT) + '  +' + num(pay), 0.3, '#ffd23f', 2.4);
    return;
  }
}

/* ---------- the powers ---------- */
export const POWERS = ['twister', 'bolt', 'hammer', 'wave', 'oil', 'shield'];
const ROW = [-0.75, -0.25, 0.25, 0.75], REACH = 0.3, BACK_IN = 2.5;      // a row of boxes; how near takes one; seconds until it is back
export const LOCK = 0.7;                                                 // seconds until the bolt stops following
const BOLT = 1.35, BOLT_W = 0.4;                                         // when it strikes, and how far beside it is safe
const HAMMER = 1.25, HAMMER_R = 1350, HAMMER_FAR = 11000;                // when it lands, how far round it hits, how far it can be thrown
const OIL_LIFE = 30, OIL_W = 0.2, SHIELD_T = 10;
const FAST = 4200, LIFE = 5, TWIST_W = 0.42, TURN = 0.55;                   // the twister: how much faster than the cars, seconds, how wide it takes them, lanes a second it can move over
export const HOLD = 0.9;                                                 // seconds before it reaches the player that it stops coming after them
const WAVE = 1.3, WAVE_OWN = 0.3, WAVE_NEAR = 500;                        // seconds before a rival's wave goes out, before ours, and how far back the player must be to have a way out
export const WAVE_R = 2300;                                              // how far along the road it reaches
const EVEN = 1.045;                                                       // the fastest rival's pace, as a share of what the player's car can do
const ROLL = 0.65;                                                        // seconds a box takes to say what is in it
export const TOSS = 0.95;                                                // seconds a car is in the air after a hit
const PEACE = 8;                                                         // seconds the player is left alone between two attacks

/** Set up a rumble for the grid in G. The rivals' pace follows the car in the garage more than the level: with powers about, a close race is the fun of it. */
export function newRumble(G) {
  G.rivals.forEach((r, i) => { r.pace = 0.25 * r.pace + 0.75 * ((G.race.even ?? EVEN) * G.stats.top - 0.02 * i); });
  const { boxes: rows, cuts } = G.race.circuit, boxes = rows.flatMap((seg) => ROW.map((x) => ({ z: seg * SEGLEN, x, gone: 0 })));
  for (const c of cuts) boxes.push({ z: (c.from + 118) * SEGLEN, x: c.side * 2.24, gone: 0 });      // and one for taking the short cut
  setMap(true, G.rivals, LINE);
  return { boxes, oils: [], strikes: [], twists: [], keys: keysLeft(G.race.id), fx: [], mine: null, rollT: 0, zapT: 0, shieldT: 0, peaceAt: 14, lap: 1, flash: 0, slideT: 0, slideDir: 1, hits: 0 };
}

const me = (G) => G.distM * UNITS_PER_M, carsOf = (G) => [null, ...G.rivals];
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
  const back = (place - 1) / n, weights = [0.2 + 2 * back, 0.6 + 1.2 * back, 0.6 + 1.1 * back, 1, 1.9 - 1.5 * back, 1.6 - 0.8 * back];      // in the order of POWERS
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
  const from = distOf(G, by), spare = () => G.raceT < R.peaceAt || G.graceT > 0;      // the player is not to be attacked now
  const warn = () => { R.peaceAt = G.raceT + (G.race.peace ?? PEACE); Snd.warn(); };
  if (kind === 'twister') {
    const gap = me(G) - from, far = FAST * LIFE;
    if (!carsOf(G).some((c) => c !== by && !c?.time && distOf(G, c) > from && distOf(G, c) - from < far)) return false;
    if (by && gap > 0 && gap < far) { if (gap < 5000 || spare()) return false; warn(); }      // it has to be seen coming
    R.twists.push({ by, dist: from + 900, x: clamp(xOf(G, by), -1, 1), v: Math.max(by ? by.v : G.speed, G.diff.speed) + FAST, t: 0, had: [by], n: 0, soon: Infinity, told: false });
    show(G, 'whirl', by);
    return true;
  }
  if (kind === 'wave') {
    const near = carsOf(G).filter((c) => c !== by && !c?.time && Math.abs(distOf(G, c) - from) < WAVE_R), mine = !!by && near.includes(null);
    if (!near.length || (mine && (from - me(G) < WAVE_NEAR || spare()))) return false;
    if (mine) { warn(); FX.pop(t('waveComing'), 0.34, '#ff6a4d', 1.7); }
    R.strikes.push({ kind, by, target: mine ? null : near[0], t: 0, land: by ? WAVE : WAVE_OWN, x: xOf(G, by), dist: from, done: false, n: 0 });
    return true;
  }
  const target = victim(G, by, kind === 'bolt' ? 40000 : HAMMER_FAR);
  if (target === undefined) return false;
  if (target === null) {
    if (spare()) return false;
    warn(); FX.pop(t(kind + 'Coming'), 0.34, '#ff6a4d', 1.7);
  } else if (target.power === 'shield' && Math.random() < 0.6) { target.power = null; target.shieldT = 3; }
  const v = target ? target.v : G.speed;
  show(G, 'throw', by);
  R.strikes.push({ kind, by, target, t: 0, land: kind === 'bolt' ? BOLT : HAMMER, x: clamp(xOf(G, target), -2.6, 2.6), dist: distOf(G, target) + (kind === 'hammer' ? v * HAMMER : 0), done: false, n: 0 });
  return true;
}

export function usePower(G) {
  const R = G.rum, kind = R.mine;
  if (R.rollT > 0) return;                                   // the box has not made up its mind
  if (!kind) { Snd.empty(); return; }
  if (!fire(G, null, kind)) { FX.pop(t('noTarget'), 0.45, '#cfd6e6', 1.1); return; }
  R.mine = null; UI.setPower(null);
}

/** mine: what it does to the player (share of the speed kept, how long, how high, level like a top); h, T, roll: how high a rival flies, how long, and whether it turns over. */
const HITS = {
  bolt: { mine: [0.55, 0.75, 500], h: 800 }, hammer: { mine: [0.45, 1, 1250], h: 2100, roll: true }, wave: { mine: [0.55, 0.85, 900], h: 1100, roll: true },
  twister: { mine: [0.5, 1.15, 3000, true], h: 3600, T: 1.35 },
};
/** It lands on somebody, the `n`th one of this attack. `hurt` is `struck` in game.js: it wrecks the player's car. */
function hit(G, c, kind, by, hurt, n = 1) {
  const R = G.rum, side = Math.random() < 0.5 ? -1 : 1;
  if (!c) {
    if (G.graceT > 0) return;
    if (G.shield) { G.shield = false; UI.setShield(false); G.graceT = 0.6; show(G, 'block', null); FX.ring('#7fe9ff'); Snd.block(); FX.pop(t('blocked'), 0.42, '#00f5ff', 1.3); return; }
    if (kind === 'oil') { R.slideT = 1.5; R.slideDir = side; G.stat.cleanM = G.distM; FX.pop(t('sliding'), 0.42, '#ffb020', 1.3); return; }
    FX.pop(t(kind + 'Hit').replace('{name}', by.name), 0.42, '#ff6a4d', 1.3);
    if (kind === 'bolt') R.zapT = 1.1;
    hurt(side, ...HITS[kind].mine);
    UI.flash(0.25);
    return;
  }
  if (c.shieldT > 0) { c.shieldT = 0; show(G, 'block', c); if (!by) { Snd.block(); FX.pop(t('blockedBy').replace('{name}', c.name), 0.42, '#9fe8ff', 1.2); } return; }
  if (!c.spin) spinOut(c, side);
  c.v *= kind === 'oil' ? 0.75 : 0.55;
  if (kind !== 'oil') { const { h, roll, T = TOSS } = HITS[kind]; c.toss = { t: 0, h, T, roll: roll ? side : 0 }; }
  if (kind === 'bolt') c.zapT = 1.4;
  if (by) return;
  if (Math.abs(c.dz) < 12000) G.hitstopT = 0.12;             // a blink of slow motion to enjoy it
  R.hits++; G.stat.down++; G.nmScore += 500 * n;             // two or three with one shot are worth more each time
  FX.pop(t('gotThem').replace('{name}', c.name) + (n > 1 ? ' ×' + n : '') + ' +' + 500 * n, 0.42, '#ffd23f', 1.4 + 0.2 * Math.min(n, 4));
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

/** The twisters run up the road. Behind the barrier of a short cut nobody is in their way. */
function twist(G, dt, hurt) {
  const R = G.rum, cars = carsOf(G), here = me(G);
  let near = 0, side = 0;
  for (const w of R.twists) {
    w.t += dt; w.dist += w.v * dt;
    const left = (c) => (distOf(G, c) - w.dist) / Math.max(w.v - (c ? c.v : G.speed), 800);      // seconds until it is there
    const prey = cars.filter((c) => !w.had.includes(c) && !c?.time && left(c) > 0).sort((a, b) => left(a) - left(b))[0];
    w.soon = prey === null ? left(null) : Infinity;
    if (prey !== undefined && w.soon > HOLD) w.x = clamp(w.x + clamp(xOf(G, prey) - w.x, -TURN * dt, TURN * dt), -1.1, 1.1);
    if (w.soon < 2.2 && !w.told) { w.told = true; FX.pop(t('twisterComing'), 0.34, '#ff6a4d', 1.7); }
    for (const c of cars) {
      if (w.had.includes(c) || Math.abs(distOf(G, c) - w.dist) > 450 + w.v * dt) continue;
      w.had.push(c);
      if (Math.abs(xOf(G, c) - w.x) < TWIST_W) hit(G, c, 'twister', w.by, hurt, w.by ? 1 : ++w.n);
      else if (!c) FX.pop(t('dodged'), 0.42, '#06ffa5', 1.3);
    }
    const loud = clamp(1 - Math.abs(w.dist - here) / 14000, 0, 1) * clamp(Math.min(w.t * 3, (LIFE - w.t) * 2), 0, 1);
    if (loud > near) { near = loud; side = clamp(w.x - G.playerX, -1, 1); }
  }
  R.twists = R.twists.filter((w) => w.t < LIFE);
  Snd.setTwister(near, side);
}

export function updateRumble(G, dt, hurt) {
  const R = G.rum, cars = carsOf(G), here = me(G), order = cars.map((c) => distOf(G, c)).sort((a, b) => b - a);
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

  findKeys(G, here, dt);
  twist(G, dt, hurt);

  for (const r of G.rivals) {
    if (r.shieldT > 0) r.shieldT -= dt;
    if (r.zapT > 0) r.zapT -= dt;
    if (r.toss && (r.toss.t += dt) > r.toss.T) { r.toss = null; show(G, 'land', r); }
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
    if (s.kind === 'wave' && !s.done) { s.dist = distOf(G, s.by); s.x = xOf(G, s.by); }
    if (s.done || s.t < s.land) continue;
    s.done = true; show(G, s.kind, undefined, s.dist, s.x);
    const near = clamp(1 - Math.abs(s.dist - here) / 40000, 0, 1), pan = clamp(s.x - G.playerX, -1, 1) * 0.5;
    let safe = !s.target;                                       // it was meant for the player, who is still out from under it
    if (s.kind === 'bolt') {
      Snd.thunder(near, pan); R.flash = 0.5 * near;
      if (Math.abs(xOf(G, s.target) - s.x) < BOLT_W) { safe = false; hit(G, s.target, 'bolt', s.by, hurt); }
    } else if (s.kind === 'wave') {
      Snd.boom(near, pan); G.shake = Math.max(G.shake, 20 * near ** 4);
      for (const c of cars) if (c !== s.by && (c || !s.target) && Math.abs(distOf(G, c) - s.dist) < WAVE_R) { if (!c) safe = false; hit(G, c, 'wave', s.by, hurt, s.by ? 1 : ++s.n); }
    } else {
      Snd.anvil(near, pan); G.shake = Math.max(G.shake, 16 * near ** 4);
      for (const c of cars) if (c !== s.by && Math.abs(distOf(G, c) - s.dist) < HAMMER_R && Math.abs(xOf(G, c) - s.x) < 0.8) { if (!c) safe = false; hit(G, c, 'hammer', s.by, hurt, s.by ? 1 : ++s.n); }
    }
    if (safe) FX.pop(t('dodged'), 0.42, '#06ffa5', 1.3);
  }
  R.strikes = R.strikes.filter((s) => s.t < s.land + 0.7);
  const coming = R.strikes.find((s) => !s.target && !s.done);
  const wind = R.twists.find((w) => w.soon < 2.2);
  UI.setAlert(!coming ? (wind ? (wind.soon < HOLD ? 'locked' : 'twister') : '') : coming.kind === 'bolt' && coming.t > LOCK ? 'locked' : coming.kind);
}
