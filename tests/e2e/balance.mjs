// Difficulty check: bots of three skill levels race by the real game rules at
// simulation speed; we look at where they finish and whether traffic ever
// closes the whole road.
// `level` daily = the race of that many days from now (daily0, daily1, ...), also showing what the server's limits see.
// FPS=20 simulates a slow device.
// Usage: node tests/e2e/balance.mjs [runs] [level] [car 0-15] [parts 0-5] [nitro 0-5]   (server on BASE_URL)

import { chromium } from 'playwright';
import { BOTS, simulate } from './bot.mjs';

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
