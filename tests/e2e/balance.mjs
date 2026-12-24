// Difficulty check: bots of three skill levels race by the real game rules at
// simulation speed; we look at where they finish and whether traffic ever
// closes the whole road.
// `level` daily = the race of that many days from now (daily0, daily1, ...), also showing what the server's limits see.
// FPS=20 simulates a slow device.
// Usage: node tests/e2e/balance.mjs [runs] [level] [car 0-15] [parts 0-5] [nitro 0-5]   (server on BASE_URL)

import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const RUNS = +(process.argv[2] ?? 12);
const DAILY = /^daily\d+$/.test(process.argv[3]) ? +process.argv[3].slice(5) : null;
const [LEVEL, CAR, PARTS] = [DAILY === null ? process.argv[3] ?? 1 : 1, process.argv[4] ?? 0, process.argv[5] ?? 0].map(Number);
const TANK = +(process.argv[6] ?? PARTS);   // nitro bottles, when they differ from the other parts
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
page.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); process.exitCode = 1; });
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__vr);

// react: seconds between decisions; look: seconds seen ahead; slop: aiming error in lane units
const BOTS = {
  beginner: { react: 0.42, look: 0.9, slop: 0.13 },
  regular: { react: 0.27, look: 1.4, slop: 0.07 },
  expert: { react: 0.12, look: 2.2, slop: 0.02 },
};

for (const [name, bot] of Object.entries(BOTS)) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await page.evaluate(simulate, { ...bot, fps: +(process.env.FPS ?? 60), daily: DAILY, level: LEVEL, car: CAR, parts: PARTS, tank: TANK }));
  const places = runs.map((r) => r.place).sort((a, b) => a - b);
  const times = runs.map((r) => r.time).sort((a, b) => a - b);
  const sum = (k) => runs.reduce((n, r) => n + r[k], 0), per = (k) => (sum(k) / RUNS).toFixed(1);
  const mid = RUNS >> 1;
  if (DAILY !== null) console.log(name.padEnd(9), 'best', times[0].toFixed(1), 's | longest 0.1 s', Math.max(...runs.map((r) => r.step)), 'dm | biggest change', Math.max(...runs.map((r) => r.jump)), 'dm | samples off by', Math.max(...runs.map((r) => Math.abs(r.samples - r.time * 10))).toFixed(1), '| last at', Math.min(...runs.map((r) => r.last)));
  console.log(name.padEnd(9), runs[0].mode, 'places', places.join(' '), '| moved up', Math.round((sum('passed') / RUNS) * 100) + '%', '| seconds left', runs.map((r) => r.clock).join(' '), '| boss beaten', sum('beat'), '| boards hit', per('boards'), '| short cuts', per('cuts'), '| median', Math.round(times[mid]) + ' s');
  console.log('          per race: wrecks', per('wrecks'), '| overtakes', per('over'), 'takedowns', per('down'), 'rivals spun', per('spun'), '| jumps', per('jumps'), '| near', per('near'), '| overdrives', per('fevers'), '| coins', per('coins'), '| money', per('pay'),
    '| spread', per('spread') + ' s', '| road closed', sum('closed'), 'times in', Math.round(sum('time')) + ' s');
}
await browser.close();

