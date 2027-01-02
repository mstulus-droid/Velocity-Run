// Cars. Every body is a model file (assets/cars/*.bin) split by material:
// 0 paint, 1 trim (vertex colours), 2 tail lamps, 3 headlamps, 4 glass,
// 5 bright metal, 6 textured (badges, plates; most of a scanned traffic car).
// The player's car is an ordinary group with wheels that turn; traffic is
// drawn instanced, one InstancedMesh per kind of vehicle.

import * as THREE from 'three';
import { CAR, KINDS } from '../config.js';
import { LOOKS } from '../cars.js';
import { placed, tinted, concat, shared, softDot } from './geo.js';
import { SKY_GLSL, skyUniforms, setSky } from './sky.js';
import { pal } from './atmos.js';

/* ---------- what the bodywork reflects ---------- */
/** Renders the current city's sky into the light all standard materials use. */
export class Surroundings {
  constructor(renderer, scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.scene = scene;
    this.room = new THREE.Scene();
    this.uniforms = { ...skyUniforms(), uGround: { value: pal.ground } };
    this.room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: this.uniforms,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: SKY_GLSL + `uniform vec3 uGround, uAmb; varying vec3 vP;
        void main(){
          vec3 d = normalize(vP);
          vec3 c = sky(vec3(d.x, max(d.y, 0.), d.z)) * 1.15 + uAmb * .12;
          gl_FragColor = vec4(mix(c, uGround * .35, smoothstep(.0, -.12, d.y)), 1.);
        }`,
    })));
    // facades and lamps either side, long soft shapes that slide along the flanks
    this.lamps = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.8), this.lamps);
      m.position.set(s * 16, 9 + (i % 2) * 7, -24 + i * 16); m.rotation.y = Math.PI / 2;
      this.room.add(m);
    }
    this.target = null;
  }
  render() {
    setSky(this.uniforms);
    this.lamps.color.copy(pal.lamp).multiplyScalar(2.4 * Math.min(1, pal.city + 0.3));
    const old = this.target;
    this.target = this.pmrem.fromScene(this.room, 0.01, 0.1, 100);
    this.scene.environment = this.target.texture;
    old?.dispose();
  }
}

/** Street lamps sweeping over the paint as the car passes under them. */
const sweep = { uRoll: { value: 0 }, uHead: { value: 0 }, uSweep: { value: new THREE.Color() } };
export const sweepBy = (roll, heading, color) => { sweep.uRoll.value = roll; sweep.uHead.value = heading; sweep.uSweep.value.copy(color); };
/** What stands beside the road slides over paint and glass: trees, or in town facades with lit windows.
    Worked out per pixel, so that no scene is drawn twice. */
