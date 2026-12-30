// The circuit seen from above, with a dot for everybody on it.

import { SEGLEN, UNITS_PER_M, CURVE_RAD } from './config.js';
import { track, bendsOf } from './track.js';
import { $ } from './i18n.js';

const SIZE = 100, PAD = 9;                 // the drawing's own units, see the viewBox in index.html
const ASIDE = 3.4;                         // how far beside the road a car on a short cut is drawn, per lane unit
let pts = [], drawn = null, from0 = 0;      // from0: the line, in game units from the grid

/** Where the road goes. It bends enough for one full turn but need not end on the spot it began: that rest is spread over the lap. */
function trace(segs) {
  const n = segs.length, raw = [[0, 0, 0]];
  let a = 0, x = 0, y = 0;
  for (const s of segs) { a += s.curve * CURVE_RAD; x += Math.sin(a); y -= Math.cos(a); raw.push([x, y, a]); }
  const even = raw.map(([px, py, pa], i) => [px - (x * i) / n, py - (y * i) / n, pa]);
  const xs = even.map((p) => p[0]), ys = even.map((p) => p[1]), left = Math.min(...xs), top = Math.min(...ys);
  const w = Math.max(...xs) - left, h = Math.max(...ys) - top, k = (SIZE - 2 * PAD) / Math.max(w, h);
  return even.map(([px, py, pa]) => [SIZE / 2 + (px - left - w / 2) * k, SIZE / 2 + (py - top - h / 2) * k, pa]);
}

/** A circuit as a path in the same frame as the map, for a picture of it. */
export const outline = (road) => 'M' + trace(bendsOf(road).map((curve) => ({ curve }))).filter((_, i) => i % 8 === 0).map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L') + 'Z';

/** On the map: `z` game units round the lap, `lane` beside the middle of the road. */
function place(z, lane = 0) {
  const n = pts.length - 1, f = (((z / SEGLEN) % n) + n) % n, i = Math.floor(f), p = pts[i], q = pts[i + 1], t = f - i;
  const off = Math.abs(lane) > 1.3 ? Math.sign(lane) * ASIDE : 0;
  return [p[0] + (q[0] - p[0]) * t + Math.cos(p[2]) * off, p[1] + (q[1] - p[1]) * t + Math.sin(p[2]) * off];
}
const line = (from, to, lane) => 'M' + Array.from({ length: Math.ceil((to - from) / 6) + 1 }, (_, i) => place(Math.min(from + i * 6, to - 0.01) * SEGLEN, lane).map((v) => v.toFixed(1)).join(' ')).join('L');

/** Draw this circuit; no circuit, no map. `start`: metres from the grid to the line. */
export function setMap(on, rivals, start) {
  const map = $('minimap');
  map.classList.remove('on'); void map.getBoundingClientRect(); map.classList.toggle('on', on);      // it comes in anew every race
  drawn = null;
  if (!on) return;
  const n = track.segments.length;
  pts = trace(track.segments);
  for (const id of ['mapEdge', 'mapRoad']) $(id).setAttribute('d', line(0, n) + 'Z');
  from0 = start * UNITS_PER_M;
  $('mapDone').setAttribute('d', line(from0 / SEGLEN, from0 / SEGLEN + n));
  $('mapCut').setAttribute('d', track.cuts.map((c) => line(c.from, c.to, c.side * 2)).join(''));
  const [x, y] = place(from0), turn = (pts[Math.floor(from0 / SEGLEN)][2] * 180) / Math.PI;
  $('mapLine').setAttribute('transform', `translate(${x} ${y}) rotate(${turn})`);
  const dots = $('mapCars').children;
  rivals.forEach((r, i) => { dots[i].style.fill = '#' + r.color.toString(16).padStart(6, '0'); });
}

export function updateMap(G) {
  const put = (e, z, lane) => { const [x, y] = place(z, lane); e.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`); };
  const dots = $('mapCars').children;
  G.rivals.forEach((r, i) => { put(dots[i], G.pos + r.dz, r.x); dots[i].classList.toggle('hit', !!r.spin); });
  put($('mapMe'), G.pos, G.playerX);
  const gone = G.distM * UNITS_PER_M < from0 ? 0 : (((G.pos - from0) / track.length) % 1 + 1) % 1;
  const done = Math.round(gone * 200) / 200;      // the part of this lap already driven
  if (done !== drawn) { drawn = done; $('mapDone').style.strokeDashoffset = 1 - done; }
}
