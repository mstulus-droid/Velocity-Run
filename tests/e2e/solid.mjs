// Nobody drives through anybody, and an accident never closes the whole road.
// A reckless driver races on simulated time while every pair of cars on the road
// is compared as it is drawn: two turned rectangles. `deep` = how far two bodies
// are inside each other, in centimetres.
// Usage: node tests/e2e/solid.mjs [races per level] [level]   (server on BASE_URL)
// Every race has its own seed, printed with what went wrong: SEED=<that number> starts from it.

import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const RUNS = +(process.argv[2] ?? 3), ONLY = +process.argv[3] || 0, SEED = +(process.env.SEED ?? Date.now() % 1e6);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
let bad = 0;
page.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); bad++; });
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__vr);

for (const [level, fps] of [[1, 60], [4, 60], [10, 60], [16, 60], [10, 25]].filter(([l]) => !ONLY || l === ONLY)) {
  const all = [];
  for (let i = 0; i < RUNS; i++) all.push(await page.evaluate(simulate, { level, fps, seed: SEED + i }));
  const sum = (k) => all.reduce((n, r) => n + r[k], 0), deep = Math.max(...all.map((r) => r.deep)), shut = Math.max(...all.map((r) => r.shut));
  const pairs = {}; for (const r of all) for (const [k, n] of Object.entries(r.pairs)) pairs[k] = (pairs[k] || 0) + n;
  // two or three frames in a pile-up while they are being pushed apart: contact, not driving through
  const ok = sum('through') < sum('time') / 20 && sum('met') <= sum('time') / 200;       // five rivals spinning abreast on top of the staged pile: once in a long while
  if (!ok) bad++;
  for (const w of all.flatMap((r) => r.why)) console.log('     shut:', w);
  console.log(ok ? 'ok  ' : 'FAIL', `level ${level} at ${fps} fps:`, Math.round(sum('time')) + ' s,', sum('wrecks'), 'wrecks,', sum('others'), 'cars wrecked | inside each other', sum('through'), 'frames, deepest', deep.toFixed(0), 'cm', JSON.stringify(pairs),
    '| road shut by an accident', shut.toFixed(2), 's at most,', sum('shuts'), 'times, in front of a player a second away for longer than a blink (0.35 s)', sum('met'), '| flew or vanished', sum('gone'));
}
await browser.close();
process.exit(bad ? 1 : 0);