const passing = { uNoise: shared.uNoise, uAmb: shared.uAmb, uSunCol: shared.uSunCol, uWin: { value: pal.win }, uMid: { value: pal.mid }, uPass: { value: 0 }, uTown: { value: 0 } };
/** `on`: 1 under the open sky, 0 in a tunnel and in the garage. */
export const passBy = (on) => { passing.uPass.value = on; passing.uTown.value = Math.min(1, pal.city * 1.6); };
/** Traffic that comes between the camera and the player's car turns into a screen-door ghost. */
export const ghosts = { uGhost: { value: 1 } };         // 0 = draw them solid (the mirror)
const ghostly = (sh) => {
  Object.assign(sh.uniforms, ghosts);
  sh.vertexShader = `varying float vSee; uniform float uGhost;
    #ifdef USE_INSTANCING
      attribute float aSee;
    #endif
    ` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vSee = 1.;
    #ifdef USE_INSTANCING
      vSee = mix(1., aSee, uGhost);
    #endif`);
  sh.fragmentShader = `varying float vSee;
    ` + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    if (vSee < .99) {
      vec2 g = mod(floor(gl_FragCoord.xy), 4.), h = floor(g / 2.); g = mod(g, 2.);
      float d = g.x * 2. + g.y * 3. - g.x * g.y * 4., e = h.x * 2. + h.y * 3. - h.x * h.y * 4.;     // 4x4 Bayer pattern
      if (vSee < (d * 4. + e + .5) / 16.) discard;
    }`);
};
const underLamps = (sh) => {
  Object.assign(sh.uniforms, sweep, passing);
  sh.fragmentShader = 'uniform float uRoll, uHead, uPass, uTown; uniform vec3 uSweep, uAmb, uSunCol, uWin, uMid; uniform sampler2D uNoise;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    // the sun and the lamps are already in the reflected surroundings: keep only a trace of their direct glint
    reflectedLight.directSpecular *= .04;
    #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect *= .02;
    #endif
    {
      vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      if (uPass > .01) {
        float c = cos(uHead), s = sin(uHead);
        vec2 q = vec2(rw.x * c - rw.z * s, rw.x * s + rw.z * c) / max(rw.y, .06) * 7.;       // metres beside and along the road, 7 m up
        float beside = abs(q.x), away = length(q); q.y += uRoll * .35;                      // slower than the road, or it flickers
        float n = textureLod(uNoise, q / vec2(18., 46.), 1.).g * .6 + textureLod(uNoise, q / vec2(5., 19.), 2.).b * .4;
        float wood = smoothstep(0., .07, n - .5 + (beside - 4.) * .05), wall = smoothstep(4.5, 5.2, beside + 3. * (step(.5, fract(q.y / 34.)) - .5));
        // windows, drawn out into streaks by the speed
        vec2 cell = vec2(q.x / .9, q.y / 13. + fract(sin(floor(q.x / .9) * 12.98) * 43758.5)), f = abs(fract(cell) - .5);
        float lit = step(.5, fract(sin(dot(floor(cell), vec2(12.98, 78.2))) * 43758.5)) * smoothstep(.4, .1, f.x) * smoothstep(.5, .1, f.y) * smoothstep(60., 15., away);
        float cover = mix(wood, wall, uTown), glassy = smoothstep(.25, .17, roughness) * (1. - metalness);
        vec3 there = mix((uAmb * .5 + uSunCol * .12) * vec3(.5, .62, .3) * (.5 + n), uAmb * .2 + uWin * lit * .5, uTown);
        float fr = mix(.05, .2, glassy) + .8 * pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 4.);
        vec3 seen = mix((uMid + uAmb) * (1.5 - rw.y) * (.35 + n) * glassy, there, cover) * fr * uPass;
        reflectedLight.indirectSpecular *= 1. - .65 * cover * uPass * (1. - roughness);
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= 1. - .8 * cover * uPass;
          reflectedLight.indirectSpecular += seen * material.clearcoat;
        #else
          reflectedLight.indirectSpecular += seen * smoothstep(.45, .2, roughness);
        #endif
      }
      if (rw.y > .05) {
        float c = cos(uHead), s = sin(uHead);
        vec2 r = vec2(rw.x * c - rw.z * s, rw.x * s + rw.z * c) / rw.y * 7.;       // metres on the plane the lamps hang in
        float side = step(0., r.x) - .5;
        float z = (r.y + uRoll) / 25. + side;
        float lamp = smoothstep(.09, .0, abs(fract(z) - .5)) * smoothstep(3.4, .4, abs(abs(r.x) - 3.4));
        reflectedLight.directSpecular += uSweep * lamp * 1.5;
      }
    }`);
};
const shiny = (opts, more, key = more ? 'fleet' : 'own') => {
  const m = new (opts.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)(opts);
  m.onBeforeCompile = (sh) => { underLamps(sh); more?.(sh); ghostly(sh); };
  m.customProgramCacheKey = () => key + !!opts.clearcoat;
  return m;
};

