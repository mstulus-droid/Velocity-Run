// Trees, bushes and grass out of cards: small pictures of twigs, turned outwards
// from the crown, so that the crown as a whole is round to the light. The wind
// moves them, and against the sun the leaves glow.

import * as THREE from 'three';
import { clamp } from '../config.js';
import { hash, HEAD, FINISH } from './geo.js';
import { LIGHT } from './road.js';
import { LAND, mix } from './land.js';

const T3 = 1 / 3, CELL = { leaf: [0, 0.5], fir: [T3, 0.5], grass: [0, 0], bloom: [T3, 0], cherry: [2 * T3, 0.5], frond: [2 * T3, 0] };

/** One picture with all of them, 3 x 2. */
function leafTexture() {
  const S = 1024, h = S / 2, c = document.createElement('canvas'); c.width = S * 1.5; c.height = S;
  const x = c.getContext('2d'); let seed = 5; const r = (b, a) => b + (a - b) * hash(seed++);
  const cell = (cx, cy, draw) => { x.save(); x.beginPath(); x.rect(cx * h + 4, cy * h + 4, h - 8, h - 8); x.clip(); x.translate(cx * h, cy * h); draw(); x.restore(); };
  // a bunch of broad leaves, the dark ones behind
  cell(0, 0, () => {
    for (let i = 0; i < 330; i++) {
      const a = r(0, 6.283), d = Math.sqrt(r(0, 1)) * h * 0.4, w = r(10, 17);
      x.save(); x.translate(h / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d); x.rotate(r(0, 6.283)); x.fillStyle = `hsl(${r(78, 96)},${r(34, 48)}%,${26 + 38 * (i / 330) + r(0, 10)}%)`;
      x.beginPath(); x.moveTo(-w * 1.6, 0); x.quadraticCurveTo(0, -w * 1.1, w * 1.6, 0); x.quadraticCurveTo(0, w * 1.1, -w * 1.6, 0); x.fill(); x.restore();
    }
  });
  // a branch of a fir from above: the stem at the bottom, twigs with needles to both sides
  cell(1, 0, () => {
    const needles = (x0, y0, x1, y1, len) => {
      const n = Math.hypot(x1 - x0, y1 - y0) / 3.2, a = Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const t = i / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, b = a + s * r(0.6, 1.1), l = len * (1 - t * 0.45) * r(0.75, 1.1);
        x.strokeStyle = `hsl(${r(98, 140)},${r(18, 32)}%,${r(24, 54)}%)`; x.lineWidth = 3.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); x.stroke();
      }
    };
    for (let i = 0; i < 10; i++) for (const s of [-1, 1]) { const t = (i + r(0, 0.6)) / 10, y = h * (0.95 - t * 0.8), l = (h * 0.44 * (1 - t) ** 0.7 + 14) * r(0.7, 1.05); needles(h / 2, y, h / 2 + s * l, y - l * r(0.6, 0.95), 19); }      // air between the twigs, or it is a green plank
    needles(h / 2, h * 0.98, h / 2, h * 0.04, 22);
  });
  const blades = (n, tall, wide) => {
    for (let i = 0; i < n; i++) {
      const px = h * r(0.07, 0.93), l = h * tall * r(0.45, 1), lean = h * r(-0.16, 0.16);
      x.fillStyle = `hsl(${r(62, 88)},${r(36, 52)}%,${r(30, 60)}%)`; x.beginPath(); x.moveTo(px - wide, h); x.quadraticCurveTo(px + lean * 0.3, h - l * 0.6, px + lean, h - l); x.quadraticCurveTo(px + lean * 0.3 + wide, h - l * 0.6, px + wide, h); x.fill();
    }
  };
  cell(0, 1, () => blades(70, 0.93, 6));
  cell(1, 1, () => {
    blades(48, 0.7, 5);
    for (let i = 0; i < 17; i++) {
      const px = h * r(0.1, 0.9), py = h * r(0.12, 0.55), k = r(11, 17);
      x.strokeStyle = '#5d7a34'; x.lineWidth = 4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + r(-14, 14), h); x.stroke();
      x.fillStyle = ['#ffffff', '#ffd23a', '#c98bff', '#ff7d92'][i % 4]; for (let p = 0; p < 6; p++) { const a = p * 1.047; x.beginPath(); x.arc(px + Math.cos(a) * k * 0.75, py + Math.sin(a) * k * 0.75, k * 0.55, 0, 7); x.fill(); }
      x.fillStyle = '#d98a12'; x.beginPath(); x.arc(px, py, k * 0.45, 0, 7); x.fill();
    }
  });
  // cherry blossom: bunches of small five-petalled flowers, the ones at the back in shade
  cell(2, 0, () => {
    for (let i = 0; i < 300; i++) {
      const a = r(0, 6.283), d = Math.sqrt(r(0, 1)) * h * 0.41, k = r(8, 14), px = h / 2 + Math.cos(a) * d, py = h / 2 + Math.sin(a) * d, t = i / 300;
      x.fillStyle = `hsl(${r(334, 348)},${r(50, 70)}%,${70 + 17 * t + r(0, 7)}%)`;
      for (let p = 0; p < 5; p++) { const b = a + p * 1.2566; x.beginPath(); x.arc(px + Math.cos(b) * k * 0.8, py + Math.sin(b) * k * 0.8, k * 0.62, 0, 7); x.fill(); }
      x.fillStyle = `hsl(340,58%,${62 + 10 * t}%)`; x.beginPath(); x.arc(px, py, k * 0.26, 0, 7); x.fill();
    }
  });
  // half the leaf of a palm on either side of its rib, the stem at the bottom: long blades that hang a little
  cell(2, 1, () => {
    for (let i = 0; i < 40; i++) for (const s of [-1, 1]) {
      const t = i / 40, y = h * (0.97 - 0.93 * t), l = h * 0.47 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) ** 0.6 * r(0.82, 1), up = l * (0.35 + 0.6 * t);
      x.fillStyle = `hsl(${r(74, 104)},${r(30, 46)}%,${r(26, 58)}%)`; x.beginPath(); x.moveTo(h / 2, y + 5); x.quadraticCurveTo(h / 2 + s * l * 0.55, y - up * 0.75 - 5, h / 2 + s * l, y - up * 0.8); x.quadraticCurveTo(h / 2 + s * l * 0.5, y - up * 0.5 + 5, h / 2, y - 5); x.fill();
    }
    x.strokeStyle = 'hsl(66,38%,56%)'; x.lineWidth = 7; x.beginPath(); x.moveTo(h / 2, h); x.lineTo(h / 2, h * 0.05); x.stroke();
  });
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
  tex.premultiplyAlpha = true;          // so that small copies keep the colour of the leaves and do not fade to black
  return tex;
}

