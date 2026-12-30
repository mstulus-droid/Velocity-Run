// Phone controls: the choice between dragging and arrow buttons, and the race filling the screen.
// Usage: node tests/e2e/touch.mjs   (server on BASE_URL)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950', SHOTS = process.env.SHOTS;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11'}`, '--ignore-gpu-blocklist'] });
for (const [width, height] of [[390, 844], [360, 640], [844, 390]]) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  page.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); process.exitCode = 1; });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  const vr = (f, a) => page.evaluate(f, a), shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}-${width}.png` });
  const centre = async (sel) => { const b = await page.locator(sel).boundingBox(); assert(b, sel + ' is on the screen'); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
  const settled = () => vr(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));      // moves are handed out once a frame
  const wheel = () => vr(() => ({ left: __vr.input.left, right: __vr.input.right, gas: __vr.input.gasTouch, brake: __vr.input.brakeTouch, drag: __vr.input.touchId !== null }));

  // dragging, as it always was
  assert.equal(await page.locator('#arrows').isVisible(), false);
  const gas = await (async () => { await page.locator('#sideRace b').tap(); await page.locator('#btnPlay').tap(); return centre('#btnGas'); })();
  await page.locator('#btnGas.ready').waitFor();
  await vr(() => { __vr.G.countT = 0.35; });
  await touch('touchStart', gas);                      // on the gas right on the green light
  await page.waitForFunction(() => __vr.G.state === __vr.ST.PLAY);
  await page.waitForFunction(() => __vr.G.distM > 15);
  assert.equal(await vr(() => __vr.G.launch), true, 'a perfect start');
  await shot('gas');
  if (width > height) {                                // the advice to drag stays clear of the car, which is in the middle
    const hint = await page.locator('#touchHint').boundingBox();
    assert(!hint || hint.x + hint.width < width * 0.36, 'the hint is beside the car');
  }
  await touch('touchEnd');
  const lifted = await vr(() => __vr.G.speed);
  await page.waitForTimeout(900);
  assert((await vr(() => __vr.G.speed)) < lifted, 'off the gas the car slows down');
  assert.equal(await vr(() => !!document.fullscreenElement), true, 'the race fills the screen');
  await touch('touchStart', { x: width / 2, y: height / 2 });
  assert.equal((await wheel()).drag, true);
  await touch('touchEnd');

  // leaving the full screen pauses, going on returns to it
  await vr(() => document.exitFullscreen());
  await page.waitForFunction(() => __vr.G.state === __vr.ST.PAUSE);
  await page.locator('#pauseOv .btnSteer').tap();
  await shot('jeda');
  await page.locator('#btnResume').tap();
  await page.waitForFunction(() => document.fullscreenElement && __vr.G.state === __vr.ST.PLAY);

  // arrows
  assert.equal(await page.locator('#touchHint').isVisible(), false, 'no advice to drag');
  const l = await centre('#arrows b:first-child'), r = await centre('#arrows b:last-child'), brake = await centre('#btnBrake');
  await touch('touchStart', { x: width / 2, y: height / 2 });
  assert.equal((await wheel()).drag, false, 'dragging is off');
  await touch('touchEnd');
  const x0 = await vr(() => __vr.G.playerX);
  await touch('touchStart', l);
  assert.deepEqual(await wheel(), { left: true, right: false, gas: false, brake: false, drag: false });
  await touch('touchStart', l, gas);
  await shot('panah');
  await page.waitForTimeout(500);
  assert((await vr(() => __vr.G.playerX)) < x0, 'the car goes left');
  await touch('touchMove', r, gas);
  await settled();
  assert.deepEqual(await wheel(), { left: false, right: true, gas: true, brake: false, drag: false });
  await touch('touchMove', r, brake);                  // the thumb slides from the gas to the brake
  await settled();
  assert.deepEqual(await wheel(), { left: false, right: true, gas: false, brake: true, drag: false });
  await vr(() => { __vr.G.tank = 2; __vr.G.nitro = 2; });
  const nitro = await centre('#btnNitro');
  await touch('touchMove', r, nitro);                  // and to the nitro, still on the gas
  await settled();
  assert.deepEqual(await wheel(), { left: false, right: true, gas: true, brake: false, drag: false });
  await page.waitForFunction(() => __vr.G.nitro < 2 && __vr.G.shotT > 0);
  await shot('nitro');
  await touch('touchEnd');
  assert.deepEqual(await wheel(), { left: false, right: false, gas: false, brake: false, drag: false });

  // a thumb that lands beside the buttons still counts
  const under = (x, y) => vr(([x, y]) => document.elementFromPoint(x, y)?.closest('button,#arrows,#pedals')?.id ?? '', [x, y]), pad = await page.locator('#arrows').boundingBox();
  for (const [x, y] of [[2, l.y], [l.x, height - 3], [r.x, height - 3], [l.x, pad.y - 70], [r.x, pad.y - 70], [pad.x + pad.width + 8, r.y]]) assert.equal(await under(x, y), 'arrows', `${x},${y}`);
  await touch('touchStart', { x: pad.x + pad.width + 8, y: pad.y - 60 });
  assert.deepEqual(await wheel(), { left: false, right: true, gas: false, brake: false, drag: false });
  await touch('touchEnd');
  await touch('touchStart', { x: width - 3, y: gas.y + 66 });
  assert.equal((await wheel()).gas, true, 'beside the gas pedal');
  await touch('touchEnd');
  assert.equal(await under(brake.x - 36, brake.y), 'pedals');
  const size = await vr(() => ['btnGas', 'btnBrake', 'btnNitro'].map((id) => { const b = document.getElementById(id); return b.offsetWidth * b.offsetHeight; }));
  assert(size[0] > size[1] * 1.8 && size[1] > size[2], 'gas, brake, nitro: from large to small');
  for (const id of ['btnMute', 'btnPause']) { const c = await centre('#' + id); assert.equal(await under(c.x, c.y - 20), id); }

  // nothing sits on top of anything else
  const boxes = await vr(() => ['#arrows', '#btnGas', '#btnBrake', '#btnNitro', '.hudbtns', '#speedRow', '#bottles'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { s, l: b.left, r: b.right, t: b.top, b: b.bottom }; }));
  for (const a of boxes) for (const b of boxes) if (a.s < b.s) assert(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${a.s} overlaps ${b.s} at ${width}`);

  // the mirror: only for somebody about to come past, and never in front of the road ahead
  const behind = (metres) => vr((m) => new Promise((done) => { let n = 0; const { G } = __vr, step = () => { G.rivals.forEach((r, i) => Object.assign(r, { dist: G.distM * 110 - (i ? 60000 : m * 110), v: G.speed, spin: null })); n++ < 40 ? requestAnimationFrame(step) : done(document.getElementById('hud').classList.contains('chased')); }; step(); }), metres);
  assert.equal(await behind(70), false, 'no mirror for somebody far behind');
  assert.equal(await behind(15), true, 'the mirror for somebody close');
  await shot('spion');
  // coming and going, the mirror is never on top of what is left to drive
  const clash = () => vr(() => new Promise((done) => {
    const { G } = __vr, m = document.getElementById('mirror'), out = []; let n = 0;
    const step = () => {
      const near = n % 80 < 40; G.rivals.forEach((r, i) => Object.assign(r, { dist: G.distM * 110 - (i || !near ? 60000 : 1650), v: G.speed, spin: null }));
      const a = m.getBoundingClientRect(), shown = +getComputedStyle(m).opacity;
      for (const id of ['hLeft', 'lvlBar']) { const b = document.getElementById(id).getBoundingClientRect(); if (shown > 0.05 && a.bottom > b.top && a.top < b.bottom) out.push(id + ' ' + shown.toFixed(2)); }
      if (n++ < 160) requestAnimationFrame(step); else done(out);
    };
    step();
  }));
  assert.deepEqual(await clash(), [], 'the mirror covers the lap or the distance');
  await behind(15);
  const low = await vr(() => Math.max(...['mirror', 'hLeft', 'lvlBar'].map((id) => document.getElementById(id).getBoundingClientRect().bottom)));
  assert(low < height * 0.25, `the mirror and what hangs below it reach down to ${low.toFixed(0)} of ${height}: over a crest the road begins at a third`);

  // remembered
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  assert.equal(await vr(() => __vr.input.arrows), true);
  await shot('judul');

  // the garage: every page has its button in reach, and a drag beside the panels turns the car
  await page.locator('#btnShop').tap();
  for (const [tab, button] of [['cars', '#shopWallet'], ['parts', '#btnBuyPart'], ['looks', '#opts button:last-child']]) {
    await page.locator(`#tabs [data-tab=${tab}]`).tap();
    const c = await centre(button);
    assert(c.x > 0 && c.x < width && c.y > 0 && c.y < height, button + ' is on the screen');
    assert.equal(await vr(([x, y, s]) => !!document.elementFromPoint(x, y)?.closest(s), [c.x, c.y, button]), true, button + ' is not covered');
    const free = await vr(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), i = r('shopInfo'); return innerWidth > innerHeight ? innerWidth - i.right : i.top - r('shopTop').bottom; });
    assert(free > height * 0.25, 'room left for the car on ' + tab + ': ' + free);
    await page.waitForTimeout(700); await shot('garasi-' + tab);
  }
  const at = { x: width * 0.75, y: height * 0.3 }, turned = () => vr(() => __vr.world.garage.turned), t0 = await turned();
  await touch('touchStart', at); await touch('touchMove', { x: at.x - 80, y: at.y }); await settled(); await touch('touchEnd');
  assert((await turned()) > t0 + 0.4, 'the car turns');
  await page.locator('#btnShopClose').tap();
  await page.waitForFunction(() => !__vr.world.inGarage && __vr.world.player.parent === __vr.world.scene);
  await context.close();
  console.log('ok', width, 'x', height);
}
await browser.close();
