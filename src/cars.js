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
// real car's; `stat` follows from them, so a car can only be made faster by
// correcting its data. No maker quotes a figure for the Civic's 0-100, the
// Mustang's top speed, or the One:1 and the MCL35M: those are estimates. `gears`
// is the real gearbox, `shift` how long a change takes in seconds: a clutch pedal
// and a lever, or two clutches and a paddle. `grip` is a judgement: tyres, drive
// and downforce.

import { clamp } from './config.js';

const CAR_DATA = [
  { id: 'i4', name: 'Toyota AE86 Trueno', year: 1983, engine: '4 silinder', engineEn: 'Inline-4', hp: 128, t100: 8.5, vmax: 195, mass: 940, gears: 5, shift: 0.26, grip: 1, price: 0, color: 0xf2f3f5 },
  { id: 'f4', name: 'Honda Civic EG6', year: 1991, engine: '4 silinder VTEC', engineEn: 'VTEC inline-4', hp: 168, t100: 7.3, vmax: 215, mass: 1040, gears: 5, shift: 0.24, grip: 1.03, price: 300, color: 0xd4b400 },
  { id: 'big', name: 'Ford Mustang Mach 1', year: 1970, engine: 'V8 klasik', engineEn: 'Classic V8', hp: 335, t100: 5.7, vmax: 200, mass: 1636, gears: 4, shift: 0.32, grip: 0.97, price: 500, color: 0x8a1008, wing: true },
  { id: 'rot', name: 'Porsche 911 Turbo 930', year: 1975, engine: 'Boxer 6 turbo', engineEn: 'Turbo flat-6', hp: 256, t100: 5.5, vmax: 250, mass: 1140, gears: 4, shift: 0.28, grip: 1.02, price: 850, color: 0xb0b4ba, turbo: true, wing: true },
  { id: 'v6', name: 'BMW M3 E36', year: 1992, engine: '6 silinder', engineEn: 'Inline-6', hp: 282, t100: 6, vmax: 250, mass: 1460, gears: 5, shift: 0.24, grip: 1.06, price: 1200, color: 0x0a6aa8 },
  { id: 'ev', name: 'Tesla Cybertruck', year: 2023, engine: 'Listrik', engineEn: 'Electric', hp: 845, t100: 2.7, vmax: 209, mass: 3130, gears: 1, shift: 0, grip: 0.96, price: 1700, color: 0xa8acb0, wing: true, electric: true },
  { id: 'v8f', name: 'Ferrari 348 TB', year: 1989, engine: 'V8 sport', engineEn: 'V8', hp: 296, t100: 5.6, vmax: 275, mass: 1393, gears: 5, shift: 0.26, grip: 1.08, price: 2200, color: 0xb80812 },
  { id: 'i6t', name: 'Nissan Skyline GT-R R34', year: 1999, engine: '6 silinder twin turbo', engineEn: 'Twin-turbo inline-6', hp: 276, t100: 4.9, vmax: 250, mass: 1560, gears: 6, shift: 0.22, grip: 1.11, price: 2800, color: 0x1238b8, turbo: true, wing: true },
  { id: 'dsl', name: 'Audi TT RS', year: 2013, engine: '5 silinder turbo', engineEn: 'Turbo inline-5', hp: 335, t100: 4.6, vmax: 250, mass: 1450, gears: 7, shift: 0.08, grip: 1.11, price: 3500, color: 0xc4c8cc, turbo: true },
  { id: 'w12', name: 'Ferrari Testarossa', year: 1984, engine: '12 silinder', engineEn: 'Flat-12', hp: 385, t100: 5.3, vmax: 290, mass: 1708, gears: 5, shift: 0.28, grip: 1.06, price: 4200, color: 0xeceef0 },
  { id: 'v6t', name: 'Nissan GT-R R35', year: 2008, engine: 'V6 twin turbo', hp: 473, t100: 3.6, vmax: 310, mass: 1740, gears: 6, shift: 0.08, grip: 1.16, price: 5000, color: 0x5a6068, turbo: true, wing: true },
  { id: 'v8', name: 'Chevrolet Corvette C8', year: 2020, engine: 'V8', hp: 495, t100: 3, vmax: 296, mass: 1654, gears: 8, shift: 0.06, grip: 1.18, price: 7000, color: 0xe06a00, wing: true },
  { id: 'v10', name: 'Lamborghini Gallardo', year: 2010, engine: 'V10', hp: 552, t100: 3.7, vmax: 325, mass: 1500, gears: 6, shift: 0.12, grip: 1.17, price: 8200, color: 0x5ab010 },
  { id: 'v12', name: 'Lamborghini Countach LPI 800-4', year: 2021, engine: 'V12 hybrid', hp: 803, t100: 2.8, vmax: 355, mass: 1595, gears: 7, shift: 0.07, grip: 1.21, price: 9500, color: 0xd8dce2 },
  { id: 'v8s', name: 'Koenigsegg One:1', year: 2014, engine: 'V8 twin turbo', hp: 1341, t100: 2.8, vmax: 440, mass: 1360, gears: 7, shift: 0.06, grip: 1.27, price: 13000, color: 0xd8dade, wing: true },
  { id: 'f1', name: 'McLaren MCL35M', year: 2021, engine: 'V6 turbo hybrid', hp: 1000, t100: 2.6, vmax: 344, mass: 752, gears: 8, shift: 0.03, grip: 1.6, price: 18000, color: 0xff6a00, wing: true },
];
/** Multipliers on top speed, pull, grip and how much a wreck costs; 1 = the first car. The spread is a fraction of the real one: the slowest still has to win level 1. */
const statOf = ({ vmax, t100, grip, mass }) => ({
  top: 1 + 0.15 * (Math.max(0, vmax - 195) / 245) ** 0.8,
  accel: 1 + 0.4 * (Math.max(0, 8.5 - t100) / 5.9) ** 1.2,
  grip, hurt: 1 - 0.45 * clamp((mass - 940) / 2190, 0, 1),
});
export const CARS = CAR_DATA.map((c) => ({ ...c, stat: statOf(c) }));
export const engineOf = (c, lang) => (lang === 'en' && c.engineEn ? c.engineEn : c.engine);
export const carLabel = (c, lang) => c.name + ' · ' + engineOf(c, lang);

/* ---------- what can be done to its looks ----------
   Every option is bought once and then fits every car. Item 0 is what the car
   comes with. Colours are hex, `price` is per option of that kind. */
const flat = (price, list) => list.map((v, i) => ({ v, price: i ? price : 0 }));
export const LOOKS = {
  paint: flat(80, [null, 0xf2f3f5, 0x0a0b0e, 0x6a7078, 0xc00a14, 0xff5a00, 0xf2c200, 0x2aa82a, 0x006a5a, 0x0a86ff, 0x101a80, 0x6a14c0, 0xff3a9a, 0x5a3416]),
  finish: flat(400, ['metal', 'matte', 'candy', 'chrome']),
  stripe: flat(200, ['none', 'twin', 'wide', 'side', 'split', 'fade']),
  rim: flat(150, [null, 0x101114, 0xffffff, 0xe0a020, 0xd01020, 0x18a0ff, 0x30d060, 0xff4aa8]),
  wing: flat(450, ['none', 'lip', 'gt']),
  glow: flat(350, [null, 0x18b8ff, 0xff1a70, 0x28ff70, 0x9a30ff, 0xffa010, 'rainbow']),
  flame: flat(250, [null, 0xff2a10, 0x28ff50, 0xb030ff, 0xff40b0, 0xffb010]),
};