const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, times = (v, k) => v.map((x) => x * k);
/** Collects cards and wood into one geometry. aHow: how far it sways, how much light reaches it (`root`: at its lower end), 1 = wood, -1 = blossom. */
class Plant {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.how = []; this.idx = []; }
  /** A picture around `mid`, `w` and `h` its half sides as vectors, `n` where it faces for the light. */
  card(cell, mid, w, h, n, sway0, sway1, light, root = light) {
    const b = this.pos.length / 3, [cu, cv] = CELL[cell], q = 0.006;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(...mid.map((m, k) => m + w[k] * i + h[k] * j)); this.nor.push(...n);
      this.uv.push(cu + (i > 0 ? T3 - q : q), cv + (j > 0 ? 0.5 - q : q)); this.how.push(j > 0 ? sway1 : sway0, j > 0 ? light : root, cell === 'cherry' ? -1 : 0);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** The leaf of a palm: rises from `from`, arches over and hangs; folded along its rib. */
  frond(from, yaw, rise, len, wide, steps) {
    const c = Math.cos(yaw), s = Math.sin(yaw), b = this.pos.length / 3, [cu, cv] = CELL.frond, q = 0.006;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, out = len * (t - 0.22 * t * t * t), y = from[1] + len * (rise * t - (0.42 + rise * 0.5) * t * t);
      for (const k of [-1, 0, 1]) {
        this.pos.push(from[0] + c * out - s * wide * k, y - Math.abs(k) * wide * (0.15 + 0.45 * t), from[2] + s * out + c * wide * k);
        this.nor.push(...unit([c * 0.35 - s * k * 0.5, 0.85, s * 0.35 + c * k * 0.5])); this.uv.push(cu + T3 / 2 + k * (T3 / 2 - q), cv + q + t * (0.5 - 2 * q)); this.how.push(0.1 + 1.5 * t * t, 0.4 + 0.6 * t, 0);
        if (i && k < 1) { const o = b + (i - 1) * 3 + k + 1; this.idx.push(o, o + 1, o + 4, o, o + 4, o + 3); }
      }
    }
  }
  wood(points, r0, r1) {
    const N = 6, b = this.pos.length / 3;
    points.forEach((p, i) => { for (let k = 0; k < N; k++) {
      const a = (k / N) * 6.283, r = mix(r0, r1, i / (points.length - 1));
      this.pos.push(p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r); this.nor.push(Math.cos(a), 0.1, Math.sin(a)); this.uv.push(T3 / 2, 0.75); this.how.push(p[1] / 9000, 0.8, 1);      // that spot is all leaf, or the shadow would have no trunk
      if (i) { const o = b + (i - 1) * N, c = (k + 1) % N; this.idx.push(o + k, o + c, o + N + c, o + k, o + N + c, o + N + k); }
    } });
  }
  done() {
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['aHow', this.how, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    g.setIndex(this.idx);
    return g;
  }
}

