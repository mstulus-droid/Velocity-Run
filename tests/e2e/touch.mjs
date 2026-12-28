// Phone controls: the choice between dragging and arrow buttons, and the race filling the screen.
// Usage: node tests/e2e/touch.mjs   (server on BASE_URL)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950', SHOTS = process.env.SHOTS;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11'}`, '--ignore-gpu-blocklist'] });
for (const [width, height] of [[390, 844], [844, 390]]) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  page.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); process.exitCode = 1; });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  const vr = (f, a) => page.evaluate(f, a), shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}-${width}.png` });
  const centre = async (sel) => { const b = await page.locator(sel).boundingBox(); assert(b, sel + ' is on the screen'); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
  const wheel = () => vr(() => ({ left: __vr.input.left, right: __vr.input.right, brake: __vr.input.brakeTouch, drag: __vr.input.touchId !== null }));
  const race = async () => {
    await page.locator('#btnPlay').tap();
    await vr(() => { __vr.G.countT = 0.01; });
    await page.waitForFunction(() => __vr.G.state === __vr.ST.PLAY);
  };

  // dragging, as it always was
  assert.equal(await page.locator('#arrows').isVisible(), false);
  await race();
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
  assert.deepEqual(await wheel(), { left: true, right: false, brake: false, drag: false });
  await shot('panah');
  await page.waitForTimeout(500);
  assert((await vr(() => __vr.G.playerX)) < x0, 'the car goes left');
  await touch('touchMove', r);
  assert.deepEqual(await wheel(), { left: false, right: true, brake: false, drag: false });
  await touch('touchStart', r, brake);
  assert.deepEqual(await wheel(), { left: false, right: true, brake: true, drag: false });
  await touch('touchEnd');
  assert.deepEqual(await wheel(), { left: false, right: false, brake: false, drag: false });

  // a thumb that lands beside the buttons still counts
  const under = (x, y) => vr(([x, y]) => document.elementFromPoint(x, y)?.closest('button,#arrows')?.id ?? '', [x, y]), pad = await page.locator('#arrows').boundingBox();
  for (const [x, y] of [[2, l.y], [l.x, height - 3], [r.x, height - 3], [l.x, pad.y - 70], [r.x, pad.y - 70], [pad.x + pad.width + 50, r.y]]) assert.equal(await under(x, y), 'arrows', `${x},${y}`);
  await touch('touchStart', { x: pad.x + pad.width + 50, y: pad.y - 60 });
  assert.deepEqual(await wheel(), { left: false, right: true, brake: false, drag: false });
  await touch('touchEnd');
  assert.equal(await under(brake.x - 60, brake.y - 40), 'btnBrake');
  const nitro = await centre('#btnNitro');
  assert.equal(await under(nitro.x - 60, nitro.y), 'btnNitro');
  for (const id of ['btnMute', 'btnPause']) { const c = await centre('#' + id); assert.equal(await under(c.x, c.y - 20), id); }

  // nothing sits on top of anything else
  const boxes = await vr(() => ['#arrows', '#btnBrake', '#btnNitro', '.hudbtns', '#speedRow', '#bottles'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { s, l: b.left, r: b.right, t: b.top, b: b.bottom }; }));
  for (const a of boxes) for (const b of boxes) if (a.s < b.s) assert(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${a.s} overlaps ${b.s} at ${width}`);

  // remembered
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  assert.equal(await vr(() => __vr.input.arrows), true);
  await shot('judul');
  await context.close();
  console.log('ok', width, 'x', height);
}
await browser.close();
