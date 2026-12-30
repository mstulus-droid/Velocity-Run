// The garage: what each car costs, its paint, engine and character, cheapest first.
//
// Real makes and models (the owner's wish, 26 Dec 2026), ranked by what the real
// cars do (27 Dec 2026). `id` is only a key: it is in the players' saves, so it
// never changes, whatever car it stands for. It names the model
// (assets/cars/<id>.bin, and <id>-r.bin for the rivals) and
// the engine recording (assets/audio/<id>.mp3), taken from that very type of car
// (27 Dec 2026; the nearest relatives are named in CREDITS.txt). `wing` = no
// spoiler can be bolted on, `turbo` = it hisses without the workshop's help,
// `electric` = no gears.
//
// `hp`, `t100` (0-100 km/h in seconds), `vmax` (km/h) and `mass` (kg) are the
// real car's; how it drives follows from them, so a car can only be made faster by
// correcting its data. No maker quotes a figure for the Civic's 0-100, the
// Mustang's top speed, or the One:1 and the MCL35M: those are estimates. `gears`
// is the real gearbox, `shift` how long a change takes in seconds: a clutch pedal
// and a lever, or two clutches and a paddle. `stop` is
// the braking distance from 100 km/h in metres, `g` the sideways grip on dry
// asphalt, `nose` the share of the weight on the front wheels, `drive` the driven
// wheels. Where they come from, and which are estimates, is in assets/CARS.md.
// `down` (downforce at full speed, share of the grip) and `lag` (share of the pull
// that waits for the turbo) are judgements.

import { clamp } from './config.js';

