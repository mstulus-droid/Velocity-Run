// Every car drives like itself: the same physics the game runs, one car at a
// time on an empty straight, against the figures of the real cars.
// Usage: node tests/cars.mjs   (no browser, no server)

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { CARS } = await import('../src/cars.js');
const { statsOf, ratingOf } = await import('../src/save.js');
const { track } = await import('../src/track.js');
const { drive, newDrive } = await import('../src/drive.js');
track.segments = Array.from({ length: 400 }, () => ({ cut: null, curve: 0 }));

const CRUISE = 7500, DT = 1 / 120, stock = () => 0;
/** Drive car `c` from `speed` until `done(G, kmh)`; returns the seconds it took and the last state. */
function run(c, speed, pedals, done) {
  const stat = statsOf(c, stock), topSpeed = CRUISE * stat.top;
  const G = { ...newDrive(), pos: 0, playerX: -0.33, speed, calmT: 0, shotT: 0, boosting: false, diff: { speed: CRUISE, pull: 0.22 }, race: { zone: { weather: 'none' } } };
  let t = 0, slip = 0;
  while (t < 30 && !done(G, (G.speed / topSpeed) * c.vmax, t)) {
    drive(G, DT, { steer: 0, gas: false, brake: false, topSpeed, curve: 0, slope: 0, stat, ...pedals });
    t += DT; slip = Math.max(slip, Math.abs(G.slip));
  }
  return { t, slip };
}
const cars = CARS.map((c) => ({
  c, rating: ratingOf(c, stock),
  to100: run(c, 0, { gas: true }, (G, kmh) => kmh >= 100).t,
  stop: run(c, CRUISE, { brake: true }, (G) => G.speed < CRUISE / 2).t,
  roll: run(c, CRUISE, {}, (G) => G.speed < CRUISE * 0.75).t,
  lane: run(c, CRUISE, { gas: true, steer: 1 }, (G) => G.playerX >= 0.33).t,
  slide: (run(c, CRUISE, { brake: true, steer: 1 }, (G, k, t) => { G.playerX = 0; return t > 0.75; }).slip * 180) / Math.PI,
}));
console.log('car   0-100 (real)  brake  coast  lane   drift  rating');
for (const r of cars) console.log(r.c.id.padEnd(5), r.to100.toFixed(2), `(${r.c.t100})`.padEnd(8), r.stop.toFixed(2), '  ', r.roll.toFixed(2), ' ', r.lane.toFixed(3), r.slide.toFixed(0).padStart(4), String(r.rating).padStart(8));

const ok = (what, pass, seen = '') => { console.log(pass ? 'ok  ' : 'FAIL', what, seen); if (!pass) process.exitCode = 1; };
const of = (id) => cars.find((r) => r.c.id === id);
/** Pairs whose real figures differ by more than `far` but come out the other way round. */
const wrong = (real, mine, far) => cars.flatMap((a) => cars.filter((b) => real(a.c) * far < real(b.c) && mine(a) >= mine(b)).map((b) => a.c.id + '<' + b.c.id));
let bad = wrong((c) => c.t100, (r) => r.to100, 1.1);
ok('quicker to 100 in real life is quicker here', !bad.length, bad.join(' '));
bad = wrong((c) => c.stop, (r) => r.stop, 1.05);
ok('stops shorter in real life stops shorter here', !bad.length, bad.join(' '));
ok('the heaviest changes lanes slowest, the racing car fastest', cars.every((r) => of('ev').lane >= r.lane && of('f1').lane <= r.lane));
ok('heavy cars roll on, the electric one charges, wings drag', of('w12').roll > of('i4').roll && of('ev').roll < of('i4').roll && of('f1').roll < of('v12').roll);
ok('tails come round: rear engine most, front-wheel drive least', cars.every((r) => of('rot').slide >= r.slide && of('f4').slide <= r.slide));
ok('no two cars drive the same', new Set(cars.map((r) => [r.to100, r.stop, r.roll, r.lane, r.slide].map((v) => v.toFixed(2)).join())).size === cars.length);