function simulate(bot) {
  const { G, ST, newGame, setLevel, dailyRace, update, input, track, save, cars } = window.__vr;
  const DT = 1 / bot.fps, SEG = 200;
  Object.assign(save, { wallet: 0, times: {}, tiers: {}, best: {}, bosses: [], cars: [cars[bot.car].id], parts: Object.fromEntries(['engine', 'turbo', 'gearbox', 'grip', 'aero', 'brake', 'tank', 'damper', 'magnet'].map((id) => [id, id === 'tank' ? bot.tank : bot.parts])) });
  localStorage.setItem('vr_car', cars[bot.car].id);
  G.bestLevel = bot.level; G.car = bot.car; setLevel(bot.level);
  newGame(bot.daily === null ? undefined : dailyRace(new Date(Date.now() + bot.daily * 86400e3).toISOString().slice(0, 10)));
  G.countT = 0.001; update(DT);
  let time = 0, think = 0, aim = 0, fevers = 0, wasFever = false, closed = 0, wasClosed = false, wrecks = 0, spun = 0, cuts = 0, wasCut = false;
  const dzOf = (c) => { let d = c.z - G.pos; const L = track.length; if (d < -L / 2) d += L; if (d > L / 2) d -= L; return d; };
  while (G.state !== ST.OVER && time < 400) {
    const was = G.state, spins = G.rivals.filter((r) => r.spin).length;
    think -= DT;
    if (think <= 0) {
      think = bot.react * (0.7 + Math.random() * 0.6);
      let bestCost = Infinity;
      for (let x = -0.95; x <= 0.951; x += 0.05) {
        // drive this line in the head: how long until it touches something?
        let hit = bot.look, px = G.playerX, room = 1;
        for (let t = 0; t < hit; t += 0.05) {
          px += Math.max(-0.085, Math.min(0.085, x - px));
          for (const c of G.cars) {
            if (c.fly) continue;
            if (c.kind === 'ramp' && Math.abs(px - c.x) < 0.3) continue;        // that one is for driving up
            const dz = dzOf(c) + (c.speed - G.speed) * t;
            if (dz < -SEG * 1.2 || dz > SEG * 2.4) continue;
            const goal = c.signal > 0 ? c.next : c.tx;
            const cx = c.x + Math.max(-0.55 * t, Math.min(0.55 * t, goal - c.x));
            const free = Math.abs(px - cx) - c.halfW - 0.28;
            if (free < 0) { hit = Math.min(hit, t); break; }
            room = Math.min(room, free);
          }
        }
        for (const o of track.things) {
          if (o.fly || o.kind === 'cone') continue;
          const d = dzOf(o); if (d < 0 || d > 9000 || Math.abs(o.x - x) > o.halfW + 0.3) continue;
          hit = Math.min(hit, Math.max(d / Math.max(G.speed, 500) - 0.25, 0));
        }
        // the other racers are in the way too
        for (const r of G.rivals) if (r.dz > 0 && r.dz < 6000 && Math.abs(r.x - x) < 0.55) { const t = r.dz / Math.max(G.speed - r.v, 300); hit = Math.min(hit, Math.max(t, bot.look - 0.5)); }
        const cost = (bot.look - hit) * 20 - Math.min(room, 0.12) * 6 + Math.abs(x - G.playerX) * 0.4 + Math.abs(x) * 0.05;
        if (cost < bestCost) { bestCost = cost; aim = x; }
      }
      aim += (Math.random() - 0.5) * 2 * bot.slop;
    }
    // aim off for momentum and for the bend pushing the car outwards
    const drift = track.segments[Math.floor(G.pos / SEG) % track.segments.length].curve * G.diff.pull;
    const err = aim - G.playerX - (G.vx - drift) * 0.14;
    input.left = err < -0.03; input.right = err > 0.03;
    input.gas = true;
    input.boost = !input.boost && G.nitro >= 1 && G.shotT <= 0 && G.speed > G.diff.speed * 0.7;
    update(DT);
    time += DT;
    if (G.state === ST.CRASH && was === ST.PLAY) wrecks++;
    spun += Math.max(0, G.rivals.filter((r) => r.spin).length - spins);
    for (const o of track.things) if (o.fly && o.kind !== 'cone' && Math.abs(o.x - G.playerX) < 0.6 && Math.abs(dzOf(o)) < 1500) o.hit = true;
    if (G.onCut && !wasCut) cuts++;
    wasCut = G.onCut;
    if (G.fever > 0 && !wasFever) fevers++;
    wasFever = G.fever > 0;

    // is there any x the car could hold right now without touching traffic?
    const near = G.state !== ST.PLAY || G.air ? [] : G.cars.filter((c) => !c.fly && !c.wreck && c.kind !== 'ramp' && dzOf(c) > -SEG * 0.5 && dzOf(c) < SEG * 1.4);
    let open = false;
    const shut = track.works.filter((w) => G.pos / SEG > w.from - 1 && G.pos / SEG < w.to);
    for (let x = -1.05; x <= 1.05 && !open; x += 0.01) open = shut.every((w) => Math.abs(w.lane - x) > 0.57) && near.every((c) => Math.abs(c.x - x) >= c.halfW + 0.28);
    if (!open && !wasClosed) closed++;
    wasClosed = !open;
  }
  input.left = input.right = input.gas = input.boost = false;
  const finish = G.rivals.map((r) => r.time || time).sort((a, b) => a - b);
  const d = G.trace.d, steps = d.slice(1).map((v, i) => v - d[i]);
  const out = { step: Math.max(...steps), jump: Math.max(...steps.slice(1).map((v, i) => v - steps[i])), samples: d.length, last: d.at(-1), mode: G.race.mode, passed: document.getElementById('btnNext').style.display === '' ? 1 : 0, clock: Math.round(G.clock), beat: G.beat ? 1 : 0, boards: track.things.filter((o) => o.hit).length, cuts, place: G.place, time: G.finishT, fevers, closed, wrecks, spun, over: G.stat.over, down: G.stat.down, jumps: G.stat.jumps, near: G.nearMisses, coins: G.coinCount, pay: save.wallet, spread: finish.length ? finish.at(-1) - finish[0] : 0 };
  G.state = ST.MENU;
  return out;
}