/** `tiers` rows of `arms` branches; the few of a far tree are wider. */
function fir(tiers, arms, wide) {
  const p = new Plant(), T = 5200;
  p.wood([[0, -200, 0], [0, 1500, 0], [0, T * 0.95, 0]], 110, 18);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, y0 = 520 + (T - 560) * t, len = 1600 * (1 - t) ** 0.9 + 230, drop = 0.5 - 0.9 * t;
    for (let k = 0; k < arms; k++) {
      const r = (m) => hash(i * m + k) - 0.5, a = (k * 6.283) / arms + i * 0.53 + r(9) * 0.5, l = (len * (1 + 0.42 * r(31))) / 2, y = y0 + 260 * r(17) * (1 - t), dir = unit([Math.cos(a), -drop + 0.4 * r(23), Math.sin(a)]), tilt = 0.9 * r(41);      // no two alike, or they pile up like plates
      p.card('fir', [dir[0] * l, y + dir[1] * l, dir[2] * l], [-Math.sin(a) * l * wide, tilt * l * 0.6, Math.cos(a) * l * wide], times(dir, l), unit([Math.cos(a), 0.55, Math.sin(a)]), 0.1 + 0.3 * t, 0.3 + 0.5 * t, 0.8 + 0.3 * t, 0.22 + 0.4 * t);
    }
  }
  for (const w of [[170, 0, 0], [0, 0, 170]]) p.card('fir', [0, T, 0], w, [0, 420, 0], [0, 1, 0], 0.8, 1, 1);
  return p.done();
}
/** Bunches of leaves over a round crown. */
function crown(p, [cx, cy, cz], [rx, ry], n, size, salt, cell = 'leaf') {
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + salt, r = Math.sqrt(1 - y * y), out = [Math.cos(a) * r, y, Math.sin(a) * r], k = 0.5 + 0.55 * hash(i * 7 + salt * 100), s = size * (0.8 + 0.45 * hash(i * 3 + 5));
    const side = unit([-out[2] + 0.001, 0.3 * (hash(i + 900) - 0.5), out[0]]), up = unit([out[1] * side[2] - out[2] * side[1], out[2] * side[0] - out[0] * side[2], out[0] * side[1] - out[1] * side[0]]);
    p.card(cell, [cx + out[0] * rx * k, cy + y * ry * k, cz + out[2] * rx * k], times(side, s), times(up, s), unit([out[0], y + 0.35, out[2]]), 0.3, 0.55, clamp(0.52 + 0.5 * y * k + 0.2 * (k - 0.6), 0.3, 1));
  }
}
function broad(share, size) {
  const p = new Plant();
  p.wood([[0, -200, 0], [40, 900, 20], [-30, 2100, 0], [30, 3100, 30]], 170, 60); p.wood([[0, 1500, 0], [600, 2400, 200]], 80, 35); p.wood([[0, 1700, 0], [-560, 2500, -260]], 80, 35);
  crown(p, [0, 3250, 0], [1350, 1150], 34 * share, 720 * size, 0); crown(p, [760, 2500, 260], [760, 600], 12 * share, 560 * size, 2); crown(p, [-720, 2600, -300], [760, 620], 12 * share, 560 * size, 4);
  return p.done();
}
/** A cherry tree: it forks low and spreads into a wide, flat umbrella of blossom. */
function cherry(share, size) {
  const p = new Plant();
  p.wood([[0, -200, 0], [50, 600, 20], [-30, 1250, 0]], 190, 120);
  const arms = [[0.3, 1250, 2500], [1.6, 950, 2750], [2.7, 1300, 2450], [4, 1000, 2800], [5.2, 1200, 2550]];
  for (const [a, l, y] of arms) { const c = Math.cos(a), s = Math.sin(a); p.wood([[-20, 1050, 0], [c * l * 0.35, 1650, s * l * 0.35], [c * l, y, s * l]], 95, 28); }
  crown(p, [0, 3150, 0], [1150, 620], 24 * share, 640 * size, 0, 'cherry');
  arms.forEach(([a, l, y], i) => crown(p, [Math.cos(a) * l, y + 130, Math.sin(a) * l], [720, 430], 11 * share, 520 * size, i + 1, 'cherry'));
  return p.done();
}
function palm(leaves, steps, wide) {
  const p = new Plant(), top = [430, 3350, 60];
  p.wood([[0, -200, 0], [40, 700, 0], [150, 1700, 20], [300, 2600, 40], top], 125, 62);
  for (let i = 0; i < leaves; i++) p.frond(top, i * 2.39996, 1.25 - 1.45 * (i / leaves) + 0.15 * hash(i), 1750 + 400 * hash(i + 20), 270 * wide, steps);
  return p.done();
}
function bush() { const p = new Plant(); crown(p, [0, 330, 0], [560, 420], 13, 430, 1); return p.done(); }
/** What the fire has left of a tree. */
function snag() {
  const p = new Plant();
  p.wood([[0, -200, 0], [60, 900, 20], [-20, 1900, 30], [90, 2700, -20]], 130, 26);
  for (const [y, a, l, up] of [[1250, 0.4, 700, 500], [1600, 2.6, 620, 620], [2000, 4.4, 480, 560], [2250, 1.5, 330, 420]]) { const c = Math.cos(a), s = Math.sin(a); p.wood([[0, y, 20], [c * l * 0.5, y + up * 0.35, s * l * 0.5], [c * l, y + up, s * l]], 48, 10); }
  return p.done();
}
/** A patch of grass; `blooms`: how many of its tufts carry flowers. */
function sward(blooms) {
  const p = new Plant();
  for (let i = 0; i < 16; i++) {
    const a = hash(i + 60) * 3.14, w = 330 + 130 * hash(i + 80), h = 150 + 110 * hash(i + 100);
    p.card(i < blooms ? 'bloom' : 'grass', [(hash(i) - 0.5) * 1700, h - 20, (hash(i + 30) - 0.5) * 1100], [Math.cos(a) * w, 0, Math.sin(a) * w], [0, h, 0], [0, 1, 0], 0, 0.55, 0.95);
  }
  return p.done();
}

