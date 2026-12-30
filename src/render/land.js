// The lie of the land beside a circuit in the open country (`wild` in rumble.js):
// hills, the river's bed, the gorge under the viaduct. Heights are worked out once
// per track, as a table over segment and distance from the road; every frame the
// visible rows are laid along the path like the road itself.
//
// Places are [lat, seg]: lane units from the middle of the road, segments round the
// lap. Patterns repeat within 96 segments, and the lap is a multiple of that.

import * as THREE from 'three';
import { ROADW as U, SEG_R, Y_SCALE, CURVE_RAD, clamp } from '../config.js';
import { path, ROWS } from './path.js';
import { hash, HEAD, FINISH } from './geo.js';
import { LIGHT, WALL } from './road.js';

export const WATER = -330, RIVER_W = 1.35, STREAM = 4.9;      // the river: its surface below the road, half its width, its middle beside the road
export const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

const LATS = [WALL + 0.09, 2.1, 2.7, 3.3, 3.9, 4.6, 5.4, 6.3, 7.4, 8.7, 10.2, 12, 14.5, 19, 30], K = LATS.length;
const HILL = [[0, 6700], [2.2, 6000], [4.4, 4300], [6.2, 1900], [7.5, 500], [9, 0]];          // over a tunnel: the outline of its portal, see props.js
const hillAt = (u) => { for (let i = 1; i < HILL.length; i++) if (u < HILL[i][0]) return mix(HILL[i - 1][1], HILL[i][1], (u - HILL[i - 1][0]) / (HILL[i][0] - HILL[i - 1][0])); return 0; };

