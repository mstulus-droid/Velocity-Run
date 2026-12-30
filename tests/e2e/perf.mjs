// Frame time and draw-call budget while racing, per quality setting and city.
// Usage: node tests/e2e/perf.mjs   (server on BASE_URL; needs a real GPU to mean anything)

import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:8950';
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
});
for (const quality of ['tinggi', 'sedang', 'rendah']) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); process.exitCode = 1; });
  await page.addInitScript((q) => localStorage.setItem('vr_quality', q), quality);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vr);
  for (const city of process.env.ONLY?.split(',') ?? [0, 2, 3, 4, 'teluk', 'siang', 'malam', 'kawah', 'tornado']) {
    const info = await page.evaluate(async (from) => {
      const { G, newGame, rumbleRace, renderer: { renderer: r } } = window.__vr;
      const frame = () => new Promise((res) => requestAnimationFrame(res));
      G.bestLevel = 12; G.level = from * 2 + 1 || 1; const pick = { teluk: 0, siang: 1, malam: 2, kawah: 3, tornado: 1 }[from]; newGame(pick === undefined ? undefined : rumbleRace(12, pick)); G.countT = 0.01;
      // a twister that stays right in front of us, funnel, dust and all
      const storm = () => { if (from === 'tornado') { G.rum.twists.length = 0; G.rum.twists.push({ by: G.rivals[0], dist: G.distM * 110 + 3500, x: 0.5, v: G.speed, t: 2, had: [null, ...G.rivals], n: 0, soon: 1.5, told: true }); } };
      for (let t = performance.now(); performance.now() - t < 2500;) await frame();
      const gl = r.getContext(), px = new Uint8Array(4), ms = [];
      for (let i = 0; i < 120; i++) {
        const t = performance.now(); await frame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);      // wait for the GPU
        ms.push(performance.now() - t); G.graceT = 1; storm();
      }
      r.info.autoReset = false; r.info.reset(); await frame(); await frame();
      const out = { calls: r.info.render.calls >> 1, triangles: r.info.render.triangles >> 1 };
      r.info.autoReset = true;
      ms.sort((a, b) => a - b);
      return { ...out, ms: +ms[60].toFixed(1), worst: +ms[117].toFixed(1) };
    }, city);
    console.log(quality, 'city', city, JSON.stringify(info));
  }
  await page.close();
}
await browser.close();