/** Instances of one thing: a matrix each, plus [tint, lat, seg]. */
export class Stand {
  constructor(parent, geo, mat, max, depth) {
    this.max = max; this.spot = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aSpot', this.spot);
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.count = 0; m.castShadow = depth !== null; if (depth) m.customDepthMaterial = depth;
    if (!depth) m.layers.set(1);                 // low things stand behind the wall: nothing to see of them on the wet road
    parent.add(m);
  }
  add(p, yaw, k, tall, e, seg) {
    const i = this.mesh.count; if (i >= this.max) return;
    const c = Math.cos(yaw) * k, s = Math.sin(yaw) * k, M = this.mesh.instanceMatrix.array, o = i * 16;
    M[o] = c; M[o + 2] = -s; M[o + 5] = tall; M[o + 8] = s; M[o + 10] = c; M[o + 12] = p.x; M[o + 13] = p.y; M[o + 14] = p.z; M[o + 15] = 1;
    this.spot.setXYZ(i, e.tint, e.lat, seg); this.mesh.count++;
  }
  begin() { this.mesh.count = 0; }
  end() { this.mesh.instanceMatrix.needsUpdate = this.spot.needsUpdate = true; }
}

/** fir, broad, cherry, palm, bush, grass and bloom, each a Stand; firFar, broadFar, cherryFar and palmFar are the same trees out of fewer cards.   `many`: a share of the full number. */
export function plants(parent, uniforms, many) {
  const map = leafTexture();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...uniforms, uLeaf: { value: map } },
    vertexShader: HEAD + LIGHT + `
      attribute vec3 aHow, aSpot; varying vec3 vN, vW, vHow, vSpot, vLamp; varying vec2 vUv; varying float vCloud;
      void main(){
        // the same for the whole plant, so worked out here and not for every leaf
        vCloud = clouds(aSpot.yz); vLamp = (lampLight(vec2(aSpot.y * .8, aSpot.z)) * smoothstep(6., 1.6, abs(aSpot.y)) * .8 + beam(aSpot.yz, uCar, 1.) * .55) * (1. - uDay);
        vHow = aHow; vSpot = aSpot; vUv = uv; vN = mat3(instanceMatrix) * normal;
        vec4 w = instanceMatrix * vec4(position, 1.); float ph = aSpot.z * .9 + aSpot.y * 3.;
        // gusts travel up the road; the tips flutter
        float gust = .5 + .5 * sin(uT * .7 - aSpot.z * .11);
        w.xz += aHow.x * vec2(90., 60.) * ((.4 + gust) * sin(uT * 1.7 + ph) + .35 * sin(uT * 5.3 + ph + position.x * .01 + position.y * .013));
        vW = w.xyz; vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: LAND + `
      varying vec3 vN, vW, vHow, vSpot, vLamp; varying vec2 vUv; varying float vCloud; uniform sampler2D uLeaf; uniform float uPetals, uSnow, uCity;
      void main(){
        vec3 V = normalize(vW - cameraPosition), N = normalize(vN), c; float a = 1.;
        if (vHow.z > .5) c = vec3(.11, .085, .06) * (1. - .75 * uLava) * (.6 + .8 * texture2D(uNoise, vec2(vW.x / 700., vW.y / 2400.)).g);
        else {
          vec4 t = texture2D(uLeaf, vUv); vec2 px = fwidth(vUv) * vec2(1536., 1024.);
          a = t.a * (1. + .22 * max(log2(max(px.x, px.y)), 0.));                      // small copies thin out: give them back what they lost
          a = (a - .45) / max(fwidth(a), .02) + .5; if (a < .3) discard;
          c = t.rgb / max(t.a, .02); c *= c * (vHow.z < -.5 ? mix(vec3(1.05, .78, .9), vec3(1.1, 1.02, 1.04), vSpot.x) : mix(vec3(.8, .95, .75), vec3(1.25, 1.02, .6), vSpot.x) * mix(vec3(1.), vec3(.42, .56, .62), max(uPetals, smoothstep(0., .3, uCity))));
        }
        // snow lies on what looks up, in lumps; the shaded inside of the tree stays green
        float lies = uSnow * smoothstep(.5, .66, texture2D(uNoise, vec2(vW.x + vW.z, vW.y * 1.6) / 2600.).g * .55 + N.y * .3 + vHow.y * .22 + c.g * .25) * (1. - .65 * step(.5, vHow.z));
        c = mix(c * mix(vec3(1.), vec3(.5, .62, .75), uSnow), vec3(.6, .68, .74), lies);
        float sun = max(dot(N, uSunDir) * .75 + .25, 0.) * vCloud, through = step(vHow.z, .5) * pow(max(dot(V, uSunDir), 0.), 2.5);
        vec3 l = (uAmb * (.6 + .4 * N.y) * (1. + .5 * uDay) + uSunCol * sun * mix(.5, 1.15, uDay) + uSunCol * (vHow.z < -.5 ? vec3(1.3, .85, .95) : vec3(1.05, 1.2, .35)) * through * mix(.5, 1.5, uDay)) * vHow.y + uFlash * vec3(.4, .5, .7);
        l += vLamp;
        gl_FragColor = vec4(mist(c * l, vW.y - uHere, vSpot.yz), min(a, 1.));
        gl_FragColor.rgb *= 1. - .5 * uSand;      // beside a city's road at night the leaves are not on show
        ${FINISH}
      }`,
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide });
  return Object.fromEntries([['fir', fir(17, 7, 0.62), 130, depth], ['firFar', fir(9, 5, 0.85), 260, depth], ['broad', broad(1, 1), 80, depth], ['broadFar', broad(0.5, 1.35), 150, depth], ['palm', palm(17, 5, 1), 60, depth], ['palmFar', palm(11, 3, 1.35), 110, depth], ['bush', bush(), 130, depth], ['cherry', cherry(1, 1), 60, depth], ['cherryFar', cherry(0.5, 1.4), 130, depth], ['snag', snag(), 90, depth], ['grass', sward(0), 330, null], ['bloom', sward(6), 170, null]]
    .map(([k, geo, max, d]) => [k, new Stand(parent, geo, mat, Math.round(max * many), d)]));
}
