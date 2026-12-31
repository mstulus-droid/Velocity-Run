// The rumble: the circuit, every power and the way out of it, and that it leaves the levels alone.
// CLASS=0..2 lets the drivers race in that class of the cup instead.
// Usage: node tests/e2e/rumble.mjs [races per kind of driver] [level] [car 0-15] [parts 0-5]   (server on BASE_URL)

import { chromium } from 'playwright';
import { BOTS } from './bot.mjs';

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=' + (process.env.ANGLE ?? 'd3d11'), '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let bad = 0;
const is = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, more); };
page.on('pageerror', (e) => is('page error ' + e, false));
await page.goto(process.env.BASE_URL ?? 'http://localhost:8950', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__vr);

const results = await page.evaluate(async () => {
  const { survey } = await import('/src/render/land.js');
  const { G, ST, newGame, rumbleRace, cupRace, update, track, save, input, toMenu } = window.__vr, out = [], DT = 1 / 60;
  const is = (what, ok, more) => out.push([what, !!ok, String(more ?? '')]);
  const begin = () => { toMenu(); newGame(rumbleRace(3)); G.countT = 0.001; update(DT); input.gas = true; G.rum.boxes = []; };
  const run = (s, each) => { for (let i = 0; i < s * 60; i++) { each?.(); update(DT); } };
  const press = () => { input.power = true; update(DT); input.power = false; update(DT); };
  const far = (from = 0) => G.rivals.slice(from).forEach((r, i) => { r.dist = G.distM * 110 - 60000 - i * 3000; });
  const others = () => far(1);
  /** The first rival `gap` ahead of us at our speed, everybody else far back. */
  const pair = (gap) => { begin(); run(4, () => far()); G.speed = 7000; G.playerX = 0; G.graceT = 0; Object.assign(G.rivals[0], { dist: G.distM * 110 + gap, v: 7000, x: 0.6, vx: 0, spin: null }); };
  const spins = (s, each) => { let spun = false; run(s, () => { others(); each?.(); spun ||= !!G.rivals[0].spin; }); return spun; };
  /** That rival attacks; `each` sees the strike. Were we wrecked? */
  const attack = (kind, each, gap = -4000) => {
    pair(gap); if (kind === 'wave') G.rivals[0].x = 0.1; G.rum.peaceAt = 0; Object.assign(G.rivals[0], { power: kind, powerIn: 0, tries: 0 });
    let crashed = false;
    run(kind === 'twister' || kind === 'bumper' ? 4.5 : 1.8, () => { others(); each?.(G.rum.strikes[0], G.rum.twists[0], G.rum.rusher); crashed ||= G.state === ST.CRASH; });
    input.left = input.right = input.brake = false;
    return crashed;
  };
  localStorage.clear(); save.streak = 2; save.stuck = [0, 0]; G.bestLevel = G.level = 3;

  begin();
  const S = track.segments, turn = S.reduce((n, s) => n + s.curve, 0) * 0.003;
  is('once round is one full turn', Math.abs(turn - 2 * Math.PI) < 0.06, turn.toFixed(3));
  is('and ends at the height it began', Math.abs(S.at(-1).y) < 5 && S.length % 24 === 0, `${S.at(-1).y.toFixed(2)}, ${S.length} segments`);
  is('the race is whole laps', Math.abs((G.raceLen - 80) * 110 - 3 * track.length) < 1);
  let cars = 0;
  run(20, () => { cars += G.cars.length; });
  is('nobody but the six racers', cars === 0 && G.rivals.length === 5);
  is('a short cut, clear of the tunnel', track.cuts.length === 1 && S.every((s) => !(s.cut && s.tunnel)));

  begin(); G.rum.boxes = [{ z: G.pos + 3000, x: G.playerX, gone: 0 }];
  run(3, () => { far(); if (!G.rum.mine) G.rum.boxes[0].x = G.playerX; });
  const kept = G.rum.mine;
  is('a box gives a power', ['twister', 'bolt', 'bumper', 'wave', 'oil', 'shield'].includes(kept), kept);
  G.rum.boxes = [{ z: G.pos + 2000, x: G.playerX, gone: 0 }]; run(1, () => { far(); G.rum.boxes[0].x = G.playerX; });
  is('and only one at a time', G.rum.mine === kept && G.rum.boxes[0].gone === 0);

  pair(8000); G.rum.mine = 'bolt'; press();
  is('our bolt spins the car ahead', spins(1.6) && !G.rum.mine && G.rum.hits === 1);
  pair(8000); G.rum.mine = 'bolt'; G.rivals[0].shieldT = 9; press();
  is('but not through a shield', !spins(1.6) && G.rivals[0].shieldT <= 0);
  begin(); run(3, () => far()); G.rum.mine = 'bolt'; G.rivals.forEach((r) => { r.dist -= 60000; }); press(); is('nobody in range: it is kept', G.rum.mine === 'bolt');
  /** Straight on behind our bumper, or without one: what becomes of the two cars ahead. */
  const charge = (on, shield) => {
    pair(2500); far(2); Object.assign(G.rivals[1], { dist: G.distM * 110 + 4300, v: 7000, x: 0, vx: 0, spin: null }); for (const r of G.rivals) r.bottles = r.boostT = 0; if (shield) G.rivals[0].shieldT = 9;
    if (on) { G.rum.mine = 'bumper'; press(); }
    let high = 0, turned = 0, own = 0; G.nmScore = 0;
    run(6.5, () => { far(2); G.playerX = G.vx = 0; G.rivals.slice(0, 2).forEach((r) => { if (!r.spin) r.x = r.vx = 0; if (r.toss) { high = Math.max(high, r.toss.h); turned = Math.max(turned, Math.abs(r.toss.turns)); } }); own += G.state === ST.CRASH ? 1 : 0; });
    return { hits: G.rum.hits, high, turned, own, pay: G.nmScore, left: G.rum.ramT };
  };
  const rammed = charge(true), plain = charge(false), kept2 = charge(true, true);
  is('our bumper throws who we run into, spinning, and the next one for more', rammed.hits === 2 && rammed.high > 2500 && rammed.turned >= 2 && rammed.pay >= 1500 && !rammed.own, JSON.stringify(rammed));
  is('without it nobody flies', plain.hits === 0 && plain.high === 0, JSON.stringify(plain));
  is('a shield takes the first knock', kept2.hits <= 2 && G.rivals[0].shieldT <= 0, JSON.stringify(kept2));
  begin(); run(9, () => far()); G.speed = 7000; Object.assign(G.rivals[0], { dist: G.distM * 110 + 3500, v: G.speed, x: 0, vx: 0, spin: null, bottles: 0 }); G.rum.boxes = []; G.rum.mine = 'bumper'; press();
  { let got = 0; run(6, () => { others(); G.playerX = G.vx = 0; if (!G.rivals[0].spin) G.rivals[0].x = 0; if (!got && G.rum.hits) got = G.raceT; }); is('a car 30 m ahead at full speed is caught in time', got > 0, got); }
  begin(); run(3, () => far()); G.rum.mine = 'bumper'; press(); run(2, () => far()); const alone = G.rum.hunt; Object.assign(G.rivals[0], { dist: G.distM * 110 + 4000, v: G.speed }); run(0.1, () => far(1)); const after = G.rum.hunt; run(4.5, () => far());
  is('it pulls us towards somebody ahead, not away from the rest, and wears off', !alone && after && G.rum.ramT <= 0 && !G.rum.hunt);
  pair(-6000); G.rum.mine = 'oil'; press(); G.rum.oils[0].wary.fill(false); G.rivals[0].v = 8000;
  is('our oil catches the one behind', spins(2, () => { if (G.rum.oils[0]) Object.assign(G.rivals[0], { x: G.rum.oils[0].x, vx: 0 }); }));

  is('a bolt hits who drives straight on', attack('bolt'));
  is('swerving once it stops following gets away', !attack('bolt', (s) => { input.right = !!s && s.t > 0.75; }));
  let warned = 0;
  is('a bumper takes who drives straight on, seen coming for a second and a half', attack('bumper', (s, w, r) => { if (r && G.state === ST.PLAY) warned++; }, -5500) && warned > 90, (warned / 60).toFixed(1) + ' s');
  is('moving over late gets away', !attack('bumper', (s, w, r) => { input.right = !!r && r.soon < 0.85 && G.playerX - r.line < 0.7; }, -5500));
  is('a shield takes that too', !attack('bumper', (s, w, r) => { if (r) { G.shield = true; G.rum.shieldT = 5; } }, -5500) && !G.shield);
  pair(-3000); G.rum.peaceAt = 0; Object.assign(G.rivals[0], { power: 'bumper', powerIn: 0, tries: 0 }); run(0.3, others);
  is('nor from right behind', !G.rum.rusher && G.rivals[0].power === 'bumper');
  is('a twister takes who stays in its line', attack('twister', null, -9000));
  is('moving over gets away', !attack('twister', (s, w) => { input.right = !!w && w.soon < 1.6 && G.playerX - w.x < 0.7; }, -9000));
  pair(-3000); G.rum.peaceAt = 0; Object.assign(G.rivals[0], { power: 'twister', powerIn: 0, tries: 0 }); run(0.3, others);
  is('it is not sent from right behind, where nobody could see it come', !G.rum.twists.length && G.rivals[0].power === 'twister');
  is('a wave throws who stays close behind', attack('wave', null, 900));
  is('braking gets away from that too', !attack('wave', (s) => { input.brake = !!s && s.t > 0.35; }, 900));
  pair(-900); G.rum.peaceAt = 0; Object.assign(G.rivals[0], { power: 'wave', powerIn: 0, tries: 0 }); run(0.3, others);
  is('no wave on a player in front, who could not get away', !G.rum.strikes.length);
  pair(5000); far(2); Object.assign(G.rivals[1], { dist: G.distM * 110 + 9000, v: 7000, x: 0.5, vx: 0, spin: null }); G.playerX = 0.5; G.rum.mine = 'twister'; press(); G.nmScore = 0;
  run(3.5, () => far(2));
  is('our twister takes everybody on its way, the second worth double', G.rum.hits === 2 && G.nmScore >= 1500, G.rum.hits + ', ' + G.nmScore);
  pair(1500); far(2); Object.assign(G.rivals[1], { dist: G.distM * 110 - 1500, v: 7000, x: -0.6, vx: 0, spin: null }); G.rum.mine = 'wave'; press(); run(0.5, () => far(2));
  is('our wave takes the ones around us', G.rum.hits === 2, G.rum.hits);
  begin(); run(3, () => far()); G.rum.mine = 'wave'; press(); is('nobody around: it is kept', G.rum.mine === 'wave');
  is('a shield takes it', !attack('bolt', (s) => { if (s && !s.done) { G.shield = true; G.rum.shieldT = 5; } }) && !G.shield);
  begin(); run(3, () => far()); G.rum.mine = 'shield'; press(); is('the shield comes on', G.shield); run(10.5, () => far()); is('and wears off', !G.shield);
  const slip = (brake) => {
    begin(); run(4, () => far()); G.rum.oils.push({ z: G.pos + 1500, x: G.playerX, by: G.rivals[0], t: 9, wary: [] });
    let n = 0;
    run(3, () => { far(); if (G.rum.oils[0]) G.playerX = G.rum.oils[0].x; if (G.rum.slideT > 0) { n++; input.brake = brake; } else input.brake = false; });
    return n;
  };
  const loose = slip(false), held = slip(true);
  is('oil under us: a slide, and the brake shortens it', loose > 60 && held > 0 && held < loose / 2, `${loose} / ${held} frames`);

  begin();
  const attacks = [], met = new Set();
  run(60, () => {
    G.rivals.forEach((r, i) => { r.power = 'bolt'; r.powerIn = Math.min(r.powerIn, 0.1); r.dist = G.distM * 110 - 3000 - 2500 * i; r.spin = null; });
    for (const s of G.rum.strikes) if (!s.target && !met.has(s)) { met.add(s); attacks.push(G.raceT); }
  });
  is('the player is left alone between attacks', attacks.length > 2 && attacks[0] >= 13.9 && attacks.every((a, i) => !i || a - attacks[i - 1] >= 7.9), attacks.map((a) => a.toFixed(0)).join());

  /* the map */
  begin(); run(4, () => far());
  const dot = (e) => { const [x, y] = e.getAttribute('transform').match(/-?[\d.]+/g).map(Number); return { x, y }; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mine = document.getElementById('mapMe'), first = document.getElementById('mapCars').children[0], road = document.getElementById('mapRoad'), seen = [];
  for (let k = 0; k < 24; k++) { G.rivals[0].dist += track.length / 24; update(DT); seen.push(dot(first)); }
  const all = Array.from({ length: 400 }, (_, i) => road.getPointAtLength((road.getTotalLength() * i) / 400));
  is('the map is there and every dot is on its road', seen.every((d) => Math.min(...all.map((p) => dist(p, d))) < 1.2) && Math.min(...all.map((p) => dist(p, dot(mine)))) < 1.2);
  is('the circuit on it is closed, inside its frame', dist(all[0], all.at(-1)) < 3 && all.every((p) => p.x > 5 && p.x < 95 && p.y > 5 && p.y < 95));
  Object.assign(G.rivals[0], { dist: G.distM * 110, spin: null }); update(DT); is('level with us = the same spot', dist(dot(first), dot(mine)) < 1);
  G.rum.boxes = [{ z: G.pos + 1500, x: G.playerX, gone: 0 }]; G.rum.mine = null; for (let i = 0; i < 60 && !G.rum.mine; i++) { far(); G.rum.boxes[0].x = G.playerX; update(DT); }
  const got = G.rum.mine; press(); is('a box draws first, no power before it stops', got && G.rum.mine === got && G.rum.rollT > 0);

  /* the valley: a figure of eight that crosses over itself, by day and by night */
  toMenu(); newGame(rumbleRace(3, 1)); G.countT = 0.001; update(DT); input.gas = true;
  {
    const V = track.segments, W = track.wild, n = V.length, at = [[0, 0]]; let head = 0;
    for (const s of V) { const [x, z] = at.at(-1); at.push([x + Math.sin(head) * 600, z + Math.cos(head) * 600]); head -= s.curve * 0.003; }
    const off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    is('the valley: as many bends to the left as to the right', Math.abs(head) < 0.06, head.toFixed(3));
    is('it ends where and as high as it began', off(at[0], at[n]) < 2 * 600 && Math.abs(V.at(-1).y) < 5 && n % 96 === 0, `${off(at[0], at[n]).toFixed(0)}, ${V.at(-1).y.toFixed(2)}, ${n} segments`);
    is('the bridge really stands over the lower road', off(at[W.over], at[W.under]) < 3 * 600, off(at[W.over], at[W.under]).toFixed(0));
    is('high enough above it, and the only crossing', (V[W.over].y0 - V[W.under].y0) * 0.35 > 4500 && at.slice(0, n).every((a, i) => at.slice(0, n).every((b, k) => { const d = Math.min(Math.abs(i - k), n - Math.abs(i - k)); return d < 60 || off(a, b) > 4400 || (Math.abs(Math.min(i, k) - W.under) < 30 && Math.abs(Math.max(i, k) - W.over) < 30); })), ((V[W.over].y0 - V[W.under].y0) * 0.35).toFixed(0));
    is('short cut, tunnel, bridge and river keep apart', V.some((s) => s.tunnel) && V.some((s) => s.cut) && V.every((s, i) => !(s.cut && (s.tunnel || Math.abs(i - W.over) < 30)) && !(s.tunnel && i > W.river.from && i < W.river.to)));
    for (let i = 0; i < 60 * 300 && G.state !== ST.OVER; i++) update(DT);
    is('three laps there too, with a best time of its own', G.state === ST.OVER && save.best.R2 > 0, save.best.R2);
  }

  /* the crater: three hairpins that must close, the land beside them, and stones from the sky */
  toMenu(); newGame(rumbleRace(3, 3)); G.countT = 0.001; update(DT); input.gas = true;
  {
    const V = track.segments, n = V.length, at = [[0, 0]], way = [0]; let head = 0;
    for (const s of V) { head -= s.curve * 0.003; way.push(head); const [x, z] = at.at(-1); at.push([x + Math.sin(head) * 600, z + Math.cos(head) * 600]); }
    const off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), gap = (a, b) => { const d = Math.abs(a - b) % n; return Math.min(d, n - d); };
    is('the crater turns once, to the left, and closes', Math.abs(Math.abs(head) - 2 * Math.PI) < 0.06 && off(at[0], at[n]) < 1200 && Math.abs(V.at(-1).y) < 5 && n % 96 === 0, `${head.toFixed(3)}, ${off(at[0], at[n]).toFixed(0)}, ${V.at(-1).y.toFixed(2)}, ${n} segments`);
    is('its legs keep their distance', at.slice(0, n).every((a, i) => at.slice(0, n).every((b, k) => gap(i, k) < 60 || off(a, b) > 12 * 2200)));
    const L = survey(track); let worst = -Infinity;
    for (let i = 0; i < n; i += 2) for (const side of [-1, 1]) for (let u = 2; u < 29; u++) {
      const x = at[i][0] - Math.cos(way[i]) * side * u * 2200, z = at[i][1] + Math.sin(way[i]) * side * u * 2200, y = V[i].y0 * 0.35 + L.at(i, side * u);
      for (let j = 0; j < n; j += 3) if (gap(i, j) > 9 && gap(i, j) < 300 && Math.hypot(at[j][0] - x, at[j][1] - z) < 2400) worst = Math.max(worst, y - V[j].y0 * 0.35);
    }
    is('no land lies across another leg of the road', worst < -30, worst.toFixed(0));
    const stone = (each, x = 0) => {
      toMenu(); newGame(rumbleRace(3, 3)); G.countT = 0.001; update(DT); input.gas = true; run(5, () => { far(); G.rum.rockAt = 1e9; });
      G.graceT = 0; G.playerX = x; G.rum.boxes = []; G.rum.rocks = [{ z: (G.pos + Math.max(G.speed, 4500) * 3.2) % track.length, x, t: 0, down: false, wary: [] }];
      let crashed = false, shown = 0;
      run(6, () => { far(); G.rum.rockAt = 1e9; each?.(G.rum.rocks[0]); if (G.rum.rocks[0] && !crashed) shown++; crashed ||= G.state === ST.CRASH; });
      input.left = input.right = input.brake = false;
      return { crashed, shown: shown / 60 };
    };
    const straight = stone();
    is('a stone wrecks who drives on into it, in sight for two seconds', straight.crashed && straight.shown > 2, straight.shown.toFixed(1));
    is('moving over late gets away', !stone((o) => { input.right = !!o && o.t > 1.6 && G.playerX < 0.75; }).crashed);
    toMenu(); newGame(rumbleRace(3, 3)); G.countT = 0.001; update(DT); input.gas = true;
    const fell = []; let tight = 0, inside = 0, met = new Set();
    run(70, () => { far(); G.graceT = 1; for (const o of G.rum.rocks) { if (!met.has(o)) { met.add(o); fell.push(G.raceT); inside += V[Math.floor(o.z / 200)].tunnel ? 1 : 0; } for (const p of G.rum.rocks) if (p !== o && Math.abs(p.z - o.z) < 6000) tight++; } });
    is('one at a time, none in the tunnel, always a way past', fell.length > 5 && fell[0] >= 9 && fell.every((a, i) => !i || a - fell[i - 1] >= 4.9) && !inside && !tight, fell.map((a) => a.toFixed(0)).join() + ` | ${inside} ${tight}`);
    toMenu(); newGame(rumbleRace(3, 3)); G.countT = 0.001; update(DT); input.gas = true;
    for (let i = 0; i < 60 * 300 && G.state !== ST.OVER; i++) update(DT);
    is('three laps of the crater, with a best time of its own', G.state === ST.OVER && save.best.R3 > 0, save.best.R3);
  }

  /* the bay's wave and the valley's golden box */
  {
    const wash = (each, x = -0.6) => {
      begin(); run(5, () => { far(); G.rum.surfAt = 1e9; }); G.graceT = 0; G.playerX = x; G.rum.boxes = [];
      G.rum.surf = [{ z: (G.pos + Math.max(G.speed, 4500) * 3) % track.length, t: 0, over: false, had: new Set(), wary: [] }];
      let slid = 0, crashed = false; const v = G.speed; let least = v;
      run(5, () => { far(); G.rum.surfAt = 1e9; each?.(G.rum.surf[0]); slid = Math.max(slid, G.rum.slideT); crashed ||= G.state === ST.CRASH; least = Math.min(least, G.speed / v); });
      input.left = input.right = false;
      return { slid, crashed, least };
    };
    const wet = wash(() => { if (G.rum.slideT <= 0) G.playerX = -0.6; }), dry = wash((s) => { input.right = !!s && s.t > 1 && G.playerX < 0.4; });
    is('the wave sweeps who stays on the side of the sea, without a wreck', wet.slid > 0.5 && !wet.crashed && wet.least < 0.85, `${wet.slid.toFixed(2)}, ${wet.least.toFixed(2)}`);
    is('the other half of the road stays dry', dry.slid === 0 && !dry.crashed);
    begin(); const seen = []; let last = null, tunnel = 0;
    run(70, () => { far(); G.graceT = 1; const s = G.rum.surf.at(-1); if (s && s !== last) { last = s; seen.push(G.raceT); tunnel += track.segments[Math.floor(s.z / 200)].tunnel ? 1 : 0; } });
    is('waves come now and then, never in the tunnel', seen.length > 3 && seen[0] >= 8 && !tunnel, seen.map((a) => a.toFixed(0)).join());
    toMenu(); newGame(rumbleRace(3, 1)); G.countT = 0.001; update(DT); input.gas = true;
    const count = G.rum.boxes.length; let gold = null;
    run(16, () => { far(); G.graceT = 1; G.rum.mine = 'oil'; gold ??= G.rum.boxes.find((b) => b.gold); if (gold && G.rum.boxes.includes(gold)) G.playerX = gold.x; });
    is('a golden box comes down in the valley, pays, and leaves the power in hand', gold && gold.gone === Infinity && G.nmScore >= 500 && G.rum.mine === 'oil' && G.rum.rollT <= 0, G.nmScore);
    is('it is there once', G.rum.boxes.filter((b) => !b.gold).length === count);
  }

  /* golden spanners: every one within reach, clear of the crates, each paid once, a paint for all of them */
  save.keys = []; save.got = [];
  for (const pick of [0, 1, 3]) {
    toMenu(); newGame(rumbleRace(3, pick)); G.countT = 0.001; update(DT); input.gas = false;
    is('three spanners on circuit ' + (pick + 1), G.rum.keys.length === 3 && G.rum.keys.every((k) => track.things.every((o) => Math.abs(o.z - k.z) > 1600 || Math.abs(o.x - k.x) > o.halfW + 0.3)));
    for (const k of [...G.rum.keys]) { const had = save.wallet; G.distM += (k.z - G.pos) / 110; G.pos = k.z - 200; G.playerX = k.x; G.speed = 3000; for (let i = 0; i < 12; i++) { G.playerX = k.x; update(DT); } is('found ' + k.id, save.keys.includes(k.id) && save.wallet > had); }
  }
  is('all nine bring the gold paint', save.keys.length === 9 && save.got.includes('paint14'), save.got.join());
  toMenu(); newGame(rumbleRace(3, 1)); is('and none is there twice', !G.rum.keys.length);

  /* the cup */
  {
    const end = (place) => { G.countT = 0.001; update(DT); G.rum.boxes = []; for (let i = 0; i < 60; i++) update(DT); const me = G.raceLen * 110 - 3000; G.pos += me - G.distM * 110; G.pos %= track.length; G.distM = me / 110; G.speed = 7000; G.rivals.forEach((r, i) => { r.dist = me + (i < place - 1 ? 9000 - i * 1000 : -30000 - i * 1500); r.v = 6000; r.spin = null; }); input.gas = true; for (let i = 0; i < 60 * 20 && G.state !== ST.OVER; i++) update(DT); };
    toMenu(); save.rum = 4; newGame(cupRace(3, true));
    const names = () => G.rivals.map((r) => r.name).sort().join(), five = names(), places = [];
    end(1); places.push(G.place);
    is('a cup race gives points, and the next one waits', save.cup.run?.i === 1 && save.cup.run.pts[''] === 10, JSON.stringify(save.cup.run?.pts));
    is('the card shows the standing', document.querySelectorAll('#resTable li').length === 6 && document.querySelector('#resTable li.me i').textContent.startsWith('10'), document.getElementById('btnRetry').textContent);
    save.vs.Wulan = [0, 9]; G.bestLevel = 9; document.getElementById('btnRetry').click();
    is('the next circuit, against the same five', G.race.id === 'R2' && names() === five && G.race.level === 3, names());
    end(2); places.push(G.place); document.getElementById('btnRetry').click(); is('and the last one is the crater', G.race.id === 'R3'); end(1); places.push(G.place);
    is('three races and it is won, the next class opens', !save.cup.run && save.cup.won[0] === 1 && places.join() === '1,2,1', JSON.stringify(save.cup) + ' ' + places);
    const paid = save.wallet; is('it pays', /PIALA|CUP/.test(document.getElementById('resPay').textContent) && paid > 0);
    G.bestLevel = 3; delete save.vs.Wulan; save.cup.k = 1; newGame(cupRace(3, true)); G.countT = 0.001; update(DT); run(1); toMenu();
    is('walking out is coming last', save.cup.run?.i === 1 && save.cup.run.pts[''] === 1, JSON.stringify(save.cup.run?.pts));
    save.cup.run = null; save.rum = 0; delete save.best.R1;
  }
  toMenu(); is('the title screen stays on the side of the rumble', !!track.circuit && G.side === 'rumble');
  toMenu('race'); is('the other side belongs to the cities', !track.circuit && G.race.mode !== 'rumble' && !G.rum);

  /* a whole race */
  const ladder = () => JSON.stringify([G.bestLevel, save.streak, save.stuck, save.stars, save.vs]), before = ladder(), money = save.wallet, laps = new Set();
  begin();
  for (let i = 0; i < 60 * 300 && G.state !== ST.OVER; i++) { laps.add(document.getElementById('hLeft').textContent); update(DT); }
  is('three laps to the finish', G.state === ST.OVER && laps.size === 3, [...laps].join());
  is('it pays, and the levels stay as they were', save.wallet > money && ladder() === before);
  is('no next level on the card', document.getElementById('btnNext').style.display === 'none' && save.best.R1 > 0, save.best.R1);
  document.getElementById('btnRetry').click(); is('again = another rumble', G.race.mode === 'rumble' && G.state === ST.COUNT);
  G.countT = 0.001; update(DT); toMenu('race'); newGame(); is('no map on an ordinary road', !document.getElementById('minimap').classList.contains('on')); toMenu(); is('driving off costs no streak', save.streak === 2 && G.race.mode !== 'rumble' && !G.rum);
  input.gas = false;
  return out;
});
for (const [what, ok, more] of results) is(what, ok, more);

