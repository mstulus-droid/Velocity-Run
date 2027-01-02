// The Rhadzor Studio opening: it waits for a tap, plays to the end, can be skipped, holds still for
// those who want less motion, and always leaves the title screen as if it had never been there.
// Usage: node tests/e2e/opening.mjs   (server on BASE_URL)

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11'}`, '--ignore-gpu-blocklist'] });
const until = (page, state) => page.waitForFunction((s) => window.__vr?.opening?.state === s, state, { polling: 50, timeout: 60000 });

async function visit(name, query, options, run) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...options }), page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(BASE + query); await run(page); await page.waitForTimeout(1200);
  const now = await page.evaluate(() => {
    const { G, ST, world, renderer: R, track } = __vr;
    return { title: G.state === ST.MENU && G.side === 'home' && document.getElementById('menu').classList.contains('on'), cover: !!document.getElementById('opening'), intro: !!world.intro, exposure: R.renderer.toneMappingExposure, shelf: world.scene.children.filter((o) => !o.isInstancedMesh).length, bends: track.segments.some((s) => s.curve), zone: G.race.zone.weather, flames: world.player.userData.flames.some((f) => f.visible) };
  });
  assert.deepEqual(errors, [], name);
  assert.ok(now.title && now.bends && !now.cover && !now.intro && !now.flames && now.zone !== 'rain', `${name}: the title screen is not itself ${JSON.stringify(now)}`);
  assert.equal(now.exposure, 1.15, name);
  await page.locator('#sideRace').click({ position: { x: 90, y: 300 } }); await page.waitForFunction(() => __vr.G.side === 'race', null, { polling: 50 });
  console.log('ok', name); await context.close();
  return now;
}
const plain = await visit('test drivers go straight to the game', '/', {}, (p) => p.waitForFunction(() => window.__vr, null, { polling: 50 }));
const played = await visit('played to the end', '/?opening', {}, async (p) => {
  await until(p, 'waiting');
  assert.equal(await p.locator('#opening button').innerText(), 'MULAI');
  assert.ok(await p.evaluate(() => document.querySelector('#opening img').naturalWidth), 'the poster is missing');
  assert.equal(await p.evaluate(() => document.getElementById('menu').classList.contains('on')), false, 'the menu must stay away, or the account button shows');
  const from = Date.now(); await p.locator('#opening button').click({ force: true }); await until(p, 'over');
  const s = (Date.now() - from) / 1000; assert.ok(s > 8 && s < 14, `it took ${s} s`);
});
assert.equal(played.shelf, plain.shelf, 'the opening left things in the scene');
await visit('skipped with a tap on a phone', '/?opening', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, async (p) => {
  await until(p, 'waiting'); await p.locator('#opening button').tap({ force: true }); await p.waitForTimeout(700);
  assert.equal(await p.evaluate(() => __vr.opening.state), 'playing'); await p.touchscreen.tap(200, 300); await until(p, 'over');
});
await visit('a key starts it, a key skips it', '/?opening', {}, async (p) => {
  await until(p, 'waiting'); await p.keyboard.press('Space'); await p.waitForTimeout(600); await p.keyboard.press('Enter'); await until(p, 'over');
  assert.equal(await p.evaluate(() => __vr.G.state === __vr.ST.MENU), true, 'the same key must not start a race');
});
await visit('less motion: one still moment', '/?opening', { reducedMotion: 'reduce' }, async (p) => {
  await until(p, 'waiting'); await p.locator('#opening button').click({ force: true }); await p.waitForTimeout(800); const a = await p.evaluate(() => __vr.opening.scene.t);
  await p.waitForTimeout(800); assert.equal(await p.evaluate(() => __vr.opening.scene.t), a); await until(p, 'over');
});
await browser.close();
