// Difficulty check: bots of three skill levels drive the real game rules at
// simulation speed, and we look at how far each gets and whether traffic ever
// closes the whole road.
// Usage: node tests/e2e/balance.mjs [runs]   (server on BASE_URL)

import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const RUNS = +(process.argv[2] ?? 12);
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
  for (let i = 0; i < RUNS; i++) runs.push(await page.evaluate(simulate, bot));
  const levels = runs.map((r) => r.level).sort((a, b) => a - b);
  const times = runs.map((r) => r.time).sort((a, b) => a - b);
  const sum = (k) => runs.reduce((n, r) => n + r[k], 0);
  const mid = RUNS >> 1;
  console.log(name.padEnd(9), 'level', levels.join(' '), '| median', levels[mid], 'after', Math.round(times[mid]) + ' s',
    '| overdrives/run', (sum('fevers') / RUNS).toFixed(1), '| road closed', sum('closed'), 'times in', Math.round(sum('time')) + ' s');
}
await browser.close();

function simulate(bot) {
  const { G, ST, newGame, update, input, track } = window.__vr;
  const DT = 1 / 60, SEG = 200;
  localStorage.clear();
  newGame();
  G.countT = 0.001; update(DT);
  let time = 0, think = 0, aim = 0, fevers = 0, wasFever = false, closed = 0, wasClosed = false;
  const dzOf = (c) => { let d = c.z - G.pos; const L = track.length; if (d < -L / 2) d += L; if (d > L / 2) d -= L; return d; };
  while (G.state === ST.PLAY && time < 1500) {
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
            const dz = dzOf(c) + (c.speed - G.speed) * t;
            if (dz < -SEG * 1.2 || dz > SEG * 2.4) continue;
            const goal = c.signal > 0 ? c.next : c.tx;
            const cx = c.x + Math.max(-0.55 * t, Math.min(0.55 * t, goal - c.x));
            const free = Math.abs(px - cx) - c.halfW - 0.28;
            if (free < 0) { hit = Math.min(hit, t); break; }
            room = Math.min(room, free);
          }
        }
        const cost = (bot.look - hit) * 20 - Math.min(room, 0.12) * 6 + Math.abs(x - G.playerX) * 0.4 + Math.abs(x) * 0.05;
        if (cost < bestCost) { bestCost = cost; aim = x; }
      }
      aim += (Math.random() - 0.5) * 2 * bot.slop;
    }
    // aim off for momentum and for the bend pushing the car outwards
    const drift = track.segments[Math.floor(G.pos / SEG) % track.segments.length].curve * G.diff.pull;
    const err = aim - G.playerX - (G.steerS * 2.1 - drift) * 0.09;
    input.left = err < -0.03; input.right = err > 0.03;
    update(DT);
    time += DT;
    if (G.fever > 0 && !wasFever) fevers++;
    wasFever = G.fever > 0;

    // is there any x the car could hold right now without touching traffic?
    const near = G.cars.filter((c) => !c.fly && dzOf(c) > -SEG * 0.5 && dzOf(c) < SEG * 1.4);
    let open = false;
    for (let x = -1.05; x <= 1.05 && !open; x += 0.01) open = near.every((c) => Math.abs(c.x - x) >= c.halfW + 0.28);
    if (!open && !wasClosed) closed++;
    wasClosed = !open;
  }
  input.left = input.right = false;
  const out = { level: G.level, time, fevers, closed };
  G.state = ST.MENU;
  return out;
}