const lampColor = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const trimMat = shiny({ vertexColors: true, roughness: 0.5, metalness: 0.35, envMapIntensity: 0.9 });
const glassMat = shiny({ color: 0x07090c, roughness: 0.16, metalness: 0.1, envMapIntensity: 1.5 });
const metalMat = shiny({ vertexColors: true, roughness: 0.24, metalness: 1, envMapIntensity: 1.5 });
const headMat = new THREE.MeshBasicMaterial({ color: lampColor(0xfff4dc, 3) });
headMat.onBeforeCompile = ghostly;
export const tailMat = new THREE.MeshBasicMaterial({ color: lampColor(0xff1a12, 1.5) });
export const brakeMat = new THREE.MeshBasicMaterial({ color: lampColor(0xff2a1c, 6) });

/** The picture a model's textured parts use, if it has any. */
const skins = {};
const skinOf = (name, m) => (skins[name] ??= (() => {
  if (!m.body.attributes.uv) return trimMat;
  const map = new THREE.TextureLoader().load(new URL(`../../assets/cars/${name}.webp`, import.meta.url).href);
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 4;
  return shiny({ map, roughness: 0.42, metalness: 0.25, envMapIntensity: 0.9 });
})());

/* ---------- model files ---------- */
/**
 * uint32 header length, JSON header, then for all vertices int16 positions
 * (1/8 unit), int8 normals, uint8 linear colours, four values each, uint16 uv
 * if the header says so, then the indices. The body has a group per material; each wheel is centred on its hub.
 */
const files = {};
const loadModel = (name) => (files[name] ??= (async () => {
  const res = await fetch(new URL(`../../assets/cars/${name}.bin`, import.meta.url));
  if (!res.ok) throw new Error(`${name}.bin: ${res.status}`);
  const buf = await res.arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true), n = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const at = 4 + hl, V = n.verts;
  const raw = new Int16Array(buf, at, V * 4), pos = new Float32Array(V * 3), col = new Uint8Array(V * 4);
  const nor = new Int8Array(buf, at + V * 8, V * 4), rgb = new Uint8Array(buf, at + V * 12, V * 4);
  for (let i = 0; i < V; i++) {
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = raw[i * 4 + k] / 8; col[i * 4 + k] = rgb[i * 4 + k]; }
    col[i * 4 + 3] = 255;
  }
  const P = new THREE.BufferAttribute(pos, 3), N = new THREE.BufferAttribute(nor, 4, true), C = new THREE.BufferAttribute(col, 4, true);
  const index = new THREE.BufferAttribute(new (n.wide ? Uint32Array : Uint16Array)(buf, at + V * (n.uv ? 20 : 16), n.idx), 1);
  const U = n.uv && new THREE.BufferAttribute(new Uint16Array(buf, at + V * 16, V * 2), 2, true);
  const part = ({ start, count }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('color', C); if (U) g.setAttribute('uv', U);
    g.setIndex(new THREE.BufferAttribute(index.array.subarray(start, start + count), 1));
    return g;
  };
  const body = part(n.body);
  for (const [s, c, m] of n.body.groups) if (c) body.addGroup(s, c, m);
  // where its lamps are, for the glow around them
  const middle = (m) => {
    const g = n.body.groups.find((x) => x[2] === m); if (!g || !g[1]) return null;
    let x = 0, y = 0, z = 0; for (let i = g[0]; i < g[0] + g[1]; i++) { const v = body.index.array[i]; x += Math.abs(pos[v * 3]); y += pos[v * 3 + 1]; z += pos[v * 3 + 2]; }
    return { x: x / g[1], y: y / g[1], z: z / g[1] };
  };
  return { body, tail: middle(2), head: middle(3), wheels: n.wheels.map((w) => ({ ...w, geo: part(w) })) };
})());

const box = (w, h, l, x, y, z, hex, rx = 0) => tinted(placed(new THREE.BoxGeometry(w, h, l), x, y, z, rx), hex);

