// The circuit in the open country (`wild` in rumble.js): who stands where on the
// land (land.js, plants.js), the river and its fall, the stone viaduct where the
// road crosses over itself, lanterns, flags, camps, balloons and birds.

import * as THREE from 'three';
import { ROADW as U, SEG_R, clamp } from '../config.js';
import { path, ROWS, sample, rowForDz } from './path.js';
import { track } from '../track.js';
import { G, wrapDz } from '../game.js';
import { concat, placed, tinted, hash, shared, HEAD, FINISH } from './geo.js';
import { ROAD_TOP, WALL, LIGHT } from './road.js';
import { Many } from './props.js';
import { pal } from './atmos.js';
import { Land, LAND, survey, WATER, RIVER_W, STREAM } from './land.js';
import { Stand, plants } from './plants.js';

const box = (w, h, d, x, y, z, hex, rz = 0) => tinted(placed(new THREE.BoxGeometry(w, h, d), x, y, z, 0, 0, rz), hex);
const PLACE = 'varying float vDepth; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv; ';

/* ---------- sunbeams: through the crowns of the nearest trees, down to where their shadow lies ---------- */
class Shafts {
  constructor(parent, uniforms, max) {
    this.max = max; this.n = 0; this.strength = 1;
    const quad = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), geo = new THREE.InstancedBufferGeometry(); geo.index = quad.index; geo.attributes = { ...quad.attributes };
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.spot = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAt', this.at); geo.setAttribute('aSpot', this.spot);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...uniforms, uBeam: (this.power = { value: 0 }) },
      vertexShader: HEAD + LIGHT + `
        attribute vec4 aAt; attribute vec3 aSpot; uniform float uBeam; varying vec2 vUv; varying float vK, vOwn;
        void main(){
          // a sheet hung along the light, always turned flat to the eye
          vec3 top = aAt.xyz, mid = top - uSunDir * aAt.w * .5, see = normalize(mid - cameraPosition), wide = normalize(cross(uSunDir, see));
          vec3 w = top - uSunDir * aAt.w * (1. - position.y) + wide * position.x * (600. + 700. * aSpot.x) * (1.25 - .25 * position.y);
          vUv = vec2(position.x, position.y); vOwn = aSpot.x; vec4 mv = viewMatrix * vec4(w, 1.); vDepth = -mv.z;
          // strongest against the sun; gone under a cloud, in the lens and far away
          vK = uBeam * (.45 + .55 * pow(max(dot(see, uSunDir), 0.), 2.)) * smoothstep(.38, .8, clouds(aSpot.yz)) * smoothstep(1500., 6000., vDepth) * smoothstep(52000., 26000., vDepth);
          gl_Position = projectionMatrix * mv;
          // test depth as if nearer: it hangs in front of the leaves it came through
          vec4 n = projectionMatrix * (mv + vec4(0., 0., 1400., 0.)); if (n.w > 60.) gl_Position.z = n.z / n.w * gl_Position.w;
        }`,
      fragmentShader: HEAD + `
        varying vec2 vUv; varying float vK, vOwn;
        void main(){
          // split by the twigs it came through, and never quite still
          float rays = texture2D(uNoise, vec2(vUv.x * .16 + vOwn * 7., vOwn * 3. + uT * .012)).g * .65 + texture2D(uNoise, vec2(vUv.x * .5 + vOwn * 5., uT * .02)).b * .35;
          float a = smoothstep(.34, .64, rays) * smoothstep(1., .45, abs(vUv.x)) * smoothstep(0., .35, vUv.y) * smoothstep(1., .75, vUv.y);
          gl_FragColor = vec4(uSunCol * a * vK, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.layers.set(1); parent.add(this.mesh);
  }
  begin(power) { this.power.value = power * this.strength; this.n = 0; }
  /** From the crown of a tree at `p`, `tall` above the ground. */
  add(p, tall, tint, lat, seg) { if (this.n >= this.max) return; this.at.setXYZW(this.n, p.x, p.y + tall, p.z, tall / shared.uSunDir.value.y); this.spot.setXYZ(this.n++, tint, lat, seg); }
  end() { this.mesh.geometry.instanceCount = this.n; this.at.needsUpdate = this.spot.needsUpdate = true; }
}

/* ---------- cloth: the sun, or a lamp inside, shines through it ---------- */
/** `parts`: [geometry, colour, how much it waves, how it glows at night]. */
function cloth(parts) {
  const how = [];
  const geos = parts.map(([g, hex, wave, glow]) => { const s = g.index ? g.toNonIndexed() : g; for (let i = 0; i < s.attributes.position.count; i++) how.push(wave * s.attributes.uv.getX(i), glow); return tinted(s, hex); });
  const out = concat(geos); out.setAttribute('aHow', new THREE.Float32BufferAttribute(how, 2));
  return out;
}
const flag = (hex) => cloth([[placed(new THREE.CylinderGeometry(24, 30, 2000, 6), 0, 1000, 0), 0xd8d2c2, 0, 0], [placed(new THREE.PlaneGeometry(1050, 620, 10, 2), 525, 1660, 0).rotateY(-Math.PI / 2), hex, 1, 0]]);
function tent(hex) {
  const g = new THREE.BufferGeometry(), W = 750, L = 900, T = 1050, d = W * 0.18;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-W, 0, -L, 0, T, -L, 0, T, L, -W, 0, -L, 0, T, L, -W, 0, L, W, 0, -L, 0, T, L, 0, T, -L, W, 0, -L, W, 0, L, 0, T, L, -W, 0, -L, W, 0, -L, 0, T, -L, -W, 0, L, 0, T, L, -d, 0, L, W, 0, L, d, 0, L, 0, T, L], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(42), 2)); g.computeVertexNormals();
  return cloth([[g, hex, 0, 1]]);
}

/* ---------- the viaduct ----------
   Its own space: +z along the upper road, +x along the lower one, y = 0 the upper road, -H the lower. */
const SPAN = 10.9 * U, BROAD = 2 * (WALL + 0.13) * U;
function viaduct(H) {
  const s = new THREE.Shape(), foot = -H - 900;
  s.moveTo(-SPAN, foot); s.lineTo(-SPAN, -60); s.lineTo(SPAN, -60); s.lineTo(SPAN, foot); s.lineTo(-SPAN, foot);
  for (const [mid, half, top] of [[0, 2.75 * U, 780], [-5.35 * U, 2.15 * U, 1100], [5.35 * U, 2.15 * U, 1100]]) {      // over the road, over the river, over the meadow
    const o = new THREE.Path(), rise = Math.min(half * 0.8, H - top - 500), spring = -top - rise;
    o.moveTo(mid - half, foot + 50); for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 - i / 24); o.lineTo(mid + Math.cos(a) * half, spring + Math.sin(a) * rise); }
    o.lineTo(mid + half, foot + 50); s.holes.push(o);
  }
  const body = new THREE.ExtrudeGeometry(s, { depth: BROAD, bevelEnabled: false }).translate(0, 0, -BROAD / 2).rotateY(-Math.PI / 2);      // drawn along x, turned to run along z
  const parts = [body];
  for (const e of [-1, 1]) {
    parts.push(placed(new THREE.BoxGeometry(260, 190, 2 * SPAN), e * (BROAD / 2 + 40), -150, 0));                       // the ledge
    for (const z of [-3, 3, -7.75, 7.75]) parts.push(placed(new THREE.BoxGeometry(560, H + 500, 0.42 * U), e * (BROAD / 2 + 60), -H / 2 - 520, z * U));      // buttresses
  }
  return concat(parts);
}

export class Wild {
  constructor(scene, quality, road) {
    const g = this.group = new THREE.Group(); scene.add(g);
    this.track = null; this.reach = quality.lightsOnly ? 44 : quality.shadow ? 62 : 34;          // rows ahead that get grass
    const u = this.uniforms = {
      ...shared, uCar: road.uCar, uChaser: road.uChaser, uSand: road.uSand, uPetals: road.uPetals, uSnow: road.uSnow, uCity: road.uCity, uLampsOn: { value: 1 }, uLow: { value: pal.low }, uMid: { value: pal.mid },
      uMist: { value: 0 }, uHere: { value: 0 }, uFall: { value: 0 }, uTall: { value: 1 },
    };
    const make = (vertexShader, fragmentShader, more) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader: LAND + fragmentShader, ...more });
    const thin = { transparent: true, depthWrite: false, side: THREE.DoubleSide };
    this.ground = new Land(g, u);
    this.plants = plants(g, u, quality.lightsOnly ? 0.75 : quality.shadow ? 1 : 0.55);
    this.shafts = new Shafts(g, u, quality.lightsOnly ? 24 : quality.shadow ? 40 : 10);

    /* boulders */
    const lump = new THREE.IcosahedronGeometry(1, 5), P = lump.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)], k = 0.72 + 0.2 * Math.sin(x * 3.1 + z * 2.2) * Math.cos(y * 2.7) + 0.13 * Math.abs(Math.sin(x * 6.3 - y * 5.1)) + 0.1 * Math.abs(Math.sin(z * 8.7 + y * 3));
      P.setXYZ(i, x * 500 * k, y * 390 * k, z * 560 * k);
    }
    lump.computeVertexNormals();
    const boulder = make('attribute vec3 aSpot; varying vec3 vN, vW, vSpot, vP; varying float vDepth; void main(){ vSpot = aSpot; vP = position; vN = mat3(instanceMatrix) * normal; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xyz; vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }', `
      varying vec3 vN, vW, vSpot, vP; uniform float uSnow;
      void main(){
        vec3 N = normalize(vN), B, c = stone(vP.xy / 1500. + vP.z / 1900. + vSpot.z * .137, N, B);
        c = mix(c, vec3(.075, .11, .025), smoothstep(.45, .8, N.y + texture2D(uNoise, vP.xz / 1400.).g * .5 - .15) * .8 * (1. - max(uLava, max(uSand, uSnow))));          // moss
        c = mix(c, vec3(.6, .68, .74), uSnow * smoothstep(.25, .5, N.y + texture2D(uNoise, vP.xz / 1400.).g * .5 - .2));
        gl_FragColor = vec4(mist(c * lit(B, vSpot.yz, .45 + .55 * smoothstep(-260., 220., vP.y)), vW.y - uHere, vSpot.yz), 1.);
        ${FINISH}
      }`);
    this.rocks = new Stand(g, lump, boulder, 150);
    // basalt: a bunch of six-sided columns, broken off at different heights
    this.spires = new Stand(g, concat(Array.from({ length: 13 }, (_, i) => {
      const a = i * 2.39996, r = 165 * Math.sqrt(i), h = 2900 * (1 - 0.052 * i) * (0.55 + 0.6 * hash(i * 5 + 2)), col = new THREE.CylinderGeometry(150, 158, h, 6).toNonIndexed(); col.computeVertexNormals();
      return placed(col, Math.cos(a) * r, h / 2 - 300, Math.sin(a) * r);
    })), boulder, 110);

    /* water: aAt = lat, seg, and 0 at the bank .. 1 in the middle */
    const water = this.water = make('attribute vec3 aAt; varying vec3 vAt, vW; ' + PLACE + 'vAt = aAt; vW = w.xyz; }', `
      varying vec3 vAt, vW; uniform float uFall;
      void main(){
        vec2 at = vAt.xy, p = vec2(at.x * .55, at.y / 8.); vec3 V = normalize(cameraPosition - vW); float edge = vAt.z;
        vec4 a = texture2D(uNoise, p + vec2(0., uT * .11)), b = texture2D(uNoise, p * vec2(2.3, 2.) + vec2(uT * .03, uT * .19)), c = texture2D(uNoise, vec2(p.x * .23, at.y / 32. + uT * .03));
        vec3 N = normalize(vec3((a.a + b.a - 1.) * .42, 1., (a.g + b.g - 1.) * .42)), R = reflect(-V, N);
        if (uLava > .5) {                       // lava: dark plates drift apart, white-hot where it is free
          vec4 q = texture2D(uNoise, vec2(at.x * .42, at.y / 13. + uT * .045)), r = texture2D(uNoise, vec2(at.x * 1.1 + uT * .01, at.y / 5. + uT * .07));
          float gap = abs(q.g - q.b) + .25 * abs(r.g - r.b), hot = smoothstep(.17, .015, gap) + .55 * smoothstep(.3, 0., edge) * r.r + .8 * smoothstep(12., 0., uFall - at.y) * step(at.y, uFall + 1.);
          hot = clamp(hot, 0., 1.);
          vec3 lava = mix(vec3(.09, .018, .008) * (.6 + .8 * r.g), mix(vec3(1.7, .2, .015), vec3(4.2, 1.7, .32), hot * hot), smoothstep(.04, .5, hot));
          gl_FragColor = vec4(mist(lava, 0., at), smoothstep(0., .05, edge));
          ${FINISH}
          return;
        }
        float fres = .03 + .97 * pow(1. - clamp(dot(N, V), 0., 1.), 4.);
        vec3 sky = mix(uLow, uMid, smoothstep(0., .35, R.y)) * mix(.8, 1., uDay);
        sky = mix(sky, uAmb * vec3(.12, .2, .07), smoothstep(.3, .1, R.y + (c.g - .5) * .2) * .75);              // the trees on the far bank
        vec3 col = mix(vec3(.012, .06, .055) * (uAmb * 2. + uSunCol * .8), sky, fres);
        col += uSunCol * pow(max(dot(N, normalize(V + uSunDir)), 0.), 220.) * mix(1.6, 3.5, uDay);
        float foam = smoothstep(.56, .68, b.g * .6 + a.r * .25 + .28 * smoothstep(.32, .04, edge) + .5 * smoothstep(10., 0., uFall - at.y) * step(at.y, uFall + 1.));
        col = mix(col, (uAmb * 1.7 + uSunCol * .75) * vec3(.85, .92, .95), foam * .75);
        gl_FragColor = vec4(mist(col, 0., at), clamp(smoothstep(0., .1, edge) * (.42 + .4 * smoothstep(.1, .8, edge) + fres + foam), 0., .97));
        ${FINISH}
      }`, thin);
    const RL = this.lines = 7, geo = new THREE.BufferGeometry(), idx = [];
    for (const name of ['position', 'aAt']) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(ROWS * RL * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < ROWS - 1; i++) for (let k = 0; k < RL - 1; k++) { const a = i * RL + k; idx.push(a, a + 1, a + RL + 1, a, a + RL + 1, a + RL); }
    geo.setIndex(idx); this.river = new THREE.Mesh(geo, water); this.river.renderOrder = 1;
    const sheet = new THREE.PlaneGeometry(2.7 * U, 4700, 10, 12), F = sheet.attributes.position;
    for (let i = 0; i < F.count; i++) F.setZ(i, 170 + 90 * Math.cos(F.getX(i) / 700) - 560 * ((F.getY(i) + 2350) / 4700) ** 1.4);      // it leans on the rock
    this.fall = new THREE.Mesh(sheet, make('varying vec2 vUv; ' + PLACE + 'vUv = uv; }', `
      varying vec2 vUv;
      void main(){
        vec4 a = texture2D(uNoise, vec2(vUv.x * 1.7, vUv.y * .5 + uT * .62)), b = texture2D(uNoise, vec2(vUv.x * 4.3, vUv.y * .8 + uT * .95));
        float s = a.g * .55 + b.b * .45, edge = smoothstep(0., .16, vUv.x + (a.b - .5) * .16) * smoothstep(1., .84, vUv.x + (b.g - .5) * .16);
        vec3 c = mix(vec3(.2, .36, .38), vec3(.93, .97, 1.), smoothstep(.36, .62, s + .3 * smoothstep(.3, 0., vUv.y))) * (uAmb * mix(1.7, 1.1, uDay) + uSunCol * mix(.75, .42, uDay));
        if (uLava > .5) {                       // lava comes down slowly, in strands that run together lower down
          float y = vUv.y, x = vUv.x + (texture2D(uNoise, vec2(.3, y * .5)).g - .5) * .22, strand = 0.;
          a = texture2D(uNoise, vec2(vUv.x * 1.3, y * .4 + uT * .13)); b = texture2D(uNoise, vec2(vUv.x * 3.7, y * .7 + uT * .19));
          for (int i = 0; i < 4; i++) { float f = float(i), wide = .03 + .035 * mod(f * 1.7, 1.) + .17 * (1. - y) * (1. - y); strand = max(strand, smoothstep(wide, wide * .35, abs(x - mix(.5, .16 + f * .22, .35 + .65 * y) + (a.b - .5) * .08)) * smoothstep(1. - .07 * mod(f * 2.3, 1.7), .8, y)); }
          float hot = smoothstep(.36, .62, a.g * .55 + b.b * .45);
          gl_FragColor = vec4(mix(vec3(.55, .045, .006), vec3(3., .95, .13), hot * strand), strand);
          ${FINISH}
          return;
        }
        gl_FragColor = vec4(c, edge * (.72 + .28 * smoothstep(.35, .6, s)) * smoothstep(1., .96, vUv.y));
        ${FINISH}
      }`, thin)); this.fall.renderOrder = 2;
    for (const m of [this.river, this.fall]) { m.frustumCulled = false; g.add(m); }

    /* lanterns, flags, camps */
    const wood = new THREE.MeshLambertMaterial({ vertexColors: true }), DARK = 0x1d1a17, TIMBER = 0x4d3823;
    this.posts = new Many(g, concat([box(110, 2450, 110, 0, 1225, 0, TIMBER), box(640, 80, 80, 250, 2330, 0, TIMBER), box(60, 520, 60, 170, 2120, 0, TIMBER, -0.8), box(240, 40, 240, 500, 2230, 0, DARK), box(190, 36, 190, 500, 1880, 0, DARK),
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(22, 330, 22, 500 + a * 84, 2055, b * 84, DARK)))]), wood, 24);
    this.lights = new Many(g, placed(new THREE.BoxGeometry(130, 270, 130), 500, 2050, 0), this.flame = new THREE.MeshBasicMaterial(), 24);
    const fabric = make(`
      attribute vec2 aHow; attribute vec3 color; varying vec3 vN, vW, vC; varying float vGlow, vDepth; uniform float uT;
      void main(){
        vC = color; vGlow = aHow.y; vec3 p = position; float ph = instanceMatrix[3][2] * .001, k = aHow.x, s = uT * 7. - k * 5. + ph;
        p.x += k * 150. * sin(s); p.y -= k * k * 90.;
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vW = w.xyz; vN = mat3(modelMatrix) * mat3(instanceMatrix) * normalize(normal + vec3(0., 0., k * .55 * cos(s)));
        vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
      }`, `
      varying vec3 vN, vW, vC; varying float vGlow;
      void main(){
        vec3 N = normalize(vN); if (dot(N, vW - cameraPosition) > 0.) N = -N;
        vec3 l = uAmb * 1.5 + uSunCol * (max(dot(N, uSunDir), 0.) * 1.1 + max(dot(-N, uSunDir), 0.) * .75);
        l += (1. - uDay) * (uLamp * .16 + vGlow * vec3(2.1, 1.05, .38) * (.85 + .15 * sin(uT * 9.)));
        gl_FragColor = vec4(vC * (.85 + .3 * texture2D(uNoise, vW.xy / 900.).g) * l, 1.);
        ${FINISH}
      }`, { side: THREE.DoubleSide });
    this.tents = [0xd9772b, 0x3f8f7a].map((hex) => new Many(g, tent(hex), fabric, 5));
    this.fires = new Many(g, concat([0, 1, 2, 3, 4].map((i) => tinted(placed(new THREE.CylinderGeometry(40, 46, 520, 6), 0, 150, 0, 0.95, i * 1.257), 0x2c1d12))), wood, 5);

    /* the crossing */
    this.cross = new THREE.Group(); g.add(this.cross);
    this.flags = [0xe0382c, 0xf2b01e, 0xf4f1e6, 0x1f7fc4].map((hex) => new Many(this.cross, flag(hex), fabric, 6));
    this.masonry = make('varying vec3 vN, vP, vL; ' + PLACE + 'vP = position; vL = normal; vN = mat3(modelMatrix) * normal; }', `
      varying vec3 vN, vP, vL; uniform float uTall;
      float hash1(float n){ return fract(sin(n * 91.345) * 47453.545); }
      void main(){
        vec3 N = normalize(vN), F = abs(vL); vec2 q = F.y > .7 ? vP.xz : vec2(F.x > F.z ? vP.z : vP.x, vP.y);
        float row = floor(q.y / 215.); vec2 b = vec2(q.x / 470. + .5 * mod(row, 2.) + hash1(row) * .3, q.y / 215.), f = fract(b), id = floor(b), w = fwidth(b);
        float joint = smoothstep(.0, .045 + w.x, min(f.x, 1. - f.x)) * smoothstep(0., .09 + w.y, min(f.y, 1. - f.y)), near = smoothstep(.6, .15, max(w.x, w.y));      // blocks too small to see melt into one tone
        vec4 n = texture2D(uNoise, q / 1700.), m = texture2D(uNoise, q / 9000.);
        vec3 c = mix(vec3(.25, .225, .185), vec3(.43, .39, .32), mix(.5, hash1(id.x * 7.3 + id.y * 31.), near) * .7 + n.g * .4) * mix(1., .45 + .55 * joint, near);
        N = normalize(N + (vec3(n.g, n.b, n.r) - .5) * .35 * near);
        c = mix(c, vec3(.1, .13, .04), smoothstep(.52, .7, m.g + .2 * n.g) * .55);                    // moss and damp
        vec3 l = uAmb * (.6 + .4 * N.y) * (1. + .5 * uDay) + uSunCol * max(dot(N, uSunDir), 0.) * mix(.55, 1.1, uDay) + uSunCol * .22 * uDay * max(-N.y, 0.);      // the meadow lights the arches from below
        l += (1. - uDay) * uLamp * .55 * exp(-pow(length(vec2(vP.z, vP.y + uTall - 1900.)) / 5200., 2.));          // lanterns under the arch
        gl_FragColor = vec4(mist(c * l, vP.y + uTall, vec2(0.)), 1.);
        ${FINISH}
      }`);
    this.asphalt = make('varying vec3 vP; ' + PLACE + 'vP = position; }', `
      varying vec3 vP;
      void main(){                                      // the lower road, as it looks from the bridge
        float x = abs(vP.z) / ${U}., s = vP.x / ${SEG_R}.; vec4 n = texture2D(uNoise, vec2(vP.z / 1200., s * .5)), b = texture2D(uNoise, vec2(vP.z / 7000., s / 24.));
        vec3 c = vec3(.075, .075, .08) * (.7 + .5 * n.r) * (.75 + .5 * b.g);
        c = mix(c, vec3(.6), .8 * max(smoothstep(.03, .015, abs(x - .335)) * step(fract(s / 8.), .36), smoothstep(.03, .015, abs(x - 1.025))));
        c = mix(c, mix(vec3(.6, .05, .04), vec3(.7), step(.5, fract(s / 5.))), step(1.06, x) * step(x, 1.22));
        c = mix(c, vec3(.3, .28, .25) * (.5 + n.g), step(1.56, x));
        gl_FragColor = vec4(c * lit(vec3(0., 1., 0.), vec2(3., s), 1.), 1.);
        ${FINISH}
      }`);
    this.build(5040);
    this.volcano(g, u);

    /* far off: balloons and birds; they hang on the horizon like the mountains */
    this.far = new THREE.Group(); g.add(this.far);
    const outline = new THREE.SplineCurve([[60, -1500], [230, -1430], [560, -900], [1050, -150], [1330, 520], [1290, 1080], [900, 1620], [380, 1860], [0, 1900]].map((p) => new THREE.Vector2(...p)));
    const ball = concat([new THREE.LatheGeometry(outline.getPoints(16), 24), placed(new THREE.BoxGeometry(330, 260, 330), 0, -2050, 0)]);
    this.balloons = new THREE.InstancedMesh(ball, make('varying vec3 vN, vP; varying float vId, vDepth; uniform float uT; void main(){ vId = float(gl_InstanceID); vP = position; vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); w.y += 500. * sin(uT * .13 + vId); vDepth = 0.; gl_Position = projectionMatrix * viewMatrix * w; }', `
      varying vec3 vN, vP; varying float vId;
      void main(){
        vec3 N = normalize(vN), tint = .5 + .5 * cos(6.2832 * (vId * .37 + vec3(0., .33, .62))); float silk = step(-1600., vP.y);
        vec3 c = mix(tint * tint, vec3(.86, .82, .7), mod(floor(atan(vP.z, vP.x) / 6.2832 * 12. + 12.), 2.));
        c = mix(c, vec3(.75, .1, .06), step(abs(vP.y - 560.), 150.)); c = mix(vec3(.16, .09, .04), c, silk);
        vec3 l = uAmb * 1.5 + uSunCol * (max(dot(N, uSunDir), 0.) + .3 * max(-dot(N, uSunDir), 0.));
        l += (1. - uDay) * silk * vec3(1.9, .85, .28) * (.22 + .9 * smoothstep(.55, .95, sin(uT * .8 + vId * 2.1))) * smoothstep(1900., -1500., vP.y);      // the burner, now and then
        gl_FragColor = vec4(mix(c * l, uFog, .28), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, { side: THREE.DoubleSide }), 7);
    const o = new THREE.Object3D();
    [-0.42, 0.24, 0.75, 1.9, -1.35, 2.9, -2.3].forEach((a, i) => { const d = 62000 + 26000 * hash(i + 3); o.position.set(-Math.sin(a) * d, 9000 + 13000 * hash(i + 21), Math.cos(a) * d); o.rotation.y = i; o.scale.setScalar(1.5 + 0.7 * hash(i + 40)); o.updateMatrix(); this.balloons.setMatrixAt(i, o.matrix); });
    const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 190, 0, 0, -170, 330, 0, 20, 330, 0, 20, 0, 0, -170, 760, 0, -150, 0, 0, 190, -330, 0, 20, 0, 0, -170, -330, 0, 20, -760, 0, -150, 0, 0, -170, -60, 0, 260, 60, 0, 260, 0, 0, -330], 3));
    this.birds = new THREE.InstancedMesh(wing, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: u,
      vertexShader: 'uniform float uT; void main(){ vec3 p = position; float id = float(gl_InstanceID), beat = sin(uT * (7. + mod(id, 3.)) + id * 1.7) * step(-.3, sin(uT * .5 + id * .4)); p.y += abs(p.x) * (.12 + .62 * beat); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }',      // a few beats, then they glide
      fragmentShader: 'uniform vec3 uFog; void main(){ gl_FragColor = vec4(mix(vec3(.02, .022, .03), uFog, .25), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }), 22);
    o.rotation.y = 0;
    for (let i = 0; i < 22; i++) { const flock = i < 13 ? 0 : 1, k = flock ? i - 13 : i, rank = Math.ceil(k / 2); o.position.set((k % 2 ? 1 : -1) * rank * 900 + 300 * hash(i), 300 * hash(i + 50) + flock * 3500, -rank * 850 - flock * 9000); o.scale.setScalar(0.9 + 0.3 * hash(i + 70)); o.updateMatrix(); this.birds.setMatrixAt(i, o.matrix); }
    const grown = new Set([...Object.values(this.plants), this.rocks, this.spires].map((s) => s.mesh));
    this.rest = g.children.filter((m) => !grown.has(m)); this.sown = false;      // all that belongs to the circuits only
    for (const m of [this.balloons, this.birds]) { m.frustumCulled = false; this.far.add(m); }
    this.near = new THREE.InstancedMesh(ball, this.balloons.material, 1); this.near.setMatrixAt(0, new THREE.Matrix4()); this.near.frustumCulled = false; this.near.scale.setScalar(1.25); g.add(this.near);      // the one that brings the golden box
  }

  /** The mountain itself on the horizon, drawn on one upright sheet: the cone with its streams, the fountain and the smoke lit from below. */
  volcano(g, u) {
    const W = 150000, T = 62000;
    this.cone = new THREE.Mesh(new THREE.PlaneGeometry(W, T).translate(0, T / 2 - 5000, 0).rotateY(Math.PI), new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `
        uniform sampler2D uNoise; uniform float uT; uniform vec3 uFog, uAmb; varying vec2 vUv;
        void main(){
          float x = (vUv.x - .5) * 2., y = vUv.y, rough = texture2D(uNoise, vec2(x * 1.6, y * 2.4)).g - .5;
          const float RIM = .43;
          float k = clamp(1. - y / RIM, 0., 1.), wide = .085 + .8 * pow(k, 1.55) + rough * .05 * (1. - k * .5);
          float cone = smoothstep(.006, -.006, abs(x) - wide) * step(y, RIM + rough * .03 + .02 * abs(x / .085) );
          vec4 n = texture2D(uNoise, vec2(x * 3.1 / (wide + .3), y * 1.7)), m = texture2D(uNoise, vec2(x * 9., y * 5.));
          vec3 rock = mix(vec3(.02, .013, .014), vec3(.085, .055, .05), n.g * .7 + m.r * .3) * (.7 + uAmb * 1.6);
          rock += vec3(.5, .1, .02) * smoothstep(.3, 0., k) * .35;
          // streams from the rim down, wandering
          float run = 0.;
          for (int i = 0; i < 4; i++) { float f = float(i), at = (f - 1.4) * .33 * wide + .05 * sin(y * 19. + f * 2.3) * (1. - y) + (m.b - .5) * .02; run += smoothstep(.013 + .012 * k, .002, abs(x - at)) * smoothstep(.02 + .1 * f, .2 + .06 * f, y); }
          rock += vec3(3., .7, .08) * run * (.6 + .4 * texture2D(uNoise, vec2(x * 4., y * 3. + uT * .02)).g);
          rock = mix(rock, uFog, smoothstep(.75, 1., k) * .95 + .12);
          // smoke rolling out and up, red underneath
          float up = max(y - RIM, 0.), drift = x + up * .55, reach = .07 + up * .72;
          float puff = texture2D(uNoise, vec2(drift * 1.5, up * 1.7 - uT * .012)).g * .6 + texture2D(uNoise, vec2(drift * 3.7 + .3, up * 4.1 - uT * .03)).b * .4;
          float smoke = smoothstep(reach, reach * .35, abs(drift) + (puff - .5) * .22) * smoothstep(1., .72, y) * step(RIM - .01, y) * smoothstep(.3, .52, puff + .22);
          vec3 ash = mix(vec3(.035, .024, .026), vec3(.17, .11, .1), smoothstep(.35, .7, puff)) + vec3(1.5, .34, .06) * exp(-up * 9.) * (.45 + puff);
          // the fountain
          float jet = smoothstep(.055, .0, abs(x + .006 * sin(uT * 3.)) - up * .16) * smoothstep(.17 + .03 * sin(uT * 2.1), .0, up) * step(RIM - .015, y) * smoothstep(.32, .6, texture2D(uNoise, vec2(x * 9., up * 4. - uT * .5)).g + .22 * exp(-up * 14.));
          vec3 c = mix(ash, rock, cone); float a = max(cone * smoothstep(0., .07, y), smoke * .92);
          c = mix(c, vec3(4.2, 1.35, .2), jet * (1. - cone)); a = max(a, jet);
          float halo = exp(-length(vec2(x * 1.1, y - RIM - .03)) * 6.5) * smoothstep(1., .75, y);
          c = c * a + vec3(1.1, .24, .04) * halo * (1. - cone * .8); a = max(a, halo * .35);
          gl_FragColor = vec4(c / max(a, .001), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.cone.frustumCulled = false; this.cone.renderOrder = -93; g.add(this.cone);
  }

  /** The crossing for a road this high above the other. */
  build(H) {
    if (this.tall === H) return;
    this.tall = this.uniforms.uTall.value = H;
    for (const m of this.stones ?? []) { this.cross.remove(m); m.geometry.dispose(); }
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; this.cross.add(m); return m; }, long = 60 * U, wide = RIVER_W + 0.55;
    this.arches = add(viaduct(H), this.masonry);
    // from below it needs its own parapets, and from above the road and the river underneath
    this.parapets = add(concat([-1, 1].map((s) => placed(new THREE.BoxGeometry(230, 460, 2 * SPAN), s * (BROAD / 2 - 90), 170, 0))), this.masonry);
    this.arches.castShadow = this.parapets.castShadow = true;
    this.lower = add(new THREE.PlaneGeometry(long, 3.36 * U).rotateX(-Math.PI / 2).translate(0, ROAD_TOP - H, 0), this.asphalt);
    const stream = new THREE.PlaneGeometry(long, 2 * wide * U, 60, 6).rotateX(-Math.PI / 2), P = stream.attributes.position, at = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) at.set([P.getZ(i) / U, 1000 + P.getX(i) / SEG_R, 1 - Math.abs(P.getZ(i)) / U / wide], i * 3);
    stream.setAttribute('aAt', new THREE.BufferAttribute(at, 3));
    this.stream = add(stream.translate(0, WATER - H, -STREAM * U), this.water); this.stream.renderOrder = 1;
    this.stones = [this.arches, this.parapets, this.lower, this.stream];
    for (const f of this.flags) f.mesh.count = 0;
    let i = 0; for (const s of [-1, 1]) for (let z = -8; z <= 8; z += 3.2) this.flags[i++ % 4].add({ x: s * (BROAD / 2 - 40), y: 40, z: z * U }, s * 0.35);
    for (const f of this.flags) f.mesh.instanceMatrix.needsUpdate = true;
  }

  /** What grows and lies where, once per track. */
  plant() {
    const L = this.land = survey(track), W = track.wild, S = track.segments, n = S.length, all = this.list = S.map(() => []);
    if (L.clear) this.build(L.clear);
    /** Is there room at this place, `room` lane units round it? */
    const free = (seg, lat, room) => {
      const s = S[seg], u = Math.abs(lat), side = Math.sign(lat), wet = side === L.side;
      return !(s.tunnel && u < 2.2) && !(s.cut?.side === side && u < 3.45 + Math.max(room, 0)) && !(wet && Math.abs(u - L.river(seg)) < RIVER_W + 0.3 + room) && L.gap(seg, W.over) > 46 && !(L.gap(seg, W.under) < 13 && u > 1.7)
        && u + room < L.reach(seg, lat) - 0.3 && !(wet && seg > W.river.to - 3 && seg < W.river.to + 8 && u < 8) && !W.camps.some((c) => L.gap(seg, c.seg) < 9 && Math.abs(lat - c.lat) < 1.5);
    };
    const flat = (seg, lat) => Math.abs(L.at(seg, lat * 1.12) - L.at(seg, lat * 0.88)) < 1100 * Math.abs(lat) * 0.24 && Math.abs(L.at(seg + 1, lat) - L.at(seg - 1, lat)) < 1100;
    const put = (kind, seg, lat, k, y) => { const r = (m) => hash(seg * m + Math.round(lat * 100)), f = r(13) * 0.98; all[seg].push({ kind, lat, f, k, y: y ?? L.at(seg + f, lat), yaw: r(5) * 6.283, tint: r(3) }); };
    for (let i = 0; i < n; i++) {
      for (const side of W.lava ? [-1, 1] : []) {           // the volcano: columns in groups, burnt trunks, stones everywhere
        const r = (m) => hash(i * m + side), group = Math.sin((i / n) * 6.283 * 11 + side * 1.9), inner = clamp((S[i].curve * side) / 4, 0, 1);
        const far = side * (3.6 + 8 * r(19) ** 1.4), near = side * (2.7 + 3.4 * r(31));
        if (group > 0.15 && r(11) < 0.42 * (1 - 0.75 * inner) && free(i, far, 0.4)) put('spire', i, far, 0.55 + 1.1 * r(29) ** 1.7);
        if (group < 0.3 && r(17) < 0.09 && free(i, near, 0.3)) put('snag', i, near, 0.7 + 0.7 * r(41));
        if (r(73) < 0.26 && free(i, near, 0.1)) put('rock', i, near, 0.3 + 1.5 * r(79) ** 2.4);
      }
      for (const side of W.lava ? [] : [-1, 1]) {
        const r = (m) => hash(i * m + side);
        // forest and clearings take turns; the inside of a bend stays open, one looks through there
        const turn = (i / n) * 6.283, wood = 0.5 + 0.5 * Math.sin(turn * 9 + side * 1.4) * Math.cos(turn * 5 + side), inner = clamp((S[i].curve * side) / 4, 0, 1);
        for (let k = 0; k < 3; k++) {
          const near = k === 0, u = near ? 3 + 1.5 * r(17) : 4.4 + 9 * r(19 + 4 * k), lat = side * u;
          if (r(11 + 90 * k) > (near ? 0.2 * (1 - inner) * (0.4 + wood) : 0.18 + 0.4 * wood - (u < 7 ? 0.3 * inner : 0)) || !free(i, lat, 0.45)) continue;
          const kind = r(23 + 14 * k) < 0.35 + 0.55 * wood ? 'fir' : 'broad';
          put(kind, i, lat, (kind === 'fir' ? 0.95 : 0.85) + 0.85 * r(29 + 6 * k) ** 1.6 + (near ? 0 : 0.35));
        }
        const low = (kind, lat, room, k) => { if (free(i, lat, room) && (kind === 'rock' || flat(i, lat))) put(kind, i, lat, k); };
        if (r(37) < 0.2) low('bush', side * (2.3 + 3.2 * r(31)), 0.1, 0.7 + 0.8 * r(41));
        low(r(47) < 0.3 ? 'bloom' : 'grass', side * (1.95 + 0.5 * r(43)), -0.2, 0.75 + 0.45 * r(53));
        low(r(61) < 0.42 ? 'bloom' : 'grass', side * (2.7 + 2.2 * r(59)), -0.2, 0.9 + 0.7 * r(67));
        if (r(73) < 0.07) low('rock', side * (2.5 + 5 * r(71)), 0.1, 0.5 + 1.6 * r(79) ** 2);
      }
      const mid = L.river(i);
      if (mid < 9 && hash(i * 83) < 0.3 && L.gap(i, W.under) > 8 && (!W.lava || i % 3 === 0)) put('rock', i, L.side * (mid + (hash(i * 89) - 0.5) * 2 * (RIVER_W + 0.35)), 0.45 + 0.9 * hash(i * 97), WATER - 90);
    }
    // the rock round the waterfall
    for (let k = 0; k < 9; k++) put('rock', W.river.to - 2 + (k % 3), L.side * (STREAM + (k < 5 ? -1 : 1) * (1.35 + 0.35 * hash(k))), 1.2 + 1.1 * hash(k + 9), -350 + 900 * hash(k + 3));
  }

  /** Beside an ordinary road through the jungle, the desert, the cherry hills, the snow, the beach or the streets in town (`grow` in levels.js): the same plants and stones, on flat ground. */
  sow(kind) {
    const S = track.segments, all = this.list = S.map(() => []), jungle = kind === 'jungle';
    S.forEach((s, i) => {
      if (s.tunnel) return;
      for (const side of [-1, 1]) {
        const r = (m) => hash(i * m + side), far = 3.5 + 8 * r(19) ** 1.3, near = 2.15 + 1.1 * r(31), group = Math.sin(i * 0.05 + side * 1.9),
          sign = S.slice(i, i + 20).some((q) => q.props.some((p) => p.kind === 'sign' && p.side === side));      // before a board nothing tall, so that it can be read
        const put = (what, u, k) => { if (!(s.cut?.side === side && u < 3.6)) all[i].push({ kind: what, lat: side * u, f: r(13) * 0.98, k, y: 0, yaw: r(5) * 6.283, tint: r(3) }); };
        if (kind === 'sakura') {                                   // an avenue, both rows reaching over the road, and orchards behind it
          const row = (i + (side > 0 ? 4 : 0)) % 9 === 0;
          if (row && !sign && s.cut?.side !== side) put('cherry', 2.3 + 0.2 * r(31), 1.02 + 0.3 * r(29));
          else if (r(11) < 0.1 + 0.09 * group) put('cherry', far + 0.6, 0.9 + 0.5 * r(29));
          if (r(37) < 0.05) put('bush', near + 0.4, 0.55 + 0.5 * r(41));
          if (r(47) < 0.6) put(r(43) < 0.35 ? 'bloom' : 'grass', 1.95 + 1.6 * r(53), 0.7 + 0.5 * r(59));
        } else if (kind === 'snow') {                              // woods and wide clearings take turns, so that the sky has its share
          const wood = 0.5 + 0.5 * group;
          if (r(11) < 0.1 + 0.42 * wood) put('fir', far + (sign ? 2 : 0), 0.85 + 0.95 * r(29) ** 1.5);
          if (!sign && r(23) < 0.05 + 0.1 * wood) put('fir', 2.5 + 0.8 * r(31), 0.55 + 0.7 * r(41));
          if (r(73) < 0.07) put('rock', near + 0.5 + 2 * r(61), 0.4 + 1.5 * r(79) ** 2);
          if (r(17) < 0.02) put('snag', near + 0.8, 0.7 + 0.5 * r(43));
        } else if (kind === 'beach') {                             // the sea on the left: palms in threes on the sand; the promenade on the right
          const clump = Math.sin(i * 0.16 + side) > 0.1, sea = side < 0;
          if (!sign && i % 4 === (sea ? 0 : 2) && (clump || r(11) < 0.25)) put('palm', sea ? 2.15 + 0.95 * r(31) : 2.15 + 0.3 * r(31), 0.85 + 0.4 * r(29));
          if (sea ? r(73) < 0.1 : false) put('rock', 3.15 + 0.5 * r(61), 0.3 + 0.7 * r(79) ** 2);
          if (r(37) < (sea ? 0.03 : 0.16)) put('bush', 2.1 + 0.4 * r(43), 0.45 + 0.35 * r(41));
          if (r(47) < (sea ? 0.22 : 0.45)) put(r(23) < 0.3 ? 'bloom' : 'grass', 1.9 + 0.6 * r(53), 0.55 + 0.4 * r(59));
        } else if (kind === 'palms') {                             // level 1, everybody's first: a row of palms and little else, so that it stays light
          if ((i + (side > 0 ? 5 : 0)) % 10 === 3 && !sign) put('palm', 2.12 + 0.2 * r(31), 0.92 + 0.25 * r(29));
          else if (r(37) < 0.12) put('bush', 2.02, 0.42 + 0.12 * r(41));
        } else if (kind === 'avenue') {                            // clipped to the pavement: a row of trees and a low hedge between them
          const at = (i + (side > 0 ? 3 : 0)) % 7;
          if (at === 0 && !sign) put('broad', 2.2, 0.62 + 0.14 * r(29));
          else if (at > 1 && at < 6) put('bush', 2.02, 0.42 + 0.1 * r(41));
        } else if (jungle) {
          if (r(11) < 0.2 + 0.14 * group) put(r(23) < 0.8 ? 'broad' : 'fir', far, 0.95 + 0.9 * r(29) ** 1.5);
          if (!sign && r(71) < 0.1) put('palm', 2.3 + 1.6 * r(67), 0.8 + 0.5 * r(61));
          if (r(37) < 0.3) put('bush', near, 0.7 + 0.8 * r(41));
          if (r(47) < 0.75) put(r(43) < 0.2 ? 'bloom' : 'grass', 1.95 + 1.3 * r(53), 0.9 + 0.6 * r(59));
        } else {
          if (group > 0.35 && r(11) < 0.3) put('spire', far + 1.2, 0.7 + 1.5 * r(29) ** 1.6);
          if (r(73) < 0.16) put('rock', near + 1.5 * r(61), 0.35 + 1.8 * r(79) ** 2.4);
          if (r(17) < 0.03) put('snag', near + 0.8, 0.7 + 0.5 * r(41));
        }
      }
    });
  }

  update(t, glows, camera) {
    const grow = !track.wild && G.race?.zone.grow;
    this.group.visible = !!track.wild || !!grow;
    if (!this.group.visible) return;
    if (this.sown !== !!grow) { this.sown = !!grow; for (const m of this.rest) m.visible = !grow; }
    if (grow) {
      if (this.track !== track.segments) { this.track = track.segments; this.sow(grow); }
      this.uniforms.uMist.value = pal.mist; this.uniforms.uHere.value = path.y[path.playerRow | 0];
      this.stand(path.segIndex[0], glows, 1);
      return;
    }
    if (this.track !== track.segments) { this.track = track.segments; this.plant(); }
    const n = this.land.n, s0 = path.segIndex[0], night = 1 - pal.day, rowOf = (seg) => (((seg - s0) % n) + n) % n;
    this.uniforms.uMist.value = pal.mist; this.uniforms.uHere.value = path.y[path.playerRow | 0];
    this.ground.update(this.land);
    this.stand(s0, glows, night);
    this.camps(rowOf, t, glows, night);
    this.flow(rowOf(track.wild.river.to), s0, t, glows);
    this.bridge(rowOf(track.wild.over), rowOf(track.wild.under));

    this.far.position.copy(camera.position); this.far.rotation.y = path.north; this.birds.visible = pal.day > 0.5; this.balloons.visible = !track.wild.lava;
    this.cone.visible = !!track.wild.lava; this.cone.position.copy(camera.position); const a0 = path.north + 0.13; this.cone.position.x += Math.sin(a0) * 100000; this.cone.position.z += Math.cos(a0) * 100000; this.cone.rotation.y = a0;
    const gift = G.rum?.boxes.find((b) => b.gold), away = gift ? wrapDz(gift.z) : 1e9;
    this.near.visible = Math.abs(away) < 40000 && away > -4000;
    if (this.near.visible) { const p = sample(rowForDz(away), gift.x, 9200, U); this.near.position.set(p.x, p.y, p.z); this.near.rotation.y = t * 0.1; }
    const a = t * 0.045; this.birds.position.set(Math.sin(a) * 26000, 8500 + 1500 * Math.sin(t * 0.11), 21000 + Math.cos(a * 1.3) * 15000); this.birds.rotation.y = a + 1.57;
  }

  /** Plants, stones and lanterns on the visible rows, from the nearest on: whoever finds no place is far away. */
  stand(s0, glows, night) {
    const all = [...Object.values(this.plants), this.rocks, this.spires], me = path.playerRow, last = me + this.reach;
    for (const s of all) s.begin();
    this.shafts.begin(track.wild && !track.wild.lava ? 0.46 * pal.day + 0.17 * (1 - pal.day) : 0);
    this.posts.mesh.count = this.lights.mesh.count = 0;
    this.flame.color.copy(pal.lamp).multiplyScalar(night > 0.5 ? 4.5 : 0.35);
    for (let i = 0; i < ROWS - 1; i++) {
      const seg = path.segIndex[i];
      if (track.wild && seg % 12 === 0 && !track.segments[seg].tunnel) {
        const cut = track.segments[seg].cut?.side, side = cut ? -cut : seg % 24 ? 1 : -1, p = sample(i, side * (WALL + 0.12), 0, U), yaw = p.heading + (side < 0 ? Math.PI : 0), L = pal.lamp;      // its arm (+x) reaches over the road
        this.posts.add(p, yaw); this.lights.add(p, yaw);
        if (night > 0.05) glows.add(p.x + Math.cos(yaw) * 500, p.y + 2050, p.z - Math.sin(yaw) * 500, 760, L.r * night, L.g * night, L.b * night);
      }
      if (i < me - 14 && i % 2) continue;                       // behind us only the mirror looks
      for (const e of this.list[seg]) {
        const low = e.kind === 'grass' || e.kind === 'bloom';
        if (low && (i > last || i < me - 12)) continue;
        const p = sample(i + e.f, e.lat, e.y - (low ? 0 : 60), U);
        if (this.shafts.power.value && i > me && e.tint < 0.6 && Math.abs(e.lat) < 7 && (e.kind === 'fir' || e.kind === 'broad')) this.shafts.add(p, 3900 * e.k, e.tint / 0.6, e.lat, s0 + i + e.f);
        ((i > me + 26 && this.plants[e.kind + 'Far']) || this.plants[e.kind] || (e.kind === 'spire' ? this.spires : this.rocks)).add(p, p.heading + e.yaw, e.k, low ? e.k * clamp((last - i) / 14, 0.05, 1) : e.k, e, s0 + i + e.f);
      }
    }
    for (const s of all) s.end();
    this.shafts.end();
    for (const m of [this.posts, this.lights]) m.mesh.instanceMatrix.needsUpdate = true;
  }

  camps(rowOf, t, glows, night) {
    const all = [...this.tents, this.fires];
    for (const m of all) m.mesh.count = 0;
    for (const c of track.wild.camps) {
      const row = rowOf(c.seg), out = Math.sign(c.lat);
      if (row > ROWS - 8 || row < 4) continue;
      const at = (lat, on) => ({ ...sample(row + on, c.lat + lat, this.land.at(c.seg + on, c.lat + lat), U) }), a = at(out * 0.55, 3), b = at(out * 0.75, -3), f = at(-out * 0.1, 0);
      this.tents[0].add(a, a.heading + out * 1.1 + Math.PI, 1.15); this.tents[1].add(b, b.heading + out * 1.9 + Math.PI, 1.05); this.fires.add(f, 0);
      const k = (0.55 + 0.25 * Math.sin(t * 11 + c.seg) * Math.sin(t * 7.3)) * (0.35 + 0.65 * night);
      glows.add(f.x, f.y + 330, f.z, 950, 2.6 * k, 1.05 * k, 0.22 * k); glows.add(f.x, f.y + 420, f.z, 4200, 0.5 * k * night, 0.2 * k * night, 0.04 * k * night);
    }
    for (const m of all) m.mesh.instanceMatrix.needsUpdate = true;
  }

  /** The river along the road; `head`: the row it falls down at. */
  flow(head, s0, t, glows) {
    const { land: L, lines: N } = this, { position: pos, aAt: at } = this.river.geometry.attributes, w = RIVER_W + 0.55;
    let any = false;
    for (let i = 0, o = 0; i < ROWS; i++) {
      const mid = L.river(path.segIndex[i]), wet = mid < Infinity, sn = Math.sin(path.heading[i]), cs = Math.cos(path.heading[i]); any ||= wet;
      for (let k = 0; k < N; k++, o++) {
        const v = (k / (N - 1)) * 2 - 1, lat = L.side * ((wet ? mid : 5) + v * w);
        pos.setXYZ(o, path.x[i] - cs * lat * U, path.y[i] + (wet ? WATER : -9000), path.z[i] + sn * lat * U); at.setXYZ(o, lat, s0 + i, 1 - Math.abs(v));
      }
    }
    pos.needsUpdate = at.needsUpdate = true; this.river.visible = any;
    if (track.wild.lava && any) for (let i = 4; i < ROWS - 4; i += 5) {      // the heat over it
      const mid = L.river(path.segIndex[i]); if (mid > 9) continue;
      const q = sample(i, L.side * mid, WATER + 500, U), k = 0.8 + 0.2 * Math.sin(t * 1.3 + path.segIndex[i]); glows.add(q.x, q.y, q.z, 5200, 0.34 * k, 0.075 * k, 0.01);
    }
    this.uniforms.uFall.value = s0 + head;
    this.fall.visible = head < ROWS - 4 && head > 2;
    if (!this.fall.visible) return;
    const p = sample(head, L.side * (STREAM + 0.05), 1900, U), c = track.wild.lava ? 0.16 : 0.07, cool = track.wild.lava ? 0.2 : 1; this.fall.position.set(p.x, p.y, p.z); this.fall.rotation.y = p.heading + Math.PI;
    for (let k = 0; k < 5; k++) { const q = sample(head - 1.5 - (k % 2), L.side * (4.1 + k * 0.42), WATER + 250 + 260 * Math.abs(Math.sin(t * 0.9 + k * 2)), U); glows.add(q.x, q.y, q.z, 1900, c, c * 1.05 * cool, c * 1.1 * cool ** 2); }      // spray
  }

  /** The crossing, seen from whichever of its two roads we are on. */
  bridge(up, down) {
    const C = this.cross, over = up < ROWS + 30;
    C.visible = over || down < ROWS - 2;
    if (over) { const p = sample(Math.min(up, ROWS - 2), 0, 0, U), d = Math.max(0, up - ROWS + 2) * SEG_R; C.position.set(p.x + Math.sin(p.heading) * d, p.y, p.z + Math.cos(p.heading) * d); C.rotation.y = p.heading; }
    else if (C.visible) { const p = sample(down, 0, this.tall, U); C.position.set(p.x, p.y, p.z); C.rotation.y = p.heading - Math.PI / 2; }
    this.parapets.visible = !over; this.lower.visible = this.stream.visible = over;
  }
}