/** Everything about the land beside this track that does not change while driving. */
export function survey({ segments: S, wild: W }) {
  const n = S.length, H = [0, 1].map(() => new Float32Array(n * K)), R = W.river;
  const gap = (a, b) => { if (b === undefined) return Infinity; const d = Math.abs(a - b) % n; return Math.min(d, n - d); };
  const clear = W.over === undefined ? 0 : (S[W.over].y0 - S[W.under].y0) * Y_SCALE;       // how high the one road is above the other
  /** Smooth noise that closes round the lap: about one lump every `every` segments. */
  const lumps = (seg, y, every, salt) => {
    const m = Math.round(n / every), x = (seg / n) * m, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), at = (p, q) => hash((p % m) * 7919 + q * 131 + salt);
    return mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t);
  };
  // a bend is seen across its inside, so the land stays low there
  const bend = S.map((_, i) => { let c = 0; for (let k = -10; k < 40; k += 2) c += S[(i + k + n) % n].curve; return c / 25; });
  const toTunnel = (seg) => { let d = 99; for (let k = -18; k <= 18; k++) if (S[(seg + k + n) % n].tunnel) d = Math.min(d, Math.abs(k)); return d; };
  /** The river's middle at this segment, lane units; Infinity where there is none. It comes down a rock at `to` and leaves behind the hills at `from`. */
  const river = (seg) => (seg < R.from || seg > R.to ? Infinity : STREAM + 11 * (1 - ease(R.from, R.from + 55, seg)) + 0.35 * Math.sin(seg * 0.07));

  /* Where the road doubles back, the land of the one leg ends half way to the other, and both meet there at the same height.
     Without this it lay across the other road. reach = lane units to that seam, seam = its height above this road. */
  const reach = [0, 1].map(() => new Float32Array(n).fill(99)), seam = [0, 1].map(() => new Float32Array(n)), lowest = Math.min(...S.map((s) => s.y0));
  if (W.over === undefined) {
    const X = [0], Z = [0], T = [0], EVERY = 4;
    S.forEach((s, i) => { T.push(T[i] - s.curve * CURVE_RAD); X.push(X[i] + Math.sin(T[i + 1]) * SEG_R); Z.push(Z[i] + Math.cos(T[i + 1]) * SEG_R); });
    for (const s of [0, 1]) {
      const side = s ? 1 : -1, found = [];
      for (let i = 0; i < n; i += EVERY) {
        let f = [99, 0];
        for (let u = 2.5; u < LATS[K - 1] && f[0] > 90; u += 0.5) {
          const x = X[i] - Math.cos(T[i]) * side * u * U, z = Z[i] + Math.sin(T[i]) * side * u * U; const near = (u * U - 200) ** 2; let sum = 0, m = 0;
          for (let j = 0; j < n; j += EVERY) if ((X[j] - x) ** 2 + (Z[j] - z) ** 2 < near && gap(i, j) > 12) { sum += S[j].y0; m++; }
          if (m) f = [u - 0.5, ((sum / m - S[i].y0) / 2) * Y_SCALE];
        }
        found.push(f);
      }
      for (let i = 0; i < n; i++) { const a = found[Math.floor(i / EVERY)], b = found[(Math.floor(i / EVERY) + 1) % found.length], t = (i % EVERY) / EVERY; reach[s][i] = mix(a[0], b[0], t); seam[s][i] = mix(a[1], b[1], t); }
    }
  }
  const wide = (s, i, k) => (k && LATS[k - 1] < reach[s][i] ? Math.min(LATS[k], reach[s][i]) : LATS[k]);

  for (const s of [0, 1]) for (let i = 0; i < n; i++) {
    const side = s ? 1 : -1, low = mix(1, 0.16, clamp((bend[i] * side) / 3.5, 0, 1)), dig = toTunnel(i), over = gap(i, W.over), under = gap(i, W.under), mid = side === R.side ? river(i) : Infinity;
    LATS.forEach((_, k) => {
      const u = wide(s, i, k);
      let h = ease(3, 10.5, u) * (500 + (W.lava ? 7400 : 5600) * lumps(i, u / 6, 56, 11) ** 1.6) * low + 420 * ease(2.8, 4.6, u) * (lumps(i, u / 1.5, 11, 53) - 0.35);
      h -= 90 * ease(1.8, 2.1, u) * (1 - ease(2.4, 3.1, u));             // a ditch
      if (u > 15) h *= u > 20 ? -0.1 : 0.7;
      if (dig < 18) h = mix(h, hillAt(u) + 300 * lumps(i, u, 9, 91), (dig ? ease(2.2, 3.4, u) : 1) * (1 - ease(1, 17, dig)));
      if (mid < Infinity) h = mix(Math.min(WATER - 420, h), h, ease(RIVER_W - 0.25, RIVER_W + 0.75, Math.abs(u - mid)));
      if (side === R.side && i > R.to) h = Math.max(h, ease(3, 3.5, u) * (1 - ease(R.to + 9, R.to + 26, i)) * (4300 * (1 - ease(6.6, 8.4, u)) + 500 * lumps(i, u, 4, 7)));      // the rock the river falls from
      if (under < 30) h = Math.max(h, clear * ease(8.6, 10.6, u) * (1 - ease(7, 27, under)) - 30);                    // the banks the viaduct ends on
      if (over < 46) {                                                    // the gorge below it, with the other road and the river along its floor
        const at = i - W.over, stream = Math.abs(at + (STREAM * U) / SEG_R);
        const floor = -clear + (Math.abs(at) < 11 ? 0 : mix(WATER - 420, 260 * lumps(i, u, 9, 17), ease(5, 8.5, stream)));
        h = mix(floor, h, ease(33, 44, over));
      }
      if (reach[s][i] < 90) h = u > reach[s][i] ? (lowest - S[i].y0) * Y_SCALE - 900 : mix(h, seam[s][i], ease(reach[s][i] - 5, reach[s][i], u));      // past the seam only a floor, for when the other leg is out of view
      H[s][i * K + k] = h;
    });
  }
  /** Height of the land above the road at a place. */
  const at = (seg, lat) => {
    const u = Math.abs(lat), h = H[lat > 0 ? 1 : 0], i = Math.floor(seg);
    let k = 0; while (k < K - 2 && LATS[k + 1] < u) k++;
    const row = (j) => { const m = ((j % n) + n) % n, s = lat > 0 ? 1 : 0, o = m * K + k, a = wide(s, m, k); return mix(h[o], h[o + 1], clamp((u - a) / (wide(s, m, k + 1) - a), 0, 1)); };
    return mix(row(i), row(i + 1), seg - i);
  };
  return { n, H, clear, gap, river, at, wide, reach: (seg, lat) => reach[lat > 0 ? 1 : 0][seg], side: R.side };
}