/* ---------- looks: what the garage sells (LOOKS in cars.js) ---------- */
const FINISHES = {
  metal: { roughness: 0.42, metalness: 0.55, clearcoat: 1, envMapIntensity: 1.25 },
  matte: { roughness: 0.78, metalness: 0.2, clearcoat: 0.02, envMapIntensity: 0.7 },
  candy: { roughness: 0.22, metalness: 0.8, clearcoat: 1, envMapIntensity: 1.8 },
  chrome: { roughness: 0.06, metalness: 1, clearcoat: 1, envMapIntensity: 2.6 },
};
const STRIPES = ['none', 'twin', 'wide', 'side', 'split', 'fade'];
/** Paint with a second colour laid over it in a pattern; `u` holds uStripe (which) and uSecond (colour). */
const striped = (u) => (sh) => {
  Object.assign(sh.uniforms, u);
  sh.vertexShader = 'varying vec3 vAt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = position;');
  sh.fragmentShader = 'uniform float uStripe; uniform vec3 uSecond; varying vec3 vAt;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    {
      float x = abs(vAt.x), s = 0.;
      if (uStripe < .5) s = 0.;
      else if (uStripe < 1.5) s = step(55., x) * step(x, 175.);
      else if (uStripe < 2.5) s = max(step(x, 190.), step(230., x) * step(x, 255.));
      else if (uStripe < 3.5) s = step(400., x) * max(step(300., vAt.y) * step(vAt.y, 365.), step(385., vAt.y) * step(vAt.y, 400.));
      else if (uStripe < 4.5) s = step(vAt.y, 395.);
      else s = smoothstep(500., -900., vAt.z);
      diffuseColor.rgb = mix(diffuseColor.rgb, uSecond, s);
    }`);
};
/** Wheels: whatever is not tyre takes the colour of the rims. */
const rimmed = (u) => (sh) => {
  Object.assign(sh.uniforms, u);
  sh.fragmentShader = 'uniform float uRimOn; uniform vec3 uRim;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { float l = dot(diffuseColor.rgb, vec3(.3, .6, .1)); diffuseColor.rgb = mix(diffuseColor.rgb, uRim * (.55 + .6 * l), uRimOn * smoothstep(.05, .14, l)); }`);
};
/** A spoiler to fit a deck `y` high whose rear edge is at `z`. */
const WINGS = {
  none: () => null,
  lip: (y, z) => concat([box(860, 26, 150, 0, y + 34, z + 90, 0x0b0b0d, 0.3), box(820, 50, 40, 0, y + 8, z + 110, 0x0b0b0d)]),
  gt: (y, z) => concat([
    box(1160, 26, 250, 0, y + 250, z + 110, 0x0b0b0d, 0.17), box(16, 170, 300, -580, y + 230, z + 110, 0x0b0b0d), box(16, 170, 300, 580, y + 230, z + 110, 0x0b0b0d),
    box(24, 330, 110, -300, y + 90, z + 160, 0x17171b), box(24, 330, 110, 300, y + 90, z + 160, 0x17171b),
  ]),
};
function deckHeight(geo, tail) {
  const p = geo.attributes.position; let y = 0;
  for (const i of geo.index.array) if (p.getZ(i) < tail + 300 && Math.abs(p.getX(i)) < 420) y = Math.max(y, p.getY(i));
  return y;
}

