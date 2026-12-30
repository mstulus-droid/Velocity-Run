// Smoke playthrough: boot, race for a while with random steering, survive a
// wreck, knock a rival out, win and move up a level, buy a car and a part, lose
// a race, pause/resume, and a portrait (phone) framing shot. Fails on any page error.
// Usage: node tests/e2e/playthrough.mjs   (server on BASE_URL)

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const SHOTS = join(fileURLToPath(import.meta.url), '..', 'shots');
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=' + (process.env.ANGLE ?? 'd3d11'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],      // ANGLE=swiftshader without a GPU
});
const errors = [];
const fail = (msg) => { console.error('FAIL:', msg); errors.push(msg); };

/* ---------- desktop run ---------- */
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => fail('page error: ' + e));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr, null, { timeout: 20000 });

  if (await page.isVisible('#sideRace b')) await page.click('#sideRace b'); await page.click('#btnPlay');
  await page.evaluate(() => { window.__vr.G.countT = 0.01; });
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => window.__vr.G.state);
  if (st !== 2) fail('expected PLAY state, got ' + st);

  // nothing moves until W is held, and two frames at the same instant must not break the numbers for good
  await page.waitForTimeout(500);
  if (await page.evaluate(() => window.__vr.G.speed > 0)) fail('the car drives itself');
  await page.evaluate(() => { try { window.__vr.update(0); } catch (e) { return String(e); } }).then((e) => e && fail('a zero-length frame: ' + e));
  if (await page.evaluate(() => Number.isNaN(window.__vr.G.accel))) fail('NaN after a zero-length frame');

  // race ~6 s with nitro and some steering
  await page.keyboard.down('w'); await page.keyboard.down('Space');
  for (let i = 0; i < 6; i++) {
    const key = i % 2 ? 'a' : 'd';
    await page.keyboard.down(key); await page.waitForTimeout(500); await page.keyboard.up(key);
    await page.waitForTimeout(500);
  }
  await page.keyboard.up('Space');
  const mid = await page.evaluate(() => ({ s: window.__vr.G.state, d: window.__vr.G.distM, kmh: window.__vr.G.kmh, cars: window.__vr.G.cars.length }));
  console.log('mid-run', mid);
  if (mid.d < 50) fail('barely moved: ' + mid.d);

  // the first car has no nitro, and holding the button must not conjure any
  if (await page.evaluate(() => window.__vr.G.nitro > 0 || window.__vr.G.shotT > 0)) fail('nitro without a tank');

  // force a wreck by parking a car right on the player's nose (both stopped,
  // so a slow headless frame can't step straight through the crash window)
  const ram = async () => {
    await page.waitForFunction(() => window.__vr.G.state === 2, null, { timeout: 15000 });
    await page.evaluate(() => {
      const { G } = window.__vr;
      G.shield = false; G.speed = 5000; G.graceT = 0; G.fever = 0; G.air = null;      // below 1000 it is only a nudge
      const c = G.cars[0];
      Object.assign(c, { kind: 'sedan', z: G.pos + 700, x: G.playerX, tx: G.playerX, speed: 0, passed: false, along: false, wreck: null, fly: null });
    });
    await page.waitForFunction(() => window.__vr.G.state === 3, null, { timeout: 3000 }).catch(() => fail('no wreck after a collision'));
  };
  await ram();
  await page.screenshot({ path: join(SHOTS, '07-crash.png') });
  await page.waitForFunction(() => window.__vr.G.state === 2, null, { timeout: 15000 }).catch(() => fail('did not drive on after a wreck'));

  // nitro into the back of a rival knocks it out
  await page.evaluate(() => {
    const { G } = window.__vr;
    G.cars = []; G.nitro = 1; G.graceT = 0; G.speed = 9000; G.playerX = 0; G.vx = 0;
    Object.assign(G.rivals[0], { dist: G.distM * 110 + 1100, x: 0, vx: 0, v: 5000, spin: null, beside: false });
  });
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__vr.G.stat.down === 1, null, { timeout: 4000 }).catch(() => fail('no takedown with nitro'));
  // one bottle is one burst: spent, and not coming back while the button stays down
  await page.waitForFunction(() => window.__vr.G.shotT <= 0, null, { timeout: 8000 }).catch(() => fail('a nitro burst never ends'));
  if (await page.evaluate(() => window.__vr.G.nitro >= 1)) fail('nitro refilled itself');
  await page.keyboard.up('Space');

  // the mouse turns the view, and turns it back
  const turned = () => page.evaluate(() => window.__vr.world.glance);
  await page.evaluate(() => { window.__vr.G.graceT = 9; });
  await page.mouse.move(640, 400); await page.evaluate(() => { window.__vr.input.aheadX = 640; });
  await page.mouse.move(1270, 400); await page.waitForTimeout(700);
  if ((await turned()) < 0.9) fail('the mouse does not look right');
  await page.mouse.move(640, 400); await page.waitForTimeout(700);
  if (Math.abs(await turned()) > 0.05) fail('the view does not come back');

  // the brake stops the car, and without gas it stays there
  await page.keyboard.up('w'); await page.keyboard.down('s');
  await page.waitForFunction(() => window.__vr.G.state === 2 && window.__vr.G.speed === 0, null, { timeout: 15000 }).catch(() => fail('S does not stop the car'));
  await page.keyboard.up('s'); await page.keyboard.down('w');

  // across the line in front, or behind everybody
  const finishAt = async (first) => {
    await page.waitForFunction(() => window.__vr.G.state === 2, null, { timeout: 15000 });
    await page.evaluate((first) => {
      const { G } = window.__vr;
      G.cars = []; G.graceT = 9; G.distM = G.raceLen - 60;
      G.rivals.forEach((r, i) => { r.dist = (G.raceLen + (first ? -400 : 50) - i * 20) * 110; });
    }, first);
    await page.waitForFunction(() => document.getElementById('overOv').classList.contains('on'), null, { timeout: 20000 }).catch(() => fail('no result card'));
    return page.evaluate(() => ({ place: window.__vr.G.place, best: window.__vr.G.bestLevel, wallet: window.__vr.save.wallet, rows: document.querySelectorAll('#resTable li').length, next: document.getElementById('btnNext').offsetParent !== null }));
  };
  const won = await finishAt(true);
  console.log('won', won);
  if (won.place !== 1 || won.best !== 2 || won.wallet < 300 || won.rows !== 6 || !won.next) fail('winning was not banked');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '08-result.png') });

  // the garage sells a car and a part, and only what the money covers
  await page.evaluate(() => { window.__vr.save.wallet = 650; });
  await page.click('#btnOverShop');
  await page.click('#cars button:nth-child(3)');
  if (!(await page.evaluate(() => document.getElementById('btnBuyCar').disabled))) fail('a car too dear can be bought');
  await page.click('#cars button:nth-child(2)');
  await page.click('#btnBuyCar');
  await page.click('#tabs [data-tab=parts]');
  await page.click('#parts [data-part=turbo]');
  await page.click('#btnBuyPart');
  // a colour is tried on first, and only stays once it is paid for
  await page.click('#tabs [data-tab=looks]');
  await page.click('[data-look=glow]');
  await page.click('#opts button:nth-child(2)');
  if (!(await page.evaluate(() => document.getElementById('btnBuyLook').disabled))) fail('a look too dear can be bought');
  await page.click('#opts button:nth-child(1)');
  await page.click('[data-look=paint]');
  await page.click('#opts button:nth-child(5)');
  await page.click('#btnBuyLook');
  await page.click('[data-look=rim]');
  await page.click('#opts button:nth-child(3)');              // only tried on
  await page.click('#tabs [data-tab=cars]');
  const shop = await page.evaluate(() => ({ look: JSON.stringify(window.__vr.save.looks), wallet: window.__vr.save.wallet, turbo: window.__vr.save.parts.turbo, cars: window.__vr.save.cars.join() }));
  if (shop.wallet !== 0 || shop.turbo !== 1 || shop.cars !== 'i4,f4' || shop.look !== '{"f4":{"glow":0,"paint":4}}') fail('buying went wrong: ' + JSON.stringify(shop));
  await page.click('#cars button:nth-child(16)');                       // just looking
  await page.click('#btnShopClose');
  if ((await page.evaluate(() => window.__vr.G.car)) !== 1) fail('left the garage in a car that is not paid for');

  // last place pays little and does not open the next level
  if (await page.isVisible('#sideRace b')) await page.click('#sideRace b'); await page.click('#btnPlay');
  await page.evaluate(() => { window.__vr.G.countT = 0.01; });
  const lost = await finishAt(false);
  console.log('lost', lost);
  if (lost.place !== 6 || lost.best !== 2 || lost.next) fail('losing should not move up a level');

  // retry, then pause/resume
  await page.click('#btnRetry');
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.__vr.G.state)) !== 1) fail('retry did not start countdown');
  await page.keyboard.press('p');
  await page.waitForTimeout(100);
  if ((await page.evaluate(() => window.__vr.G.state)) !== 5) fail('pause did not engage');
  await page.click('#btnResume');
  await page.waitForTimeout(100);
  if ((await page.evaluate(() => window.__vr.G.state)) !== 1) fail('resume did not return to countdown');

  // quality cycle from the pause menu must not throw
  await page.keyboard.press('p');
  await page.click('#btnQuality'); await page.waitForTimeout(150);
  await page.click('#btnQuality'); await page.waitForTimeout(150);
  await page.click('#btnQuality'); await page.waitForTimeout(150);
  console.log('quality label', await page.evaluate(() => document.getElementById('btnQuality').textContent));
  await page.evaluate(() => localStorage.removeItem('vr_quality'));

  await page.waitForTimeout(200);
  await page.close();
}

/* ---------- portrait phone ---------- */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  page.on('pageerror', (e) => fail('mobile page error: ' + e));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, '09-mobile-menu.png') });
  await page.tap('#sideRace b'); await page.tap('#btnPlay');
  if (!(await page.locator('#btnGas.ready').count())) fail('the gas pedal does not ask to be pressed during the countdown');
  await page.evaluate(() => { window.__vr.G.countT = 0.01; });
  await page.dispatchEvent('#pedals', 'pointerdown', await page.evaluate(() => { const b = document.getElementById('btnGas').getBoundingClientRect(); return { pointerId: 7, pointerType: 'touch', clientX: b.x + 20, clientY: b.y + 20 }; }));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(SHOTS, '10-mobile-play.png') });
  const m = await page.evaluate(() => ({ s: window.__vr.G.state, d: window.__vr.G.distM, q: window.__vr.renderer.qualityKey }));
  console.log('mobile', m);
  if (m.s !== 2) fail('mobile not in PLAY state');
  if (m.d < 10) fail('the gas pedal does not drive the car');
  await page.close();
}

await browser.close();
if (errors.length) { console.error(errors.length + ' failure(s)'); process.exit(1); }
console.log('playthrough OK');
