// Road, barriers and the ground beside them, regenerated from the path every
// frame. The surface itself (asphalt, paint, wheel tracks, puddles, the light
// of lamps and headlights, reflections) is all in the shader: `vRoad` is the
// place on the road, x in lane units (half-width = 1), y in track segments.
// Every pattern along the road repeats within 24 segments, because the track
// is a loop of a multiple of 24.

import * as THREE from 'three';
import { ROADW, SEG_R } from '../config.js';
import { path, ROWS } from './path.js';
import { track, cutEdge, cutOpen } from '../track.js';
import { pal } from './atmos.js';
import { shared, HEAD, FINISH } from './geo.js';

export const ROAD_TOP = 42;   // road surface above the ground
export const WALL = 1.58;     // the barriers' inner face, lane units
const WALL_H = 400;
export const POST_EVERY = 12; // segments between lamp posts, alternating sides (track.js)

/** Strips of quads along the path: `lines` = [lat, up] of each lengthwise edge.
    `shift(segment)`: move the whole row sideways, or null to tuck it away under the road. */
class Ribbon {
  constructor(lines, material, shift) {
    this.lines = lines; this.shift = shift;
    const n = lines.length, v = ROWS * n, idx = [];
    this.pos = new Float32Array(v * 3); this.at = new Float32Array(v * 3);
    for (let i = 0; i < ROWS - 1; i++) for (let k = 0; k < n - 1; k++) {
      const a = i * n + k;
      idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aRoad', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));   // lat or up the profile, segment, tunnel
    geo.setIndex(v > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : idx);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(1);
  }
  update(inside) {
    const n = this.lines.length, P = this.pos, A = this.at, s0 = path.segIndex[0];
    let o = 0;
    for (let i = 0; i < ROWS; i++) {
      const h = path.heading[i], nx = -Math.cos(h) * ROADW, nz = Math.sin(h) * ROADW;     // the road's right, see path.js
      const by = this.shift ? this.shift(track.segments[path.segIndex[i]]) : 0;
      for (let k = 0; k < n; k++, o += 3) {
        let [lat, up, mark = lat] = this.lines[k];
        if (by === null) { lat = Math.sign(lat) * WALL; up = -200; } else lat += by;
        P[o] = path.x[i] + nx * lat; P[o + 1] = path.y[i] + up; P[o + 2] = path.z[i] + nz * lat;
        A[o] = mark; A[o + 1] = s0 + i; A[o + 2] = inside[i];
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.aRoad.needsUpdate = true;
  }
}

class CutLane extends Ribbon {
  constructor(side, material) { super([[0, 0], [0, 0]], material); this.side = side; }
  update(inside) {
    const near = track.cuts.some((c) => c.side === this.side && path.segIndex.some((i) => i === c.from || i === c.to || i === (c.from + c.to) >> 1));
    this.mesh.visible = near;
    if (!near) return;
    const s = this.side;
    this.shift = (g) => {
      const c = g.cut?.side === s ? g.cut : null;
      this.lines[0] = [s * WALL, c ? ROAD_TOP : -200]; this.lines[1] = [s * (c ? cutEdge(c, g.index) + 0.02 : WALL), c ? ROAD_TOP : -200];
      return 0;
    };
    super.update(inside);
  }
}

const VERT = `
  attribute vec3 aRoad; varying vec3 vRoad, vW; varying float vDepth; varying vec4 vMir; uniform float uPlane;
  void main(){
    vRoad = aRoad; vW = position;
    vec4 mv = viewMatrix * vec4(position, 1.);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
    // where this spot's own mirror image sits in the reflection, hills included
    vMir = projectionMatrix * viewMatrix * vec4(position.x, 2. * uPlane - position.y, position.z, 1.);
  }`;

/** Light falling on the road and what stands beside it. */
export const LIGHT = `
  uniform vec4 uCar, uChaser; uniform float uLampsOn;
  // the shadows of the clouds by day, drifting over road and land alike
  float clouds(vec2 at){ return 1. - .62 * uDay * smoothstep(.47, .62, texture2D(uNoise, vec2(at.x * .02 + uT * .006, at.y / 96. + uT * .004)).b); }
  vec3 lampLight(vec2 at){
    // posts at 0 (left) and 12 (right) of every 24 segments
    vec2 l = vec2(at.x + .95, mod(at.y + 12., 24.) - 12.), r = vec2(at.x - .95, mod(at.y, 24.) - 12.);
    l *= vec2(${ROADW}., ${SEG_R}.); r *= vec2(${ROADW}., ${SEG_R}.);
    return uLamp * uLampsOn * (exp(-dot(l, l) / 9.5e6) + exp(-dot(r, r) / 9.5e6) + .1);
  }
  vec3 beam(vec2 at, vec4 car, float dir){
    vec2 d = (at - car.xy) * vec2(${ROADW}., ${SEG_R}. * dir);
    if (d.y < 500.) return vec3(0.);
    float w = 620. + d.y * .2;
    float two = exp(-pow(abs(d.x - 330.) / w, 2.)) + exp(-pow(abs(d.x + 330.) / w, 2.));
    return vec3(1., .93, .82) * car.z * two * smoothstep(500., 2600., d.y) * exp(-d.y / 9000.) * .7;
  }`;

export class Road {
  constructor(scene) {
    this.uniforms = {
      ...shared,
      uAsphalt: { value: pal.asphalt }, uEdge: { value: pal.edge }, uLow: { value: pal.low }, uGround: { value: pal.ground }, uWin: { value: pal.win },
      uWet: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uSand: { value: 0 }, uSea: { value: 0 }, uPetals: { value: 0 }, uCity: { value: 0 },
      uCar: { value: new THREE.Vector4() }, uChaser: { value: new THREE.Vector4() }, uLampsOn: { value: 1 }, uKerb: { value: 0 }, uWild: { value: 0 },
      uMirror: { value: null }, uMirrorOn: { value: 0 }, uPlane: { value: ROAD_TOP },
    };
    const make = (fragmentShader) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: this.uniforms, vertexShader: VERT, fragmentShader: HEAD + LIGHT + fragmentShader });

    this.surface = new Ribbon([[-WALL, ROAD_TOP], [0, ROAD_TOP], [WALL, ROAD_TOP]], make(`
      varying vec3 vRoad, vW; varying vec4 vMir;
      uniform vec3 uAsphalt, uEdge, uLow; uniform float uWet, uRain, uSnow, uSand, uPetals, uMirrorOn, uKerb, uWild; uniform sampler2D uMirror;
      float line(float x, float at, float half_){ float w = fwidth(x); return smoothstep(half_ + w, max(half_ - w, 0.), abs(x - at)) * min(1., half_ / w * 1.6); }
      void main(){
        vec2 at = vRoad.xy; float x = abs(at.x);
        vec3 V = normalize(cameraPosition - vW);
        vec4 fine = texture2D(uNoise, vec2(at.x * ${(ROADW / 1200).toFixed(4)}, at.y * .5));
        vec4 broad = texture2D(uNoise, vec2(at.x * .31, at.y / 24.));
        float near = exp(-vDepth / 14000.);
        vec3 c = uAsphalt * (.78 + (fine.r - .5) * .9 * near) * (.72 + .56 * broad.g);
        // two polished tracks per lane, old repairs, a tar seam now and then
        float lane = at.x - .66 * clamp(floor(at.x / .66 + .5), -1., 1.);
        float track = smoothstep(.09, .02, abs(abs(lane) - .17));
        c *= 1. - .2 * track;
        float patch_ = step(.6, texture2D(uNoise, vec2(floor(at.x * 1.5 + 9.) * .13, floor(at.y / 6.) * .25)).b);
        c *= 1. - .16 * patch_;
        c *= 1. - .5 * line(fract(at.y / 12. + .3), .5, .0018);
        c *= mix(1., .8 + .35 * fine.g, smoothstep(1.03, 1.1, x));
        // paint, worn by the tyres
        float worn = .5 + .5 * smoothstep(.3, .55, fine.g + .25 * broad.b);
        float dash = step(fract(at.y / 8.), .36);
        float paint = max(line(x, .335, .015) * dash, line(x, 1.025, .017)) * worn;
        c = mix(c, vec3(.62, .62, .58), paint * .9);
        // rumble strip on the shoulder
        float ribs = smoothstep(.055, .045, abs(x - 1.11)) * near;
        c *= 1. - ribs * .45 * step(.5, fract(at.y * 4.));
        // a circuit has red and white kerbs there instead
        float kerb = uKerb * smoothstep(1.055, 1.07, x) * smoothstep(1.23, 1.215, x);
        c = mix(c, mix(vec3(.62, .05, .04), vec3(.72, .72, .68), step(.5, fract(at.y / 5.))) * (.8 + .3 * fine.g), kerb);
        // grit, snow and sand gather along the walls
        float drift = smoothstep(1.12, 1.56, x + (broad.b - .5) * .5);
        c = mix(c, vec3(.55, .62, .68), uSnow * max(drift, smoothstep(.62, .3, track + .35 * broad.g) * .06));
        c = mix(c, vec3(.36, .23, .14), uSand * drift * .8);
        c = mix(c, vec3(.8, .42, .54) * (.7 + .6 * fine.g), uPetals * (1. - vRoad.z) * drift * smoothstep(.5, .6, texture2D(uNoise, at * vec2(5.5, 1.6)).r * .55 + broad.g * .25 + drift * .2) * .85);      // blown together under the walls; the lanes stay clear, or it looks like oil

        // out in the country a short cut is a track of earth and stones, with a ridge of grass between the ruts
        float path_ = uWild * smoothstep(1.5, 1.62, x + (fine.g - .5) * .16);
        if (path_ > .001) {
          float rut = abs(abs(x - 2.2) - .19);
          vec3 earth = mix(vec3(.2, .145, .085), vec3(.36, .28, .18), fine.r * .7 + broad.g * .4) * (.72 + .28 * smoothstep(.05, .16, rut));
          c = mix(c, mix(earth, vec3(.1, .15, .035) * (.5 + fine.r), smoothstep(.13, .05, abs(x - 2.2) + (fine.g - .5) * .12) * .8), path_);
        }

        vec3 heads = (beam(at, uCar, 1.) + beam(at, uChaser, 1.)) * mix(1. - uDay, 1., vRoad.z);
        // strips on the tunnel ceiling
        vec3 light = uAmb * .62 + uSunCol * .16 + lampLight(at) * 1.25;
        light = mix(light, uAmb * 1.7 + uSunCol * 1.15 * clouds(at), uDay);
        light = mix(light, vec3(1., .82, .6) * (.5 + .35 * smoothstep(1.4, .0, abs(fract(at.y / 4.) - .5) * 4.)), vRoad.z);
        light += heads + uFlash * vec3(.5, .6, .8);
        vec3 col = c * light;
        // cat's eyes answer the headlights
        vec2 eye = vec2((x - .335) * ${ROADW}., (fract(at.y / 8.) - .68) * 8. * ${SEG_R}.);
        col += vec3(1., .85, .5) * smoothstep(34., 12., length(eye * vec2(1., .45))) * dot(heads, vec3(.7)) * 2.;

        /* water: a film everywhere, puddles in the low spots */
        float wet = uWet * (1. - vRoad.z * .7);
        float puddle = smoothstep(.62 - .22 * wet, .72 - .16 * wet, broad.g * .6 + broad.b * .4 + track * .06) * smoothstep(.1, .8, wet);
        float film = clamp(wet * (.45 + .4 * track) * (.6 + .8 * fine.b) + puddle, 0., 1.);
        vec2 rip = (fine.ag - .5) * (1. - puddle * .75);
        if (uRain > .01) {                                    // rings where drops land
          vec2 q = vec2(at.x * 7., at.y * 1.9); vec2 id = floor(q); float ph = fract(sin(dot(id, vec2(12.98, 78.2))) * 43758.5);
          float age = fract(uT * 1.6 + ph); vec2 o = fract(q) - .5 - (vec2(ph, fract(ph * 7.)) - .5) * .5;
          rip += normalize(o + .001) * sin((length(o) - age * .4) * 50.) * smoothstep(.08, .0, abs(length(o) - age * .4)) * (1. - age) * uRain * near * 1.2;
        }
        float fres = pow(1. - clamp(V.y, 0., 1.), 4.);
        float shine = film * (.05 + .95 * fres);
        vec3 env = uLow * .55 + uFog * .25;
        if (uMirrorOn > .5) {
          vec2 uv = vMir.xy / vMir.w * .5 + .5;
          float far = smoothstep(90000., 30000., vDepth);
          vec3 m = vec3(0.);
          // rough water smears lights up and down, hardly sideways
          int n = uMirrorOn > 1.5 ? 3 : 5;
          for (int i = 0; i < n; i++) {
            vec2 u = uv + vec2(rip.x * .012, rip.y * .03 + (float(i) / float(n - 1) - .5) * .044 * (1.15 - puddle)) ;
            m += texture2D(uMirror, vec2(u.x, 1. - u.y)).rgb;
          }
          m /= float(n);
          env = uMirrorOn > 1.5 ? env + m * far : mix(env, m, far);      // 2: only the lights are in there
        }
        env = mix(env, vec3(.5, .4, .3) * .5, vRoad.z * .6);
        col = mix(col * (1. - .35 * film), env, clamp(shine, 0., .92));
        // the sun on the road
        vec3 H = normalize(V + uSunDir); float spec = pow(clamp(normalize(H + vec3(rip.x, 0., rip.y) * .25).y, 0., 1.), mix(60., 260., film));
        col += uSunCol * spec * (.12 + 1.6 * film) * (1. - vRoad.z);
        gl_FragColor = vec4(col, 1.);
        ${FINISH}
      }`));
    this.surface.mesh.renderOrder = 1;
    scene.add(this.surface.mesh);
    // a short cut: the same asphalt, from the barrier out to as far as the lane reaches there
    this.cuts = [-1, 1].map((s) => new CutLane(s, this.surface.mesh.material));
    for (const c of this.cuts) { c.mesh.renderOrder = 1; scene.add(c.mesh); }

    /* sun shadows on top of the finished surface */
    this.shade = new THREE.Mesh(this.surface.mesh.geometry, new THREE.ShadowMaterial({ opacity: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }));
    this.shade.receiveShadow = true;
    this.shade.frustumCulled = false; this.shade.renderOrder = 1.5; this.shade.layers.set(1);
    // the road rebuilds only positions, and it is flat enough to call straight up its normal
    const up = new Float32Array(ROWS * 3 * 3); for (let i = 1; i < up.length; i += 3) up[i] = 1;
    this.surface.mesh.geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    scene.add(this.shade);

    /* concrete barriers with a line of light along the top; `x` runs up the inside and over */
    const wallMat = make(`
      varying vec3 vRoad, vW; varying vec4 vMir; uniform vec3 uEdge; uniform float uSnow, uCity, uWild;
      void main(){
        // u: 0 foot, 1 top inside, 2 top outside, 3 outer foot; the right-hand wall counts from 10
        float side = vRoad.x > 5. ? 1. : -1., u = vRoad.x - 5. - 5. * side, s = vRoad.y;
        vec2 at = vec2(side * 1.5, s);
        vec4 n = texture2D(uNoise, vec2(s / 4., u * .35));
        vec3 c = vec3(.34, .33, .33) * (.6 + .6 * n.g) * (.55 + .45 * smoothstep(0., .5, u));
        c *= 1. - .55 * smoothstep(.02, .0, abs(fract(s / 3.) - .5) - .001);        // joints between the blocks
        c = mix(c, vec3(.06), smoothstep(.5, .8, texture2D(uNoise, vec2(s / 24., u * .7)).b) * step(u, 1.) * smoothstep(.5, .2, abs(u - .4)) * .5);   // tyre marks
        c = mix(c, vec3(.7, .76, .8), uSnow * smoothstep(.9, 1.1, u) * step(u, 2.));
        vec3 l = uAmb * .7 + lampLight(at) * .9 + beam(vec2(mix(uCar.x, at.x, .45), s), uCar, 1.) * .55 + uFlash * vec3(.4, .5, .7);
        l = mix(l, vec3(.55, .45, .33), vRoad.z);
        vec3 col = c * l;
        if (uWild > .5) {                       // a dry stone wall
          float row = floor(u * 3.4), lift = texture2D(uNoise, vec2(s / 3., u * .6)).g - .5; vec2 b = vec2(s * 1.15 + .37 * row + lift * .5, u * 3.4 + lift * .7), f = fract(b), w = fwidth(b);
          float gap = smoothstep(.0, .1 + w.x, min(f.x, 1. - f.x)) * smoothstep(0., .14 + w.y, min(f.y, 1. - f.y)), one = fract(sin(dot(floor(b), vec2(12.98, 78.2))) * 43758.5);
          vec3 rock = mix(vec3(.24, .22, .19), vec3(.44, .41, .35), one) * (.65 + .6 * n.g) * mix(.25, 1., gap);
          rock = mix(rock, vec3(.09, .13, .03), smoothstep(.55, .75, texture2D(uNoise, vec2(s / 12., u * .5)).b + .12 * u) * .7 * (1. - uLava)) * (1. - .6 * uLava);
          vec3 day = uAmb * 1.2 + uSunCol * (.3 + .55 * smoothstep(.9, 1.1, u)) * clouds(at);
          gl_FragColor = vec4(rock * mix(l, day, uDay * (1. - vRoad.z)) * (.6 + .4 * smoothstep(0., .5, u)), 1.);
          ${FINISH}
          return;
        }
        float led = smoothstep(.05, .02, abs(u - .86)) * step(u, 1.);
        float shimmer = .8 + .2 * sin(s * .5236 - uT * 5.);
        col = mix(col, uEdge * 1.7 * shimmer, led);
        col += uEdge * .18 * smoothstep(.55, .0, abs(u - .86)) * step(u, 1.);
        gl_FragColor = vec4(col, 1.);
        ${FINISH}
      }`);
    this.walls = [-1, 1].map((s) => new Ribbon([[WALL, ROAD_TOP], [WALL + 0.012, ROAD_TOP + WALL_H], [WALL + 0.075, ROAD_TOP + WALL_H], [WALL + 0.1, 0]].map(([lat, up], u) => [s * lat, up, u + 5 + 5 * s]), wallMat, (g) => (g.cut?.side === s && cutOpen(g.cut, g.index) ? null : 0)));
    this.walls.push(...[-1, 1].map((s) => new Ribbon(this.walls[(s + 1) / 2].lines, wallMat, (g) => (g.cut?.side === s ? s * (cutEdge(g.cut, g.index) - WALL) : null))));      // the far side of a short cut
    for (const w of this.walls) { w.mesh.layers.set(0); scene.add(w.mesh); }

    /* ground: pavement, sand, snow or sea */
    const land = make(`
      varying vec3 vRoad, vW; varying vec4 vMir; uniform vec3 uGround, uLow, uWin, uEdge; uniform float uSnow, uSand, uSea, uPetals, uCity, uWet, uMirrorOn; uniform sampler2D uMirror;
      void main(){
        vec2 at = vRoad.xy; float x = abs(at.x);
        vec3 V = normalize(cameraPosition - vW);
        vec4 a = texture2D(uNoise, vec2(at.x * .9, at.y / 4.)), b = texture2D(uNoise, vec2(at.x * .06, at.y / 24.));
        vec3 pave = uGround * (.7 + .6 * a.g);
        float slab = max(step(.97, fract(at.x * 3.)), step(.96, fract(at.y)));
        pave = mix(pave, uGround * 2.1 * (.8 + .4 * a.r) * (1. - .35 * slab), smoothstep(2.75, 2.7, x));
        vec3 sand = uGround * (.55 + .9 * b.g) * (.85 + .3 * sin(at.x * 34. + b.b * 22. + a.g * 3.) * exp(-vDepth / 16000.));
        // a lawn, with the blossom lying where it fell
        vec3 lawn = mix(vec3(.05, .085, .03), vec3(.13, .17, .055), a.g * .6 + b.g * .5) * (.8 + .4 * a.r);
        lawn = mix(lawn, vec3(.74, .38, .5) * (.7 + .5 * a.b), smoothstep(.5, .72, a.r * .45 + b.b * .55 + .16 * smoothstep(5., 2., x)) * .85);
        pave = mix(pave, lawn, uPetals);
        // snow blown into drifts: their slopes catch the light, the hollows are blue
        vec2 dr = vec2(at.x * .16, at.y / 24.); float d0 = texture2D(uNoise, dr).g, slope = (d0 - texture2D(uNoise, dr + vec2(.03, .012)).g) * 5. + (a.g - .5) * .35 * exp(-vDepth / 9000.);
        // on the coast: a beach on the side of the sea, a paved promenade on the other
        vec3 beach = mix(vec3(.3, .225, .15), vec3(.5, .39, .27), b.g * .6 + a.g * .5) * (.86 + .14 * sin(at.x * 30. + b.b * 18.)) * mix(1., .5, smoothstep(2.85, 3.35, x + (b.b - .5) * .4));
        sand = mix(sand, at.x < 0. ? beach : mix(vec3(.2, .17, .15), vec3(.3, .26, .22), a.g) * (1. - .3 * slab), uSea);
        vec3 snow = uGround * mix(vec3(.5, .62, .8), vec3(1.12), clamp(.5 + slope + .5 * (d0 - .5), 0., 1.)) + step(.985, a.r) * .5 * exp(-vDepth / 9000.);
        vec3 c = mix(mix(pave, sand, max(uSand, uSea)), snow, uSnow);
        vec3 l = uAmb * .75 + uSunCol * .3 + lampLight(vec2(at.x * .85, at.y)) * smoothstep(4.5, 1.6, x) + uFlash * vec3(.5, .6, .8);
        l += uWin * uCity * .22 * smoothstep(5.5, 2.5, x);
        l += uSnow * uEdge * .5 * pow(texture2D(uNoise, vec2(at.x * .03 + uT * .012, at.y / 96. - uT * .008)).g, 2.);      // the northern lights wander over it
        vec3 col = c * l;
        float film = uWet * uCity * (.35 + .5 * smoothstep(.45, .65, b.g));
        col = mix(col, uLow * .5 + uWin * .08, clamp(film * pow(1. - clamp(V.y, 0., 1.), 3.), 0., .7));
        // the sea: swell, the sky at a glancing angle, the sun's road
        float shore = 3.4 + .5 * b.b + .12 * sin(uT * .7 + at.y * .26);
        float sea = uSea * smoothstep(shore, shore + .15, -at.x);
        if (sea > .001) {
          vec2 p = vec2(at.x * .2, at.y * .055);          // seconds of swell, fixed to the coast
          p.y = at.y / 24.;
          vec4 w1 = texture2D(uNoise, p + uT * vec2(.006, .004)), w2 = texture2D(uNoise, p * 3.1 - uT * vec2(.009, -.007));
          vec3 N = normalize(vec3((w1.a + w2.g - 1.) * .3, 1., (w1.g + w2.a - 1.) * .3));
          float fr = pow(1. - clamp(dot(N, V), 0., 1.), 4.);
          vec3 water = mix(uGround * .5, uFog * .85 + uLow * .1, clamp(.06 + fr * .9, 0., 1.)) * (.7 + .6 * w2.g);
          water += uSunCol * pow(clamp(dot(N, normalize(V + uSunDir)), 0., 1.), 90.) * 1.5;
          float foam = smoothstep(.22, .0, abs(x - shore - .1 - .1 * w1.g)) * smoothstep(.35, .6, w2.g);
          col = mix(col, water + foam * (uAmb * .6 + .04), sea);
        }
        gl_FragColor = vec4(col, 1.);
        ${FINISH}
      }`);
    this.ground = [-1, 1].map((s) => new Ribbon([[s * (WALL + 0.09), 0], [s * 3, 0], [s * 7, 0], [s * 30, 0]], land));
    for (const g of this.ground) scene.add(g.mesh);
    this.inside = new Float32Array(ROWS);
  }

  /** car, chaser: {lat, row, on} of what has its headlights on; mirror: reflection texture or null */
  update({ car, chaser, mirror, lightsOnly, plane, rain, lamps }) {
    const u = this.uniforms, s0 = path.segIndex[0];
    for (let i = 0; i < ROWS; i++) this.inside[i] = track.segments[path.segIndex[i]].tunnel ? 1 : 0;
    u.uWet.value = pal.wet; u.uRain.value = rain; u.uSnow.value = pal.snow; u.uSand.value = pal.sand; u.uSea.value = pal.sea; u.uPetals.value = pal.petals; u.uCity.value = pal.city;
    u.uCar.value.set(car.lat, s0 + car.row, car.on, 0);
    u.uChaser.value.set(chaser?.lat ?? 0, s0 + (chaser?.row ?? 0), chaser?.on ?? 0, 0);
    u.uMirror.value = mirror; u.uMirrorOn.value = mirror ? (lightsOnly ? 2 : 1) : 0;
    u.uWild.value = track.wild ? 1 : 0;
    for (const g of this.ground) g.mesh.visible = !track.wild;        // there the land is laid by render/wild.js
    u.uPlane.value = plane; u.uLampsOn.value = lamps;
    this.surface.update(this.inside);
    for (const r of [...this.cuts, ...this.walls, ...this.ground]) r.update(this.inside);
  }
}
