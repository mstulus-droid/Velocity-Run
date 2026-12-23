// The garage: which car opens at which level, its paint, engine and character.
//
// `id` names the engine recording (assets/audio) and, unless `model` says
// otherwise, the model (assets/cars/<id>.bin). `kit` dresses the shared concept
// body (see render/vehicles.js). Names are made up on purpose: the recordings
// come from real makes, the cars in the game do not.
//
// stat: multipliers on top speed, pull, grip and how hard a knock hits the cargo.

export const CARS = [
  { id: 'i4', name: 'Rintis', engine: '4 silinder', engineEn: 'Inline-4', level: 1, color: 0x0b4fd8, model: 'concept', kit: 'plain', stat: { top: 1, accel: 1, grip: 1, hurt: 1 } },
  { id: 'v6', name: 'Sagara', engine: 'V6', level: 2, color: 0x0092a8, stat: { top: 1, accel: 1.06, grip: 1.04, hurt: 1 } },
  { id: 'i6t', name: 'Kilat', engine: '6 turbo', engineEn: 'Turbo inline-6', level: 3, color: 0xe85500, stat: { top: 1.02, accel: 1.1, grip: 1.02, hurt: 1 } },
  { id: 'v8', name: 'Banteng', engine: 'V8', level: 4, color: 0xd98e00, stat: { top: 1.01, accel: 1.16, grip: 0.94, hurt: 0.8 } },
  { id: 'v8f', name: 'Elang', engine: 'V8 sport', level: 5, color: 0xb80812, stat: { top: 1.03, accel: 1.1, grip: 1.1, hurt: 1 } },
  { id: 'v10', name: 'Neon', engine: 'V10', level: 6, color: 0xc2005a, model: 'concept', kit: 'sport', stat: { top: 1.05, accel: 1.14, grip: 1.12, hurt: 1 } },
  { id: 'w12', name: 'Baron', engine: 'W12', level: 7, color: 0x0f5a40, stat: { top: 1.04, accel: 1.08, grip: 1.02, hurt: 0.65 } },
  { id: 'v12', name: 'Halilintar', engine: 'V12', level: 9, color: 0x5a14c8, model: 'concept', kit: 'track', stat: { top: 1.07, accel: 1.18, grip: 1.16, hurt: 0.95 } },
  { id: 'v8s', name: 'Badai', engine: 'V8 supercharged', level: 11, color: 0xd8dade, stat: { top: 1.07, accel: 1.28, grip: 1.04, hurt: 0.8 } },
  { id: 'f1', name: 'Garuda', engine: 'V8 formula', level: 13, color: 0xd80f28, stat: { top: 1.1, accel: 1.3, grip: 1.3, hurt: 1.15 } },
];

/** Index of the best car open at this level (13 = the delivery was made). */
export const topCar = (level) => CARS.filter((c) => c.level <= level).length - 1;

export const carLabel = (c, lang) => c.name + ' · ' + (lang === 'en' && c.engineEn ? c.engineEn : c.engine);
