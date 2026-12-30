// The title screen: two sides, every button of both, and nothing on top of anything else, at four sizes.
// Usage: node tests/e2e/menu.mjs   (server on BASE_URL)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11'}`, '--ignore-gpu-blocklist'] });

/** Everything that can be pressed or read on the title screen: in view, big enough, reachable, and clear of the rest. */
function faults() {
  const out = [], seen = (e) => e.offsetWidth && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const list = [...document.querySelectorAll('.pane button, .mbar > button, #setup > summary, .pane h2, .pane p, .pane .info > div, .pane .jobs li, .mbar h1, .mbar .money, .side b, .side span')]
    .filter((e) => seen(e) && (e.innerHTML.trim()) && !e.querySelector('button'));
  const name = (e) => e.id || e.className || e.tagName + ':' + e.textContent.slice(0, 20);
  for (const e of list) {
    const a = e.getBoundingClientRect();
    if (a.left < -1 || a.top < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1) out.push('outside: ' + name(e));
    if (e.matches('button, summary') && !e.disabled) {
      if (a.height < 43 || a.width < 43) out.push('small: ' + name(e));
      // its corners too: the slanted edge of the other side must not cut into it
      for (const [x, y] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) {
        const top = document.elementFromPoint(a.left + a.width * x, a.top + a.height * y);
        if (!e.contains(top)) { out.push('covered: ' + name(e) + ' by ' + (top && name(top))); break; }
      }
    }
    for (const o of list) {
      if (o === e || o.contains(e) || e.contains(o)) continue;
      const c = o.getBoundingClientRect(), w = Math.min(a.right, c.right) - Math.max(a.left, c.left), h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      if (w > 3 && h > 6) out.push('on top of each other: ' + name(e) + ' / ' + name(o) + ' ' + Math.round(w) + 'x' + Math.round(h));
    }
  }
  return out;
}

