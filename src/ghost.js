// Your own best run, driven again next to you. One per race, in localStorage:
// where the car was every tenth of a second.

const KEY = 'vr_ghost_', STEP = 0.1;

/** `was`: time, place and line one frame ago. */
export const newTrace = () => ({ d: [], x: [], was: [0, 0, 0] });
/** Note where the car was at every tenth between the last frame and this one: d in decimetres, x in hundredths of a lane unit. */
export function trace(tr, t, dist, x) {
  const [t0, d0, x0] = tr.was;
  for (let at = tr.d.length * STEP; at <= t; at = tr.d.length * STEP) {
    const f = (at - t0) / (t - t0);
    tr.d.push(Math.round((d0 + (dist - d0) * f) * 10)); tr.x.push(Math.round((x0 + (x - x0) * f) * 100));
  }
  tr.was = [t, dist, x];
}

export function loadGhost(id) {
  try {
    const g = JSON.parse(localStorage.getItem(KEY + id) || 'null');
    return g && Array.isArray(g.d) && g.d.length > 1 ? g : null;
  } catch (e) { console.warn('ghost unreadable', e); return null; }
}
export function saveGhost(id, car, time, { d, x }) {
  try {
    if (id[0] === 'D') for (const k of Object.keys(localStorage)) if (k.startsWith(KEY + 'D')) localStorage.removeItem(k);      // yesterday's
    localStorage.setItem(KEY + id, JSON.stringify({ car, time, d, x }));
  } catch (e) { console.warn('ghost not stored', e); }
}

/** Where the ghost is at time t: metres and lateral place; null once it is home. */
export function ghostAt(g, t) {
  const k = t / STEP, i = Math.floor(k), f = k - i;
  if (i >= g.d.length - 1) return null;
  return { dist: (g.d[i] + (g.d[i + 1] - g.d[i]) * f) / 10, x: (g.x[i] + (g.x[i + 1] - g.x[i]) * f) / 100 };
}
/** When the ghost had come this far, seconds. */
export function ghostTime(g, dist) {
  const d = dist * 10;
  let a = 0, b = g.d.length - 1;
  if (d >= g.d[b]) return g.time;
  while (b - a > 1) { const m = (a + b) >> 1; if (g.d[m] <= d) a = m; else b = m; }
  return (a + (d - g.d[a]) / Math.max(g.d[b] - g.d[a], 1)) * STEP;
}