/* ---------- the player's car ---------- */
const own = {};
export const loadCar = (car) => (own[car.id] ??= loadModel(car.id).then((m) => {
  const second = { uStripe: { value: 0 }, uSecond: { value: new THREE.Color() } }, rims = { uRimOn: { value: 0 }, uRim: { value: new THREE.Color() } };
  const paint = shiny({ ...FINISHES.metal, color: car.color, clearcoatRoughness: 0.06 }, striped(second), 'paint');
  const wheelMat = shiny({ vertexColors: true, roughness: 0.4, metalness: 0.45, envMapIntensity: 1 }, rimmed(rims), 'rim');
  const body = new THREE.Mesh(m.body, [paint, trimMat, tailMat, headMat, glassMat, metalMat, skinOf(car.id, m)]);
  body.castShadow = true;
  m.body.computeBoundingBox();
  const tail = m.body.boundingBox.min.z, deck = deckHeight(m.body, tail);
  let wing = null;
  return {
    /** Put on a look: kind -> option, see LOOKS. */
    wear(look) {
      const of = (kind) => LOOKS[kind][look[kind]].v, color = of('paint') ?? car.color;
      paint.color.set(color);
      Object.assign(paint, FINISHES[of('finish')]);
      second.uStripe.value = STRIPES.indexOf(of('stripe'));
      const { r, g, b } = paint.color;
      second.uSecond.value.set(r * 0.3 + g * 0.6 + b * 0.1 > 0.3 ? 0x0a0a0d : 0xf0f0f0);
      rims.uRimOn.value = of('rim') === null ? 0 : 1; rims.uRim.value.set(of('rim') ?? 0);
      if (wing) { body.remove(wing); wing.geometry.dispose(); wing = null; }
      const geo = car.wing ? null : WINGS[of('wing')](deck, tail);
      if (geo) { wing = new THREE.Mesh(geo, trimMat); wing.castShadow = true; body.add(wing); }
    },
    body, tail, lamp: m.tail ?? { x: 400, y: 480 },
    wheels: m.wheels.map((w) => {
      const hub = new THREE.Group(), spin = new THREE.Mesh(w.geo, wheelMat);
      spin.castShadow = true;
      hub.add(spin); hub.position.set(w.x, w.y, w.z);
      return { hub, spin, front: w.front, r: w.r };
    }),
  };
}));