for (const [width, height, phone] of [[390, 844, true], [360, 640, true], [844, 390, true], [1366, 768, false]]) {
  for (const lang of ['id', 'en']) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage(), errors = [], what = (s) => `${s} (${width}x${height} ${lang})`;
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript((l) => { localStorage.setItem('rhadzor-lang', l); localStorage.setItem('vr_bestlevel', '7'); }, lang);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__vr);
    const vr = (f, a) => page.evaluate(f, a), side = () => vr(() => __vr.G.side);
    const press = (sel) => (phone ? page.locator(sel).tap() : page.locator(sel).click());
    const clean = async (name) => {
      await page.waitForTimeout(900);
      const bad = await vr(faults);
      if (bad.length) { console.error('FAIL', what(name), bad); process.exitCode = 1; }
    };

    assert.equal(await side(), 'home', what('a choice comes first'));
    await clean('home');
    await press('#sideRace b');
    await page.waitForFunction(() => __vr.G.side === 'race' && !__vr.track.circuit);
    await clean('race');
    await vr(() => __vr.setLevel(6));
    await clean('a boss');
    await press('#btnUp');
    assert.equal(await vr(() => __vr.G.level), 7);
    await clean('a duel');
    await press('#btnPrev');
    assert.equal(await vr(() => __vr.G.level), 6);

    // over to the other world, road and all
    await press('#sideRumble b');
    await page.waitForFunction(() => __vr.G.side === 'rumble' && __vr.track.circuit && __vr.G.rum);
    const tracks = await page.locator('#rumPick button').count();
    for (let i = 0; i < tracks; i++) {
      await press(`#rumPick button:nth-child(${i + 1})`);
      assert.equal(await vr(() => __vr.save.rum), i, what('circuit ' + i));
      assert.equal(await page.locator('#rumPick .on').count(), 1);
      await clean('circuit ' + i);
    }
    const how = await page.locator('#rumWhat').textContent(), powers = await page.locator('#rumList button').count();
    for (let i = 1; i <= powers; i++) {
      await press(`#rumList button:nth-child(${i})`);
      assert.notEqual(await page.locator('#rumWhat').textContent(), how, what('a power tells how it works'));
      await clean('power ' + i);
    }
    await vr(() => { __vr.save.cup.won[0] = 1; __vr.save.cup.run = { k: 0, i: 1, level: 3, names: ['Dewa', 'Tiara', 'Laras', 'Gilang', 'Nila'], pts: { Dewa: 10, Tiara: 8, Laras: 6, Gilang: 4, Nila: 2, '': 1 } }; __vr.setScene('rumble'); });
    await clean('the cup half way');
    await vr(() => { __vr.save.cup.run = null; __vr.setScene('rumble'); });
    await press('#cupClass button:nth-child(2)');
    assert.equal(await vr(() => __vr.save.cup.k), 1, what('a class that is open'));

    // the settings, the garage, and back to the same side
    const open = () => vr(() => document.getElementById('setup').open);
    await press('#setup summary');
    await press('#setup .btnMusic');
    assert.equal(await open(), true);
    await press(lang === 'id' ? '#langEn' : '#langId');
    assert.equal(await vr(() => localStorage.getItem('rhadzor-lang')), lang === 'id' ? 'en' : 'id');
    const title = await page.locator('#rumName').boundingBox();
    await page.mouse.click(title.x + 12, title.y + title.height / 2);
    assert.equal(await open(), false, what('a press elsewhere closes the settings'));
    await press('#btnShop');
    await page.locator('#shopOv.on').waitFor();
    await press('#btnShopClose');
    assert.equal(await side(), 'rumble', what('back from the garage'));
    await press('#rumPick button:first-child');
    await press('#rumStart');
    assert.deepEqual(await vr(() => [__vr.G.state === __vr.ST.COUNT, __vr.G.race.mode, __vr.G.race.id]), [true, 'rumble', 'R1'], what('off to the rumble'));
    await vr(() => { __vr.G.countT = 0.01; });
    await page.waitForFunction(() => __vr.G.state === __vr.ST.PLAY);
    await page.keyboard.press('p');
    await press('#btnQuit');
    assert.equal(await side(), 'rumble', what('back from a rumble'));

    await press('#sideRace b');
    await page.waitForFunction(() => __vr.G.side === 'race' && !__vr.track.circuit && !__vr.G.rum);
    await press('#btnDaily');
    await page.locator('#dayOv.on').waitFor();
    await press('#btnDayClose');
    assert.equal(await side(), 'race');
    await press('#btnPlay');
    assert.deepEqual(await vr(() => [__vr.G.state === __vr.ST.COUNT, __vr.G.race.mode === 'rumble']), [true, false], what('off to a race'));
    assert.deepEqual(errors, [], what('errors'));
    await context.close();
  }
  console.log('done', width, 'x', height);
}

// in a hurry: the race of the day or the garage opened before the picture has turned
for (const [open, close] of [['#btnDaily', '#btnDayClose'], ['#btnShop', '#btnShopClose']]) {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  await page.evaluate((sel) => { document.getElementById('sideRace').click(); document.querySelector(sel).click(); }, open);
  await page.waitForTimeout(1200);
  await page.click(close);
  assert.deepEqual(errors, [], 'errors after ' + open);
  assert.equal(await page.evaluate(() => __vr.G.side), 'race', 'back on the side that was picked, ' + open);
  await page.locator('#btnPlay').click({ trial: true });
  await page.close();
}

// the keyboard alone is enough
const page = await browser.newPage();
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__vr);
await page.keyboard.press('ArrowRight');
await page.waitForFunction(() => __vr.G.side === 'rumble');
await page.keyboard.press('ArrowLeft');
await page.waitForFunction(() => __vr.G.side === 'race');
await page.keyboard.press('Enter');
await page.waitForFunction(() => __vr.G.state === __vr.ST.COUNT);
await browser.close();
console.log(process.exitCode ? 'menu FAILED' : 'menu OK');
