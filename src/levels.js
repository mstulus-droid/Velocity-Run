// Level ladder: how long each level is, how hard it gets, and how it looks.
//
// The route is twelve levels long, two per city, and ends at the hospital.
// Difficulty follows one slow saturating curve (`k`) over the level number;
// within a level the traffic thickens towards the end and thins out again after
// the gate. After a delivery the next shift runs the same route harder.

import { clamp } from './config.js';

export const LAST_LEVEL = 12;
const SHIFT_STEP = 6;       // a new shift starts this many levels up the curve

/** Length of level L (1-based) in metres. */
export const levelLen = (L) => Math.min(1500 + 150 * (L - 1), 3600);
/** Metres from the start of the route to the start of level L. */
export const levelStart = (L) => { let m = 0; for (let i = 1; i < L; i++) m += levelLen(i); return m; };
export const ROUTE_LEN = levelStart(LAST_LEVEL + 1);

/** Every tuning number the rules need, for level `level` with progress p (0..1) on a given shift. */
export function difficulty(level, p, shift = 1) {
  const x = level - 1 + p + (shift - 1) * SHIFT_STEP;
  const L = Math.floor(x) + 1;
  const k = 1 - Math.exp(-x / 14);
  return {
    speed: 7500 + 5300 * k,                                   // game units/s, before nitro
    cars: Math.round((9 + 21 * k) * (0.82 + 0.3 * p)),
    truck: L < 3 ? 0.05 : clamp(0.12 + 0.012 * x, 0, 0.27),
    laneChange: L < 2 ? 0.12 : clamp(0.32 + 0.03 * x, 0, 0.75),
    signalT: Math.max(1.15 - 0.04 * x, 0.55),                 // seconds of blinker before moving
    lateral: 0.45 + 0.35 * k,                                 // lane-change speed
    convoy: L < 4 ? 0 : clamp(0.14 + 0.02 * (x - 3), 0, 0.42),
    oncomingEvery: L < 6 ? 0 : Math.max(14 - 0.5 * (x - 5), 6),
    oncomingAnyLane: L >= 10,
    slack: Math.max(0.85 - 0.035 * x, 0.36),                  // seconds a gap must stay open
    pull: 0.22 + 0.1 * k,                                     // how hard bends push outwards
    rampEvery: L < 2 ? 0 : 17,                                // seconds between car carriers
    huntAt: L < 2 ? [] : L < 7 ? [0.3] : [0.15, 0.62],        // level progress at which hunters turn up
    huntSpeed: 1.2 + 0.06 * k,                                // share of cruising speed
    huntWind: 1.05 - 0.45 * k,                                // seconds of warning before they ram
  };
}

/** Which line the level banner shows (keys live in i18n.js). */
export const LEVEL_NOTE = { 2: 'lvSignal', 3: 'lvTruck', 4: 'lvConvoy', 6: 'lvOncoming', 8: 'lvReckless', 10: 'lvAnyLane' };

/* ---------- the six cities, two levels each ----------
   city: how built up; flora: what grows by the road; side: what lies beyond it;
   sun: apparent size (0 = none), sunY: its height, sunK: the light it gives;
   cloud, stars, wet: 0..1 */
