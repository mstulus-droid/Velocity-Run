// What kind of race each level is, who the champions are, and the race of the day.
//
// Every city has two levels: the first is a race of some kind, the second is
// against the city's own champion. Finish ahead of the champion and the car is
// yours. The five best cars are nobody's: those have to be saved for.

import { ZONES, zoneOf, raceLen, zoneIndex, prize } from './levels.js';
import { DAILY_LEN } from './daily.js';
import { UNITS_PER_M } from './config.js';

/* mode: race      first past the line
         boss      the same, with the city's champion on the grid
         knockout  whoever is last when the clock runs out drops out
         clock     alone against a countdown that every checkpoint tops up
         duel      one opponent, money on the table
         daily     alone, same road and same car for everybody that day */
const FIRST = ['race', 'knockout', 'clock', 'duel'];
export const KO_FIRST = 30, KO_EVERY = 20;       // seconds until the first knockout, then between them
export const CHECKPOINT = 800;       // metres between checkpoints
export const MEDAL = [17, 12];        // seconds left at the line for gold and silver
/** Seconds a checkpoint adds, at this cruising speed. */
export const legTime = (speed) => (CHECKPOINT * UNITS_PER_M * 1.12) / speed;
/** Money on the table in a duel; never more than there is. It is laid down at the start: driving off loses it. */
export const stakeOf = (level, wallet) => Math.min(wallet, 50 + 50 * level);

/* shove = leans on you when alongside, block = drives in front of your nose,
   nitro = bottles to burn; `pace` comes on top of the fastest rival's */
export const BOSSES = [
  { id: 'ojak', name: 'Ojak', car: 'big', pace: 0, shove: true, trait: 'bossShove' },
  { id: 'kirana', name: 'Kirana', car: 'rot', pace: 0.01, block: true, trait: 'bossBlock' },
  { id: 'karang', name: 'Karang', car: 'ev', pace: 0.005, shove: true, nitro: true, trait: 'bossShoveNitro' },
  { id: 'rintik', name: 'Rintik', car: 'v8f', pace: 0.02, nitro: true, trait: 'bossNitro' },
  { id: 'kabut', name: 'Kabut', car: 'i6t', pace: 0.015, block: true, nitro: true, trait: 'bossBlockNitro' },
  { id: 'bara', name: 'Bara', car: 'dsl', pace: 0, shove: true, block: true, trait: 'bossShoveBlock' },
  { id: 'salju', name: 'Salju', car: 'w12', pace: 0.025, block: true, nitro: true, trait: 'bossBlockNitro' },
  { id: 'surya', name: 'Surya', car: 'v6t', pace: 0.03, shove: true, block: true, nitro: true, trait: 'bossAll' },
];

const DRY = ['none', 'petal', 'firefly'];           // skies that may open halfway through a race
export function raceOf(level) {
  const zone = zoneOf(level), boss = level % 2 ? null : BOSSES[zoneIndex(level)];
  const mode = boss ? 'boss' : FIRST[((level - 1) / 2) % FIRST.length];
  return {
    id: 'L' + level, mode, level, zone, boss, seed: level * 7919 + 13,
    len: mode === 'knockout' ? Infinity : raceLen(level),
    rivals: mode === 'clock' ? 0 : mode === 'duel' ? 1 : 5,
    stormAt: level > 3 && level % 3 === 0 && DRY.includes(zone.weather) ? 0.4 : 0,
    works: level >= 3, cuts: level >= 2,
  };
}

/* ---------- the race of the day ---------- */
const DAILY_LEVEL = 6, DAILY_CARS = ['i6t', 'rot', 'v8', 'big', 'v8f', 'v6t', 'v10', 'ev'];
export const DAILY_TANK = 2;         // bottles on board
/** Money for the first finish of the day: a win at the highest level open. */
export const dailyPay = (level) => prize(level, 1);
export function dailyRace(day) {
  const n = Math.round(Date.parse(day + 'T00:00:00Z') / 86400e3), zone = ZONES[(n * 3) % ZONES.length];
  return {
    id: 'D' + day, mode: 'daily', day, level: DAILY_LEVEL, zone, boss: null, seed: n * 104729 + 7, len: DAILY_LEN, rivals: 0,
    car: DAILY_CARS[(n * 5) % DAILY_CARS.length], stormAt: n % 3 === 0 && DRY.includes(zone.weather) ? 0.4 : 0, works: true, cuts: true,
  };
}

/** The city as it is right now: under rain once the storm has broken. */
const stormy = new Map();
export function zoneNow(G) {
  const z = G.race.zone;
  if (!G.storm) return z;
  if (!stormy.has(z)) stormy.set(z, { ...z, weather: 'rain', wet: 0.7, cloud: 1, stars: 0, sun: z.sun * 0.4, sunK: z.sunK * 0.5 });
  return stormy.get(z);
}