export function makePlayerCar() {
  const root = new THREE.Group(), sprung = new THREE.Group();      // the body rides on springs above wheels that stay on the road
  const shadow = blob(CAR.width, CAR.length);
  const glow = new THREE.Mesh(flat(), new THREE.MeshBasicMaterial({ map: spill(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));      // neon under the sills
  glow.scale.set(CAR.width * 1.75, 1, CAR.length * 1.35); glow.position.y = 7; glow.renderOrder = 3; glow.visible = false;
  root.add(sprung, shadow, glow);
  // nitro flames: two cones out the back, scaled by boost
  const flameMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uHot: { value: new THREE.Color() } },
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 uHot; varying float vY; void main(){ gl_FragColor = vec4(mix(uHot, vec3(2.5), smoothstep(.55, 0., vY)) * (1. - vY) * 1.6, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const flames = [-1, 1].map((s) => {
    const f = new THREE.Mesh(placed(new THREE.ConeGeometry(70, 1500, 12, 1, true), 0, 750, 0), flameMat);
    f.rotation.x = -Math.PI / 2; f.position.set(s * 300, 230, 0); f.layers.enable(0);
    sprung.add(f);
    return f;
  });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color() }, uT: shared.uT },
    vertexShader: 'varying vec3 vN, vV, vP; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vP = position; vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: `uniform vec3 uColor; uniform float uT; varying vec3 vN, vV, vP;
      void main(){ float rim = pow(max(1. - abs(dot(vN, vV)), 0.), 2.4); float band = pow(.5 + .5 * sin(vP.z * 9. - uT * 6.), 8.);
        gl_FragColor = vec4(uColor * (rim * .34 + band * .04), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  shell.scale.set(960, 780, 1750); shell.position.y = 380; shell.visible = false;
  root.add(shell);
  root.userData = { sprung, shadow, glow, flames, flameMat, shell, wheels: [], body: null };
  return root;
}

/** Swap the player's bodywork and wheels; everything else on the car stays. */
export function wearCar(root, car) {
  const u = root.userData;
  if (u.body) { u.sprung.remove(u.body); for (const w of u.wheels) root.remove(w.hub); }
  u.body = car.body; u.wheels = car.wheels; u.tail = car.tail; u.lamp = car.lamp;
  u.sprung.add(car.body);
  for (const w of car.wheels) root.add(w.hub);
  for (const f of u.flames) f.position.z = car.tail + 30;
}

/* ---------- the dark patch under a car, where no light gets ---------- */
let shadeMat = null;
function shade() {
  if (shadeMat) return shadeMat;
  const S = 64, c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  x.filter = 'blur(6px)'; x.fillStyle = '#000'; x.fillRect(12, 10, S - 24, S - 20);
  return (shadeMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.9 }));
}
/** Light on the road, brightest along the edge of the car. */
function spill() {
  const S = 128, c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  x.filter = 'blur(11px)'; x.fillStyle = '#fff'; x.fillRect(28, 20, S - 56, S - 40);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const flat = () => placed(new THREE.PlaneGeometry(1.42, 1.22), 0, 0, 0, -Math.PI / 2);
function blob(w, l) {
  const m = new THREE.Mesh(flat(), shade());
  m.scale.set(w, 1, l); m.position.y = 4; m.renderOrder = 2; m.layers.set(1);
  return m;
}

/* ---------- car carrier: ramp at the back, tractor in front ---------- */
function carrier() {
  const { len: L } = KINDS.ramp, W = 1500, g = [[], [], [], [], []], dark = 0x17181c, steel = 0x3c3f46;
  // deck: from the road at the tail up over the cab
  const rise = 1180, run = L * 0.7, a = Math.atan2(rise, run), len = Math.hypot(rise, run), zMid = -L / 2 + run / 2;
  for (const s of [-1, 1]) {
    g[0].push(placed(new THREE.BoxGeometry(70, 130, len), s * W * 0.48, rise / 2 + 60, zMid, -a));                       // painted side rails
    g[1].push(box(W * 0.34, 34, len, s * W * 0.25, rise / 2 + 50, zMid, steel, -a));                                    // two wheel tracks
    for (let i = 1; i < 4; i++) g[1].push(box(60, rise * (i / 4), 60, s * W * 0.44, (rise * i) / 8, -L / 2 + (run * i) / 4, dark));
    for (const z of [-L * 0.16, -L * 0.04, L * 0.34]) g[1].push(tinted(placed(new THREE.CylinderGeometry(230, 230, 200, 18), s * W * 0.41, 230, z, 0, 0, Math.PI / 2), 0x0c0c0e));
    g[2].push(placed(new THREE.BoxGeometry(150, 70, 30), s * W * 0.42, 330, -L * 0.2));
    g[3].push(placed(new THREE.BoxGeometry(200, 90, 20), s * W * 0.34, 420, L / 2 + 4));
  }
  for (let i = 0; i < 9; i++) { const f = (i + 0.5) / 9; g[1].push(box(W * 0.94, 26, 60, 0, rise * f + 66, -L / 2 + run * f, i % 2 ? 0xc9a400 : dark, -a)); }   // cross slats
  g[1].push(box(W * 0.8, 160, L * 0.75, 0, 300, L * 0.1, dark));
  g[0].push(placed(new THREE.BoxGeometry(W * 0.96, 1000, L * 0.2), 0, 760, L * 0.4));
  g[4].push(placed(new THREE.BoxGeometry(W * 0.86, 330, 30), 0, 950, L / 2 - 5), placed(new THREE.BoxGeometry(W * 0.98, 280, L * 0.1), 0, 950, L * 0.42));
  const parts = g.map((list) => concat(list.map((x) => (x.attributes.color ? x : tinted(x, 0xffffff)))));
  const counts = parts.map((x) => x.attributes.position.count), all = concat(parts);
  counts.reduce((at, n, m) => { all.addGroup(at, n, m); return at + n; }, 0);
  return all;
}

/** A garage car as one light, solid model with its wheels fixed on, for the rivals. */
async function solid(car) {
  const m = await loadModel(car.id + '-r'), pos = [], nor = [], col = [], uv = [], idx = [], out = new THREE.BufferGeometry();
  const add = (geo, from, count, dx = 0, dy = 0, dz = 0) => {
    const { position: P, normal: N, color: C, uv: U } = geo.attributes, seen = new Map();
    for (let i = from; i < from + count; i++) {
      const v = geo.index.getX(i);
      if (!seen.has(v)) { seen.set(v, pos.length / 3); pos.push(P.getX(v) + dx, P.getY(v) + dy, P.getZ(v) + dz); nor.push(N.getX(v), N.getY(v), N.getZ(v)); col.push(C.getX(v), C.getY(v), C.getZ(v)); if (U) uv.push(U.getX(v), U.getY(v)); }
      idx.push(seen.get(v));
    }
  };
  for (const g of m.body.groups) {
    const start = idx.length;
    add(m.body, g.start, g.count);
    if (g.materialIndex === 1) for (const w of m.wheels) add(w.geo, 0, w.geo.index.count, w.x, w.y, w.z);
    out.addGroup(start, idx.length - start, g.materialIndex);
  }
  for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]]) if (list.length) out.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  out.setIndex(idx);
  return { body: out, tail: m.tail, head: m.head, skin: skinOf(car.id, m) };
}

