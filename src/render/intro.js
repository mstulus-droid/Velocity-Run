// The Rhadzor Studio opening, as a scene: the rz logo stands across a wet street
// at night. The player's car comes up behind it, its beams between the letters,
// slides round and lights them from the front; the studio's name comes on; the
// others storm past and the car goes after them on nitro.
//
// It is drawn with the game's own city, road, cars and smoke. Everything is where
// it is because of the time `t`, so any moment can be held (opening.js). Positions
// are [right, up, forward] of the logo's foot in render units, some 300 to the metre.

import * as THREE from 'three';
import { ROADW, LIT, clamp, lerp } from '../config.js';
import { track } from '../track.js';
import { CARS } from '../cars.js';
import { G } from '../game.js';
import { path, sample } from './path.js';
import { ROAD_TOP } from './road.js';
import { concat, shared } from './geo.js';
import { brakeMat, tailMat, sweepBy, passBy } from './vehicles.js';
import { pal } from './atmos.js';

export const LENGTH = 8.9;
/** When things happen, in seconds. The sound follows the same table. */
export const AT = { slide: 2.5, name: 4.3, pack: [5.55, 5.85, 6.1, 6.5], go: 6.95, nitro: 7.15, out: 8.45 };

const ease = (a, b, v) => { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const PI = Math.PI, ROW = 72;                  // segment the logo stands on; the road is made straight and level around it

/* ---------- the logo: official shapes (rhadzor.id/assets/logo, Rhadzor/logo-baru/paket), never to be redrawn ---------- */
const LOGO_R = 'M8 0H37L27 10H12V32L8 36H0V8Z', LOGO_Z = 'M46 0H60V8L42 26H60V36H17L43 10H36Z';
const RHADZOR = 'M8 18L30 18L20 28L12 28L12 50L8 54L0 54L0 26ZM47 0L51 0L51 50L47 54L39 54L39 8ZM51 18L83 18L83 28L51 28ZM71 18L83 18L83 50L79 54L71 54ZM100 18L136 18L136 26L92 26ZM124 18L136 18L136 50L132 54L124 54ZM92 32L124 32L124 40L92 40ZM92 32L104 32L104 54L92 54ZM92 46L136 46L136 54L92 54ZM153 18L157 18L157 50L153 54L145 54L145 26ZM157 18L177 18L177 28L157 28ZM157 44L177 44L177 54L157 54ZM185 0L189 0L189 45L180 54L177 54L177 8ZM249 18L253 18L253 50L249 54L241 54L241 26ZM253 18L273 18L273 28L253 28ZM253 44L273 44L273 54L253 54ZM273 18L285 18L285 50L281 54L273 54ZM302 18L324 18L314 28L306 28L306 50L302 54L294 54L294 26Z';
const RHADZOR_Z = 'M218 18L232 18L232 26L214 44L232 44L232 54L189 54L215 28L208 28Z';
const STUDIO = 'M99.47 25.27V22.79H107.4Q107.69 22.79 107.69 22.51V20.78Q107.69 20.42 107.38 20.37L102.66 19.4Q99.47 18.79 99.47 15.14V13.69Q99.47 9.2 103.96 9.2H109.62L111.61 10.73V13.21H104.19Q103.91 13.21 103.91 13.49V15.12Q103.91 15.45 104.22 15.53L108.93 16.44Q112.12 17.11 112.12 20.73V22.31Q112.12 26.8 107.63 26.8H101.46ZM119.06 13.21V9.2H133.69V13.21H128.59V26.8H124.16V13.21ZM141.24 22.31V9.2H145.68V22.51Q145.68 22.79 145.96 22.79H150.7Q150.98 22.79 150.98 22.51V9.2H155.42V22.31Q155.42 26.8 150.93 26.8H145.73Q141.24 26.8 141.24 22.31ZM164.35 26.8V9.2H170.92Q178.52 9.2 178.52 16.8V19.2Q178.52 26.8 170.92 26.8ZM168.78 22.79H171.18Q174.09 22.79 174.09 19.86V16.14Q174.09 13.21 171.18 13.21H168.78ZM187.09 26.8V9.2H191.53V26.8ZM200.35 22.31V13.69Q200.35 9.2 204.84 9.2H210.55Q215.04 9.2 215.04 13.69V22.31Q215.04 26.8 210.55 26.8H204.84Q200.35 26.8 200.35 22.31ZM204.79 22.51Q204.79 22.79 205.07 22.79H210.32Q210.6 22.79 210.6 22.51V13.49Q210.6 13.21 210.32 13.21H205.07Q204.79 13.21 204.79 13.49Z';

const WIDE = 4200, BIG = WIDE / 60, SMALL = WIDE / 292, TOP = 3480, LINE = 730;      // size of the letters, top of the monogram and of the name
// [shape, blue, scale, left, top, thickness, holes, part of the name]
const PARTS = [
  [LOGO_R, 0, BIG, -WIDE / 2, TOP, 420, 0, 0], [LOGO_Z, 1, BIG, -WIDE / 2, TOP, 420, 0, 0],
  [RHADZOR, 0, SMALL * 0.489, -WIDE / 2, LINE, 150, 0, 1], [RHADZOR_Z, 1, SMALL * 0.489, -WIDE / 2, LINE, 150, 0, 1],
  [STUDIO, 0, SMALL, -WIDE / 2 + 76 * SMALL, LINE, 150, 1, 1],
];

/** The subset of SVG path data the logo uses. With `holes`, a contour inside the one before it is cut out. */
function outlines(d, holes) {
  const list = []; let cur, x = 0, y = 0;
  for (const [, c, rest] of d.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
    if (c === 'Z') continue;
    if (c === 'H') x = n[0]; else if (c === 'V') y = n[0]; else [x, y] = n.slice(-2);
    if (c === 'M') { cur = new THREE.Shape(); cur.moveTo(x, y); list.push(cur); }
    else if (c === 'Q') cur.quadraticCurveTo(n[0], n[1], x, y); else cur.lineTo(x, y);
  }
  if (!holes) return list;
  const box = (s) => new THREE.Box2().setFromPoints(s.getPoints());
  return list.filter((s, i) => { if (!i || !box(list[i - 1]).containsBox(box(s))) return true; list[i - 1].holes.push(s); return false; });
}

/** What the letters cover, as a picture: the beams and their shadows are worked out from it. */
const MASK = { w: 5200, h: 3900, px: 1024 };
function maskOf() {
  const c = document.createElement('canvas'), k = MASK.px / MASK.w; c.width = MASK.px; c.height = MASK.px * 0.75;
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff';
  for (const [d, , s, left, top, , holes] of PARTS) { x.setTransform(k * s, 0, 0, k * s, (left + MASK.w / 2) * k, (MASK.h - top) * k); x.fill(new Path2D(d), holes ? 'evenodd' : 'nonzero'); }
  x.setTransform(k, 0, 0, k, 0, 0); x.fillRect(MASK.w / 2 - PLINTH[0] / 2, MASK.h - PLINTH[1], PLINTH[0], PLINTH[1]);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
const PLINTH = [4560, 210, 620];

// Lights in the space of the logo: two pairs of headlights (the player's, the pack's) and one that shines all round (nitro).
const LIGHTS = `
  uniform sampler2D uMask; uniform vec3 uFrom[2], uWay[2], uBeam[2], uFire, uFireCol;
  float letters(vec2 p, float lod){ return textureLod(uMask, vec2(p.x / ${MASK.w}. + .5, p.y / ${MASK.h}.), lod).r; }
  // how much of the light at L reaches P past the letters
  float past(vec3 L, vec3 P){
    if (L.z * P.z >= 0.) return 1.;
    float k = L.z / (L.z - P.z); return 1. - letters(mix(L, P, k).xy, clamp(log2(1. + abs(P.z) * .0016), 0., 3.5));
  }
  vec3 head(int i, vec3 P){
    vec3 v = P - uFrom[i]; float d = length(v), c = dot(v / max(d, 1.), uWay[i]);
    return uBeam[i] * (smoothstep(.72, .985, c) * .75 + .25 * smoothstep(.2, .9, c)) / (1. + d * d / 3e7);
  }
  // the same in the air, where only what comes through between the letters counts: light going past the whole sign would be plain fog
  float gaps(vec3 L, vec3 P){
    if (L.z * P.z >= 0.) return .1;
    float k = L.z / (L.z - P.z); vec2 q = mix(L, P, k).xy;
    return (1. - letters(q, clamp(log2(1. + abs(P.z) * .0009), 0., 2.5))) * mix(.07, 1., smoothstep(2350., 1950., abs(q.x)) * smoothstep(3750., 3300., q.y));
  }
  vec3 fire(vec3 P){ vec3 v = P - uFire; return uFireCol / (1. + dot(v, v) / 2.2e6); }`;
const END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

/** Smoothly through keys of [time, a, b, c, ...]. */
function along(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = clamp((t - a[0]) / h, 0, 1), p = keys[i - 1] ?? a, n = keys[i + 2] ?? b;
  return a.slice(1).map((v, j) => {
    const w = b[j + 1], m0 = i ? (w - p[j + 1]) / (b[0] - p[0]) : (w - v) / h, m1 = keys[i + 2] ? (n[j + 1] - v) / (n[0] - a[0]) : (w - v) / h;
    return v * (2 * u ** 3 - 3 * u * u + 1) + m0 * h * (u ** 3 - 2 * u * u + u) + w * (3 * u * u - 2 * u ** 3) + m1 * h * (u ** 3 - u * u);
  });
}

/* the player's car: time, right, forward, and which way it points (0 = up the road, PI = at the camera) */
const DRIVE = {
  wide: [[0, 300, 46000, PI], [2, 1000, 9800, PI - 0.05], [2.42, 2730, 1700, PI - 0.16], [2.72, 2660, -1600, PI + 0.3], [3.12, 2200, -3350, 1.5 * PI + 0.05], [3.6, 2180, -3600, 2 * PI - 0.55], [4, 2280, -3350, 2 * PI - 0.36], [6.95, 2280, -3350, 2 * PI - 0.36], [7.35, 2480, -2450, 2 * PI + 0.06], [7.8, 2760, 700, 2 * PI], [8.3, 2000, 6500, 2 * PI - 0.12], [8.9, 700, 18000, 2 * PI - 0.05]],
  tall: [[0, 300, 46000, PI], [2, 1000, 9800, PI - 0.05], [2.42, 2730, 1700, PI - 0.16], [2.72, 2600, -1600, PI + 0.35], [3.12, 1500, -4300, 1.5 * PI + 0.05], [3.6, 420, -5300, 2 * PI - 0.35], [4, 300, -5000, 2 * PI - 0.06], [6.95, 300, -5000, 2 * PI - 0.06], [7.35, 850, -3900, 2 * PI + 0.35], [7.8, 2740, 300, 2 * PI + 0.05], [8.3, 2000, 6000, 2 * PI - 0.12], [8.9, 700, 17500, 2 * PI - 0.05]],
};
/* the camera: time, right, up, and how much nearer than it has to be */
const LOOK = {
  wide: [[0, -700, 620, 0.86], [2.4, -350, 760, 0.97], [3.3, 250, 1000, 1.02], [4.4, 120, 980, 1], [6.9, -250, 900, 0.95], [7.7, 0, 760, 0.9], [8.9, 500, 620, 0.62]],
  tall: [[0, -350, 1150, 0.9], [2.4, -150, 1400, 0.97], [3.3, 100, 1700, 1.02], [4.4, 0, 1750, 1], [6.9, -100, 1700, 0.96], [7.7, 0, 1400, 0.92], [8.9, 250, 900, 0.66]],
};

export class Intro {
  constructor(world) {
    this.world = world; this.t = 0;
    const mask = this.mask = maskOf();
    const two = () => [new THREE.Vector3(), new THREE.Vector3()];
    this.u = {
      ...shared, uMask: { value: mask }, uFrom: { value: two() }, uWay: { value: two() }, uBeam: { value: two() }, uFire: { value: new THREE.Vector3() }, uFireCol: { value: new THREE.Vector3() },
      uEye: { value: new THREE.Vector3() }, uRay: { value: new THREE.Matrix4() }, uOn: { value: new THREE.Vector2() }, uDust: { value: 0 }, uWin: { value: pal.win }, uLow: { value: pal.low },
    };
    const root = this.root = new THREE.Group(); world.scene.add(root);

    /* the letters, and the kerb they stand on */
    const geo = [];
    for (const [d, blue, s, left, top, deep, holes, name] of PARTS) {
      const bevel = name ? 0 : 0.5, g = new THREE.ExtrudeGeometry(outlines(d, holes), { depth: deep / s, bevelEnabled: !name, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 4 });
      g.scale(s, -s, s).translate(left, top, -deep / 2);
      // mirrored upside down: turn the triangles round again
      const P = g.attributes.position.array; for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) [P[i + 3 + k], P[i + 6 + k]] = [P[i + 6 + k], P[i + 3 + k]];
      g.computeVertexNormals(); geo.push(this.ink(g, blue, name));
    }
    geo.push(this.ink(new THREE.BoxGeometry(...PLINTH).toNonIndexed().translate(0, PLINTH[1] / 2, 0), 2, 0));
    const all = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'aInk']) { const size = k === 'aInk' ? 2 : 3, a = new Float32Array(geo.reduce((n, g) => n + g.attributes[k].array.length, 0)); let at = 0; for (const g of geo) { a.set(g.attributes[k].array, at); at += g.attributes[k].array.length; } all.setAttribute(k, new THREE.BufferAttribute(a, size)); }
    this.logo = new THREE.Mesh(all, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'attribute vec2 aInk; varying vec3 vP, vN; varying vec2 vInk; void main(){ vP = position; vN = normal; vInk = aInk; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D uNoise; uniform vec3 uEye, uAmb, uLamp, uWin, uLow; uniform vec2 uOn; uniform float uT; varying vec3 vP, vN; varying vec2 vInk;${LIGHTS}
        void main(){
          vec3 N = normalize(vN), V = normalize(uEye - vP), col = vInk.x > 1.5 ? vec3(.05, .055, .065) : vInk.x > .5 ? vec3(.246, .604, .983) : vec3(.913, .939, .973);
          // rain runs down it
          vec3 n = texture2D(uNoise, vec2(vP.x + vP.z, vP.y * .22 + uT * 60.) / 900.).rgb; N = normalize(N + (n - .5) * vec3(.16, .05, .16));
          vec3 R = reflect(-V, N), light = uAmb * (.34 + .2 * N.y) + uLamp * .07 * (.5 + .5 * N.y), gloss = vec3(0.);
          // the street in the wet lacquer: lit windows left and right, the glow at the end of the road
          float win = step(.62, fract(sin(dot(floor(vec2(R.z * 9., R.y * 14.)), vec2(12.98, 78.2))) * 43758.5)) * smoothstep(.35, .8, abs(R.x)) * smoothstep(-.05, .1, R.y);
          float fr = .05 + .6 * pow(1. - max(dot(N, V), 0.), 4.);
          gloss += (uWin * win * .8 + uLow * .6 * smoothstep(.5, .0, abs(R.y))) * fr;
          for (int i = 0; i < 2; i++) {
            vec3 L = normalize(uFrom[i] - vP), I = head(i, vP);
            light += I * max(dot(N, L), 0.) * .3; gloss += I * pow(max(dot(R, L), 0.), 50.) * .35;
          }
          { vec3 L = normalize(uFire - vP), I = fire(vP); light += I * max(dot(N, L), 0.); gloss += I * pow(max(dot(R, L), 0.), 20.) * .5; }
          vec3 c = col * light + gloss;
          // lit from inside. These are the official #F5F8FC and #88CCFD after the picture's tone mapping
          float face = smoothstep(.75, .95, vN.z) * step(vInk.x, 1.5), on = vInk.y > .5 ? uOn.y : uOn.x;
          c = mix(c, vInk.x > .5 ? GLOW_BLUE : GLOW_WHITE, face * on);
          c += (vInk.x > .5 ? GLOW_BLUE : GLOW_WHITE) * .10 * on * (1. - face) * step(vInk.x, 1.5);
          // a line of light along the foot, like the one on the barriers
          if (vInk.x > 1.5) c += vec3(.2, .62, 1.2) * uOn.y * smoothstep(16., 8., abs(vP.y - 165.)) * step(.5, vN.z) * 1.6;
          gl_FragColor = vec4(c, 1.);
          ${END}
        }`.replaceAll('GLOW_WHITE', 'vec3(1.4, 1.95, 3.2)').replaceAll('GLOW_BLUE', 'vec3(.01, .6, 3.3)'),
    }));
    this.logo.layers.enable(LIT); this.logo.castShadow = true;

    /* what the headlights do to the road, with the shadows of the letters */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * 1.58 * ROADW, 30000).rotateX(-PI / 2).translate(0, 7, 0), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D uNoise; uniform vec3 uEye; varying vec3 vP;${LIGHTS}
        void main(){
          vec4 n = texture2D(uNoise, vP.xz / 2400.), f = texture2D(uNoise, vP.xz / 420.); vec3 V = normalize(uEye - vP), c = vec3(0.);
          vec3 N = normalize(vec3((f.r - .5) * .16, 1., (f.a - .5) * .16 + (n.g - .5) * .1));
          float film = .35 + .65 * smoothstep(.4, .62, n.g * .6 + n.b * .4);
          for (int i = 0; i < 2; i++) {
            vec3 L = normalize(uFrom[i] - vP), I = head(i, vP) * past(uFrom[i], vP);
            c += I * (.02 + .03 * n.g * (.8 + .4 * f.g) + .30 * film * pow(max(dot(normalize(L + V), N), 0.), 90.));
          }
          vec3 L = normalize(uFire - vP); c += fire(vP) * past(uFire, vP) * (.07 + .5 * film * pow(max(dot(normalize(L + V), N), 0.), 60.));
          gl_FragColor = vec4(c * smoothstep(15000., 11000., abs(vP.z)), 1.);
          ${END}
        }`,
    }));
    floor.renderOrder = 1.6; floor.layers.set(1);

    /* the beams in the rain: along the line of sight, as far as the letters let the light through */
    const steps = world.quality.bloom ? 22 : 12;
    const air = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform mat4 uRay; varying vec3 vD; void main(){ vec4 p = uRay * vec4(position.xy, 1., 1.); vD = p.xyz / p.w; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform vec3 uEye; uniform float uDust; varying vec3 vD;${LIGHTS}
        void main(){
          vec3 D = normalize(vD - uEye); float at = -uEye.z / D.z, from = max(at - 6000., 300.), to = at + 9000.;
          if (D.z > -.05) discard;
          if (D.y < 0.) to = min(to, -uEye.y / D.y);
          if (to > at && letters(uEye.xy + D.xy * at, 0.) > .5) to = at;        // a letter in front of it
          float step_ = (to - from) / ${steps}.; if (step_ < 1.) discard;
          float t = from + step_ * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))); vec3 c = vec3(0.);
          for (int i = 0; i < ${steps}; i++) {
            vec3 P = uEye + D * t; t += step_;
            c += head(0, P) * uDust * gaps(uFrom[0], P) + fire(P) * gaps(uFire, P);
          }
          gl_FragColor = vec4(c * vec3(.82, .93, 1.1) * step_ * 7e-5, 1.);
          ${END}
        }`,
    }));
    air.frustumCulled = false; air.renderOrder = 7; air.layers.set(1);
    root.add(this.logo, floor, air);

    const mine = CARS[G.car].id;
    this.pack = ['i6t', 'v8f', 'v6t', 'v10', 'v12'].filter((id) => id !== mine).slice(0, AT.pack.length).map((id, i) => ({ car: CARS.find((c) => c.id === id), color: [0x2a6cff, 0xe0301e, 0xf0b400, 0x19a84a][i], at: AT.pack[i], dx: [0, 260, -60, 200][i] }));
    this._c = new THREE.Color(); this._v = new THREE.Vector3(); this._m = new THREE.Matrix4(); this.shake = 0;
  }
  ink(g, color, name) { const n = g.attributes.position.count; g.setAttribute('aInk', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i & 1 ? name : color)), 2)); return g; }

  /** The street it happens on: straight and level, in the rain. */
  lay(zone) {
    this.world.R.renderer.toneMappingExposure = 0.8;      // darker than the race: the letters are the brightest thing here
    for (const s of track.segments.slice(0, 260)) Object.assign(s, { curve: 0, y: 0, y0: 0, tunnel: false });
    G.race = { ...G.race, zone }; G.pos = 30 * 200; G.cars = []; G.rivals = []; G.rum = null;
  }
  /** The models it needs are there. */
  get ready() { return !!this.world.player.userData.body && this.pack.every((p) => this.world.fleet.kinds[this.world.fleet.racer(p.car)]); }

  get tall() { return this.world.camera.aspect < 1; }
  at(v, r, u, f) { const h = this.head; return v.set(this.x - Math.cos(h) * r + Math.sin(h) * f, this.y + u, this.z + Math.sin(h) * r + Math.cos(h) * f); }
  /** A car at [r, f] pointing `way` seen from the logo: where its lamps are, in the logo's space. */
  lamps(i, r, f, way, strength) {
    const s = Math.sin(way), c = Math.cos(way);
    this.u.uFrom.value[i].set(r + s * 1250, 430, -(f + c * 1250)); this.u.uWay.value[i].set(s, 0.03, -c).normalize(); this.u.uBeam.value[i].set(0.92, 0.96, 1).multiplyScalar(strength);
  }

  /** Put the player's car and the others where they are at this.t. @returns what world.posePlayer returns */
  pose(dt, W) {
    const t = this.t, row = path.playerRow + ROW - 30, p = { ...sample(row) };
    this.x = p.x; this.y = p.y + ROAD_TOP; this.z = p.z; this.head = p.heading;
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.head + PI;

    const keys = DRIVE[this.tall ? 'tall' : 'wide'], [r, f, way] = along(keys, t), [r1, f1, way1] = along(keys, Math.max(t - 0.02, 0));
    const vr = (r - r1) / 0.02, vf = (f - f1) / 0.02, speed = Math.hypot(vr, vf), turn = (way - way1) / 0.02, forth = vr * Math.sin(way) + vf * Math.cos(way);
    const P = W.player, u = P.userData; W.pickCar();
    this.at(P.position, r, 0, f); P.rotation.set(0, this.head - way, 0, 'YXZ');
    const launch = ease(AT.go, AT.go + 0.25, t) * (1 - ease(AT.go + 0.9, AT.go + 1.5, t)), brake = t > AT.slide && t < AT.go - 0.05;
    const step = Math.min(dt, 1 / 30);
    W.pitch.to(brake && speed > 900 ? 0.055 : -0.075 * launch, step); W.lean.to(clamp(turn * 0.03, -0.13, 0.13), step); W.heave.to(0, step);
    u.sprung.position.y = clamp(W.heave.x, -45, 90); u.sprung.rotation.set(W.pitch.x, 0, W.lean.x);
    u.shadow.position.y = 4; u.shadow.visible = true; u.glow.position.y = 7; u.shell.visible = false; W.underglow(t);
    for (const w of u.wheels) { w.spin.rotation.x += clamp((forth * dt) / w.r, -0.9, 0.9) + (w.front ? 0 : launch * 0.5); w.hub.rotation.y = w.front ? clamp(turn * 0.16, -0.6, 0.6) : 0; }
    if (u.body) u.body.material[2] = brake ? brakeMat : tailMat;
    W.rolled += (speed * dt) / 330; sweepBy(W.rolled, P.rotation.y, this._c.copy(pal.lamp)); passBy(1);

    /* its lamps and flames */
    P.updateMatrixWorld();
    const L = W.glows, o = { matrix: P.matrixWorld }, k = brake ? 1.1 : 0.35, boost = t > AT.nitro;
    for (const s of [-1, 1]) {
      L.on(o, s * (u.lamp?.x ?? 400), u.lamp?.y ?? 480, (u.lamp?.z ?? u.tail ?? -1300) - 20, brake ? 460 : 300, k, k * 0.07, k * 0.04, -1);
      L.on(o, s * 430, 440, 1330, 1200, 0.8, 0.84, 0.9, 1); L.on(o, s * 430, 440, 1330, 340, 2.6, 2.7, 2.9, 1);
    }
    const hot = u.flameMat.uniforms.uHot.value.set(0x1a7dff).multiplyScalar(1.8), size = boost ? 0.95 + 0.3 * Math.sin(t * 97) * Math.sin(t * 61) : 0;
    for (const fl of u.flames) { fl.visible = boost; fl.scale.set(1, size || 1, 1); if (boost) L.on(o, fl.position.x, 260, fl.position.z - 260, 900, hot.r * 0.65 + 0.12, hot.g * 0.65 + 0.12, hot.b * 0.65 + 0.12); }
    // the lamps reach the letters once they are near; in front of them only a little of the beam hangs in the air
    this.lamps(0, r, f, way, 7.5 * ease(0.15, 1.1, t));
    this.u.uDust.value = lerp(0.03, 1, ease(1500, 4200, f)) * lerp(0.42, 0.9, ease(5000, 26000, f));
    this.u.uFire.value.set(r - Math.sin(way) * 1500, 330, -(f - Math.cos(way) * 1500)); this.u.uFireCol.value.set(0.35, 0.95, 2.6).multiplyScalar(boost ? lerp(0.8, 8, ease(-600, 1800, f)) * size : 0);

    /* smoke and spray; they live on the track, so they stay where they were made */
    const z = (ff) => G.pos + (ROW - 30) * 200 + ff / 3, slide = Math.abs(turn) > 1.2 && speed > 700 ? 1 : 0;
    if (dt > 0) for (const s of [-1, 1]) {
      const br = r - Math.sin(way) * 800 + Math.cos(way) * 430 * s, bf = f - Math.cos(way) * 800 - Math.sin(way) * 430 * s, on = Math.max(slide, launch);
      if (on > 0.3 && Math.random() < on * dt * 46) W.smoke.puff(z(bf), br / ROADW, vf * 0.12, 0.62 * on);
      else if (speed > 9000 && f < 16000 && Math.random() < dt * 40) W.smoke.puff(z(bf), br / ROADW, vf * 0.25, 0.3);
    }

    /* the pack, past on the left */
    let near = 0; this.shake = 0; this.lamps(1, 0, 0, 0, 0);
    for (const q of this.pack) {
      const ff = (t - q.at) * 23000 - 8000; if (ff < -30000 || ff > 60000) continue;
      const rr = lerp(-1500, -2790, ease(-15000, -3500, ff)) + lerp(0, 1100, ease(2500, 15000, ff)) + (Math.abs(ff) < 2500 ? 0 : q.dx * ease(2500, 9000, Math.abs(ff))), a = this.at(this._v, rr, 0, ff), kind = W.fleet.racer(q.car);
      const yaw = -0.06 * (ease(-15000, -9000, ff) - ease(-6000, -3500, ff)) + 0.06 * ease(2500, 6000, ff) * (1 - ease(9000, 15000, ff));
      const car = W.fleet.add(kind, a.x, a.y, a.z, 0, this.head - yaw, 0, q.color, 0, 0, 0, this.y), { tail, head } = W.fleet.lamps(kind);
      for (const s of [-1, 1]) { L.on(car, s * tail.x, tail.y, -1320, 520, 0.9, 0.06, 0.03, -1); L.on(car, s * head.x, head.y, 1340, 700, 1.3, 1.2, 1.05, 1); }
      if (ff > 6000) for (const s of [-1, 1]) L.on(car, s * 280, 240, -1560, 900, 0.2, 0.55, 1.3, -1);
      const w = ease(-19000, -6000, ff) * (1 - ease(-1500, 300, ff)); if (w > near) { near = w; this.lamps(1, rr, ff, yaw + 0.16, 8 * w); }
      const d = ff + this.far; this.shake = Math.max(this.shake, Math.exp(-((d / 2600) ** 2)));
      if (dt > 0 && ff > -9000 && ff < 9000 && Math.random() < dt * 70) W.smoke.puff(z(ff - 1300), rr / ROADW + (Math.random() - 0.5) * 0.3, 2600, 0.4);
    }

    /* the letters come on like tubes: two flickers, then they stay; the gust of the pack and the car leaving put them out */
    const tube = (v) => (v < 0 ? 0 : W.R.calm ? 1 : v < 0.06 ? 0.7 : v < 0.17 ? 0.06 : v < 0.24 ? 0.9 : v < 0.36 ? 0.25 : 1);
    const off = W.R.calm ? 1 : t < AT.nitro + 0.1 ? 1 : t < AT.nitro + 0.18 ? 0.3 : t < AT.nitro + 0.26 ? 0.85 : 0;
    this.u.uOn.value.set(tube(t - AT.name + 0.35) * off, tube(t - AT.name) * off);
    W.carLight = 0;
    return { ...p, y: p.y + ROAD_TOP, ground: p.y + ROAD_TOP, lat: 0, row };
  }

  /** Where the camera is. */
  look(W, dt, t, pp) {
    const cam = W.camera, tall = this.tall, a = cam.aspect, tt = this.t, [r, u, near] = along(LOOK[tall ? 'tall' : 'wide'], tt), fov = tall ? 56 : 42, k = Math.tan((fov * PI) / 360) * a;
    // far enough away for the letters, and in a wide picture the car beside them
    const d = this.far = (tall ? WIDE / 0.8 / 2 / k : Math.max(7300, 3350 + 3150 / k)) * near;
    const s = W.R.calm ? 0 : this.shake * 55, go = ease(AT.go + 0.1, AT.go + 0.9, tt);
    this.at(cam.position, r + Math.sin(tt * 71) * s, u + Math.sin(tt * 83) * s, -d);
    cam.lookAt(this.at(this._v, lerp(tall ? 0 : 480, tall ? 300 : 500, go), lerp(tall ? 1150 : 1500, 1150, go), 0)); cam.rotateZ(W.R.calm ? 0 : 0.05 * go + (this.shake * Math.sin(tt * 40)) / 260);
    W.setFov(fov + 12 * go, 1); W.warp = clamp((tt - AT.nitro) / 0.5, 0, 1) * 0.9;
    W.finishCamera(dt, t, pp, 0, 0);
    cam.updateMatrixWorld(); this.root.updateMatrixWorld();
    const back = this._m.copy(this.root.matrixWorld).invert();
    this.u.uEye.value.copy(cam.position).applyMatrix4(back); this.u.uRay.value.multiplyMatrices(back, cam.matrixWorld).multiply(cam.projectionMatrixInverse);
  }

  dispose() {
    this.world.R.renderer.toneMappingExposure = 1.15;
    this.world.atmos.level = 0;                 // the rain stays here
    this.world.scene.remove(this.root); this.mask.dispose();
    for (const m of this.root.children) { m.geometry.dispose(); m.material.dispose(); }
    for (const f of this.world.player.userData.flames) f.visible = false;
  }
}
