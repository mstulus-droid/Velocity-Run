// Level ladder: one level is one race. How long it is, how good the others are,
// what it pays, how hard the road gets, and which city it runs through.
//
// Difficulty follows one slow saturating curve (`k`) over the level number, and
// traffic thickens towards the finish. There is no last level: after the eighth
// city the tour starts again, faster.

import { clamp } from './config.js';

export const RIVALS = 5;
export const PODIUM = 3;    // finish at least here to move up a level

/** Length of race L (1-based) in metres. */
export const raceLen = (L) => Math.min(4000 + 250 * (L - 1), 8000);
/** Cruising speed of rival i (0 = the fastest) as a share of the road's; the first five races are held back a little for newcomers. */
export const rivalPace = (L, i) => 1 + 0.35 * (1 - Math.exp(-(L - 1) / 6)) + 0.009 * Math.min(L - 1, 40) - 0.025 * i - 0.12 * Math.max(0, 1 - (L - 1) / 5);
const SHARE = [1, 0.6, 0.4, 0.25, 0.2, 0.15];           // whoever fails still gets nearer to the next part
/** Prize money for finishing race L in place 1..6. */
export const prize = (L, place) => Math.round(((200 + 100 * L) * SHARE[place - 1]) / 5) * 5;

/** Every tuning number the rules need, for level `level` with progress p (0..1). */
export function difficulty(level, p) {
  const x = level - 1 + p;
  const L = Math.floor(x) + 1;
  const k = 1 - Math.exp(-x / 14);
  return {
    speed: 7500 + 5300 * k,                                   // game units/s, before nitro
    cars: Math.round((9 + 11 * k) * (0.82 + 0.3 * p)),
    truck: L < 3 ? 0.05 : clamp(0.12 + 0.012 * x, 0, 0.27),
    laneChange: L < 2 ? 0.12 : clamp(0.32 + 0.03 * x, 0, 0.75),
    signalT: Math.max(1.15 - 0.04 * x, 0.55),                 // seconds of blinker before moving
    lateral: 0.45 + 0.35 * k,                                 // lane-change speed
    convoy: L < 4 ? 0 : clamp(0.14 + 0.02 * (x - 3), 0, 0.42),
    oncomingEvery: L < 6 ? 0 : Math.max(14 - 0.5 * (x - 5), 6),
    oncomingAnyLane: L >= 10,
    slack: Math.max(0.85 - 0.035 * x, 0.36),                  // seconds a gap must stay open
    pull: 0.22 + 0.1 * k,                                     // how hard bends push outwards
    rescue: L < 2 ? 0 : 0.05,                                 // chance that a new car is out on a call, lights flashing
    rampEvery: L < 2 ? 0 : 17,                                // seconds between car carriers
  };
}

/** What is new on the road, for the banner at the start (keys live in i18n.js). */
export const LEVEL_NOTE = { 1: 'lvStart', 2: 'lvSignal', 3: 'lvTruck', 4: 'lvConvoy', 6: 'lvOncoming', 8: 'lvReckless', 10: 'lvAnyLane' };

/* ---------- the eight cities, two levels each ----------
   city: how built up; flora: what grows by the road; side: what lies beyond it;
   sun: apparent size (0 = none), sunY: its height, sunK: the light it gives;
   cloud, stars, wet: 0..1; optional: neon (lit signs) and haze (light hanging under
   the lamps), 0..1, and shade/shine, the tint of the picture's dark and bright parts */
