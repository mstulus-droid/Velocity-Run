// The garage: what each car costs, its paint, engine and character, cheapest first.
//
// `id` names the engine recording (assets/audio) unless `sound` does, and the
// model (assets/cars/<id>.bin) unless `model` does. `kit` dresses the shared
// concept body (see render/vehicles.js); `wing` = the body already has one,
// `turbo` = it hisses without the workshop's help, `electric` = no gears.
// Names are made up on purpose: the recordings come from real makes, the cars
// in the game do not.
//
// stat: multipliers on top speed, pull, grip and how much a wreck costs.

export const CARS = [
  { id: 'i4', name: 'Rintis', engine: '4 silinder', engineEn: 'Inline-4', price: 0, color: 0x0b4fd8, model: 'concept', kit: 'plain', stat: { top: 1, accel: 1, grip: 1, hurt: 1 } },
  { id: 'f4', name: 'Kancil', engine: 'Boxer 6', engineEn: 'Flat-6', price: 300, color: 0xd4b400, wing: true, stat: { top: 1.005, accel: 1.03, grip: 1.05, hurt: 1 } },
  { id: 'v6', name: 'Sagara', engine: 'V6', price: 500, color: 0x0092a8, stat: { top: 1.015, accel: 1.06, grip: 1.04, hurt: 1 } },
  { id: 'dsl', name: 'Badak', engine: 'Diesel', price: 850, color: 0x4a5a2a, stat: { top: 1.01, accel: 1.14, grip: 0.96, hurt: 0.5 } },
  { id: 'i6t', name: 'Kilat', engine: '6 turbo', engineEn: 'Turbo inline-6', price: 1200, color: 0xe85500, turbo: true, stat: { top: 1.03, accel: 1.1, grip: 1.04, hurt: 1 } },
  { id: 'rot', name: 'Siluman', engine: '5 turbo', engineEn: 'Turbo inline-5', price: 1700, color: 0x7a1fb0, turbo: true, stat: { top: 1.035, accel: 1.1, grip: 1.12, hurt: 1.05 } },
  { id: 'v8', name: 'Banteng', engine: 'V8', price: 2200, color: 0xd98e00, stat: { top: 1.04, accel: 1.18, grip: 0.98, hurt: 0.8 } },
  { id: 'big', sound: 'rival', name: 'Juragan', engine: 'V8 klasik', engineEn: 'Classic V8', price: 2800, color: 0x8a1008, stat: { top: 1.05, accel: 1.22, grip: 0.95, hurt: 0.7 } },
  { id: 'v8f', name: 'Elang', engine: 'V8 sport', price: 3500, color: 0xb80812, stat: { top: 1.055, accel: 1.16, grip: 1.12, hurt: 0.95 } },
  { id: 'v6t', name: 'Cakra', engine: 'V6 twin turbo', price: 4200, color: 0x1a7a3a, turbo: true, stat: { top: 1.065, accel: 1.2, grip: 1.1, hurt: 0.9 } },
  { id: 'v10', name: 'Neon', engine: 'V10', price: 5000, color: 0xc2005a, model: 'concept', kit: 'sport', wing: true, stat: { top: 1.07, accel: 1.18, grip: 1.14, hurt: 0.95 } },
  { id: 'w12', name: 'Baron', engine: 'W12', price: 7000, color: 0x0f5a40, stat: { top: 1.08, accel: 1.16, grip: 1.08, hurt: 0.6 } },
  { id: 'ev', name: 'Setrum', engine: 'Listrik', engineEn: 'Electric', price: 8200, color: 0x10b8c8, wing: true, electric: true, stat: { top: 1.075, accel: 1.4, grip: 1.12, hurt: 0.9 } },
  { id: 'v12', name: 'Halilintar', engine: 'V12', price: 9500, color: 0x5a14c8, model: 'concept', kit: 'track', wing: true, stat: { top: 1.1, accel: 1.22, grip: 1.2, hurt: 0.9 } },
  { id: 'v8s', name: 'Badai', engine: 'V8 supercharged', price: 13000, color: 0xd8dade, wing: true, stat: { top: 1.12, accel: 1.32, grip: 1.12, hurt: 0.75 } },
  { id: 'f1', name: 'Garuda', engine: 'V8 formula', price: 18000, color: 0xd80f28, wing: true, stat: { top: 1.15, accel: 1.36, grip: 1.36, hurt: 1 } },
];
export const soundOf = (car) => car.sound ?? car.id;
export const carLabel = (c, lang) => c.name + ' · ' + (lang === 'en' && c.engineEn ? c.engineEn : c.engine);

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
