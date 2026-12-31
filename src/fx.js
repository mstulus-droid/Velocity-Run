// Screen-space juice drawn on a 2D canvas above the WebGL one: sparks, floating
// score pops, shock rings, near-miss streaks and the countdown. Keeping these in 2D is
// deliberate — they are UI-flavoured effects that should stay crisp and sit on
// top of the bloom, and the code carried straight over from the 2D build.

import { rnd } from './config.js';

let cv, ctx, W = 800, H = 600;
let parts = [];
let pops = [];
let rings = [];
let streaks = [];
let project = null;   // set by main.js: (trackZ, laneX) -> {x, y} in 0..1 screen space

export function initFx(canvas) {
  cv = canvas;
  ctx = cv.getContext('2d');
  resizeFx();
}

export function resizeFx() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(innerWidth * dpr);
  cv.height = Math.round(innerHeight * dpr);
  W = cv.width; H = cv.height;
}

export function setProjector(fn) { project = fn; }
export const where = (z, laneX) => project && project(z, laneX);

export function spark(sx, sy, opts = {}) {
  parts.push({
    sx, sy,
    vx: opts.vx ?? rnd(-0.2, 0.2), vy: opts.vy ?? rnd(-0.4, -0.05),
    life: opts.life ?? 0.5, maxlife: opts.life ?? 0.5,
    r: opts.r ?? rnd(2, 5), c: opts.c ?? '255,255,255', grav: opts.grav ?? 1,
  });
}

/** Burst of sparks at a position on the track (game coords), if it is on screen. */
export function burstAtTrack(z, laneX, n, color) {
  if (!project) return;
  const p = project(z, laneX);
  if (!p) return;
  for (let i = 0; i < n; i++) {
    spark(p.x, p.y, { vx: rnd(-0.15, 0.15), vy: rnd(-0.35, -0.05), life: rnd(0.3, 0.6), r: rnd(2, 4), c: color, grav: 0.8 });
  }
}

/** Metal sparks thrown to one side from a point on the track. */
export function sparksAt(z, laneX, n, side) {
  const p = project && project(z, laneX);
  if (!p) return;
  for (let i = 0; i < n; i++) {
    spark(p.x, p.y, { vx: rnd(0.05, 0.6) * (Math.random() < 0.75 ? side : -side), vy: rnd(-0.5, 0.1), life: rnd(0.2, 0.5), r: rnd(1.2, 2.8), c: Math.random() < 0.5 ? '255,236,170' : '255,170,60', grav: 1.6 });
  }
}

const TOP = 0.27;         // above this line are the mirror and the combo
export function pop(txt, sy, color, size = 1) {
  // a run of near misses is one line that counts up, not a wall of text over the road ahead
  if (size < 1.5) pops = pops.filter((p) => p.from !== sy || p.size >= 1.5);
  // make room instead of overprinting: what is there moves up a line, and off the top it is dropped
  let line = sy, need = 0.036 * size + 0.012;
  for (const p of pops.filter((p) => p.sy < sy + 0.04).sort((a, b) => b.sy - a.sy)) {
    p.sy = Math.min(p.sy, line - need);
    line = p.sy; need = 0.036 * p.size + 0.012;
  }
  pops = pops.filter((p) => p.sy > TOP);
  pops.push({ sx: 0.5, sy, from: sy, txt, life: size > 1.4 ? 1.2 : 0.9, age: 0, c: color, size });
}

/** Expanding shock ring around the car. */
export function ring(color) { rings.push({ t: 0, c: color }); }

/** Slipstream lines down one side of the screen as a car is brushed past. */
export function sideStreak(side, strong) {
  for (let i = 0; i < (strong ? 12 : 6); i++) {
    streaks.push({ side, y: rnd(0.45, 0.85), t: -rnd(0, 0.08), len: rnd(0.12, 0.3), c: strong ? '255,122,208' : '255,240,200' });
  }
}

/** Level-up: ring plus confetti from both lower corners. */
export function celebrate() {
  ring('#06ffa5');
  const cols = ['255,0,110', '0,245,255', '255,190,11', '6,255,165'];
  for (let i = 0; i < 70; i++) {
    const left = i % 2 === 0;
    spark(left ? 0.02 : 0.98, 0.8, {
      vx: rnd(0.1, 0.75) * (left ? 1 : -1), vy: rnd(-1.5, -0.5), life: rnd(0.8, 1.5), r: rnd(2, 5), c: cols[i % 4], grav: 1.7,
    });
  }
}