export const ZONES = [
  { id: 'Senja Neon', en: 'Neon Dusk', weather: 'none', city: 1, flora: 'none', side: 'pave', grow: 'palms', neon: 1, haze: 0.35, shade: 0xf4e4ff, shine: 0xfff2e4,
    aurora: 0, sun: 0.2, sunY: 0.045, sunK: 1.5, cloud: 0.55, stars: 0.35, wet: 0.35,
    top: 0x070a1e, mid: 0x3a1746, low: 0xe8622e, fog: 0x3b1c3c, sunA: 0xffd9a0, sunB: 0xff5a2a, halo: 0xff6a3c,
    edge: 0xff2e7a, lamp: 0xffb066, ground: 0x15121a, asphalt: 0x2a2930,
    far: 0x2a1838, near: 0x140d1e, hemi: 0xb06a90, win: 0xffd2a0 },
  { id: 'Bukit Sakura', en: 'Sakura Hills', weather: 'petal', city: 0.12, flora: 'none', side: 'pave', grow: 'sakura', petals: 1,
    aurora: 0, sun: 0.14, sunY: 0.09, sunK: 2, cloud: 0.4, stars: 0.3, wet: 0.2,
    top: 0x1a1c50, mid: 0x6a4a8e, low: 0xff9ab0, fog: 0x7a5a80, sunA: 0xfff0e6, sunB: 0xffa8b8, halo: 0xff8aa8,
    edge: 0xff7ac0, lamp: 0xffd2c0, ground: 0x2c3a26, asphalt: 0x302e38,
    far: 0x5a4a78, near: 0x2c2444, hemi: 0xe0b0d0, win: 0xffd8c0 },
  { id: 'Teluk Senja', en: 'Sunset Bay', weather: 'none', city: 0.35, flora: 'none', side: 'sea', grow: 'beach', neon: 0.7, haze: 0.3, shade: 0xe6e8ff, shine: 0xfff0dc,
    aurora: 0, sun: 0.12, sunY: 0.02, sunK: 1.0, cloud: 0.35, stars: 0.55, wet: 0.3,
    top: 0x040d20, mid: 0x123a56, low: 0xd9783c, fog: 0x2c3444, sunA: 0xffe2a8, sunB: 0xff7a30, halo: 0xff8a4a,
    edge: 0xffa62b, lamp: 0xffc890, ground: 0x0a1c26, asphalt: 0x272a30,
    far: 0x17303f, near: 0x0b1a24, hemi: 0x8aa0b8, win: 0xffd9a0 },
  { id: 'Kota Hujan', en: 'Rain City', weather: 'rain', city: 1.25, flora: 'none', side: 'pave', neon: 1, haze: 1, shade: 0xd4e2ff, shine: 0xfff0dc,
    aurora: 0, sun: 0, sunY: 0.2, sunK: 0.35, cloud: 1, stars: 0, wet: 1,
    top: 0x04060c, mid: 0x0d1828, low: 0x24405c, fog: 0x15243a, sunA: 0xe8f6ff, sunB: 0x6a9ac8, halo: 0x2a5a8a,
    edge: 0x00c8ff, lamp: 0xffd2a4, ground: 0x0a0e14, asphalt: 0x1c2026,
    far: 0x101c2c, near: 0x080e18, hemi: 0x5a7aa8, win: 0xffd6a0 },
  { id: 'Rimba Kabut', en: 'Misty Jungle', weather: 'firefly', city: 0, flora: 'none', side: 'sand', grow: 'jungle', mist: 0.6,
    aurora: 0, sun: 0, sunY: 0.25, sunK: 0.7, cloud: 0.8, stars: 0.2, wet: 0.6,
    top: 0x04120e, mid: 0x0c2a20, low: 0x3c7a58, fog: 0x1c4434, sunA: 0xe8ffe0, sunB: 0x9ae0a8, halo: 0x3a8a60,
    edge: 0xb8ff3a, lamp: 0xe8ffc8, ground: 0x1c3018, asphalt: 0x24292a,
    far: 0x14382a, near: 0x0a1e16, hemi: 0x7ac09a, win: 0xe0ffc0 },
  { id: 'Gurun Bara', en: 'Ember Desert', weather: 'ember', city: 0, flora: 'cactus', side: 'sand', grow: 'desert',
    aurora: 0, sun: 0.075, sunY: 0.2, sunK: 1.1, cloud: 0.2, stars: 1, wet: 0.08,
    top: 0x04050e, mid: 0x1c1420, low: 0x7a3418, fog: 0x35201c, sunA: 0xfff4dc, sunB: 0xe8c89a, halo: 0xb08050,
    edge: 0xff6a1f, lamp: 0xffb060, ground: 0x3a2418, asphalt: 0x302a28,
    far: 0x3a2018, near: 0x20120e, hemi: 0xc08a68, win: 0xffb27a },
  { id: 'Lembah Aurora', en: 'Aurora Valley', weather: 'snow', city: 0, flora: 'none', side: 'snow', grow: 'snow', wild: 0.55, mist: 0.5,
    aurora: 1, sun: 0, sunY: 0.2, sunK: 0.8, cloud: 0.15, stars: 1, wet: 0.45,
    top: 0x020812, mid: 0x06202c, low: 0x14505a, fog: 0x1a3a44, sunA: 0xf2fff9, sunB: 0xa0e8d8, halo: 0x2a9a88,
    edge: 0x06ffa5, lamp: 0xe8f4ff, ground: 0x8fa8b4, asphalt: 0x23282c,
    far: 0x5a7a88, near: 0x1c343e, hemi: 0x8ad8cc, win: 0xffe0b0 },
  { id: 'Kota Fajar', en: 'Dawn City', weather: 'none', city: 1, flora: 'none', side: 'pave', grow: 'avenue', neon: 0.6, haze: 0.3, shade: 0xe2e4ff, shine: 0xfff7ee,
    aurora: 0, sun: 0.16, sunY: 0.06, sunK: 2.6, cloud: 0.5, stars: 0.1, wet: 0.25,
    top: 0x1c3a68, mid: 0x7a7aa8, low: 0xffb98a, fog: 0x8a7488, sunA: 0xfff6dc, sunB: 0xffc070, halo: 0xffb070,
    edge: 0xfff0d0, lamp: 0xffe2b8, ground: 0x2c2c30, asphalt: 0x3a3a40,
    far: 0x6a6484, near: 0x3a3a50, hemi: 0xe8c8c0, win: 0xffe0b0 },
];
/* Outside the tour: the open country of the rumble (rumble.js), by day and by night.
   day: 1 under a high sun; wild: land instead of a town (render/wild.js); mist in the hollows, 0..1 */