/* ---------- light: one way of falling for the whole country ---------- */
export const LAND = HEAD + LIGHT + `
  uniform float uMist, uHere, uSand; uniform vec3 uLow, uMid;
  vec3 lit(vec3 N, vec2 at, float ao){
    vec3 l = uAmb * (.55 + .45 * N.y) * ao * (1. + .9 * uDay) + uSunCol * max(dot(N, uSunDir), 0.) * clouds(at) * mix(.55, 1.15, uDay) + uFlash * vec3(.4, .5, .7);
    return l + (lampLight(vec2(at.x * .8, at.y)) * smoothstep(5., 1.6, abs(at.x)) + (beam(at, uCar, 1.) + beam(at, uChaser, 1.)) * .5) * (1. - uDay);
  }
  // mist lies in the hollows and drifts; h = height above the road
  vec3 mist(vec3 c, float h, vec2 at){
    float m = uMist * smoothstep(1500., -700., h) * smoothstep(3000., 30000., vDepth) * (.35 + .9 * texture2D(uNoise, vec2(at.x * .05 + uT * .008, at.y / 48.)).g);
    return mix(c, uFog * 1.25 + uMid * .12, clamp(m, 0., .8));
  }
  // light bent by the waves, dancing on the bed of the river
  float caustic(vec2 p){ float a = texture2D(uNoise, p + uT * vec2(.02, .013)).g, b = texture2D(uNoise, p * 1.37 - uT * vec2(.017, .021)).b; return pow(max(1. - abs(a - b) * 3.2, 0.), 7.); }
  // rock: cracks where two soft patterns meet, and their slope tilts the light (B)
  vec3 stone(vec2 p, vec3 N, out vec3 B){
    vec4 a = texture2D(uNoise, p), b = texture2D(uNoise, p * .27 + .3);
    float e = .012, crack = smoothstep(.0, .05, abs(b.g - b.b)), up = texture2D(uNoise, p + vec2(0., e)).g - a.g, along = texture2D(uNoise, p + vec2(e, 0.)).g - a.g;
    B = normalize(N + vec3(along, up, along) * 3.2 * exp(-vDepth / 26000.));
    return mix(vec3(.15, .135, .12), vec3(.34, .315, .28), a.g * .7 + b.g * .5) * (.7 + .3 * crack) * (.85 + .3 * a.r) * (1. - .7 * uLava) * mix(vec3(1.), vec3(1.55, .9, .58), uSand);      // sandstone in the desert
  }`;