const CAR_DATA = [
  { id: 'i4', name: 'Toyota AE86 Trueno', year: 1983, engine: '4 silinder', engineEn: 'Inline-4', hp: 128, t100: 8.5, vmax: 195, mass: 940, gears: 5, shift: 0.26, stop: 45, g: 0.78, nose: 53, drive: 'rwd', price: 0, color: 0xf2f3f5 },
  { id: 'f4', name: 'Honda Civic EG6', year: 1991, engine: '4 silinder VTEC', engineEn: 'VTEC inline-4', hp: 168, t100: 7.3, vmax: 215, mass: 1040, gears: 5, shift: 0.24, stop: 40, g: 0.83, nose: 61, drive: 'fwd', price: 450, color: 0xd4b400 },
  { id: 'big', name: 'Ford Mustang Mach 1', year: 1970, engine: 'V8 klasik', engineEn: 'Classic V8', hp: 335, t100: 5.7, vmax: 200, mass: 1636, gears: 4, shift: 0.32, stop: 50, g: 0.72, nose: 59, drive: 'rwd', price: 900, color: 0x8a1008, wing: true },
  { id: 'rot', name: 'Porsche 911 Turbo 930', year: 1975, engine: 'Boxer 6 turbo', engineEn: 'Turbo flat-6', hp: 256, t100: 5.5, vmax: 250, mass: 1140, gears: 4, shift: 0.28, stop: 42, g: 0.81, nose: 38, drive: 'rwd', lag: 0.3, price: 2000, color: 0xb0b4ba, turbo: true, wing: true },
  { id: 'v6', name: 'BMW M3 E36', year: 1992, engine: '6 silinder', engineEn: 'Inline-6', hp: 282, t100: 6, vmax: 250, mass: 1460, gears: 5, shift: 0.24, stop: 37, g: 0.9, nose: 50, drive: 'rwd', price: 2800, color: 0x0a6aa8 },
  { id: 'ev', name: 'Tesla Cybertruck', year: 2023, engine: 'Listrik', engineEn: 'Electric', hp: 845, t100: 2.7, vmax: 209, mass: 3130, gears: 1, shift: 0, stop: 42, g: 0.75, nose: 50, drive: 'awd', price: 4000, color: 0xa8acb0, wing: true, electric: true },
  { id: 'v8f', name: 'Ferrari 348 TB', year: 1989, engine: 'V8 sport', engineEn: 'V8', hp: 296, t100: 5.6, vmax: 275, mass: 1393, gears: 5, shift: 0.26, stop: 38, g: 0.9, nose: 42, drive: 'rwd', price: 5500, color: 0xb80812 },
  { id: 'i6t', name: 'Nissan Skyline GT-R R34', year: 1999, engine: '6 silinder twin turbo', engineEn: 'Twin-turbo inline-6', hp: 276, t100: 4.9, vmax: 250, mass: 1560, gears: 6, shift: 0.22, stop: 37, g: 0.95, nose: 57, drive: 'awd', lag: 0.15, price: 7500, color: 0x1238b8, turbo: true, wing: true },
  { id: 'dsl', name: 'Audi TT RS', year: 2013, engine: '5 silinder turbo', engineEn: 'Turbo inline-5', hp: 335, t100: 4.6, vmax: 250, mass: 1450, gears: 7, shift: 0.08, stop: 38, g: 0.96, nose: 59, drive: 'awd', lag: 0.08, price: 10000, color: 0xc4c8cc, turbo: true },
  { id: 'w12', name: 'Ferrari Testarossa', year: 1984, engine: '12 silinder', engineEn: 'Flat-12', hp: 385, t100: 5.3, vmax: 290, mass: 1708, gears: 5, shift: 0.28, stop: 50, g: 0.87, nose: 40, drive: 'rwd', price: 13000, color: 0xeceef0 },
  { id: 'v6t', name: 'Nissan GT-R R35', year: 2008, engine: 'V6 twin turbo', hp: 473, t100: 3.6, vmax: 310, mass: 1740, gears: 6, shift: 0.08, stop: 35, g: 0.97, nose: 54, drive: 'awd', lag: 0.08, down: 0.05, price: 17000, color: 0x5a6068, turbo: true, wing: true },
  { id: 'v8', name: 'Chevrolet Corvette C8', year: 2020, engine: 'V8', hp: 495, t100: 3, vmax: 296, mass: 1654, gears: 8, shift: 0.06, stop: 35.5, g: 1.03, nose: 39, drive: 'rwd', down: 0.05, price: 22000, color: 0xe06a00, wing: true },
  { id: 'v10', name: 'Lamborghini Gallardo', year: 2010, engine: 'V10', hp: 552, t100: 3.7, vmax: 325, mass: 1500, gears: 6, shift: 0.12, stop: 36, g: 1, nose: 43, drive: 'awd', price: 29000, color: 0x5ab010 },
  { id: 'v12', name: 'Lamborghini Countach LPI 800-4', year: 2021, engine: 'V12 hybrid', hp: 803, t100: 2.8, vmax: 355, mass: 1595, gears: 7, shift: 0.07, stop: 31, g: 1.1, nose: 43, drive: 'awd', down: 0.08, price: 42000, color: 0xd8dce2 },
  { id: 'v8s', name: 'Koenigsegg One:1', year: 2014, engine: 'V8 twin turbo', hp: 1341, t100: 2.8, vmax: 440, mass: 1360, gears: 7, shift: 0.06, stop: 28, g: 1.5, nose: 44, drive: 'rwd', lag: 0.1, down: 0.33, price: 70000, color: 0xd8dade, wing: true },
  { id: 'f1', name: 'McLaren MCL35M', year: 2021, engine: 'V6 turbo hybrid', hp: 1000, t100: 2.6, vmax: 344, mass: 752, gears: 8, shift: 0.03, stop: 15, g: 2, nose: 45.5, drive: 'rwd', down: 0.8, price: 120000, color: 0xff6a00, wing: true },
];
/* ---------- pull: the tyres limit it at first, then horsepower against weight and wind ---------- */
const RUSH = 3.4;           // the game's clock against the real one from a standstill, and three times that at top speed; the same for every car
const FIRST = CAR_DATA[0];
/** Seconds to `to` km/h with `rate(v)` in km/h per second. */
const timeTo = (to, rate) => { let v = 0, t = 0; while (v < to && t < 99) { v += rate(v) * 0.01; t += 0.01; } return t; };
function pullOf({ hp, mass, vmax, t100 }) {
  const power = (8200 * hp) / (mass + 80), real = (off) => (v) => Math.min(off, power / Math.max(v, 1)) * (1 - (v / vmax) ** 3);      // a driver aboard, 15% lost on the way to the wheels
  let lo = 5, hi = 200;                                     // the push off the line that gives the real 0-100
  for (let i = 0; i < 30; i++) { const off = (lo + hi) / 2; if (timeTo(100, real(off)) > t100) lo = off; else hi = off; }
  /** Share of the cruising speed gained per second at `x` of the top speed, before the wind. */
  return (x) => (Math.min(hi, power / Math.max(x * vmax, 1)) * RUSH * (1 + 2 * Math.min(x, 1))) / Math.sqrt(vmax * FIRST.vmax);
}
const FIRM = { rwd: 1, awd: 0.7, fwd: 0.5 };               // how willingly the tail comes round
/** How it drives; 1 = the first car. Top speed is a fraction of the real spread: the slowest still has to win level 1. */
function statOf(c) {
  const pull = pullOf(c), heavy = c.mass / FIRST.mass, wind = (x) => pull(x) * (1 - x ** 3), grip = (c.g / FIRST.g) ** 0.7;
  return {
    top: 1 + 0.15 * (Math.max(0, c.vmax - 195) / 245) ** 0.8, pull, accel: timeTo(0.9, wind), grip,
    brake: FIRST.stop / c.stop, down: c.down ?? 0, lag: c.lag ?? 0,
    nimble: heavy ** -0.3 * (c.nose < 48 && c.nose > 40 ? 1.08 : 1),                  // engine between the axles: less to swing round
    coast: (heavy ** -0.4) * (c.electric ? 2.2 : 1) * (1 + 2 * (c.down ?? 0)),        // weight rolls on; a motor charges, wings drag
    tail: (FIRM[c.drive] * ((100 - c.nose) / (100 - FIRST.nose)) ** 0.5) / grip ** 0.5, settle: c.nose / FIRST.nose, awd: c.drive === 'awd',
    soft: clamp((1.9 - c.g) / (1.9 - FIRST.g), 0.15, 1.2),                            // how far the body leans
    hurt: 1 - 0.45 * clamp((c.mass - 940) / 2190, 0, 1),
  };
}
export const CARS = CAR_DATA.map((c) => ({ ...c, stat: statOf(c) }));
const SLOWEST = CARS[0].stat.accel;                         // so far seconds; from here on 1 = the first car, more = quicker
for (const { stat } of CARS) stat.accel = SLOWEST / stat.accel;
export const engineOf = (c, lang) => (lang === 'en' && c.engineEn ? c.engineEn : c.engine);
export const carLabel = (c, lang) => c.name + ' · ' + engineOf(c, lang);

