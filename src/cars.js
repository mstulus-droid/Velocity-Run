// The garage: what each car costs, its paint, engine and character, cheapest first.
//
// Real makes and models (the owner's wish, 26 Dec 2026). `id` is only a key: it
// is in the players' saves, so it never changes, whatever car it stands for. It
// names the model (assets/cars/<id>.bin, and <id>-r.bin for the rivals) and,
// unless `sound` does, the engine recording (assets/audio). `wing` = no spoiler
// can be bolted on, `turbo` = it hisses without the workshop's help, `electric`
// = no gears. `hp` is what the maker quotes; only the Land Rover has had
// another engine put in, its own had 62.
//
// stat: multipliers on top speed, pull, grip and how much a wreck costs.

export const CARS = [
  { id: 'i4', name: 'Toyota AE86 Trueno', year: 1983, engine: '4 silinder', engineEn: 'Inline-4', hp: 130, price: 0, color: 0xf2f3f5, stat: { top: 1, accel: 1, grip: 1, hurt: 1 } },
  { id: 'f4', name: 'Honda Civic EG6', year: 1991, engine: '4 silinder VTEC', engineEn: 'VTEC inline-4', hp: 170, price: 300, color: 0xd4b400, sound: 'i4', stat: { top: 1.005, accel: 1.03, grip: 1.05, hurt: 1 } },
  { id: 'v6', name: 'BMW M3 E36', year: 1992, engine: '6 silinder', engineEn: 'Inline-6', hp: 286, price: 500, color: 0x0a6aa8, stat: { top: 1.015, accel: 1.06, grip: 1.04, hurt: 1 } },
  { id: 'dsl', name: 'Land Rover Series III', year: 1971, engine: 'Diesel turbo ganti mesin', engineEn: 'Swapped turbo diesel', hp: 260, price: 850, color: 0x4a5a2a, wing: true, stat: { top: 1.01, accel: 1.14, grip: 0.96, hurt: 0.5 } },
  { id: 'i6t', name: 'Nissan Skyline GT-R R34', year: 1999, engine: '6 silinder twin turbo', engineEn: 'Twin-turbo inline-6', hp: 280, price: 1200, color: 0x1238b8, turbo: true, wing: true, stat: { top: 1.03, accel: 1.1, grip: 1.04, hurt: 1 } },
  { id: 'rot', name: 'Porsche 911 Turbo 930', year: 1975, engine: 'Boxer 6 turbo', engineEn: 'Turbo flat-6', hp: 260, price: 1700, color: 0xb0b4ba, sound: 'f4', turbo: true, wing: true, stat: { top: 1.035, accel: 1.1, grip: 1.12, hurt: 1.05 } },
  { id: 'v8', name: 'Chevrolet Corvette C8', year: 2020, engine: 'V8', hp: 495, price: 2200, color: 0xe06a00, wing: true, stat: { top: 1.04, accel: 1.18, grip: 0.98, hurt: 0.8 } },
  { id: 'big', name: 'Ford Mustang Mach 1', year: 1970, engine: 'V8 klasik', engineEn: 'Classic V8', hp: 335, price: 2800, color: 0x8a1008, sound: 'rival', wing: true, stat: { top: 1.05, accel: 1.22, grip: 0.95, hurt: 0.7 } },
  { id: 'v8f', name: 'Ferrari 348 TB', year: 1989, engine: 'V8 sport', engineEn: 'V8', hp: 300, price: 3500, color: 0xb80812, stat: { top: 1.055, accel: 1.16, grip: 1.12, hurt: 0.95 } },
  { id: 'v6t', name: 'Nissan GT-R R35', year: 2008, engine: 'V6 twin turbo', hp: 480, price: 4200, color: 0x5a6068, turbo: true, wing: true, stat: { top: 1.065, accel: 1.2, grip: 1.1, hurt: 0.9 } },
  { id: 'v10', name: 'Lamborghini Gallardo', year: 2010, engine: 'V10', hp: 560, price: 5000, color: 0x5ab010, stat: { top: 1.07, accel: 1.18, grip: 1.14, hurt: 0.95 } },
  { id: 'w12', name: 'Ferrari Testarossa', year: 1984, engine: '12 silinder', engineEn: 'Flat-12', hp: 390, price: 7000, color: 0xeceef0, stat: { top: 1.08, accel: 1.16, grip: 1.08, hurt: 0.6 } },
  { id: 'ev', name: 'Tesla Cybertruck', year: 2023, engine: 'Listrik', engineEn: 'Electric', hp: 845, price: 8200, color: 0xa8acb0, wing: true, electric: true, stat: { top: 1.075, accel: 1.4, grip: 1.12, hurt: 0.9 } },
  { id: 'v12', name: 'Lamborghini Countach', year: 2021, engine: 'V12 hybrid', hp: 814, price: 9500, color: 0xd8dce2, stat: { top: 1.1, accel: 1.22, grip: 1.2, hurt: 0.9 } },
  { id: 'v8s', name: 'Koenigsegg One:1', year: 2014, engine: 'V8 twin turbo', hp: 1360, price: 13000, color: 0xd8dade, wing: true, stat: { top: 1.12, accel: 1.32, grip: 1.12, hurt: 0.75 } },
  { id: 'f1', name: 'McLaren MCL35M', year: 2021, engine: 'V6 turbo hybrid', hp: 1000, price: 18000, color: 0xff6a00, wing: true, stat: { top: 1.15, accel: 1.36, grip: 1.36, hurt: 1 } },
];
export const soundOf = (car) => car.sound ?? car.id;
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