export class Land {
  constructor(parent, uniforms) {
    const V = ROWS * K, idx = [];
    for (let i = 0; i < ROWS - 1; i++) for (let k = 0; k < K - 1; k++) { const a = i * K + k; idx.push(a, a + 1, a + K + 1, a, a + K + 1, a + K); }
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms,
      vertexShader: 'attribute vec4 aAt; varying vec4 vAt; varying vec3 vN; varying float vDepth; void main(){ vAt = aAt; vN = normal; vec4 mv = viewMatrix * vec4(position, 1.); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: LAND + `
        varying vec4 vAt; varying vec3 vN;       // vAt.w: 1 where there may be water
        void main(){
          vec2 at = vAt.xy, p = vec2(at.x * .9, at.y / 4.); float x = abs(at.x), h = vAt.z, near = exp(-vDepth / 20000.);
          vec4 a = texture2D(uNoise, p), b = texture2D(uNoise, vec2(at.x * .115, at.y / 32.)), d = texture2D(uNoise, vec2(at.x * .038, at.y / 96.));
          vec3 N0 = normalize(vN);
          vec2 slope = vec2(texture2D(uNoise, p + vec2(.012, 0.)).g, texture2D(uNoise, p + vec2(0., .012)).g) - a.g;
          vec3 N = normalize(N0 + vec3(slope.x, 0., slope.y) * 3. * near);
          // meadow, dry grass, the dark floor of the forest
          vec3 c = mix(vec3(.055, .115, .018), vec3(.17, .21, .045), smoothstep(.3, .7, b.g * .7 + a.g * .3));
          c = mix(c, vec3(.29, .25, .085), smoothstep(.55, .75, d.b) * .7);
          c = mix(c, vec3(.05, .06, .02), smoothstep(.48, .62, d.g) * smoothstep(3.4, 5., x) * .75);
          c *= .7 + mix(.3, .6 * a.r, near);
          c = mix(c, vec3(.26, .2, .135) * (.55 + .75 * a.r), smoothstep(2.35, 1.8, x + (b.b - .5) * .8) * .9);             // gravel along the road
          float steep = smoothstep(.2, .42, 1. - N0.y + (a.g - .5) * .16), shore = smoothstep(-120., -260., h + (a.g - .5) * 160.) * vAt.w;
          if (steep > .01) { vec3 B, r = stone(vec2(p.x + p.y, h / 2000. + p.y * .25), N0, B); r *= .8 + .4 * texture2D(uNoise, vec2(.3, h / 5200. + a.g * .05)).g; c = mix(c, r, steep); N = normalize(mix(N, B, steep)); }
          c = mix(c, mix(vec3(.13, .115, .09), vec3(.42, .38, .32), smoothstep(.35, .75, texture2D(uNoise, p * 2.7).r)), shore * (1. - steep * .6));      // pebbles
          float under = smoothstep(-230., -330., h) * vAt.w;
          c *= 1. - .45 * under;                                                              // wet
          float glow = 0.;
          if (uLava > .01) {                    // cooled lava: black plates, ash in the hollows, fire in the cracks where the ground is thin
            float plate = abs(b.g - b.b), fine = abs(a.g - a.b), thin = smoothstep(.5, .66, d.b);
            vec3 crust = mix(vec3(.03, .026, .027), vec3(.12, .1, .092), a.r * .55 + b.b * .45) * (.55 + .45 * smoothstep(0., .05, fine));
            c = mix(c, mix(crust, c * .8, steep), uLava);
            glow = uLava * (1. - steep) * thin * smoothstep(.05, .004, plate + fine * .12) * (.65 + .35 * sin(uT * .8 + at.y * .4)) * smoothstep(1.9, 2.4, x);
          }
          vec3 l = lit(N, at, 1. - .35 * smoothstep(.48, .62, d.g)) + under * caustic(vec2(at.x * .55, at.y / 8.)) * (uSunCol * 1.1 + uAmb * .5) * (1. - uLava);
          l += uLava * vAt.w * vec3(3.4, .95, .16) * smoothstep(900., -330., h);              // the river of lava lights its banks
          gl_FragColor = vec4(mist(c * l, h, at) + glow * vec3(3.2, .75, .08), 1.);
          ${FINISH}
        }`,
    });
    this.sides = [-1, 1].map((side) => {
      const geo = new THREE.BufferGeometry(), buf = (name, size = 3) => { const a = new THREE.BufferAttribute(new Float32Array(V * size), size).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
      const s = { side, pos: buf('position'), at: buf('aAt', 4), nor: buf('normal') }, mesh = new THREE.Mesh(geo, mat);
      geo.setIndex(idx); mesh.frustumCulled = false; mesh.layers.set(1); parent.add(mesh);
      return s;
    });
  }

  update({ n, H: both, river, wide }) {
    const s0 = path.segIndex[0];
    for (const { side, pos, at, nor } of this.sides) {
      const s = side > 0 ? 1 : 0, H = both[s], P = pos.array, A = at.array, N = nor.array;
      for (let i = 0, o = 0, q4 = 0; i < ROWS; i++) {
        const wet = river(path.segIndex[i]) < Infinity ? 1 : 0, seg = path.segIndex[i], sn = Math.sin(path.heading[i]), cs = Math.cos(path.heading[i]), here = seg * K, next = ((seg + 1) % n) * K, last = ((seg + n - 1) % n) * K;
        for (let k = 0; k < K; k++, o += 3, q4 += 4) {
          const h = H[here + k], q = Math.min(k + 1, K - 1), r = Math.max(k - 1, 0), lat = side * wide(s, seg, k), w = lat * U;       // the road's right is (-cs, 0, sn), see path.js
          P[o] = path.x[i] - cs * w; P[o + 1] = path.y[i] + h; P[o + 2] = path.z[i] + sn * w;
          A[q4] = lat; A[q4 + 1] = s0 + i; A[q4 + 2] = h; A[q4 + 3] = wet;
          const across = (side * (H[here + q] - H[here + r])) / ((LATS[q] - LATS[r]) * U), along = (H[next + k] - H[last + k]) / (2 * SEG_R);
          const x = cs * across - sn * along, z = -sn * across - cs * along, len = 1 / Math.hypot(x, 1, z);
          N[o] = x * len; N[o + 1] = len; N[o + 2] = z * len;
        }
      }
      pos.needsUpdate = at.needsUpdate = nor.needsUpdate = true;
    }
  }
}