/* ---------- what can be done to its looks ----------
   Every option is bought once and then fits every car. Item 0 is what the car
   comes with. Colours are hex, `price` is per option of that kind. */
const flat = (price, list) => list.map((v, i) => ({ v, price: i ? price : 0 }));
export const LOOKS = {
  paint: [...flat(80, [null, 0xf2f3f5, 0x0a0b0e, 0x6a7078, 0xc00a14, 0xff5a00, 0xf2c200, 0x2aa82a, 0x006a5a, 0x0a86ff, 0x101a80, 0x6a14c0, 0xff3a9a, 0x5a3416]), { v: 0xb87a18, price: 0, key: true }],      // the last one is not for sale: see the golden spanners in rumble.js
  finish: flat(400, ['metal', 'matte', 'candy', 'chrome']),
  stripe: flat(200, ['none', 'twin', 'wide', 'side', 'split', 'fade']),
  rim: flat(150, [null, 0x101114, 0xffffff, 0xe0a020, 0xd01020, 0x18a0ff, 0x30d060, 0xff4aa8]),
  wing: flat(450, ['none', 'lip', 'gt']),
  glow: flat(350, [null, 0x18b8ff, 0xff1a70, 0x28ff70, 0x9a30ff, 0xffa010, 'rainbow']),
  flame: flat(250, [null, 0xff2a10, 0x28ff50, 0xb030ff, 0xff40b0, 0xffb010]),
};