/* how it goes for the three kinds of driver */
function drive({ bot, level, car, parts, pick, k }) {
  const { G, ST, newGame, rumbleRace, cupRace, update, input, track, save, cars, toMenu } = window.__vr, DT = 1 / 60, n = { attacked: 0, wrecked: 0, slid: 0 };
  toMenu(); G.bestLevel = G.level = level; G.car = car; save.cars = [cars[car].id]; localStorage.setItem('vr_car', cars[car].id);
  for (const id of ['engine', 'turbo', 'gearbox', 'grip', 'aero', 'brake', 'damper']) save.parts[id] = parts;
  if (k == null) newGame(rumbleRace(level, pick)); else { save.cup = { k, won: [1, 1, 1], run: { k, level, names: ['Bima', 'Sekar', 'Raka', 'Tiara', 'Dewa'], i: pick, pts: {} } }; newGame(cupRace(level)); }
  G.countT = 0.001; update(DT);
  let think = 0, aim = 0, hold = 0, seen = null, chaser = null, sliding = false, state = G.state;
  const dzOf = (z) => { const L = track.length, d = (((z - G.pos) % L) + L) % L; return d; };
  while (G.state !== ST.OVER && G.raceT < 300) {
    const s = G.rum.strikes.find((o) => !o.target && !o.done);
    if (s && s !== seen) { seen = s; n.attacked++; }
    if (G.rum.rusher && G.rum.rusher !== chaser) n.attacked++;
    chaser = G.rum.rusher;
    if ((think -= DT) <= 0) {
      think = bot.react * (0.7 + Math.random() * 0.6);
      let best = Infinity;
      for (let x = -0.9; x <= 0.91; x += 0.1) {
        let cost = Math.abs(x - G.playerX) * 0.5 + Math.abs(x) * 0.1;
        for (const r of G.rivals) if (r.dz > 0 && r.dz < 5000 && Math.abs(r.x - x) < 0.55) cost += 4;
        for (const w of G.rum.twists) if (w.soon < 2 && Math.abs(w.x - x) < 0.55) cost += 9;
        if (G.rum.rusher && Math.abs(G.rum.rusher.line - x) < 0.55) cost += 9;
        for (const o of G.rum.rocks) if (dzOf(o.z) < G.speed * bot.look && Math.abs(o.x - x) < 0.6) cost += 9;
        for (const o of G.rum.surf) if (dzOf(o.z) < G.speed * bot.look + 1700 && x < 0) cost += 6;
        for (const o of G.rum.oils) if (dzOf(o.z) < G.speed * bot.look && Math.abs(o.x - x) < 0.45) cost += 5;
        if (!G.rum.mine) for (const b of G.rum.boxes) if (dzOf(b.z) < 9000 && b.gone <= 0 && Math.abs(b.x - x) < 0.15) cost -= 1.5;
        if (s?.kind === 'bolt' && s.t > 0.7 && Math.abs(s.x - x) < 0.5) cost += 9;
        if (cost < best) { best = cost; aim = x; }
      }
      aim += (Math.random() - 0.5) * 2 * bot.slop;
      input.brake = (s?.kind === 'wave' && s.t > 0.2) || G.rum.slideT > 0;
      input.power = !input.power && !!G.rum.mine && (hold += bot.react) > 1;
      if (input.power) hold = 0;
    }
    const bend = track.segments[Math.floor(G.pos / 200) % track.segments.length].curve * G.diff.pull, err = aim - G.playerX - (G.vx - bend) * 0.14;
    input.left = err < -0.03; input.right = err > 0.03; input.gas = true;
    update(DT);
    if (G.state === ST.CRASH && state === ST.PLAY) n.wrecked++;
    state = G.state;
    if (G.rum.slideT > 0 && !sliding) n.slid++;
    sliding = G.rum.slideT > 0;
  }
  input.left = input.right = input.gas = input.brake = input.power = false;
  return { ...n, place: G.place, time: G.finishT, hits: G.rum.hits, over: G.stat.over };
}
const [races, level, car, parts] = [6, 3, 1, 1].map((d, i) => +(process.argv[2 + i] ?? d));
for (const cls of process.env.CLASS ? [+process.env.CLASS] : [undefined]) for (const pick of process.env.CLASS ? [0, 1, 2] : [0, 1, 3]) for (const [name, bot] of races ? Object.entries(BOTS) : []) {
  const rows = [];
  for (let k = 0; k < races; k++) rows.push(await page.evaluate(drive, { bot, level, car, parts, pick, k: cls }));
  const mean = (k) => (rows.reduce((a, r) => a + r[k], 0) / races).toFixed(1);
  console.log(['bay   ', 'valley'][pick] ?? 'crater', name.padEnd(9), 'places', rows.map((r) => r.place).sort().join(' '), '|', mean('time'), 's | hit others', mean('hits'), '| attacked', mean('attacked'), 'wrecked', mean('wrecked'), 'slid', mean('slid'), '| overtakes', mean('over'));
}

// an old save: the cup was number 3 before the crater came
const old = await browser.newPage();
await old.addInitScript(() => localStorage.setItem('vr_save', JSON.stringify({ wallet: 777, rum: 3, keys: ['R1:0'], best: { R2: 99 } })));
await old.goto(process.env.BASE_URL ?? 'http://localhost:8950'); await old.waitForFunction(() => window.__vr);
const kept = await old.evaluate(() => { const { save, rumbleRace } = __vr; return [save.rum, save.wallet, save.keys.length, save.best.R2, rumbleRace(3, 3).id]; });
is('an old save still opens on the cup, with all it had', JSON.stringify(kept) === '[4,777,1,99,"R3"]', JSON.stringify(kept));
console.log(bad ? bad + ' failure(s)' : 'rumble OK');
await browser.close();
process.exit(bad ? 1 : 0);
