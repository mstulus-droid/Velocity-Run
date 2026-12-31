// The rumble: laps of a circuit without traffic, boxes on the road, and one power
// at a time out of them. Everybody plays by the same rules, the rivals too, and
// every attack can be got out of:
//
//   bolt     follows its target, then stops turning with it: swerve
//   bumper   sits on the nose of a car for a while and throws whoever it runs into: move over
//   oil      lies there to be seen; whoever slides holds the car with the brake
//   twister  runs up the road after the cars ahead, then keeps its line: move over
//   wave     goes out all round whoever sets it off, after a warning: brake, fall back
//   shield   takes one hit of anything
//
// Every circuit has a trick of its own besides. The crater throws stones: where one comes down
// glows first. The bay sends a wave over the wall on the sea's side: it swells first, and the
// right half of the road stays dry. In the valley a balloon drops a golden box.
//
// Distances along the road are `dist`, game units from the player's place on the grid (see rivals.js).

import { UNITS_PER_M, SEGLEN, clamp, rnd } from './config.js';
import { ZONES, VALLEY, CRATER, prize } from './levels.js';
import { track } from './track.js';
import { spinOut, BUMP } from './rivals.js';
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
  surf: [10, 15],                                     // seconds between two waves
  harbour: { wheel: 300, light: 830, boats: [[60, -7], [140, -11], [215, -6.5], [470, -8], [525, -12], [735, -7], [905, -10], [985, -6.5], [1120, -8], [1210, -12], [1330, -7]] },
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
  drops: [14, 20],                                       // seconds between two golden boxes
  cuts: [{ from: 1262, to: 1478, side: 1 }],
  boxes: [330, 610, 900, 1150, 1520],
  keys: [[408, -1.2], [740, 1.2], [1418, 2.24]],
  // segments where the one road passes over the other, the river beside the lower one, and who has pitched a tent
  wild: { over: 1211, under: 408, river: { from: 270, to: 536, side: -1 }, camps: [{ seg: 96, lat: 3.9 }, { seg: 352, lat: 4.2 }, { seg: 604, lat: 4.4 }, { seg: 1010, lat: 4.6 }] },
};
/* The crater: up the volcano by three hairpins, down past the river of lava and home
   through a lava tube; the only one that turns to the left. Solved for like the valley. */
export const HORNS = {
  road: [
    [30, 150, 30, 0, 10], [34, 108, 34, -7.8728, 35],    // the straight past the line, first hairpin
    [20, 50, 20, 0, 30], [34, 104, 34, 7.0305, 35],
    [20, 60, 20, 0, 25], [34, 106, 34, -7.4412, 0],      // round the rim
    [20, 150, 20, 0, -80],                               // down along the lava
    [28, 54, 28, -6.0557, -20], [20, 68, 20, 0, -20], [28, 54, 28, -6.2511, -15],
  ],
  tunnel: [1230, 1312],
  cuts: [{ from: 900, to: 1108, side: 1 }],
  boxes: [260, 545, 840, 1170, 1370],
  keys: [[1270, -1.2], [1062, 2.24], [560, 1.2]],
  stones: [5, 8],                                        // seconds between two of them
  wild: { river: { from: 890, to: 1100, side: -1 }, camps: [], lava: true },
};
/** How loud the river is at this segment, 0..1: a murmur along it, a roar at the fall. */
export const riverNear = ({ from, to }, seg) => 0.3 * clamp((seg - from - 40) / 30, 0, 1) * clamp((to + 12 - seg) / 12, 0, 1) + 0.7 * Math.exp(-Math.abs(seg - to) / 22);
/** What can be chosen: a circuit and its time of day. The road is what counts for the best time, not the light. */
export const RUMBLES = [
  { id: 'R1', circuit: BAY, when: 'dusk', zone: { ...ZONES[2], id: 'Sirkuit Teluk', en: 'Bay Circuit' }, view: 700 },
  { id: 'R2', circuit: PINES, when: 'day', zone: VALLEY.day, view: 330 },
  { id: 'R2', circuit: PINES, when: 'night', zone: VALLEY.night, view: 330 },
  { id: 'R3', circuit: HORNS, when: 'lava', zone: CRATER, view: 965 },
];
export const CUP = RUMBLES.length;  // what `save.rum` is when the cup (cup.js) is chosen rather than a circuit
// the cup's number moves up with every new circuit, and may be the choice that was kept
if (save.rum === (save.rumOf ?? 3)) save.rum = CUP;
save.rumOf = CUP;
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
export const POWERS = ['twister', 'bolt', 'bumper', 'wave', 'oil', 'shield'];
const ROW = [-0.75, -0.25, 0.25, 0.75], REACH = 0.3, BACK_IN = 2.5;      // a row of boxes; how near takes one; seconds until it is back
export const LOCK = 0.7;                                                 // seconds until the bolt stops following
const BOLT = 1.35, BOLT_W = 0.4;                                         // when it strikes, and how far beside it is safe
export const RAM_T = 6;                                                  // the bumper: seconds
const RAM_PULL = 1300, RAM_TOP = 1.35;                                    // while there is somebody ahead to catch we go this much faster than they do, up to this share of our top speed: no use for running away
const RAM_W = 0.44, RAM_LONG = 300, RAM_RUN = 2400, RAM_FAR = 12000, RAM_NEAR = 4500, RAM_HUNT = 4500;      // how far beside it is safe, how far it sticks out; a rival's: how much faster it comes, from how far, and never from nearer than this at the player; how far ahead ours still pulls
const OIL_LIFE = 30, OIL_W = 0.2;
export const SHIELD_T = 10;
const FAST = 4200, LIFE = 5, TWIST_W = 0.42, TURN = 0.55;                   // the twister: how much faster than the cars, seconds, how wide it takes them, lanes a second it can move over
export const HOLD = 0.9;                                                 // seconds before it reaches the player that it stops coming after them
const WAVE = 1.3, WAVE_OWN = 0.35, WAVE_NEAR = 500;                        // seconds before a rival's wave goes out, before ours, and how far back the player must be to have a way out
export const WIND = 0.5;                                                  // seconds a twister winds up at the car it comes from
export const WAVE_R = 2300;                                              // how far along the road it reaches
const EVEN = 1.08;                                                       // the fastest rival's pace, as a share of what the player's car can do
const ROLL = 0.65;                                                        // seconds a box takes to say what is in it
export const TOSS = 0.95;                                                // seconds a car is in the air after a hit
const PEACE = 8;                                                         // seconds the player is left alone between two attacks