/* ---------- traffic and rivals ---------- */
const MAX = 36;
const RACER = { len: CAR.length, halfW: 0.265 };
const perCar = (sh, body) => {
  sh.vertexShader = 'attribute vec3 aPaint; attribute vec3 aLamp; varying vec3 vPaint, vLamp; varying float vSide;\n'
    + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPaint = aPaint; vLamp = aLamp; vSide = position.x;');
  sh.fragmentShader = 'varying vec3 vPaint, vLamp; varying float vSide;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + body);
};
const fleetPaint = shiny({ color: 0xffffff, roughness: 0.34, metalness: 0.4, envMapIntensity: 1.1 }, (sh) => perCar(sh, 'diffuseColor.rgb *= vPaint;'));
const fleetTail = new THREE.MeshBasicMaterial({ color: 0xffffff });
// local +x is the car's left; aLamp = braking, left blinker, right blinker
fleetTail.onBeforeCompile = (sh) => { ghostly(sh); perCar(sh, `diffuseColor.rgb = mix(vec3(1.3, .07, .04), vec3(5., .45, .25), vLamp.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(4., 1.5, .1), vSide > 0. ? vLamp.y : vLamp.z);`); };

export class Fleet {
  constructor(scene) {
    this.kinds = {};
    this.under = new THREE.InstancedMesh(flat(), shade(), MAX);
    this.under.frustumCulled = false; this.under.renderOrder = 2; this.under.layers.set(1); this.under.count = 0;
    scene.add(this.under);
    this.scene = scene;
    for (const kind of Object.keys(KINDS)) this.stock(kind, kind === 'ramp' ? Promise.resolve({ body: carrier(), tail: { x: 630, y: 330 }, head: { x: 510, y: 420 } }) : loadModel('t-' + kind).then((m) => ({ ...m, skin: skinOf('t-' + kind, m) })), MAX);
    this.m = new THREE.Matrix4(); this.c = new THREE.Color(); this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ';
  }
  /** Get a kind of car ready to be drawn, up to `max` of them. */
  async stock(kind, loading, max) {
    this.kinds[kind] = null;                               // on its way
    try {
      const model = await loading, geo = model.body;
      const paint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3), lamp = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      const see = new THREE.InstancedBufferAttribute(new Float32Array(max).fill(1), 1);
      geo.setAttribute('aPaint', paint); geo.setAttribute('aLamp', lamp); geo.setAttribute('aSee', see);
      const mesh = new THREE.InstancedMesh(geo, [fleetPaint, trimMat, fleetTail, headMat, glassMat, metalMat, model.skin ?? trimMat], max);
      mesh.castShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.scene.add(mesh);
      this.kinds[kind] = { mesh, max, paint, lamp, see, tail: model.tail ?? { x: 440, y: 470 }, head: model.head ?? { x: 480, y: 480 } };
    } catch (e) { console.warn('model', kind, e); }
  }
  /** The fleet's name for a rival's car; the model is fetched the first time. */
  racer(car) {
    const kind = 'r-' + car.id;
    if (!(kind in this.kinds)) this.stock(kind, solid(car), 7);
    return kind;
  }
  lamps(kind) { return this.kinds[kind] ?? { tail: { x: 440, y: 470 }, head: { x: 440, y: 470 } }; }
  begin() { for (const k of Object.values(this.kinds)) if (k) k.mesh.count = 0; this.under.count = 0; }
  /** @returns an Object3D posed like the car, to place lamps from (reused by the next call) */
  add(kind, x, y, z, rx, ry, rz, paint, brake, left, right, ground = y, see = 1, tilt = [0, 0]) {
    const k = this.kinds[kind], o = this.o;
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.setScalar(1); o.updateMatrix();
    if (!k || k.mesh.count >= k.max) return o;
    const i = k.mesh.count++;
    k.mesh.setMatrixAt(i, o.matrix);
    this.c.set(paint); k.paint.setXYZ(i, this.c.r, this.c.g, this.c.b); k.lamp.setXYZ(i, brake, left, right); k.see.setX(i, see);
    if (y - ground < 300 && this.under.count < MAX) {
      const { len, halfW } = KINDS[kind] ?? RACER;
      this.under.setMatrixAt(this.under.count++, this.m.compose(this.o.position.clone().setY(ground + 4), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt[0], ry, tilt[1], 'YXZ')), new THREE.Vector3(halfW * 4350, 1, len)));
    }
    return o;
  }
  end() {
    for (const k of Object.values(this.kinds)) if (k?.mesh.count) k.mesh.instanceMatrix.needsUpdate = k.paint.needsUpdate = k.lamp.needsUpdate = k.see.needsUpdate = true;
    this.under.instanceMatrix.needsUpdate = true;
  }
}