export const ZONES = [
  { id: 'Senja Neon', en: 'Neon Dusk', weather: 'none', city: 1, flora: 'palm', side: 'pave',
    aurora: 0, sun: 0.2, sunY: 0.045, sunK: 1.5, cloud: 0.55, stars: 0.35, wet: 0.35,
    top: 0x070a1e, mid: 0x3a1746, low: 0xe8622e, fog: 0x3b1c3c, sunA: 0xffd9a0, sunB: 0xff5a2a, halo: 0xff6a3c,
    edge: 0xff2e7a, lamp: 0xffb066, ground: 0x15121a, asphalt: 0x2a2930,
    far: 0x2a1838, near: 0x140d1e, hemi: 0xb06a90, win: 0xffd2a0 },
  { id: 'Teluk Senja', en: 'Sunset Bay', weather: 'none', city: 0.35, flora: 'palm', side: 'sea',
    aurora: 0, sun: 0.12, sunY: 0.02, sunK: 1.0, cloud: 0.35, stars: 0.55, wet: 0.3,
    top: 0x040d20, mid: 0x123a56, low: 0xd9783c, fog: 0x2c3444, sunA: 0xffe2a8, sunB: 0xff7a30, halo: 0xff8a4a,
    edge: 0xffa62b, lamp: 0xffc890, ground: 0x0a1c26, asphalt: 0x272a30,
    far: 0x17303f, near: 0x0b1a24, hemi: 0x8aa0b8, win: 0xffd9a0 },
  { id: 'Kota Hujan', en: 'Rain City', weather: 'rain', city: 1.25, flora: 'none', side: 'pave',
    aurora: 0, sun: 0, sunY: 0.2, sunK: 0.35, cloud: 1, stars: 0, wet: 1,
    top: 0x04060c, mid: 0x0d1828, low: 0x24405c, fog: 0x15243a, sunA: 0xe8f6ff, sunB: 0x6a9ac8, halo: 0x2a5a8a,
    edge: 0x00c8ff, lamp: 0xcfe4ff, ground: 0x0a0e14, asphalt: 0x1c2026,
    far: 0x101c2c, near: 0x080e18, hemi: 0x5a7aa8, win: 0xbfdcff },
  { id: 'Gurun Bara', en: 'Ember Desert', weather: 'ember', city: 0, flora: 'cactus', side: 'sand',
    aurora: 0, sun: 0.075, sunY: 0.2, sunK: 1.1, cloud: 0.2, stars: 1, wet: 0.08,
    top: 0x04050e, mid: 0x1c1420, low: 0x7a3418, fog: 0x35201c, sunA: 0xfff4dc, sunB: 0xe8c89a, halo: 0xb08050,
    edge: 0xff6a1f, lamp: 0xffb060, ground: 0x3a2418, asphalt: 0x302a28,
    far: 0x3a2018, near: 0x20120e, hemi: 0xc08a68, win: 0xffb27a },
  { id: 'Lembah Aurora', en: 'Aurora Valley', weather: 'snow', city: 0.12, flora: 'pine', side: 'snow',
    aurora: 1, sun: 0, sunY: 0.2, sunK: 0.8, cloud: 0.15, stars: 1, wet: 0.45,
    top: 0x020812, mid: 0x06202c, low: 0x14505a, fog: 0x1a3a44, sunA: 0xf2fff9, sunB: 0xa0e8d8, halo: 0x2a9a88,
    edge: 0x06ffa5, lamp: 0xe8f4ff, ground: 0x8fa8b4, asphalt: 0x23282c,
    far: 0x5a7a88, near: 0x1c343e, hemi: 0x8ad8cc, win: 0xffe0b0 },
  { id: 'Kota Fajar', en: 'Dawn City', weather: 'none', city: 1, flora: 'tree', side: 'pave',
    aurora: 0, sun: 0.16, sunY: 0.06, sunK: 2.6, cloud: 0.5, stars: 0.1, wet: 0.25,
    top: 0x1c3a68, mid: 0x7a7aa8, low: 0xffb98a, fog: 0x8a7488, sunA: 0xfff6dc, sunB: 0xffc070, halo: 0xffb070,
    edge: 0xfff0d0, lamp: 0xffe2b8, ground: 0x2c2c30, asphalt: 0x3a3a40,
    far: 0x6a6484, near: 0x3a3a50, hemi: 0xe8c8c0, win: 0xffe0b0 },
];
export const zoneIndex = (L) => Math.floor((Math.min(L, LAST_LEVEL) - 1) / 2);
export const zoneOf = (L) => ZONES[zoneIndex(L)];