/** Set up a rumble for the grid in G. The rivals' pace follows the car in the garage more than the level: with powers about, a close race is the fun of it. */
export function newRumble(G) {
  G.rivals.forEach((r, i) => { r.pace = 0.25 * r.pace + 0.75 * ((G.race.even ?? EVEN) * G.stats.top - 0.02 * i); });
  const { boxes: rows, cuts } = G.race.circuit, boxes = rows.flatMap((seg) => ROW.map((x) => ({ z: seg * SEGLEN, x, gone: 0 })));
  for (const c of cuts) boxes.push({ z: (c.from + 118) * SEGLEN, x: c.side * 2.24, gone: 0 });      // and one for taking the short cut
  setMap(true, G.rivals, LINE);
  return { boxes, oils: [], strikes: [], twists: [], keys: keysLeft(G.race.id), fx: [], rocks: [], rockAt: 9, surf: [], surfAt: 8, dropAt: 10, mine: null, ramT: 0, ramN: 0, hunt: 0, punchT: 0, rusher: null, lookT: 0, rollT: 0, zapT: 0, shieldT: 0, peaceAt: 14, lap: 1, flash: 0, slideT: 0, slideDir: 1, hits: 0 };
}

const me = (G) => G.distM * UNITS_PER_M, carsOf = (G) => [null, ...G.rivals];
const distOf = (G, c) => (c ? c.dist : me(G)), xOf = (G, c) => (c ? c.x : G.playerX);      // a rival, or null for the player
/** How far ahead of the player a place on the track is, the short way round. */
const ahead = (G, z) => { const d = (((z - G.pos) % track.length) + track.length) % track.length; return d > track.length / 2 ? d - track.length : d; };

