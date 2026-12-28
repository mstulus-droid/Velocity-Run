// The economy as a player meets it: a bot starts with nothing, races up the
// ladder, spends what it wins, and tries again when it fails.
// Watch: tries per level (1.3-2.5 is a challenge, 1.0 is a walk, 4+ a wall), races
// between purchases (1-3), and whether there is still something to save for.
// Usage: node tests/e2e/career.mjs [beginner|regular|expert] [races] [careers]   (server on BASE_URL)

import { chromium } from 'playwright';
import { BOTS, simulate } from './bot.mjs';

const [WHO = 'regular', RACES = 40, CAREERS = 3] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** In the page: buy whatever adds most to the rating for the money; what three more races would pay for is worth waiting for. */
async function shop(income) {
  const S = await import('/src/save.js?v=8'), { save, cars, setCar, G } = window.__vr, got = [];
  for (;;) {
    const best = cars[G.car], base = S.ratingOf(best), list = [];
    for (const id of S.PARTS) { const price = S.partPrice(id); if (price) list.push({ gain: Math.max(S.ratingOf(best, S.withPart(id)) - base, 3), price, buy: () => S.buyPart(id), name: id + S.partLevel(id) }); }
    cars.forEach((c, i) => { if (!S.owns(c) && S.ratingOf(c) > base) list.push({ gain: S.ratingOf(c) - base, price: c.price, buy: () => { S.buyCar(c); setCar(i); }, name: c.name }); });
    const reach = list.filter((x) => x.price <= save.wallet + 3 * income);
    if (!reach.length) break;
    const pick = reach.reduce((a, b) => (b.gain / b.price > a.gain / a.price ? b : a));
    if (pick.price > save.wallet) { got.push('(' + pick.name + ')'); break; }
    pick.buy(); got.push(pick.name);
  }
  // a car won from a champion may be better than the one in use
  cars.forEach((c, i) => { if (S.owns(c) && S.ratingOf(c) > S.ratingOf(cars[G.car])) { setCar(i); got.push('>' + c.name); } });
  return { got, rating: S.ratingOf(cars[G.car]), car: cars[G.car].name, left: S.PARTS.reduce((n, id) => n + 5 - S.partLevel(id), 0) };
}

const all = [];
for (let n = 0; n < +CAREERS; n++) {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  page.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); process.exitCode = 1; });
  await page.goto(process.env.BASE_URL ?? 'http://localhost:8950', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  await page.evaluate(() => { localStorage.clear(); __vr.G.bestLevel = 1; });
  let level = 1, dry = 0, longest = 0; const tries = {};
  for (let i = 0; i < +RACES; i++) {
    const before = await page.evaluate(() => __vr.save.wallet);
    const r = await page.evaluate(simulate, { ...BOTS[WHO], fps: 40, level, keep: true });
    const s = await page.evaluate(shop, r.pay - before), bought = s.got.some((x) => x[0] !== '(');
    tries[level] = (tries[level] || 0) + 1;
    dry = bought ? 0 : dry + 1; longest = Math.max(longest, dry);
    if (!n) console.log(String(i + 1).padStart(3), 'L' + String(level).padEnd(3), r.mode.padEnd(9), 'P' + r.place, r.passed ? 'up  ' : 'fail', ('+' + (r.pay - before)).padStart(6), 'rating', s.rating, s.car.padEnd(24), s.got.join(', '));
    if (r.passed) level++;
  }
  const end = await page.evaluate(() => __vr.save.wallet);
  all.push(tries);
  console.log(`career ${n + 1}: level ${level} after ${RACES} races, longest wait for a purchase ${longest}, wallet ${end}`);
  await page.close(); 
}
const levels = [...new Set(all.flatMap((t) => Object.keys(t).map(Number)))].sort((a, b) => a - b);
console.log(WHO, 'tries per level:', levels.map((L) => { const v = all.map((t) => t[L]).filter(Boolean); return `L${L} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}`; }).join('  '));
await browser.close();
