// The race of the day from button to board, in real time (about a minute and a half),
// against the LOCAL server of daily-api.mjs. Also: the server away, a bad name, a second try.
// Usage: node tests/e2e/daily-race.mjs [folder for pictures]

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.API_URL ?? 'http://localhost:8970', OUT = process.argv[2] ?? 'tests/e2e/shots';
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error('local servers only');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=' + (process.env.ANGLE ?? 'd3d11'), '--ignore-gpu-blocklist'] });
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, more); };
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on('pageerror', (e) => is('page error ' + e, false));
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__vr);
const msg = () => page.textContent('#dayMsg'), shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

const before = await page.evaluate(() => ({ car: window.__vr.G.car, wallet: window.__vr.save.wallet }));
await page.click('#sideRace b'); await page.click('#btnDaily'); await page.waitForTimeout(1500);
await shot('day-open');
await page.fill('#dayName', '<i>'); await page.click('#dayStart');
is('a bad name does not start the race', (await page.evaluate(() => window.__vr.G.state)) === 0, await msg());
await page.click('#dayName'); await page.fill('#dayName', ''); await page.keyboard.type('Mp Rama');
is('letters of a name are no shortcuts', (await page.inputValue('#dayName')) === 'Mp Rama' && !(await page.evaluate(() => window.__vr.Snd.muted)));

/** Drive down the middle, unharmed; `skip` starts that many metres in, which the server must notice. */
const drive = async (skip = 0) => {
  await page.click('#dayStart');
  await page.evaluate((skip) => {
    const { G, input } = window.__vr;
    G.countT = 0.01; input.gas = true;
    window.pilot = setInterval(() => { G.graceT = 9; G.playerX = 0; G.vx = 0; if (skip && G.state === 2) { G.distM = skip; skip = 0; } }, 15);
  }, skip);
};
const home = async () => { await page.waitForFunction(() => document.getElementById('dayOv').classList.contains('on'), null, { timeout: 150000 }); await page.evaluate(() => { clearInterval(window.pilot); window.__vr.input.gas = false; }); await page.waitForTimeout(2500); };

await drive();
await page.waitForTimeout(9000); await shot('day-race');
await home(); await shot('day-done');
is('the time is on the board', /1/.test(await msg()) && (await page.locator('#dayList li.me').count()) === 1, await msg());
is('first finish of the day pays', (await page.evaluate(() => window.__vr.save.wallet)) >= before.wallet + 200);
const first = await page.evaluate(() => window.__vr.save.daily.time);

await page.evaluate(() => { window.__vr.save.daily.time = 999; });
await drive(4600); await home();
is('a race cut short is refused', (await page.locator('#dayList li').count()) === 1, await msg());
await page.evaluate((t) => { window.__vr.save.daily.time = t; }, first);

await page.click('#btnDayClose'); await page.waitForTimeout(300);
is('back in the own car', (await page.evaluate(() => window.__vr.G.car)) === before.car);
await page.route('**/api/daily', (r) => r.abort());
await page.click('#btnDaily'); await page.waitForTimeout(800);
is('no server: said so, and the race still starts', (await msg()).length > 10, await msg());
await page.click('#dayStart'); await page.waitForTimeout(500);
is('it runs', (await page.evaluate(() => window.__vr.G.state)) === 1);
await browser.close();
console.log(bad ? bad + ' failure(s)' : 'daily race OK');
process.exit(bad ? 1 : 0);