/** Something to be seen: drawn by render/rumble.js in the next frame. Without a car it is a place, `dist` along the road. */
function show(G, kind, c, dist = distOf(G, c), x = xOf(G, c)) {
  const list = G.rum.fx;
  list.push({ kind, z: G.pos + dist - me(G), x, v: c === undefined ? 0 : c ? c.v : G.speed, me: c === null });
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
    if (!by) { R.lookT = 3; show(G, 'spill', null); Snd.oil(); }                // the mirror shows who drives into it
    return true;
  }
  const from = distOf(G, by), spare = () => G.raceT < R.peaceAt || G.graceT > 0;      // the player is not to be attacked now
  const warn = () => { R.peaceAt = G.raceT + (G.race.peace ?? PEACE); Snd.warn(); };
  if (kind === 'twister') {
    const gap = me(G) - from, far = FAST * LIFE;
    if (!carsOf(G).some((c) => c !== by && !c?.time && distOf(G, c) > from && distOf(G, c) - from < far)) return false;
    if (by && gap > 0 && gap < far) { if (gap < 5000 || spare()) return false; warn(); }      // it has to be seen coming
    R.twists.push({ by, dist: from + 600, x: clamp(xOf(G, by), -1, 1), v: Math.max(by ? by.v : G.speed, G.diff.speed) + FAST, t: 0, had: [by], n: 0, soon: Infinity, told: false });
    show(G, 'whirl', by);
    return true;
  }
  if (kind === 'bumper') {
    if (!by) { R.ramT = RAM_T; R.ramN = 0; show(G, 'bumper', null); Snd.anvil(0.8, 0); return true; }
    const prey = carsOf(G).filter((c) => c !== by && !c?.time && distOf(G, c) > from).sort((a, b) => distOf(G, a) - distOf(G, b))[0], gap = distOf(G, prey) - from;
    if (prey === undefined || gap > RAM_FAR || gap < 1500) return false;
    if (prey === null) {
      if (gap < RAM_NEAR || spare()) return false;
      warn(); FX.pop(t('bumperComing'), 0.34, '#ff6a4d', 1.7);
    }
    Object.assign(by, { ramT: RAM_T, prey, line: by.x }); show(G, 'bumper', by);
    return true;
  }
  if (kind === 'wave') {
    const near = carsOf(G).filter((c) => c !== by && !c?.time && Math.abs(distOf(G, c) - from) < WAVE_R), mine = !!by && near.includes(null);
    if (!near.length || (mine && (from - me(G) < WAVE_NEAR || spare()))) return false;
    if (mine) { warn(); FX.pop(t('waveComing'), 0.34, '#ff6a4d', 1.7); }
    R.strikes.push({ kind, by, target: mine ? null : near[0], t: 0, land: by ? WAVE : WAVE_OWN, x: xOf(G, by), dist: from, done: false, n: 0 });
    return true;
  }
  const target = victim(G, by, 40000);
  if (target === undefined) return false;
  if (target === null) {
    if (spare()) return false;
    warn(); FX.pop(t(kind + 'Coming'), 0.34, '#ff6a4d', 1.7);
  } else if (target.power === 'shield' && Math.random() < 0.6) { target.power = null; target.shieldT = 3; }
  show(G, 'throw', by);
  R.strikes.push({ kind, by, target, t: 0, land: BOLT, x: clamp(xOf(G, target), -2.6, 2.6), dist: distOf(G, target), done: false, n: 0 });
  return true;
}

export function usePower(G) {
  const R = G.rum, kind = R.mine;
  if (R.rollT > 0) return;                                   // the box has not made up its mind
  if (!kind) { Snd.empty(); return; }
  if (!fire(G, null, kind)) { FX.pop(t('noTarget'), 0.45, '#cfd6e6', 1.1); return; }
  R.mine = null; UI.setPower(null);
}