async function simulate({ level, fps, seed }) {
  let a = seed;                                                          // mulberry32
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let q = Math.imul(a ^ (a >>> 15), 1 | a); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  const { G, ST, newGame, setLevel, update, input, track, save, cars } = window.__vr, { KINDS } = await import('/src/config.js?v=8');
  const DT = 1 / fps, ROAD = 2200, CM = 450 / 2600;                    // half road and car length in drawn units
  save.cars = [cars[0].id]; save.parts = { tank: 3, engine: 3 }; localStorage.setItem('vr_car', cars[0].id);
  G.bestLevel = level; G.car = 0; setLevel(level); newGame(); G.countT = 0.001; update(DT);
  const dzOf = (z) => { let d = z - G.pos; const L = track.length; if (d < -L / 2) d += L; if (d > L / 2) d -= L; return d; };
  const box = (name, o, x, z, yaw, w, l, y, h) => {
    const s = Math.sin(yaw), c = Math.cos(yaw), hw = w / 2, hl = l / 2;
    return { name, o, x: x * ROAD, z, y, h, f: [-s, c], r: [c, s], hw, hl, reachX: hw * Math.abs(c) + hl * Math.abs(s), reachZ: hl * Math.abs(c) + hw * Math.abs(s) };
  };
  const inside = (a, b) => {
    let least = Infinity;
    for (const [ax, az] of [a.f, a.r, b.f, b.r]) {
      const ext = (q) => q.hl * Math.abs(q.f[0] * ax + q.f[1] * az) + q.hw * Math.abs(q.r[0] * ax + q.r[1] * az);
      const d = ext(a) + ext(b) - Math.abs((b.x - a.x) * ax + (b.z - a.z) * az);
      if (d <= 0) return 0;
      least = Math.min(least, d);
    }
    return least;
  };
  const out = { time: 0, wrecks: 0, others: 0, through: 0, deep: 0, pairs: {}, shut: 0, shuts: 0, met: 0, why: [], gone: 0 };
  let aim = 0, think = 0, piled = 4, shutFor = 0, nearFor = 0, before = new Map();
  while (G.state !== ST.OVER && G.state !== ST.ARRIVE && out.time < 150) {
    if ((think -= DT) <= 0) { think = 0.4 + Math.random(); aim = [-0.8, -0.4, 0, 0.4, 0.8][(Math.random() * 5) | 0]; input.brake = Math.random() < 0.15; }
    input.gas = true; input.left = aim - G.playerX < -0.06; input.right = aim - G.playerX > 0.06; input.boost = Math.random() < 0.02;
    // now and then three cars abreast crash into each other up the road
    if ((piled -= DT) <= 0) {
      piled = 9;
      const three = G.cars.filter((c) => !c.fly && !c.wreck && c.kind !== 'ramp' && Math.abs(dzOf(c.z)) > 20000).slice(0, 3);
      const taken = [...G.cars.map((c) => dzOf(c.z)), ...G.rivals.map((r) => r.dz)].some((d) => Math.abs(d - 16000) < 2500);
      const at = (G.pos + 16000) / 200, dug = track.works.some((w) => at > w.from - 20 && at < w.to + 20);      // three abreast do not fit past road works
      if (taken || dug) piled = 0.2;
      else if (three.length === 3) three.forEach((c, i) => {
        Object.assign(c, { z: (G.pos + 16000 + i * 90) % track.length, x: [-0.66, 0, 0.66][i], tx: [-0.66, 0, 0.66][i], signal: 0, passed: false, along: false, oncoming: false, speed: G.diff.speed * 0.45, wreck: { yaw: 0, spin: [4, -3, 3.5][i], vx: 0, t: 0, side: 0 } });
      });
    }
    const was = G.state;
    update(DT); out.time += DT;
    if (G.state === ST.CRASH && was !== ST.CRASH) out.wrecks++;

    const list = [box('me', G, G.playerX, 0, G.wreck ? G.wreck.yaw : -G.slip, 1060, 2600, G.air?.y ?? 0, 760)];
    for (const r of G.rivals) if (Math.abs(r.dz) < 34000) list.push(box('rival', r, r.x, r.dz * 3, r.yaw, 1060, 2600, 0, 760));
    const now = new Map();
    for (const c of G.cars) {
      const dz = dzOf(c.z), K = KINDS[c.kind];
      if (c.wreck && !before.get(c)?.wreck) out.others++;
      now.set(c, { wreck: !!c.wreck, dz });
      const old = before.get(c);
      if (old && Math.abs(old.dz) < 7000 && Math.abs(dz - old.dz) > 3000) out.gone++;       // whisked away in plain sight
      if (dz > 34000 || dz < -8000) continue;
      list.push(box(c.wreck ? 'wreck' : c.fly ? 'flying' : c.kind === 'ramp' ? 'ramp' : 'car', c, c.x, dz * 3 + (2600 + K.len) / 2 - 840, (c.wreck?.yaw ?? 0) + (c.fly ? c.fly.spin * c.fly.t : 0), K.halfW * 2 * 2200 * 0.96, K.len, c.fly ? Math.max(c.fly.y, 0) : 0, K.h));
    }
    before = now;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (Math.abs(a.z - b.z) > a.hl + b.hl + 1200) continue;
      if (a.y > b.y + b.h * 0.8 || b.y > a.y + a.h * 0.8) continue;             // one is above the other
      if (G.air && (a.name === 'ramp' || b.name === 'ramp') && a.name === 'me') continue;       // driving up it is the point
      const d = inside(a, b) * CM;
      if (d < 25) continue;                                                     // a corner brushing past
      out.through++; out.deep = Math.max(out.deep, d);
      const key = a.name + '-' + b.name; out.pairs[key] = (out.pairs[key] || 0) + 1;
    }
    // what stands still or slides: is there room for one car between it, its neighbours, the road works and the edge?
    const still = list.filter((q) => q.name === 'wreck' || q.o.spin || (q.name === 'car' && Math.abs(q.o.speed) < G.diff.speed * 0.15));
    let shut = false, near = false;
    for (const q of still) {
      if (q.z < 1300 || q.z > 100000) continue;
      const z = (G.pos + q.z / 3) / 200, blocks = still.filter((p) => Math.abs(p.z - q.z) < 2600 + p.reachZ).map((p) => [p.x - p.reachX, p.x + p.reachX]);
      for (const w of track.works) if (z > w.from && z < w.to) blocks.push(w.lane > 0 ? [0.36 * ROAD, 2 * ROAD] : [-2 * ROAD, -0.36 * ROAD]);
      blocks.sort((a, b) => a[0] - b[0]);
      let at = -1.3 * ROAD, room = 0;
      for (const [l, r] of blocks) { room = Math.max(room, l - at); at = Math.max(at, r); }
      if (Math.max(room, 1.3 * ROAD - at) < 1150) { shut = true; if (q.z / 3 / Math.max(G.speed - (q.o.v ?? q.o.speed), 500) < 1) near = true; }
    }
    if (shut && !shutFor) out.shuts++;
    nearFor = near && G.state === ST.PLAY ? nearFor + DT : 0;
    if (nearFor > 0.35 && nearFor - DT <= 0.35) { out.met++; out.why.push(`seed ${seed}: ` + still.filter((q) => q.z > 0 && q.z < 40000).map((q) => `${q.name}${q.o.kind ? ':' + q.o.kind : ''} x${(q.x / ROAD).toFixed(2)} z${Math.round(q.z / 3)} yaw${(q.o.wreck?.yaw ?? q.o.yaw ?? 0).toFixed(1)} t${q.o.wreck?.t.toFixed(1)}`).join(' | ') + ' speed ' + Math.round(G.speed) + ' state ' + G.state); }
    shutFor = shut ? shutFor + DT : 0; out.shut = Math.max(out.shut, shutFor);
  }
  input.gas = input.left = input.right = input.brake = input.boost = false;
  G.state = ST.MENU;
  return out;
}
