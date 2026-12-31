// The harbour beside the bay circuit (`harbour` in rumble.js): the big wheel on its pier,
// a lighthouse, boats at anchor, and the wave that comes over the wall now and then.
// All of it is in the scene from the start, so nothing has to be prepared in the middle of a race.

import * as THREE from 'three';
import { SEGLEN, ROAD_ROWS, ROADW, LIT, clamp } from '../config.js';
import { path, ROWS, sample, rowForDz } from './path.js';
import { concat, placed, tinted, hash, shared, HEAD, FINISH } from './geo.js';
import { ROAD_TOP } from './road.js';
import { Many } from './props.js';
import { track } from '../track.js';
import { G, wrapDz } from '../game.js';
import { SURF_UP, SURF_DOWN, SURF_LONG, SURF_EDGE } from '../rumble.js';

const R = 6400, HUB = 7600, CABINS = 16;                    // the wheel: its radius, its axle above the water
const ALONG = 22, ACROSS = 12;                              // the wave: points along the road and across it
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Lamps that run round and out over the wheel; `aA` = turn 0..1 and distance from the axle 0..1. */
function wheel() {
  const parts = [], bar = (len, x, y, a, w) => placed(placed(new THREE.BoxGeometry(len, w, w), 0, 0, 0, 0, 0, a), x, y, 0);
  for (const [r, w] of [[R, 95], [R * 0.86, 60], [R * 0.4, 50]]) for (const z of [-420, 420]) parts.push(placed(new THREE.TorusGeometry(r, w, 5, 56), 0, 0, z));
  for (let i = 0; i < CABINS; i++) { const a = (i / CABINS) * 2 * Math.PI; for (const z of [-420, 420]) { const b = bar(R, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, a, 62); b.translate(0, 0, z); parts.push(b); } }
  const geo = concat(parts), P = geo.attributes.position, at = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) { at[i * 2] = Math.atan2(P.getY(i), P.getX(i)) / 6.28319 + 0.5; at[i * 2 + 1] = Math.hypot(P.getX(i), P.getY(i)) / R; }
  geo.setAttribute('aA', new THREE.BufferAttribute(at, 2));
  return new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: 'attribute vec2 aA; varying vec2 vA; varying float vDepth; void main(){ vA = aA; vec4 mv = modelViewMatrix * vec4(position, 1.); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: HEAD + `varying vec2 vA;
      void main(){
        float show = floor(mod(uT * .22, 3.)), wave = show < 1. ? vA.y * 1.2 - uT * .5 : show < 2. ? vA.x * 2. + uT * .3 : vA.x + vA.y - uT * .4;
        vec3 hue = .5 + .5 * cos(6.2832 * (wave + vec3(0., .36, .62)));
        float bulb = smoothstep(.5, .15, abs(fract(vA.y * 26. + step(.95, vA.y) * vA.x * 90.) - .5));
        gl_FragColor = vec4(mix(hue * hue, vec3(1., .85, .7), .18) * (.35 + 1.5 * bulb), 1.);${FINISH}
      }`,
  }));
}

/** The same things for a coast road in town, once along it: the wheel ahead soon after the start. */
let coast = null, laid = null;
function along(S) {
  if (laid === S) return coast;
  const n = S.length, open = (at) => { let i = at % n; while ([-12, 0, 12, 40].some((d) => S[(i + d + n) % n].tunnel)) i = (i + 10) % n; return i; };
  laid = S; coast = { wheel: open(260), light: open(1050), boats: [] };
  for (let i = 40; i < n; i += 75 + Math.round(60 * hash(i))) if (!S[i].tunnel && Math.abs(i - coast.wheel) > 40 && Math.abs(i - coast.light) > 25) coast.boats.push([i, -6.5 - 6 * hash(i + 3)]);
  return coast;
}

export class Bay {
  constructor(scene) {
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true }), lit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const all = this.group = new THREE.Group(); all.visible = false; scene.add(all);
    const box = (w, h, d, x, y, z, c, rz = 0) => tinted(placed(new THREE.BoxGeometry(w, h, d), x, y, z, 0, 0, rz), c);

    /* the wheel, on a pier with a string of lamps */
    this.wheel = new THREE.Group(); this.turning = new THREE.Group(); this.turning.position.y = HUB;
    this.turning.add(wheel());
    const lean = Math.atan2(3300, HUB), leg = Math.hypot(3300, HUB);
    this.wheel.add(this.turning, new THREE.Mesh(concat([
      ...[-1, 1].flatMap((s) => [-820, 820].map((z) => box(230, leg, 230, s * 1650, HUB / 2, z, 0x8d93a8, s * lean))),
      tinted(placed(new THREE.CylinderGeometry(420, 420, 2100, 14), 0, HUB, 0, Math.PI / 2), 0xd9dcea),
      box(11500, 260, 5200, 0, 330, 0, 0x4a3a34),
      ...Array.from({ length: 12 }, (_, i) => box(210, 1500, 210, -5200 + (i % 6) * 2080, -300, i < 6 ? -2300 : 2300, 0x2e2420)),
      box(2100, 1300, 1500, -4200, 1100, 1300, 0xb8443c), box(2100, 1300, 1500, 4200, 1100, 1300, 0x2f6f9c),
    ]), plain), new THREE.Mesh(concat([
      ...Array.from({ length: 24 }, (_, i) => box(120, 120, 120, -5600 + (i % 12) * 1018, 640, i < 12 ? -2560 : 2560, 0xffd9a0)),
      box(1700, 520, 60, -4200, 1150, 520, 0xffcf8a), box(1700, 520, 60, 4200, 1150, 520, 0xffcf8a),
    ]), lit));
    this.cabins = new THREE.InstancedMesh(concat([box(780, 720, 900, 0, -480, 0, 0xffffff), box(840, 90, 960, 0, -90, 0, 0x888888)]), lit, CABINS);
    const c = new THREE.Color(); for (let i = 0; i < CABINS; i++) this.cabins.setColorAt(i, c.setHSL((i * 0.13) % 1, 0.75, 0.5));
    this.cabins.frustumCulled = false; this.wheel.add(this.cabins); all.add(this.wheel);

    /* the lighthouse on its rock */
    this.light = new THREE.Group();
    const stripes = Array.from({ length: 6 }, (_, i) => { const r = (k) => 1150 - 85 * k; return tinted(placed(new THREE.CylinderGeometry(r(i + 1), r(i), 1500, 20), 0, 1100 + 1500 * i, 0), i % 2 ? 0xe8e4dc : 0xb52a24); });
    this.light.add(new THREE.Mesh(concat([...stripes, tinted(placed(new THREE.CylinderGeometry(980, 980, 160, 20), 0, 9900, 0), 0x22242c), tinted(placed(new THREE.ConeGeometry(780, 900, 20), 0, 11600, 0), 0xb52a24), tinted(placed(new THREE.CylinderGeometry(2100, 3300, 900, 9), 0, 0, 0), 0x2c2a30)]), plain));
    this.light.add(new THREE.Mesh(tinted(placed(new THREE.CylinderGeometry(520, 520, 1100, 16), 0, 10550, 0), 0xfff0c0), lit));
    const ray = new THREE.CylinderGeometry(2600, 120, 42000, 18, 1, true).toNonIndexed(); ray.translate(0, 21000, 0); ray.rotateZ(-Math.PI / 2 + 0.04);
    this.beam = new THREE.Mesh(ray, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: shared,
      vertexShader: 'varying vec2 vUv; varying float vRim; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vUv; varying float vRim; void main(){ gl_FragColor = vec4(vec3(1., .86, .6) * .34 * pow(max(1. - vUv.y, 0.), 1.6) * smoothstep(0., .7, vRim), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }));
    this.beam.position.y = 10550; this.beam.renderOrder = 5; this.light.add(this.beam); all.add(this.light);

    /* boats at anchor: a hull, a cabin with its windows lit, a mast */
    const hull = new THREE.Shape(); hull.moveTo(-1500, 0); hull.lineTo(1250, 0); hull.lineTo(2100, 620); hull.lineTo(-1600, 520); hull.lineTo(-1500, 0);
    this.boats = new Many(all, concat([
      tinted(new THREE.ExtrudeGeometry(hull, { depth: 900, bevelEnabled: false }).translate(0, 0, -450), 0xdfe3ea), box(1500, 520, 680, -300, 820, 0, 0xf4f1ea), box(3300, 90, 930, 100, 420, 0, 0x27466b),
      box(70, 3600, 70, 250, 2500, 0, 0xb8bcc6), box(1700, 60, 60, -600, 1500, 0, 0xb8bcc6),
    ]), plain, 12);
    this.ports = new Many(all, concat([box(1250, 200, 700, -300, 880, 0, 0xffc773), box(130, 130, 130, 250, 4330, 0, 0xffffff)]), lit, 12);

    /* the wave */
    const geo = new THREE.BufferGeometry(), idx = [], n = ALONG * ACROSS;
    for (let i = 0; i < ALONG - 1; i++) for (let k = 0; k < ACROSS - 1; k++) { const a = i * ACROSS + k; idx.push(a, a + 1, a + ACROSS + 1, a, a + ACROSS + 1, a + ACROSS); }
    geo.setIndex(idx);
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.at = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos); geo.setAttribute('aAt', this.at);
    this.surf = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: shared,
      vertexShader: 'attribute vec3 aAt; varying vec3 vAt; varying float vDepth; void main(){ vAt = aAt; vec4 mv = viewMatrix * vec4(position, 1.); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: HEAD + `varying vec3 vAt;      // along 0..1, across 0 = out at sea .. 1 = its front, how much of it there is
        void main(){
          vec4 a = texture2D(uNoise, vec2(vAt.x * 1.6, vAt.y * .9 - uT * .5)), b = texture2D(uNoise, vec2(vAt.x * 4.1, vAt.y * 2.3 - uT * .9));
          float s = a.g * .6 + b.b * .4, foam = smoothstep(.56, .7, s + .24 * smoothstep(.55, 1., vAt.y)) * smoothstep(.2, .6, vAt.y), ends = smoothstep(0., .13, vAt.x + (a.b - .5) * .1) * smoothstep(1., .87, vAt.x + (b.g - .5) * .1);
          vec3 c = mix(vec3(.02, .13, .17), vec3(.1, .46, .52), s) * (uAmb * 1.6 + .25) + uSunCol * .1;
          c = mix(c, vec3(.75, .88, .92) * (uAmb * 1.3 + uLamp * .16 + .28), clamp(foam * .85 + smoothstep(.86, 1., vAt.y) * .7, 0., 1.));
          gl_FragColor = vec4(c, vAt.z * ends * smoothstep(1., .9, vAt.y + (b.g - .5) * .16) * (.72 + .28 * foam));${FINISH}
        }`,
    }));
    this.surf.frustumCulled = false; this.surf.renderOrder = 4; all.add(this.surf);
    for (const m of [this.turning.children[0], this.cabins, this.ports.mesh]) m.layers.enable(LIT);
  }

  update(t, glows, racing) {
    const H = track.circuit ? track.circuit.harbour : G.race?.zone.side === 'sea' ? along(track.segments) : null;
    this.group.visible = !!H;
    if (!H) return;
    const n = track.segments.length, rowOf = (seg) => (((seg - path.segIndex[0]) % n) + n) % n, near = (row) => row > 2 && row < ROWS - 3;
    /** Out in the water at this place of the lap. False when it is out of sight. */
    const stand = (o, seg, lat, turn) => { const row = rowOf(seg); if (!(o.visible = near(row))) return null; const p = sample(row, lat, 0, ROADW); o.position.set(p.x, p.y, p.z); o.rotation.y = p.heading + turn; return p; };

    const w = stand(this.wheel, H.wheel, -9.5, -0.5);
    if (w) {
      const turn = this.turning.rotation.z = t * 0.12, o = this.boats.o;
      o.rotation.set(0, 0, 0); o.scale.setScalar(1);
      for (let i = 0; i < CABINS; i++) { const a = turn + (i / CABINS) * 2 * Math.PI; o.position.set(Math.cos(a) * R, HUB + Math.sin(a) * R, 0); o.updateMatrix(); this.cabins.setMatrixAt(i, o.matrix); }
      this.cabins.instanceMatrix.needsUpdate = true;
      glows.add(w.x, w.y + HUB, w.z, 9000, 0.16 + 0.08 * Math.sin(t), 0.1, 0.2 + 0.08 * Math.cos(t * 0.8));
    }
    const l = stand(this.light, H.light, -8, 0);
    if (l) {
      const a = this.beam.rotation.y = t * 0.75, eye = Math.max(0, Math.cos(a - Math.PI / 2 + 0.2)) ** 12;      // it blinks when the beam comes past us
      glows.add(l.x, l.y + 10550, l.z, 2600 + 5200 * eye, 1.2 + 1.6 * eye, 1 + 1.2 * eye, 0.6 + 0.8 * eye);
    }
    this.boats.mesh.count = this.ports.mesh.count = 0;
    H.boats.forEach(([seg, lat], i) => {
      const row = rowOf(seg); if (!near(row)) return;
      const p = sample(row, lat, -160 + 70 * Math.sin(t * 0.9 + i * 2), ROADW), yaw = hash(i * 7) * 6.283, k = 0.8 + 0.7 * hash(i * 13);
      this.boats.add(p, yaw, k); this.ports.add(p, yaw, k); glows.add(p.x, p.y + 4330 * k, p.z, 520, 0.9, 0.8, 0.6);
    });
    for (const m of [this.boats, this.ports]) m.mesh.instanceMatrix.needsUpdate = true;

    this.roll(racing && G.rum ? G.rum.surf.find((s) => wrapDz(s.z) > -SEGLEN * 30 && wrapDz(s.z) < (ROAD_ROWS - 20) * SEGLEN) : null);
  }

  /** It swells behind the wall, comes over, and runs back into the sea. */
  roll(s) {
    this.surf.visible = !!s;
    if (!s) return;
    const dz = wrapDz(s.z), up = smooth(0, SURF_UP - 0.25, s.t), over = smooth(SURF_UP - 0.45, SURF_UP + 0.1, s.t), back = smooth(SURF_DOWN - 0.15, SURF_DOWN + 0.9, s.t);
    const front = -2.3 + (2.3 + SURF_EDGE) * over * (1 - back) - 0.6 * back, P = this.pos.array, A = this.at.array;
    for (let i = 0, o = 0; i < ALONG; i++) {
      const a = i / (ALONG - 1), row = rowForDz(dz + (a - 0.5) * 2 * SURF_LONG), bulge = smooth(0, 0.3, a) * smooth(1, 0.7, a);
      for (let k = 0; k < ACROSS; k++, o += 3) {
        const v = k / (ACROSS - 1), lat = -4.6 + (front * (0.85 + 0.15 * bulge) + 4.6) * v, hump = Math.exp(-(((lat + 2.15) / 0.5) ** 2));
        const h = 40 + bulge * (hump * (1500 * up * (1 - 0.45 * over) * (1 - back)) + 330 * over * (1 - back) * Math.sin(v * Math.PI) + (170 * Math.sin(a * 9 + s.t * 2) + 90 * Math.sin(a * 23 + v * 9)) * hump * up);
        const p = sample(row, lat, ROAD_TOP + h, ROADW);
        P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; A[o] = a; A[o + 1] = v; A[o + 2] = up * (1 - 0.85 * back) * smooth(0, 0.2, v);
      }
    }
    this.pos.needsUpdate = this.at.needsUpdate = true;
  }
}
