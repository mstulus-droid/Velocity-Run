// Buildings either side of the road: one box, instanced, with the whole facade
// in the shader (floors, windows, who is still awake, shop fronts, signs).
// Placement comes from the segment index, so a building stays put while the
// road window slides past it and comes back every lap.

import * as THREE from 'three';
import { BACK_ROWS, ROADW } from '../config.js';
import { path, ROWS, sample } from './path.js';
import { pal } from './atmos.js';
import { G } from '../game.js';
import { zoneNow } from '../races.js';
import { track } from '../track.js';
import { shared, hash, HEAD, FINISH } from './geo.js';
import { signs } from './neon.js';

const STEP = 6;           // segments per building plot
const MAX = 160;          // more than ever stand along the road at once (149): with fewer the far ones pop up close by
const FADE = 45;          // the last rows of the view, where a building comes out of the haze

export class City {
  constructor(scene) {
    const look = {
      uniforms: { ...shared, uWin: { value: pal.win }, uEdge: { value: pal.edge }, uLow: { value: pal.low }, uMid: { value: pal.mid }, uSigns: signs, uNeon: (this.neon = { value: 0 }) },
      vertexShader: `
        attribute vec3 aSeed; varying vec3 vP, vN, vW, vF; flat varying vec3 vSize, vSeed; varying float vDepth;
        void main(){
          vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vP = position * vSize; vF = normal;            // which side of the box, however the road turns
          vSeed = aSeed;
          vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xyz;
          vN = normalize(mat3(instanceMatrix) * (normal / vSize));
          vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: HEAD + `
        varying vec3 vP, vN, vW, vF; flat varying vec3 vSize, vSeed; uniform vec3 uWin, uEdge, uLow, uMid; uniform sampler2D uSigns; uniform float uNeon;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed.x * 91.7) * 43758.5453); }
        void main(){
          vec3 V = normalize(cameraPosition - vW), N = normalize(vN);
          float s = vSeed.x, kind = fract(s * 7.31);
          vec3 stone = mix(vec3(.17, .16, .16), vec3(.27, .22, .19), fract(s * 3.7)) * (.7 + .5 * texture2D(uNoise, vec2(vP.x + vP.z, vP.y) / 5200.).g);
          vec3 l = uAmb * (.55 + .45 * N.y) + uSunCol * .4 * max(dot(N, uSunDir), 0.) + uFlash * vec3(.4, .5, .7);
          l += uLamp * .55 * exp(-vP.y / 2600.);                    // the street lights its lowest floors
          if (abs(vF.y) > .5) { gl_FragColor = vec4(stone * .4 * l, 1.); }
          else {
            float along = abs(vF.x) > .5 ? vP.z + vSize.z * .5 : vP.x + vSize.x * .5, width = abs(vF.x) > .5 ? vSize.z : vSize.x;
            float cw = kind > .55 ? 800. : 1050., n = max(1., floor(width / cw));
            vec2 q = vec2(along / width * n, (vP.y - 1700.) / 1450.), id = floor(q), f = fract(q);
            vec2 px = fwidth(q);
            float fine = smoothstep(.9, .25, max(px.x, px.y));             // windows too small to resolve melt into an average
            vec2 a = kind > .55 ? vec2(.04, .1) : vec2(.2, .24);            // glass front or a wall with windows
            vec2 e = smoothstep(a - px, a + px, f) * smoothstep(a - px, a + px, 1. - f);
            float win = e.x * e.y, area = (1. - 2. * a.x) * (1. - 2. * a.y);
            float awake = .2 + .4 * vSeed.y * (.6 + .4 * h2(vec2(id.y, 3.)));
            float who = h2(id + (abs(vF.x) > .5 ? 0. : 57.)), lit = step(1. - awake, who);
            vec3 warm = mix(uWin, vec3(.75, .87, 1.), step(.82, h2(id + 9.)) + (kind > .8 ? .6 : 0.));
            float room = .35 + .65 * h2(id + 21.); room *= mix(1.15, .55, f.y) * (.75 + .5 * step(.5, fract(f.x * 2. + who * 3.)));     // curtains, a lamp near the floor
            float fres = pow(max(1. - abs(dot(N, V)), 0.), 3.);
            vec3 glass = mix(vec3(.02, .025, .035), uLow * .5 + uMid * .4, .15 + .75 * fres);
            vec3 pane = glass + warm * lit * room * 1.05;
            vec3 avg = mix(stone * l, glass + warm * awake * .55, area);
            vec3 c = mix(avg, mix(stone * l, pane, win), fine);
            if (vP.y < 1700.) {                                            // shops at street level
              float sw = uNeon > .01 ? width / max(1., floor(width / 1900.)) : 1900.;      // whole shops only, or the names get cut off
              float shop = floor(along / sw), sx = fract(along / sw), open = step(.15, h2(vec2(shop, 77.)));
              float pane_ = smoothstep(.05, .07, sx) * smoothstep(.95, .93, sx) * smoothstep(80., 120., vP.y) * smoothstep(1230., 1200., vP.y);
              float sign = smoothstep(.12, .14, sx) * smoothstep(.88, .86, sx) * smoothstep(1290., 1310., vP.y) * smoothstep(1590., 1570., vP.y);
              vec3 tint = .55 + .45 * cos(6.2832 * (h2(vec2(shop, 5.)) + vec3(0., .33, .67)));
              vec3 name = tint;
              if (uNeon > .01) {                                          // a name in lights instead of a blank board
                float face = abs(vF.x) > .5 ? -vF.x : vF.z, id = mod(shop + floor(s * 8.) + (abs(vF.x) > .5 ? 0. : 3.), 8.);
                vec2 u = vec2((sx - .12) / .76, (vP.y - 1290.) / 300.), k = vec2(.5, .125);
                if (face < 0.) u.x = 1. - u.x;
                vec2 at = vec2(mod(id, 2.), 3. - floor(id / 2.)) + clamp(u, .01, .99), flow = vec2(along / (sw * .76), vP.y / 300.);
                name = mix(tint, textureGrad(uSigns, at * k, dFdx(flow) * k, dFdy(flow) * k).rgb * mix(.22, 1.25, step(.5, h2(vec2(shop, 31.)))), uNeon);      // half of them are switched off
              }
              c = stone * l * .8 + open * (warm * pane_ * (.16 + .5 * h2(floor(vec2(along / 240., vP.y / 300.)))) + name * sign * 1.2);
            }
            // a few towers wear a strip of light up their edge, and red lamps on top
            float corner = min(along, width - along);
            if (kind > .7) c += mix(uEdge, uWin, step(.85, kind)) * smoothstep(70., 40., corner) * step(1700., vP.y) * .9;
            c += vec3(1.6, .05, .03) * smoothstep(60., 20., abs(vP.y - vSize.y + 60.)) * smoothstep(90., 30., corner) * step(15000., vSize.y) * step(.5, fract(uT * .6 + s));
            gl_FragColor = vec4(c, 1.);
          }
          gl_FragColor.a = vSeed.z;
          ${FINISH}
        }`,
    };
    const make = (transparent) => {
      const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3));      // random, how lively, how solid
      const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ ...look, transparent }), MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    this.mesh = make(false); this.far = make(true);       // apart, so that only the few in the haze are blended
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
  }

  update(neon, glows) {
    this.mesh.count = this.far.count = 0;
    this.neon.value = pal.neon;
    const zone = zoneNow(G);
    if (!zone.city) return;
    const from = Math.max(0, (path.playerRow | 0) - 34);
    for (let i = from; i < ROWS; i++) {
      const seg = path.segIndex[i];
      if (seg % STEP) continue;
      if (this.nearTunnel(seg)) continue;
      for (const side of [-1, 1]) for (const back of [0, 1]) {
        const k = seg * 4 + side + 1 + back;
        if (hash(k) > zone.city * (back ? 0.8 : 0.72) || (zone.side === 'sea' && side < 0)) continue;
        const w = ROADW * (1.3 + hash(k + 11) * 1.2), d = ROADW * (back ? 1.6 + hash(k + 17) : 1.15 + hash(k + 17) * 0.45);
        const lat = side * (back ? 6.4 + hash(k + 5) * 5 : 3 + hash(k + 5) * 0.5 + w / ROADW / 2);
        const tall = hash(k + 19) ** 2.4, h = ROADW * (back ? 4 + tall * 12 : 1.7 + tall * 6) * (0.55 + 0.45 * Math.min(1, zone.city));
        const p = sample(i, lat, -4, ROADW);
        this.m.compose(this.p.set(p.x, p.y, p.z), this.q.setFromAxisAngle(this.up, p.heading), this.s.set(w, h, d));
        const solid = Math.min(1, (ROWS - 2 - BACK_ROWS - i + path.playerRow) / FADE);
        const mesh = solid < 1 ? this.far : this.mesh, n = mesh.count;
        if (solid <= 0 || n >= MAX) continue;
        mesh.setMatrixAt(n, this.m);
        mesh.geometry.attributes.aSeed.setXYZ(n, hash(k + 23), hash(k + 29), solid);
        mesh.count++;
        if (!back && solid > 0.5) neon.hang(k, i, side, Math.abs(lat) - w / ROADW / 2, d, h, glows);
      }
    }
    for (const m of [this.mesh, this.far]) m.instanceMatrix.needsUpdate = m.geometry.attributes.aSeed.needsUpdate = true;
  }
  nearTunnel(seg) {
    const s = track.segments, n = s.length;
    return s[seg].tunnel || s[(seg + 5) % n].tunnel || s[(seg + n - 5) % n].tunnel;
  }
}