export const VALLEY = {
  day: { id: 'Lembah Pinus', en: 'Pine Valley', weather: 'pollen', city: 0, flora: 'none', side: 'wild', day: 1, wild: 1, mist: 0.12,
    aurora: 0, sun: 0.09, sunY: 0.85, sunK: 2.4, cloud: 0.5, stars: 0, wet: 0.03, shade: 0xf0f4ff, shine: 0xfffaf0,
    top: 0x1c5cae, mid: 0x5fa0dc, low: 0xc4def0, fog: 0xa9c6da, sunA: 0xfffaf0, sunB: 0xffeecb, halo: 0x4a4436,
    edge: 0xffd23f, lamp: 0xffc58a, ground: 0x4a6a2a, asphalt: 0x706f70,
    far: 0x4f6f7c, near: 0x35543a, hemi: 0xc2daf0, win: 0xffe0b0 },
  night: { id: 'Lembah Pinus', en: 'Pine Valley', weather: 'firefly', city: 0, flora: 'none', side: 'wild', wild: 1, mist: 0.9,
    aurora: 0, sun: 0.1, sunY: 0.42, sunK: 1.25, cloud: 0.3, stars: 1, wet: 0.2, shade: 0xdbe6ff, shine: 0xfff2e0,
    top: 0x040a1a, mid: 0x10264a, low: 0x2c4c68, fog: 0x1a2e44, sunA: 0xf4f8ff, sunB: 0xa9c4f0, halo: 0x34507c,
    edge: 0xffb347, lamp: 0xffb066, ground: 0x1c2c18, asphalt: 0x2a2c30,
    far: 0x1c3040, near: 0x0d1c1c, hemi: 0x86a4d4, win: 0xffd2a0 },
};
/* A volcano at night: black rock, and lava where the valley has its river. lava: 1 = the land glows (land.js, wild.js) */
export const CRATER = { id: 'Kawah Naga', en: 'Dragon Crater', weather: 'ember', city: 0, flora: 'none', side: 'wild', wild: 1, lava: 1, mist: 0.55,
  aurora: 0, sun: 0.02, sunY: 0.3, sunK: 0.75, cloud: 0.85, stars: 0.25, wet: 0.04, shade: 0xffe2d8, shine: 0xfff0dc,
  top: 0x0b0a1a, mid: 0x2b1838, low: 0x8a2c1e, fog: 0x2c1620, sunA: 0xffc490, sunB: 0xff7a3c, halo: 0x5a1c0c,
  edge: 0xff6a1f, lamp: 0xffd2a0, ground: 0x1c1614, asphalt: 0x2b2726,
  far: 0x2a1c26, near: 0x170f16, hemi: 0x9a90b8, win: 0xffb070 };
export const zoneIndex = (L) => Math.floor((L - 1) / 2) % ZONES.length;
export const zoneOf = (L) => ZONES[zoneIndex(L)];