export function clearFx() { parts = []; pops = []; rings = []; streaks = []; }

export function updateFx(dt) {
  for (const p of parts) { p.life -= dt; p.sx += p.vx * dt; p.sy += p.vy * dt; p.vy += (p.grav || 0) * dt; }
  parts = parts.filter((p) => p.life > 0);
  for (const p of pops) { p.life -= dt; p.age += dt; p.sy = Math.max(TOP, p.sy - 0.05 * dt); }
  pops = pops.filter((p) => p.life > 0);
  for (const g of rings) g.t += dt * 1.6;
  rings = rings.filter((g) => g.t < 1);
  for (const k of streaks) k.t += dt * 3.4;
  streaks = streaks.filter((k) => k.t < 1);
}

export function drawFx({ countdown, names }) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);

  for (const g of rings) {
    const e = 1 - (1 - g.t) ** 3;
    ctx.globalAlpha = 1 - g.t;
    ctx.strokeStyle = g.c;
    ctx.lineWidth = Math.max(1, H * 0.02 * (1 - g.t));
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.66, W * 0.6 * e, H * 0.42 * e, 0, 0, 7); ctx.stroke();
  }
  for (const k of streaks) {
    if (k.t <= 0) continue;
    const x = 0.5 + k.side * (0.16 + k.t * 0.5), dy = (k.y - 0.42) * k.t * 0.6;
    ctx.globalAlpha = (1 - k.t) * 0.7;
    ctx.strokeStyle = `rgb(${k.c})`;
    ctx.lineWidth = Math.max(1.5, H * 0.004);
    ctx.beginPath();
    ctx.moveTo(x * W, (k.y + dy) * H);
    ctx.lineTo((x + k.side * k.len * k.t) * W, (k.y + dy + k.len * k.t * 0.3) * H);
    ctx.stroke();
  }

  for (const p of parts) {
    ctx.globalAlpha = Math.max(p.life / p.maxlife, 0);
    ctx.fillStyle = `rgb(${p.c})`;
    ctx.beginPath(); ctx.arc(p.sx * W, p.sy * H, p.r * (W / 800), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  const put = [];                       // the nearest name wins where two would overlap
  for (const n of names) {
    ctx.globalAlpha = Math.min(1, (1 - n.far) * 2.5) * 0.9;
    ctx.font = `700 ${Math.round(Math.max(H * 0.019 * (1 - 0.35 * n.far), 11))}px "Exo 2",sans-serif`;
    ctx.fillStyle = n.boss ? '#ffd23f' : '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 6;
    const x = n.x * W, y = n.y * H, w = ctx.measureText(n.name).width + 8;
    if (put.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 && Math.abs(o.y - y) < H * 0.02)) continue;
    put.push({ x, y, w });
    ctx.fillText(n.name, x, y);
  }
  ctx.shadowBlur = 0;
  for (const p of pops) {
    ctx.globalAlpha = Math.min(1, p.life * 2);
    // punch in from oversized, then settle; never wider than the screen
    const punch = 1 + 0.6 * Math.max(0, 1 - p.age / 0.14) ** 2;
    const px = Math.min(H * 0.034 * p.size * punch, (W * 0.94) / (p.txt.length * 0.62));
    ctx.font = `italic 800 ${Math.round(px)}px "Exo 2",sans-serif`;
    ctx.fillStyle = p.c;
    ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 10;
    ctx.fillText(p.txt, p.sx * W, p.sy * H);
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;

  if (countdown > 0) {
    const n = Math.ceil(countdown);
    if (n > 0 && n <= 3) {
      const frac = countdown - (n - 1);
      const sc = 1 + 1.4 * Math.max(0, 1 - (1 - frac) / 0.2) ** 2;      // slams in large, then sits
      ctx.save();
      ctx.globalAlpha = Math.min(1, frac * 2 + 0.3);
      ctx.translate(W / 2, H * 0.57);                       // under the name of the level
      ctx.scale(sc, sc);
      ctx.textAlign = 'center';
      ctx.font = `900 ${Math.round(H * 0.16)}px Orbitron,sans-serif`;
      ctx.fillStyle = n === 1 ? '#06ffa5' : '#ffbe0b';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 30;
      ctx.fillText(n, 0, 0);
      ctx.restore();
    }
  }
}
