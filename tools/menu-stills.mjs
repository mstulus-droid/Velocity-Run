// The stills of the title screen (assets/menu/*.webp): each world from the first camera angle of its side,
// without the player's car, because everybody drives another one.
// Usage: node tools/menu-stills.mjs   (server on BASE_URL). Run it again after changing SHOTS in src/attract.js.

import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950', OUT = new URL('../assets/menu/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11'}`, '--ignore-gpu-blocklist'] });
for (const [shape, width, height] of [['wide', 1600, 900], ['tall', 720, 1440]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(() => { localStorage.setItem('vr_quality', 'tinggi'); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  await page.addStyleTag({ content: 'body > *:not(#game) { display: none !important }' });
  for (const [name, side] of [['city', 'race'], ['wild', 'rumble']]) {
    await page.evaluate((s) => {
      const { save, setScene, world } = window.__vr;
      save.rum = 1; setScene(s);                       // the valley by day
      Object.defineProperty(world.player, 'visible', { get: () => false, set() {}, configurable: true });
    }, side);
    await page.waitForTimeout(2600);
    const png = (await page.screenshot()).toString('base64');
    const webp = await page.evaluate(async (data) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', 0.8).split(',')[1];
    }, png);
    writeFileSync(new URL(`${name}-${shape}.webp`, OUT), Buffer.from(webp, 'base64'));
  }
  await page.close();
}
await browser.close();
