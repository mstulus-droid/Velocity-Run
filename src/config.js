// Velocity Run — central tuning.
//
// Two coordinate systems live here and it matters which is which:
//
//   * GAME units — the ones the original pseudo-3D game ran in. `pos`, `SEGLEN`,
//     `ROADW`, car speeds, collision windows. Every gameplay number below is
//     still in the units of the 2D version.
//   * RENDER units — what the Three.js scene uses. Lateral (x) and vertical (y)
//     are the same as game units; the z axis is stretched by Z_STRETCH so that
//     a car long enough to look like a car still matches the collision window
//     it was tuned with.

/* ---------- track / gameplay (difficulty lives in levels.js) ---------- */
export const SEGLEN = 200;          // length of one road segment, game units
export const ROADW = 2200;          // half-width of the road, game units
export const DRAW_DIST = 190;       // segments the game logic looks ahead (spawning)
export const LANE_X = [-0.66, 0, 0.66];
export const UNITS_PER_M = 110;     // game units per metre (HUD speed/distance)

/* ---------- render ---------- */
export const Z_STRETCH = 3;               // game z → render z
export const Y_SCALE = 0.35;              // hills are visual only; tame them so slopes read as roads
export const SEG_R = SEGLEN * Z_STRETCH;  // one segment in render units
export const ROAD_ROWS = DRAW_DIST;       // segments of road actually meshed
export const BACK_ROWS = 50;              // rows kept behind the player: the camera, and what the mirror shows
export const CURVE_RAD = 0.0030;          // radians of heading per unit of `curve`, per segment

// A fairly long lens: it keeps distant traffic legible (the 2D build's
// projection was effectively telephoto too) and flattens the road into that
// endless-highway look.
export const CAM = {
  back: 4600,        // render units behind the car
  height: 1550,      // render units above the road
  lookAhead: 7,      // segments ahead the camera aims at
  lookUp: 260,
  fov: 48,
  fovBoost: 60,
  lag: 9,            // lateral follow stiffness
};

/* Car proportions, render units. A car long enough to look like a car is
   longer than the crash window (1.4 segments), so traffic is drawn slightly
   ahead of its logical position — see visOffset in render/world.js — which
   puts the moment of visual contact exactly on the moment of the crash. */
export const CAR = {
  width: 1150,
  length: 2600,
};

export const SKY_R = 160000;              // backdrop radius; camera far plane sits beyond it

/* ---------- traffic ---------- */
// what people actually drive: mostly white, silver, grey and black, some colour
export const CAR_COLORS = [0xe8eaee, 0xe8eaee, 0xaab0b8, 0x5a6068, 0x16181c, 0x16181c, 0x8c1016, 0x12306e, 0x0f4a4a, 0xb8860b];

/** Traffic: half-width in lane units, length and height in render units, how common. */
export const KINDS = {
  sedan: { halfW: 0.24, len: 2600, h: 784, often: 3 },                      // BMW 5 series E34
  mercy: { halfW: 0.27, len: 2700, h: 803, often: 3 },                      // Mercedes-Benz E class W212
  civic: { halfW: 0.26, len: 2600, h: 797, often: 3 },                      // Honda Civic
  corolla: { halfW: 0.26, len: 2480, h: 831, often: 3 },                    // Toyota Corolla E70
  suv: { halfW: 0.28, len: 2550, h: 1095, often: 3 },                       // Mitsubishi Pajero
  kombi: { halfW: 0.25, len: 2500, h: 1135, often: 1 },                     // Volkswagen Type 2
  taxi: { halfW: 0.25, len: 2650, h: 817, often: 2, color: 0xffb400 },      // Ford Crown Victoria
  pickup: { halfW: 0.25, len: 2720, h: 948, often: 2 },                     // Ford Ranger Raptor
  van: { halfW: 0.24, len: 2950, h: 1282, often: 2 },                       // Mercedes-Benz Sprinter
  truck: { halfW: 0.34, len: 4200, h: 1450, big: true, color: 0x2f6b4f },   // Isuzu FFR
  bus: { halfW: 0.27, len: 4600, h: 1246, big: true, color: 0xd8dbe0 },     // Isuzu Erga Mio
  // out on a call now and then; beacon: [height, z] of the flashing lights
  police: { halfW: 0.25, len: 2700, h: 827, rescue: true, color: 0xf2f4f6, beacon: [827, -80] },
  ambulance: { halfW: 0.24, len: 2950, h: 1330, rescue: true, color: 0xf4f5f2, beacon: [1335, 420] },
  fire: { halfW: 0.33, len: 4400, h: 1575, rescue: true, color: 0xb80c0c, beacon: [1560, 1750] },
  ramp: { halfW: 0.34, len: 4400, h: 900, big: true, color: 0xd98a00 },   // car carrier with its ramp down
};

/* ---------- quality profiles ---------- */
// Picked once at boot from the device, then downgraded automatically if the
// frame rate can't hold up (see main.js).
// mirror: size of the wet road's reflection, a share of the screen; lightsOnly: it shows
// just what shines (layer LIT), a handful of draw calls instead of the whole scene.
export const LIT = 2;
export const QUALITY = {
  tinggi: { maxPixelRatio: 2, bloom: true, bloomStrength: 0.42, antialias: true, stars: 900, props: 56, weather: 900, buildings: 150, particles: true, mirror: 0.5, shadow: 2048 },
  sedang: { maxPixelRatio: 1.5, bloom: true, bloomStrength: 0.36, antialias: true, stars: 500, props: 40, weather: 420, buildings: 96, particles: true, mirror: 0.3, lightsOnly: true, shadow: 1024 },
  rendah: { maxPixelRatio: 1, bloom: false, bloomStrength: 0, antialias: false, stars: 260, props: 26, weather: 160, buildings: 60, particles: false, mirror: 0, shadow: 0 },
};
export const QUALITY_ORDER = ['tinggi', 'sedang', 'rendah'];

/* ---------- small helpers shared everywhere ---------- */
export const rnd = (a, b) => a + Math.random() * (b - a);
/** Random numbers that come out the same for the same seed. */
export const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeIn = (a, b, p) => a + (b - a) * p * p;
export const easeInOut = (a, b, p) => a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);
