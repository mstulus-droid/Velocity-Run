// Level ladder: how long each level is, how hard it gets, and how it looks.
//
// Difficulty follows one slow saturating curve (`k`) over the level number, so
// the climb stretches over tens of kilometres instead of topping out after the
// first five. New kinds of traffic join at fixed levels; within a level the
// traffic thickens towards the end and thins out again after the gate.

import { clamp } from './config.js';

/** Length of level L (1-based) in metres. */
export const levelLen = (L) => Math.min(1500 + 150 * (L - 1), 3600);

/** Every tuning number the rules need, for level L with progress p (0..1). */
export function difficulty(L, p) {
  const x = L - 1 + p;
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
    slack: Math.max(0.85 - 0.035 * x, 0.36),                   // seconds a gap must stay open
    pull: 0.22 + 0.1 * k,                                     // how hard bends push outwards
  };
}

/** Which line the level banner shows (keys live in i18n.js). */
export const LEVEL_NOTE = { 2: 'lvSignal', 3: 'lvTruck', 4: 'lvConvoy', 6: 'lvOncoming', 8: 'lvReckless', 10: 'lvAnyLane' };

/* ---------- zones: a new look every two levels ---------- */
export const ZONES = [
  { id: 'Senja Neon', en: 'Neon Dusk', weather: 'none', aurora: 0,
    top: 0x090318, mid: 0x2b0a4e, low: 0x7a1360, fog: 0x3a0c52, sunA: 0xffe08a, sunB: 0xff006e, halo: 0xff1a7c,
    edge: 0xff2e86, lane: 0x00f5ff, grid: 0xb02cff, ground: 0x1a0930, asphalt: 0x241735, rumble: 0xc4105e,
    far: 0x240a44, near: 0x160525, hemi: 0xd04ab0, win: 0xffffff },
  { id: 'Teluk Senja', en: 'Sunset Bay', weather: 'none', aurora: 0,
    top: 0x03132e, mid: 0x0d4a6e, low: 0xff7a45, fog: 0x57405f, sunA: 0xfff3b0, sunB: 0xff5a1f, halo: 0xff7a30,
    edge: 0xffa62b, lane: 0xfff1c9, grid: 0x14b8c4, ground: 0x06202e, asphalt: 0x1b2438, rumble: 0xd9541e,
    far: 0x14385a, near: 0x0a1e33, hemi: 0xffa27a, win: 0xffd9a0 },
  { id: 'Kota Hujan', en: 'Rain City', weather: 'rain', aurora: 0,
    top: 0x02040f, mid: 0x0b1a45, low: 0x1f4d8c, fog: 0x14284f, sunA: 0xe8f6ff, sunB: 0x3f8cff, halo: 0x2f6fff,
    edge: 0x00d5ff, lane: 0xff4fa3, grid: 0x2a5bff, ground: 0x070d22, asphalt: 0x151d33, rumble: 0x1767c9,
    far: 0x10234f, near: 0x080f26, hemi: 0x5a8cff, win: 0x9fd4ff },
  { id: 'Gurun Bara', en: 'Ember Desert', weather: 'ember', aurora: 0,
    top: 0x140205, mid: 0x4f0d12, low: 0xd9401a, fog: 0x5a1a18, sunA: 0xfff0a0, sunB: 0xff2a00, halo: 0xff4a10,
    edge: 0xff5a1f, lane: 0xffd23f, grid: 0xff5a26, ground: 0x210a0a, asphalt: 0x2a1718, rumble: 0xb3200f,
    far: 0x4a1114, near: 0x26080b, hemi: 0xff7a4a, win: 0xffb27a },
  { id: 'Lembah Aurora', en: 'Aurora Valley', weather: 'snow', aurora: 1,
    top: 0x020a1a, mid: 0x06283a, low: 0x0f6b62, fog: 0x0f3d47, sunA: 0xf2fff9, sunB: 0x35e0b0, halo: 0x1fd6a0,
    edge: 0x06ffa5, lane: 0xc9a6ff, grid: 0x17c79a, ground: 0x061a20, asphalt: 0x16262f, rumble: 0x0c9a70,
    far: 0x0d3440, near: 0x071b24, hemi: 0x7affd8, win: 0xb8ffe6 },
  { id: 'Hiperruang', en: 'Hyperspace', weather: 'warp', aurora: 0.45,
    top: 0x000005, mid: 0x12043a, low: 0x4a1fd0, fog: 0x1d0c55, sunA: 0xffffff, sunB: 0xa64bff, halo: 0x8a3cff,
    edge: 0xe9e4ff, lane: 0xff4bd8, grid: 0x7a5cff, ground: 0x07031a, asphalt: 0x17122e, rumble: 0x5a2be0,
    far: 0x1c0b55, near: 0x0d052c, hemi: 0xb79cff, win: 0xd9ccff },
];
export const zoneOf = (L) => ZONES[Math.floor((L - 1) / 2) % ZONES.length];

/* ---------- paint jobs, unlocked by the best level ever reached ---------- */
export const PAINTS = [
  { level: 1, color: 0xe6006a }, { level: 3, color: 0x00c8e0 }, { level: 5, color: 0xffb000 },
  { level: 8, color: 0x05d98b }, { level: 12, color: 0x8b2cff }, { level: 16, color: 0xf4f1ff },
];
