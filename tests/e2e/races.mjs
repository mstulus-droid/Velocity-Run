// The rules of every kind of race, and of what stands on the road, at simulation speed.
// Usage: node tests/e2e/races.mjs   (server on BASE_URL)

import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=' + (process.env.ANGLE ?? 'd3d11'), '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, more); };
page.on('pageerror', (e) => is('page error ' + e, false));
await page.goto(process.env.BASE_URL ?? 'http://localhost:8950', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__vr);

const results = await page.evaluate(() => {
  const { G, ST, newGame, setLevel, update, track, save, input, toMenu } = window.__vr, out = [], DT = 1 / 60, SEG = 200;
  const is = (what, ok, more) => out.push([what, !!ok, String(more ?? '')]);
  const run = (s, each) => { for (let i = 0; i < s * 60; i++) { each?.(); update(DT); } };
  const begin = (level) => { toMenu(); G.bestLevel = Math.max(G.bestLevel, level); setLevel(level); newGame(); G.countT = 0.001; update(DT); G.cars = []; input.gas = true; };
  const alone = () => { G.cars = []; G.coins = []; G.graceT = 0; };
  const untilEnd = (each) => { for (let i = 0; i < 60 * 400 && G.state !== ST.OVER; i++) { each?.(); update(DT); } };
  const place = (seg, x) => { G.pos = seg * SEG; G.playerX = x; G.vx = 0; G.distM = (seg * SEG) / 110; };
  const road = () => JSON.stringify([track.length, track.works, track.cuts.map((c) => [c.from, c.to, c.side])]);
  localStorage.clear(); save.wallet = 1000; save.best = {}; save.bosses = [];

  /* the road */
  begin(6); const a = road(); begin(6); is('a level always has the same road', road() === a);
  begin(8); is('another level has another road', road() !== a);
  is('no works or cuts in level 1', (begin(1), !track.works.length && !track.cuts.length));
  let clash = 0;
  for (let L = 2; L <= 40; L++) { begin(L); const n = track.segments.length, line = ((G.raceLen * 110) / SEG) % n; for (const w of [...track.works, ...track.cuts]) if ((line > w.from - 100 && line < w.to + 40) || track.segments.slice(w.from, w.to).some((s) => s.tunnel)) clash++; }
  is('nothing built across a finish or in a tunnel, levels 2-40', !clash, clash);

  /* a short cut */
  begin(2);
  const c = track.cuts[0], s = c.side;
  place(c.from - 20, s * 0.9); G.speed = 7000;
  let on = 0, lo = 9, hi = -9, m0 = 0, gained = 0;
  run(12, () => {
    alone(); G.combo = 0; const i = G.pos / SEG, u = G.playerX * s;
    if (i < c.to - 5) { input.right = (s > 0) === (u < 2.2); input.left = !input.right; } else { input.left = input.right = false; }
    for (const o of track.things) if (o.kind === 'crate') o.fly = { t: G.t, v: 0, dir: 1 };
    if (G.onCut) { on++; lo = Math.min(lo, u); hi = Math.max(hi, u); }
  });
  is('drove down the short cut', on > 60 && lo >= 1.96 && hi <= 2.47, `${on} frames, ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  is('and came back to the road', Math.abs(G.playerX) <= 1.3 && !G.onCut && G.pos / SEG > c.to, G.playerX.toFixed(2));
  begin(2); place(c.from + 60, s * 2.2); G.speed = 7000; alone(); update(DT); m0 = G.distM; const p0 = G.pos; update(DT); gained = ((G.distM - m0) * 110) / (G.speed * DT);
  is('a metre there counts for more', gained > 1.25 && Math.abs(G.pos - p0 - (G.distM - m0) * 110) < 1, gained.toFixed(2));
  begin(2); place(c.from + 41, s * 1.6); G.speed = 9000; run(0.5, alone);
  is('the end of the divider hurts', G.speed < 8600 && Number.isFinite(G.playerX), Math.round(G.speed));

  /* road works */
  begin(3);
  const w = track.works[0], board = track.things.find((o) => o.kind === 'board');
  place(board.z / SEG - 6, board.x); G.speed = 7000; G.rivals.forEach((r) => { r.dist = 1e7; }); alone();
  const v0 = G.speed; run(0.35, alone);
  is('a board costs speed, not the race', board.fly && G.speed < v0 * 0.75 && G.state === ST.PLAY, Math.round(G.speed));
  let inClosed = 0;      // not counting who is next to us: we cannot be hurt here and push them about
  for (let L = 3; L <= 9; L += 2) { begin(L); newGame(); G.countT = 0.001; run(45, () => { G.graceT = 9; G.playerX = 0; for (const o of G.cars) if (!o.fly && !o.wreck && Math.abs(o.z - G.pos) > 12 * SEG) for (const k of track.works) if (Math.abs(k.lane - o.x) < 0.3 && o.z / SEG > k.from + 1 && o.z / SEG < k.to) inClosed++; }); }
  is('traffic keeps out of closed lanes', inClosed === 0, inClosed);

  /* rain halfway */
  begin(9); const dry = G.wet; G.distM = G.raceLen * 0.45; run(6, alone);
  is('rain breaks halfway in level 9 and the road gets slippery', G.storm && dry === 0 && G.wet > 0.9, G.wet.toFixed(2));
  begin(1); G.distM = G.raceLen * 0.6; run(1, alone); is('not in level 1', !G.storm);

  /* the kinds of race */
  const ladder = (n) => { G.bestLevel = n; };
  begin(3); ladder(3); G.koT = 0.05; run(0.3, () => G.rivals.forEach((r) => { r.dist = G.distM * 110 + 5000; }));
  is('knockout: last at the bell is out', G.state === ST.ARRIVE && G.place === 6); untilEnd(); is('and does not move up', G.bestLevel === 3 && G.state === ST.OVER);
  begin(3); ladder(3); const falls = [];
  untilEnd(() => { alone(); G.rivals.forEach((r, i) => { if (!r.out) r.dist = G.distM * 110 - 900 - i * 300; }); const n = G.rivals.filter((r) => r.out).length; if (n !== falls.length) falls.push(Math.round(G.raceT)); });
  is('knockout: one drops out every 20 s, the last one standing wins', falls.join() === '30,50,70,90,110' && G.place === 1 && G.bestLevel === 4, falls.join());

  begin(5); ladder(5); is('clock: nobody else', G.rivals.length === 0);
  let topUps = 0, was = G.clock; const cps = Math.ceil(G.raceLen / 800) - 1;
  untilEnd(() => { alone(); if (G.state === ST.PLAY) { G.playerX = 0; G.vx = 0; G.speed = Math.max(G.speed, G.diff.speed); } if (G.clock > was) topUps++; was = G.clock; for (const o of track.things) o.fly = { t: G.t, v: 0, dir: 1 }; });
  is('clock: every checkpoint adds time', topUps === cps && G.bestLevel === 6 && !G.failed, `${topUps}/${cps}, ${G.clock.toFixed(1)} s left`);
  begin(5); ladder(5); G.clock = 0.1; untilEnd(alone); is('clock: out of time ends it, no level up', G.failed && G.bestLevel === 5 && G.rank === 6);

  const line = (ahead) => { G.distM = G.raceLen - 5; G.rivals.forEach((r) => { r.dist = (G.raceLen + (ahead ? -300 : 100)) * 110; }); };
  save.wallet = 1000; begin(7); ladder(7); is('duel: one opponent and a stake', G.rivals.length === 1 && G.stake === 400, G.stake); line(true); untilEnd();
  const won = save.wallet; save.wallet = 1000; begin(7); ladder(7); line(false); untilEnd();
  is('duel: the stake is won or lost', won >= 1000 + 400 + 900 && save.wallet < 1000 - 400 + 300 && G.bestLevel === 7, won + ' / ' + save.wallet);
  save.wallet = 0; begin(7); is('duel: broke means no stake', G.stake === 0);

  save.cars = ['i4']; save.bosses = [];
  begin(2); const boss = G.rivals.find((r) => r.boss); is('boss on the grid in their own car', boss?.car.id === 'big' && boss.name === 'Ojak'); line(false); untilEnd();
  is('boss: lost, no car', save.cars.join() === 'i4');
  begin(2); line(true); untilEnd(); is('boss: beaten, the car is yours', save.cars.join() === 'i4,big');
  save.wallet = 0; begin(2); line(true); untilEnd(); is('boss: only once', save.cars.length === 2 && save.bosses.length === 1);

  /* mercy */
  save.stuck = [0, 0]; begin(3); const hard = G.rivals[0].pace; for (let i = 0; i < 2; i++) { begin(3); G.koT = 0.05; run(0.3, () => G.rivals.forEach((r) => { r.dist = G.distM * 110 + 5000; })); untilEnd(); }
  begin(3); is('two failures in a row: the others ease off a little', Math.abs(hard - G.rivals[0].pace - 0.0125) < 1e-9, (hard - G.rivals[0].pace).toFixed(4));
  begin(4); is('only on that level', save.stuck[0] === 3 && G.rivals[1].pace > hard - 0.025); save.stuck = [0, 0];

  /* the people */
  save.bosses = []; save.vs = {}; let twins = 0, dark = 0, crews = [];
  for (let L = 1; L <= 40; L++) {
    begin(L); if (new Set(G.rivals.map((r) => r.car.id)).size < G.rivals.length || new Set(G.rivals.map((r) => r.name)).size < G.rivals.length) twins++;
    crews.push(G.rivals.map((r) => r.name).join());
    if (Number.isFinite(G.raceLen)) { const n = track.segments.length, at = Math.floor((G.raceLen * 110) / SEG); for (let i = at - 40; i < at + 160; i++) if (track.segments[(i + n) % n].tunnel) { dark++; break; } }
  }
  is('no two of the same car or name in one race, levels 1-40', !twins, twins); is('no finish in a tunnel, levels 1-40', !dark, dark);
  begin(1); is('the same people every time', G.rivals.map((r) => r.name).join() === crews[0], crews[0]);
  begin(1); line(false); untilEnd(); is('they remember', Object.values(save.vs).every(([w, l]) => w === 0 && l === 1) && Object.keys(save.vs).length === 5, JSON.stringify(save.vs));
  save.vs = { Jati: [1, 4] }; begin(7); is('duel: against whoever beats you most', G.rivals[0].name === 'Jati'); begin(1); is('and that one turns up elsewhere', G.rivals[1].name === 'Jati');
  save.bosses = ['ojak', 'surya']; begin(2); const again = G.rivals[0].car.id; begin(16); is('a beaten champion has another car', again === 'ev' && G.rivals[0].car.id === 'v12', again + ' ' + G.rivals[0].car.id);
  save.wallet = 1000; save.streak = 3; begin(7); toMenu(); is('walking out of a duel costs the stake and the streak', save.wallet === 600 && save.streak === 0, save.wallet);
  save.vs = {}; save.bosses = [];

  /* the ghost */
  localStorage.removeItem('vr_ghost_L1'); save.best = {};
  const lap = (v) => { begin(1); const had = !!G.ghost; untilEnd(() => { alone(); if (G.state === ST.PLAY) { G.playerX = 0; G.vx = 0; G.speed = v; } }); return { had, t: G.finishT, kept: JSON.parse(localStorage.getItem('vr_ghost_L1')).time }; };
  const one = lap(7000), slow = lap(6000), fast = lap(8000);
  is('ghost: none the first time, then the best run', !one.had && slow.had && slow.kept === one.t && fast.kept === fast.t && save.best.L1 === +fast.t.toFixed(2), [one.t, slow.t, fast.t].map((x) => x.toFixed(1)).join());
  begin(3); is('ghost: not in a knockout', G.ghost === null);
  input.gas = input.left = input.right = false; toMenu();
  return out;
});
for (const r of results) is(...r);
await browser.close();
console.log(bad ? bad + ' failure(s)' : 'races OK');
process.exit(bad ? 1 : 0);