/* ---------- glows: every lamp that shines at the camera, in one draw ---------- */
export class Glows {
  constructor(scene, max = 260) {
    this.max = max; this.n = 0;
    const quad = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index; geo.attributes = { ...quad.attributes };
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);      // which way the lamp points; 0 = all round
    geo.setAttribute('aAt', this.at); geo.setAttribute('aCol', this.col); geo.setAttribute('aDir', this.dir);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, map: { value: softDot() }, uK: (this.strength = { value: 1 }) },
      vertexShader: `uniform float uK; attribute vec4 aAt; attribute vec3 aCol, aDir; varying vec2 vUv; varying vec3 vCol; uniform vec2 uFogRange;
        void main(){
          vec4 mv = viewMatrix * vec4(aAt.xyz, 1.);
          vCol = aCol * uK * smoothstep(500., 3400., -mv.z) * (1. - .8 * smoothstep(uFogRange.x, uFogRange.y, -mv.z)); vUv = uv;
          if (dot(aDir, aDir) > 0.) vCol *= smoothstep(-.1, .35, dot(aDir, normalize(cameraPosition - aAt.xyz)));
          mv.xy += position.xy * aAt.w * (1. + -mv.z / 60000.);
          mv.z += 260. + clamp((aAt.w - 600.) * 6., 0., 900.);  // in front of the lamp it belongs to, big ones clear of the road
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol * texture2D(map, vUv).a, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, size, r, g, b, dx = 0, dy = 0, dz = 0) {
    if (this.n >= this.max) return;
    this.at.setXYZW(this.n, x, y, z, size); this.dir.setXYZ(this.n, dx, dy, dz); this.col.setXYZ(this.n++, r, g, b);
  }
  /** Same, from a point in the space of a posed object. `way`: 1 = seen from the front, -1 = from behind, 0 = from anywhere. */
  on(o, x, y, z, size, r, g, b, way = 0) { const e = o.matrix.elements; V.set(x, y, z).applyMatrix4(o.matrix); this.add(V.x, V.y, V.z, size, r, g, b, e[8] * way, e[9] * way, e[10] * way); }
  end() { this.mesh.geometry.instanceCount = this.n; this.at.needsUpdate = this.col.needsUpdate = this.dir.needsUpdate = true; }
}
const V = new THREE.Vector3();