/** mine: what it does to the player (share of the speed kept, how long, how high, level like a top); h, T, roll: how high a rival flies, how long, whether it turns over, and how often it goes round like a top meanwhile. */
const HITS = {
  bolt: { mine: [0.55, 0.75, 500], h: 800 }, bumper: { mine: [0.5, 1.1, 2300, true], h: 2700, T: 1.3, roll: true, turns: 2.5 }, wave: { mine: [0.55, 0.85, 900], h: 1100, roll: true },
  twister: { mine: [0.5, 1.15, 3000, true], h: 3600, T: 1.35, turns: 2 }, rock: { mine: [0.5, 0.8, 700], h: 1100, roll: true },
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
  const away = kind === 'bumper' || (kind === 'wave' && distOf(G, c) > distOf(G, by));
  if (away) c.v = (by ? by.v : G.speed) * 1.12;              // batted away up the road, where it can be seen; it pays when it is down again
  if (kind !== 'oil') { const { h, roll, turns = 0, T = TOSS } = HITS[kind]; c.toss = { t: 0, h, T, roll: roll ? side : 0, turns: side * turns, drop: away ? 0.5 : 1 }; }
  if (kind === 'bolt') c.zapT = 1.4;
  if (by) return;
  if (Math.abs(c.dz) < 12000) G.hitstopT = kind === 'bumper' ? 0.2 : 0.12;             // a blink of slow motion to enjoy it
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
    const wound = Math.min(1, w.t / WIND) ** 2, from = w.by ? w.by.v : G.speed;
    w.t += dt; w.dist += (wound < 1 ? from + (w.v - from) * wound : w.v) * dt;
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

/* ---------- the bumper ----------
   Ours goes with us and takes whoever is in front of it. A rival's runs up from behind, and keeps its line at the end. */
function ram(G, dt, hurt) {
  const R = G.rum, here = me(G);
  R.rusher = null; R.punchT = Math.max(0, R.punchT - dt); R.lookT = Math.max(0, R.lookT - dt);
  const prey = R.ramT > 0 && G.rivals.filter((r) => !r.toss && !r.time && r.dist > here && r.dist - here < RAM_HUNT).sort((a, b) => a.dist - b.dist)[0], top = G.diff.speed * G.stats.top;
  R.hunt = prey ? clamp((prey.v + RAM_PULL) / top, 1, RAM_TOP) : 0;      // our top speed meanwhile
  if (R.ramT > 0) {
    R.ramT -= dt;
    if (R.hunt && !G.wreck && !G.braking && G.speed > G.diff.speed * 0.4 && G.speed < top * R.hunt) G.speed += 3600 * dt;
    for (const r of G.wreck ? [] : G.rivals) {
      const gap = r.dist - here;
      if (r.time || r.toss || r.saved > 0 || gap < -250 || gap > BUMP + RAM_LONG + Math.max(G.speed - r.v, 0) * dt || Math.abs(r.x - G.playerX) > 0.5) continue;
      show(G, 'bump', r, r.dist - BUMP / 2); hit(G, r, 'bumper', null, hurt, R.ramN + 1); if (r.toss) R.ramN++; else r.saved = 1;
      R.punchT = 0.3; G.speed *= 0.8; G.shake = Math.max(G.shake, 13); Snd.smash(1, clamp(r.x - G.playerX, -1, 1));
    }
  }
  for (const r of G.rivals) {
    r.charge = null;
    if (r.saved > 0) r.saved -= dt;
    if (!(r.ramT > 0)) continue;
    const c = r.prey, gap = distOf(G, c) - r.dist, v = c ? c.v : G.speed;
    r.ramT -= dt;
    if (r.spin || r.time || c?.time || c?.toss || gap < -300) {
      if (c === null && !r.spin && gap < -300) FX.pop(t('dodged'), 0.42, '#06ffa5', 1.3);
      r.ramT = 0; continue;
    }
    r.soon = Math.max(gap - BUMP - RAM_LONG, 0) / Math.max(r.v - v, 800);      // seconds until it is there
    if (r.soon > HOLD) r.line = clamp(xOf(G, c), -0.95, 0.95);
    r.charge = { x: r.line, v: v + RAM_RUN };
    if (c === null) R.rusher = r;
    if (gap > BUMP + RAM_LONG + Math.max(r.v - v, 0) * dt || Math.abs(xOf(G, c) - r.x) > RAM_W) continue;
    show(G, 'bump', c); hit(G, c, 'bumper', r, hurt); r.ramT = 0; r.charge = null; R.rusher = null;
    const near = clamp(1 - Math.abs(r.dist - here) / 15000, 0, 1);
    if (near) Snd.boom(near * 0.8, clamp(r.x - G.playerX, -1, 1) * 0.5);
  }
}

/* ---------- stones out of the crater ----------
   One at a time comes down up the road, in sight for a second and more before anybody gets there, and lies burning for a while. */
export const ROCK_T = 1.3, ROCK_LIFE = 7;                                  // seconds in the air, and until it has burnt out
const ROCK_W = 0.42, ROCK_FAR = 3.2, NOBODY = { name: '' };                // how far beside it is safe; seconds up the road
function stones(G, dt, hurt) {
  const R = G.rum, every = G.race.circuit.stones, here = me(G);
  if (every && G.raceT > R.rockAt) {
    R.rockAt = G.raceT + rnd(...every);
    const far = Math.max(G.speed, 4500) * ROCK_FAR, z = (G.pos + far) % track.length, seg = track.segments[Math.floor(z / SEGLEN)];
    const busy = R.rusher || R.strikes.some((s) => !s.target) || R.twists.some((w) => w.soon < 4) || R.rocks.some((o) => Math.abs(o.z - z) < 9000);      // one thing to get away from at a time
    if (!seg.tunnel && !busy && (G.distM * UNITS_PER_M + far) < G.raceLen * UNITS_PER_M) {
      const x = Math.random() < 0.5 ? clamp(G.playerX, -0.75, 0.75) : ROW[Math.floor(Math.random() * ROW.length)];
      R.rocks.push({ z, x, t: 0, down: false, wary: G.rivals.map(() => Math.random() < 0.85) });
      if (Math.abs(x - G.playerX) < ROCK_W) FX.pop(t('rockComing'), 0.34, '#ff8a3c', 1.4);
    }
  }
  for (const o of R.rocks) {
    o.t += dt;
    if (o.t < ROCK_T) continue;
    const d = ahead(G, o.z), at = here + d;
    if (!o.down) { o.down = true; show(G, 'rock', undefined, at, o.x); const near = clamp(1 - Math.abs(d) / 40000, 0, 1); Snd.boom(near * 0.8, clamp(o.x - G.playerX, -1, 1) * 0.5); G.shake = Math.max(G.shake, 9 * near ** 4); }
    for (const c of carsOf(G)) {
      const gap = at - distOf(G, c), v = c ? c.v : G.speed;
      if (gap > 420 || gap < -300 - v * dt || Math.abs(xOf(G, c) - o.x) > ROCK_W || c?.time || (!c && G.air)) continue;
      show(G, 'rock', undefined, at, o.x); hit(G, c, 'rock', NOBODY, hurt); o.t = Infinity;
      break;
    }
  }
  R.rocks = R.rocks.filter((o) => o.t < ROCK_LIFE);
}

/* ---------- the wave over the wall ---------- */
export const SURF_UP = 2.3, SURF_DOWN = 3.7, SURF_LONG = 1700, SURF_EDGE = -0.08;      // seconds until it is over the wall and until it runs back; half its length; how far across it comes
function surf(G, dt) {
  const R = G.rum, every = G.race.circuit.surf, here = me(G);
  if (every && G.raceT > R.surfAt) {
    R.surfAt = G.raceT + rnd(...every);
    const far = Math.max(G.speed, 4500) * 3, z = (G.pos + far) % track.length, seg = track.segments[Math.floor(z / SEGLEN)];
    if (!seg.tunnel && !R.rusher && !R.strikes.some((s) => !s.target) && !R.twists.some((w) => w.soon < 4) && here + far < G.raceLen * UNITS_PER_M) {
      R.surf.push({ z, t: 0, over: false, had: new Set(), wary: G.rivals.map(() => Math.random() < 0.75) });
      if (G.playerX < 0.25) FX.pop(t('surfComing'), 0.34, '#7fe3ff', 1.8);
    }
  }
  for (const s of R.surf) {
    s.t += dt;
    if (s.t < SURF_UP || s.t > SURF_DOWN) continue;
    const d = ahead(G, s.z), at = here + d;
    if (!s.over) { s.over = true; for (const k of [-0.6, 0, 0.6]) show(G, 'surf', undefined, at + k * SURF_LONG, -0.75); if (Math.abs(d) < 26000) Snd.oil(); }
    for (const c of carsOf(G)) {
      if (s.had.has(c) || Math.abs(distOf(G, c) - at) > SURF_LONG || xOf(G, c) > SURF_EDGE - 0.12 || c?.time || (!c && (G.air || G.graceT > 0))) continue;
      s.had.add(c); show(G, 'surf', c);
      if (c) { if (c.shieldT > 0) c.shieldT = 0; else c.v *= 0.72; continue; }
      if (G.shield) { hit(G, null, 'oil', NOBODY); continue; }
      R.slideT = 0.7; R.slideDir = 1; G.speed *= 0.78; G.stat.cleanM = G.distM; Snd.oil(); FX.pop(t('surfHit'), 0.42, '#7fe3ff', 1.3);      // it costs time, no wreck
    }
  }
  R.surf = R.surf.filter((s) => s.t < SURF_DOWN + 1);
}

/* ---------- the balloon's golden box ----------
   It takes as long to come down as the player needs to get there. Whoever takes it draws like the last one: the strong ones. */
export const DROP_T = 2.6;
const DROP_PAY = 500;
function drops(G) {
  const R = G.rum, every = G.race.circuit.drops, far = Math.max(G.speed, 4500) * 3.6;
  if (!every || G.raceT < R.dropAt) return;
  R.dropAt = G.raceT + rnd(...every);
  const z = (G.pos + far) % track.length;
  if (track.segments[Math.floor(z / SEGLEN)].tunnel || me(G) + far > G.raceLen * UNITS_PER_M) return;
  R.boxes = R.boxes.filter((b) => !b.gold);
  R.boxes.push({ z, x: ROW[Math.floor(Math.random() * ROW.length)], gone: 0, gold: true, air: DROP_T });
  FX.pop(t('dropComing'), 0.34, '#ffd23f', 1.6);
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
  if (R.rollT > 0) {                                         // it runs through the powers, slower and slower, and stops at ours
    R.rollT -= dt;
    if (R.rollT > 0) UI.rollPower(POWERS[(POWERS.indexOf(R.mine) + Math.floor((R.rollT / ROLL) ** 2 * 11)) % POWERS.length]);
    else if (R.mine) { UI.setPower(R.mine); Snd.shield(); }
  }
  if (R.shieldT > 0 && (R.shieldT -= dt) <= 0 && G.shield) { G.shield = false; UI.setShield(false); }

  for (const b of R.boxes) {
    if (b.air > 0) { b.air -= dt; continue; }
    if (b.gone > 0) { b.gone -= dt; continue; }
    const at = here + ahead(G, b.z);
    for (const c of cars) {
      const d = at - distOf(G, c), v = c ? c.v : G.speed;
      if (d > 280 || d < -100 - v * dt || Math.abs(xOf(G, c) - b.x) > REACH || c?.time || (c ? c.power : R.mine && !b.gold)) continue;
      b.gone = b.gold ? Infinity : BACK_IN; show(G, 'box', undefined, at, b.x);
      const kind = draw(b.gold ? cars.length : 1 + order.indexOf(distOf(G, c)), G.rivals.length);
      if (b.gold && !c) { G.nmScore += DROP_PAY; FX.pop(t('dropGot') + ' +' + DROP_PAY, 0.34, '#ffd23f', 1.6); }
      if (!c && R.mine) break;                               // the pay, but the power in hand stays
      if (c) { c.power = kind; c.powerIn = rnd(1.5, 6); c.tries = 0; } else {
        R.mine = kind; R.rollT = ROLL; UI.takePower(FX.where(b.z, b.x)); Snd.bottle();
      }
      break;
    }
  }

  findKeys(G, here, dt);
  ram(G, dt, hurt);
  twist(G, dt, hurt);
  stones(G, dt, hurt);
  surf(G, dt);
  drops(G);

  for (const r of G.rivals) {
    if (r.shieldT > 0) r.shieldT -= dt;
    if (r.zapT > 0) r.zapT -= dt;
    if (r.toss && (r.toss.t += dt) > r.toss.T) { r.v *= r.toss.drop; r.toss = null; show(G, 'land', r); }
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
    s.done = true;
    if (s.kind === 'wave') show(G, 'wave', s.by); else { show(G, s.kind, undefined, s.dist, s.x); show(G, 'discharge', s.by); }
    const near = clamp(1 - Math.abs(s.dist - here) / 40000, 0, 1), pan = clamp(s.x - G.playerX, -1, 1) * 0.5;
    let safe = !s.target;                                       // it was meant for the player, who is still out from under it
    if (s.kind === 'bolt') {
      Snd.thunder(near, pan); R.flash = 0.5 * near;
      if (Math.abs(xOf(G, s.target) - s.x) < BOLT_W) { safe = false; hit(G, s.target, 'bolt', s.by, hurt); }
    } else {
      Snd.boom(near, pan); G.shake = Math.max(G.shake, 20 * near ** 4);
      for (const c of cars) if (c !== s.by && (c || !s.target) && Math.abs(distOf(G, c) - s.dist) < WAVE_R) { if (!c) safe = false; hit(G, c, 'wave', s.by, hurt, s.by ? 1 : ++s.n); }
    }
    if (safe) FX.pop(t('dodged'), 0.42, '#06ffa5', 1.3);
  }
  R.strikes = R.strikes.filter((s) => s.t < s.land + 0.7);
  const coming = R.strikes.find((s) => !s.target && !s.done);
  const wind = R.rusher ?? R.twists.find((w) => w.soon < 2.2);
  UI.setAlert(!coming ? (wind ? (wind.soon < HOLD ? 'locked' : R.rusher ? 'bumper' : 'twister') : '') : coming.kind === 'bolt' && coming.t > LOCK ? 'locked' : coming.kind);
}
