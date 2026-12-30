// Procedural track: a ring of segments, each with a curve amount and a height.
// The same seed always gives the same road, so a level can be learned and a
// ghost can be raced. Segment count is forced even so the ground grid texture wraps
// without a visible seam at the loop point.

import { SEGLEN, LANE_X, UNITS_PER_M, seeded, clamp, easeIn, easeInOut } from './config.js';

export const track = {
  segments: [],
  length: 0,
  works: [],      // { from, to, lane }: a lane closed for repairs, segments
  cuts: [],       // { from, to, side }: a short cut behind the barrier
  wild: null,     // what a circuit in the open country has beside it, see rumble.js
  things: [],     // what stands on the road: { z, x, halfW, kind }
};

/* ---------- short cuts: a narrow lane behind the barrier ----------
   The barrier is open for MOUTH segments at both ends. Lateral places are in
   lane units; the car's centre stays HALF away from any wall. */
const HALF = 0.29;
export const WALL_IN = 1.58, CUT_OUT = 2.75, MOUTH = 44;
const DIVIDER = 1.68;
/** The far edge of the lane at segment i: it opens and closes like a funnel. */
export function cutEdge(c, i) {
  const k = clamp(Math.min(i - c.from, c.to - i) / 18, 0, 1);
  return WALL_IN + (CUT_OUT - WALL_IN) * k * k * (3 - 2 * k);
}
export const cutOpen = (c, i) => i < c.from + MOUTH || i > c.to - MOUTH;
/** How far left and right the car's centre can go here. `soft`: guided by the funnel, not a wall; `inside`: on the short cut. */
export function sideLimits(z, x) {
  const n = track.segments.length, i = (z / SEGLEN) % n, c = track.segments[Math.floor(i)].cut, wall = WALL_IN - HALF;
  if (!c) return { lo: -wall, hi: wall, soft: false, inside: false, open: false };
  const u = x * c.side, edge = cutEdge(c, i) - HALF, open = cutOpen(c, i), inside = u > (wall + DIVIDER + HALF) / 2;
  const a = !open && inside ? DIVIDER + HALF : -wall, b = open || inside ? Math.max(edge, wall) : wall;
  return { lo: c.side > 0 ? a : -b, hi: c.side > 0 ? b : -a, soft: open && u > 0, inside: inside && !open, open };
}

function lastY() {
  const s = track.segments;
  return s.length === 0 ? 0 : s[s.length - 1].y;
}

function addSegment(curve, y) {
  track.segments.push({
    index: track.segments.length,
    curve,
    y,          // height at the FAR end of this segment
    y0: lastY(),// height at the near end
    props: null,
  });
}

function addRoad(enter, hold, leave, curve, dy) {
  const startY = lastY();
  const endY = startY + dy * SEGLEN;
  const total = enter + hold + leave;
  for (let i = 0; i < enter; i++) addSegment(easeIn(0, curve, i / enter), easeInOut(startY, endY, i / total));
  for (let i = 0; i < hold; i++) addSegment(curve, easeInOut(startY, endY, (enter + i) / total));
  for (let i = 0; i < leave; i++) addSegment(easeInOut(curve, 0, i / leave), easeInOut(startY, endY, (enter + hold + i) / total));
}

/** The bends alone of a road laid out by hand, one per segment: enough to draw it on a map. */
export const bendsOf = (road) => road.flatMap(([enter, hold, leave, curve]) => [...Array.from({ length: enter }, (_, i) => easeIn(0, curve, i / enter)), ...Array(hold).fill(curve), ...Array.from({ length: leave }, (_, i) => easeInOut(curve, 0, i / leave))]);

