// The garage: what each car costs, its paint, engine and character.
//
// `id` names the engine recording (assets/audio) and, unless `model` says
// otherwise, the model (assets/cars/<id>.bin). `kit` dresses the shared concept
// body (see render/vehicles.js). Names are made up on purpose: the recordings
// come from real makes, the cars in the game do not.
//
// stat: multipliers on top speed, pull, grip and how much a wreck costs.

export const CARS = [
  { id: 'i4', name: 'Rintis', engine: '4 silinder', engineEn: 'Inline-4', price: 0, color: 0x0b4fd8, model: 'concept', kit: 'plain', stat: { top: 1, accel: 1, grip: 1, hurt: 1 } },
  { id: 'v6', name: 'Sagara', engine: 'V6', price: 500, color: 0x0092a8, stat: { top: 1.015, accel: 1.06, grip: 1.04, hurt: 1 } },
  { id: 'i6t', name: 'Kilat', engine: '6 turbo', engineEn: 'Turbo inline-6', price: 1200, color: 0xe85500, stat: { top: 1.03, accel: 1.1, grip: 1.04, hurt: 1 } },
  { id: 'v8', name: 'Banteng', engine: 'V8', price: 2200, color: 0xd98e00, stat: { top: 1.04, accel: 1.18, grip: 0.98, hurt: 0.8 } },
  { id: 'v8f', name: 'Elang', engine: 'V8 sport', price: 3500, color: 0xb80812, stat: { top: 1.055, accel: 1.16, grip: 1.12, hurt: 0.95 } },
  { id: 'v10', name: 'Neon', engine: 'V10', price: 5000, color: 0xc2005a, model: 'concept', kit: 'sport', stat: { top: 1.07, accel: 1.18, grip: 1.14, hurt: 0.95 } },
  { id: 'w12', name: 'Baron', engine: 'W12', price: 7000, color: 0x0f5a40, stat: { top: 1.08, accel: 1.16, grip: 1.08, hurt: 0.6 } },
  { id: 'v12', name: 'Halilintar', engine: 'V12', price: 9500, color: 0x5a14c8, model: 'concept', kit: 'track', stat: { top: 1.1, accel: 1.22, grip: 1.2, hurt: 0.9 } },
  { id: 'v8s', name: 'Badai', engine: 'V8 supercharged', price: 13000, color: 0xd8dade, stat: { top: 1.12, accel: 1.32, grip: 1.12, hurt: 0.75 } },
  { id: 'f1', name: 'Garuda', engine: 'V8 formula', price: 18000, color: 0xd80f28, stat: { top: 1.15, accel: 1.36, grip: 1.36, hurt: 1 } },
];

export const carLabel = (c, lang) => c.name + ' · ' + (lang === 'en' && c.engineEn ? c.engineEn : c.engine);
