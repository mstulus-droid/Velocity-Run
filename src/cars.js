// The garage: which car opens at which level, its paint and its engine.
//
// `id` names both files of a car: assets/cars/<id>.bin (model) and
// assets/audio/<id>.mp3 (engine). The V10 has no model file; it is the game's
// own car, built in render/vehicles.js. Names are made up on purpose: the
// recordings come from real makes, the cars in the game do not.

export const CARS = [
  { id: 'i4', name: 'Rintis', engine: '4 silinder', engineEn: 'Inline-4', level: 1, color: 0x1d6bff },
  { id: 'v6', name: 'Sagara', engine: 'V6', level: 2, color: 0x00b8d4 },
  { id: 'i6t', name: 'Kilat', engine: '6 turbo', engineEn: 'Turbo inline-6', level: 3, color: 0xff6a00 },
  { id: 'v8', name: 'Banteng', engine: 'V8', level: 4, color: 0xffb000 },
  { id: 'v8f', name: 'Elang', engine: 'V8 sport', level: 5, color: 0xe01020 },
  { id: 'v10', name: 'Neon', engine: 'V10', level: 6, color: 0xe6006a },
  { id: 'w12', name: 'Baron', engine: 'W12', level: 8, color: 0x1fae7a },
  { id: 'v12', name: 'Halilintar', engine: 'V12', level: 10, color: 0x8b2cff },
  { id: 'v8s', name: 'Badai', engine: 'V8 supercharged', level: 12, color: 0xf4f1ff },
  { id: 'f1', name: 'Garuda', engine: 'V8 formula', level: 15, color: 0xff1f3d },
];

/** Index of the best car open at this level. */
export const topCar = (level) => CARS.filter((c) => c.level <= level).length - 1;

export const carLabel = (c, lang) => c.name + ' · ' + (lang === 'en' && c.engineEn ? c.engineEn : c.engine);