/** `len`: metres to the finish, so that nothing is built across the line. `circuit`: a road laid out by hand (rumble.js) instead of one from the seed. */
export function buildTrack({ seed = (Math.random() * 2 ** 31) | 0, len = 0, works = false, cuts = false, circuit = null } = {}) {
  const random = seeded(seed), rnd = (a, b) => a + random() * (b - a);
  track.segments = []; track.circuit = circuit; track.wild = circuit?.wild ?? null;
  if (circuit) for (const piece of circuit.road) addRoad(...piece);
  else addRoad(40, 40, 40, 0, 0);                  // opening straight
  const CHUNKS = circuit ? 0 : 26;
  for (let i = 0; i < CHUNKS; i++) {
    const r = random();
    if (r < 0.22) addRoad(35, 55, 35, 0, rnd(-40, 40));                                  // gentle hill
    else if (r < 0.5) addRoad(30, 50, 30, rnd(2, 4) * (random() < 0.5 ? -1 : 1), rnd(-20, 20));
    else if (r < 0.72) addRoad(25, 35, 25, rnd(4, 6) * (random() < 0.5 ? -1 : 1), 0); // hard curve
    else if (r < 0.88) {                                                                  // S-bend over a crest
      addRoad(30, 40, 30, rnd(1, 3), rnd(30, 70));
      addRoad(30, 40, 30, rnd(-3, -1), rnd(-70, -30));
    } else addRoad(50, 30, 50, 0, rnd(60, 110));                                          // big climb
  }
  if (!circuit) addRoad(40, 40, 40, 0, -lastY() / SEGLEN);       // level back out for the loop
  while (track.segments.length % 24) addSegment(0, lastY());   // lamps repeat every 24 segments, see road.js

  track.length = track.segments.length * SEGLEN;

  // Tunnels: a few long stretches, away from the start.
  const n = track.segments.length;
  if (circuit) for (let k = circuit.tunnel[0]; k < circuit.tunnel[1]; k++) track.segments[k].tunnel = true;
  for (let i = 520; !circuit && i < n - 300; i += 700 + ((random() * 500) | 0)) {
    const len = 90 + ((random() * 70) | 0);
    for (let k = i; k < Math.min(i + len, n - 200); k++) track.segments[k].tunnel = true;
  }

  // Roadside dressing. Kind + side only; the renderer decides how they look.
  track.segments.forEach((s, i) => {
    const props = [];
    if (i % 12 === 0) props.push({ side: i % 24 === 0 ? -1 : 1, kind: 'post' });
    if (i % 5 === 3) props.push({ side: i % 10 < 5 ? -1 : 1, kind: 'flora' });
    if (i % 41 === 7) props.push({ side: i % 82 < 41 ? -1 : 1, kind: 'sign' });
    s.props = props;
  });
  furnish(random, len, works, cuts);
  if (circuit) for (const c of circuit.cuts) layCut(random, { ...c });
  // the line and the run-out are under the open sky; done last, so the road itself stays the one it always was
  if (len && Number.isFinite(len)) {
    const S = track.segments, line = Math.floor((len * UNITS_PER_M) / SEGLEN), at = (i) => S[(i + n) % n];
    let a = line - 40, b = line + 160;
    while (at(a).tunnel) a--;
    while (at(b).tunnel) b++;
    for (let i = a; i <= b; i++) at(i).tunnel = false;
  }
  return track;
}

const put = (seg, x, halfW, what) => track.things.push({ z: seg * SEGLEN, x, halfW, kind: what, fly: null, told: false });
function layCut(random, c) {
  const { from, to, side } = c;
  track.cuts.push(c);
  for (let i = from; i <= to; i++) track.segments[i].cut = c;
  // something left standing in the way, now on this side, now on that
  for (let i = from + MOUTH + 24, k = random() < 0.5; i < to - MOUTH - 12; i += 38 + Math.floor(random() * 14), k = !k) put(i, side * (k ? 1.87 : 2.61), 0.12, 'crate');
}

/** Short cuts and road works, one or the other every kilometre or so. */
function furnish(random, len, works, cuts) {
  const S = track.segments, n = S.length, line = Number.isFinite(len) ? ((len * UNITS_PER_M) / SEGLEN) % n : -1e9;
  Object.assign(track, { works: [], cuts: [], things: [] });
  const clear = (a, b, bend) => b < n - 60 && (line < a - 160 || line > b + 60) && S.slice(a - 30, b + 30).every((s) => !s.tunnel && Math.abs(s.curve) <= bend);
  let cut = random() < 0.5;
  for (let slot = 330; slot < n; slot += 470) {
    const kind = cuts && (cut || !works) ? 'cut' : works ? 'works' : null;
    cut = !cut;
    for (let tries = 0; kind && tries < 8; tries++) {
      const from = slot + Math.floor(random() * 150), side = random() < 0.5 ? -1 : 1;
      const to = from + (kind === 'cut' ? 230 + Math.floor(random() * 50) : 70 + Math.floor(random() * 40));
      if (!clear(from, to, kind === 'cut' ? 4.2 : 3)) continue;
      if (kind === 'cut') layCut(random, { from, to, side });
      else {
        track.works.push({ from, to, lane: LANE_X[side < 0 ? 0 : 2] });
        for (let i = from; i < to; i += 22) put(i, side * 0.7, 0.29, 'board');
        for (let i = from - 6; i < to; i += 3) put(i, side * (i < from ? 0.37 + 0.1 * (from - i) : 0.37), 0.03, 'cone');
      }
      break;
    }
  }
}

/** Is this lane closed anywhere from z to `ahead` segments further on? */
export const closedLane = (z, x, ahead = 0) => track.works.some((w) => Math.abs(w.lane - x) < 0.4 && z / SEGLEN < w.to && z / SEGLEN + ahead > w.from - 6);

export function findSegment(z) {
  const s = track.segments;
  return s[Math.floor(z / SEGLEN) % s.length];
}

/** Road height at an absolute track position (game units), interpolated. */
export function heightAt(z) {
  const seg = findSegment(z);
  const pct = (z % SEGLEN) / SEGLEN;
  return seg.y0 + (seg.y - seg.y0) * pct;
}
