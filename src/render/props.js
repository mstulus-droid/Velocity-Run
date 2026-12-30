// What stands beside the road: lamp posts, trees by region, billboards, and
// the tunnels. All instanced; every frame the visible rows hand out places.

import * as THREE from 'three';
import { ROADW, SEG_R } from '../config.js';
import { path, ROWS, sample } from './path.js';
import { placed, concat, tinted, hash, shared, HEAD, FINISH } from './geo.js';
import { pal } from './atmos.js';
import { WALL } from './road.js';
import { zoneNow } from '../races.js';
import { cutOpen } from '../track.js';
import { G } from '../game.js';

const U = ROADW;
const POST_H = 3600, ARM = 1250;

/* ---------- geometry ---------- */
const tube = (points, r0, r1, hex, seg = 8) => {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, 7, false), p = g.attributes.position, uv = g.attributes.uv, c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {           // taper from foot to tip
    const t = uv.getX(i), r = r0 + (r1 - r0) * t; curve.getPointAt(t, c);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
  }
  return tinted(g, hex);
};
/** Push the vertices about so nothing looks machined; same spot, same push. */
function rough(geo, amount) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i)) * 7 + Math.round(p.getY(i)) * 131 + Math.round(p.getZ(i)) * 1777;
    p.setXYZ(i, p.getX(i) + (hash(k) - 0.5) * amount, p.getY(i) + (hash(k + 1) - 0.5) * amount, p.getZ(i) + (hash(k + 2) - 0.5) * amount);
  }
  geo.computeVertexNormals();
  return geo;
}

function palm() {
  const parts = [tube([[0, 0, 0], [60, 900, 0], [220, 1900, 0], [470, 2850, 0]], 95, 55, 0x4a3a2c, 10)];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * 6.283 + hash(i) * 0.3, rise = 0.2 + hash(i + 40) * 0.9, len = 1150 + hash(i + 80) * 350, N = 7, pos = [], idx = [];
    for (let k = 0; k <= N; k++) {              // a folded leaf that arches and hangs
      const t = k / N, r = len * Math.sin(Math.min(t * 1.45, 1.5)) * 0.95, y = Math.sin(rise) * len * t - len * 1.05 * t * t, w = 150 * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.08)) ** 0.7;
      pos.push(-w, y - w * 0.55, r, 0, y, r, w, y - w * 0.55, r);
      if (k < N) { const b = k * 3; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push(tinted(placed(g, 470, 2850, 0, 0, a, 0), i % 3 ? 0x35582a : 0x4a6a30));
  }
  return concat(parts);
}
function pine() {
  const parts = [tinted(placed(new THREE.CylinderGeometry(50, 90, 700, 7), 0, 350, 0), 0x3a2c22)];
  for (let i = 0; i < 6; i++) {
    const t = i / 6, r = 780 * (1 - t) + 120, y = 620 + i * 430;
    parts.push(tinted(placed(rough(new THREE.ConeGeometry(r, 780, 11, 2, true), 110), 0, y + 200, 0, 0, i), 0x1c3a2c));
    parts.push(tinted(placed(rough(new THREE.ConeGeometry(r * 0.8, 560, 11, 1, true), 90), 0, y + 340, 0, 0, i), 0xb4c6cf));    // snow lying on the branches
  }
  return concat(parts);
}
function tree() {
  const parts = [tube([[0, 0, 0], [20, 600, 10], [-20, 1300, 0]], 100, 60, 0x43362a, 5), tube([[0, 900, 0], [230, 1300, 60], [380, 1700, 80]], 50, 25, 0x43362a, 4)];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = i ? 430 : 0, y = 1750 + (i % 3) * 330;
    parts.push(tinted(placed(rough(new THREE.IcosahedronGeometry(520 - (i % 3) * 70, 2), 130), Math.cos(a) * r, y, Math.sin(a) * r), [0x3f5a2c, 0x4d6a34, 0x36502a][i % 3]));
  }
  return concat(parts);
}
function cactus() {
  const G = 0x4d6040, arm = (s, y, h) => tube([[0, y, 0], [s * 260, y + 40, 0], [s * 360, y + 230, 0], [s * 360, y + h, 0]], 85, 75, G, 8);
  const tip = (x, y, r) => tinted(placed(new THREE.SphereGeometry(r, 8, 6), x, y, 0), G);
  return concat([tube([[0, 0, 0], [0, 900, 0], [10, 1900, 0]], 125, 115, G), tip(10, 1900, 115), arm(1, 850, 850), tip(360, 1700, 75), arm(-1, 600, 700), tip(-360, 1300, 75)]);
}
function sakura() {
  const parts = [tube([[0, 0, 0], [40, 500, 0], [-60, 1150, 30]], 105, 65, 0x3a2824, 5), tube([[0, 800, 0], [-300, 1300, 40], [-560, 1650, 60]], 55, 25, 0x3a2824, 4), tube([[0, 900, 0], [260, 1350, -40], [520, 1600, -60]], 55, 25, 0x3a2824, 4)];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, r = i ? 560 : 0, y = 1650 + (i % 3) * 230;
    parts.push(tinted(placed(rough(new THREE.IcosahedronGeometry(470 - (i % 3) * 60, 2), 150), Math.cos(a) * r, y, Math.sin(a) * r), [0xe890b0, 0xf4b4cc, 0xd87aa0][i % 3]));
  }
  return concat(parts);
}
function bamboo() {
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const x = (hash(i) - 0.5) * 900, z = (hash(i + 20) - 0.5) * 900, h = 2700 + hash(i + 40) * 1700, lean = (hash(i + 60) - 0.5) * 900;
    parts.push(tube([[x, 0, z], [x + lean * 0.12, h * 0.4, z], [x + lean * 0.45, h * 0.8, z], [x + lean, h, z]], 46, 16, i % 2 ? 0x5c7a34 : 0x6f8c3a, 7));
    for (let k = 0; k < 6; k++) {                 // leaves hang in tufts from the upper half
      const f = 0.5 + k * 0.09, g = new THREE.ConeGeometry(130, 620, 4, 1, true); g.scale(1, 1, 0.25);
      parts.push(tinted(placed(g, x + lean * f * f + (hash(i * 9 + k) - 0.5) * 380, h * f, z + (hash(i * 7 + k) - 0.5) * 380, 2.5, k * 1.3 + i, 0), k % 2 ? 0x3e6a2a : 0x527f34));
    }
  }
  return concat(parts);
}
const FLORA = { palm, pine, tree, cactus, sakura, bamboo };

/* ---------- billboards ---------- */
const ADS = [['OLI KILAT', 'mesin adem, gas terus', '#0b2a4a', '#ffd166'], ['KOPI RADEN', 'buka 24 jam', '#3a1c10', '#ffe3b8'], ['RHADZOR ARCADE', 'main sebentar', '#1a1030', '#ff6a94'],
  ['HOTEL SENJA', 'kamar masih ada', '#f2f5f7', '#d3122f'], ['BENGKEL PAKDE', 'dari baut sampai turbo', '#0d3b33', '#9dffd6'], ['BAN SAGARA', 'cengkeram di hujan', '#101418', '#7fe9ff']];
function adTexture() {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H * ADS.length;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const draw = () => {
    const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
    ADS.forEach(([name, line, bg, ink], i) => {
      x.fillStyle = bg; x.fillRect(0, i * H, W, H); x.fillStyle = ink;
      let s = 78; do { x.font = `900 ${s}px Orbitron, sans-serif`; s -= 3; } while (x.measureText(name).width > W * 0.88);
      x.fillText(name, W / 2, i * H + H * 0.42);
      x.font = '600 34px "Exo 2", sans-serif'; x.fillText(line, W / 2, i * H + H * 0.72);
    });
    tex.needsUpdate = true;
  };
  draw(); document.fonts.ready.then(draw);
  return tex;
}

/* ---------- a pool of instances ---------- */
export class Many {
  constructor(scene, geo, mat, max) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.o = new THREE.Object3D();
    scene.add(this.mesh);
  }
  add(p, yaw, scale = 1, sz = scale) {
    if (this.mesh.count >= this.max) return -1;
    this.o.position.set(p.x, p.y, p.z); this.o.rotation.set(0, yaw, 0); this.o.scale.set(scale, scale, sz); this.o.updateMatrix();
    this.mesh.setMatrixAt(this.mesh.count, this.o.matrix);
    return this.mesh.count++;
  }
}

export class Props {
  constructor(scene, quality) {
    const n = quality.props;
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.posts = new Many(scene, concat([
      tube([[0, 380, 0], [0, POST_H * 0.6, 0], [0, POST_H * 0.93, 0], [ARM * 0.25, POST_H, 0], [ARM, POST_H + 60, 0]], 42, 26, 0x4a4d52, 12),
      tinted(placed(new THREE.BoxGeometry(420, 46, 150), ARM, POST_H + 40, 0), 0x2c2e32),
    ]), plain, 24);
    this.lamp = new THREE.MeshBasicMaterial();
    this.heads = new Many(scene, placed(new THREE.BoxGeometry(360, 16, 110), ARM, POST_H + 12, 0), this.lamp, 24);
    this.flora = Object.fromEntries(Object.entries(FLORA).map(([k, make]) => [k, new Many(scene, make(), plain, n)]));

    const sign = concat([tinted(placed(new THREE.CylinderGeometry(70, 80, 2300, 8), 0, 1150, 0), 0x3a3c42), tinted(placed(new THREE.BoxGeometry(2700, 1400, 90), 0, 2900, 0), 0x24262b)]);
    this.signs = new Many(scene, sign, plain, 6);
    const ads = new THREE.MeshBasicMaterial({ map: adTexture() }), face = placed(new THREE.PlaneGeometry(2580, 1290), 0, 2900, 50);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(6), 1);
    face.setAttribute('aCell', this.cell);
    ads.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute float aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = vec2(uv.x, 1. - (aCell + 1. - uv.y) / ${ADS.length}.);`); };
    this.ads = new Many(scene, face, ads, 6);

    /* tunnel lining: one slice per track segment, plus the hill it runs through */
    const arc = (r, h, from = WALL + 0.06) => { const s = []; s.push([from * U, 0]); for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; s.push([Math.cos(a) * r * U, h * 0.36 + Math.sin(a) * h * 0.64]); } s.push([-from * U, 0]); return s; };
    const lining = arc(WALL + 0.06, 3900), pos = [], uv = [], idx = [];
    lining.forEach(([x, y], i) => { const v = i / (lining.length - 1); pos.push(x, y, 0, x, y, SEG_R * 1.02); uv.push(v, 0, v, 1); if (i) { const b = i * 2; idx.push(b - 2, b, b - 1, b, b + 1, b - 1); } });
    const slice = new THREE.BufferGeometry();
    slice.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); slice.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); slice.setIndex(idx);
    this.seg = new THREE.InstancedBufferAttribute(new Float32Array(ROWS), 1);
    slice.setAttribute('aSeg', this.seg);
    this.tunnel = new Many(scene, slice, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...shared, uEdge: { value: pal.edge } },
      vertexShader: 'attribute float aSeg; varying vec2 vT; varying float vDepth, vY; void main(){ vT = vec2(uv.x, aSeg + uv.y); vY = position.y; vec4 mv = viewMatrix * instanceMatrix * vec4(position, 1.); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: HEAD + `varying vec2 vT; varying float vY; uniform vec3 uEdge;
        void main(){
          float s = vT.y, u = vT.x;
          vec4 n = texture2D(uNoise, vec2(s / 6., u * 3.));
          float tile = vY < 1500. ? .8 + .2 * step(.04, fract(s * 4.)) * step(.06, fract(vY / 190.)) : .55;
          vec3 c = mix(vec3(.3, .29, .27), vec3(.62, .6, .54), step(vY, 1500.)) * tile * (.6 + .55 * n.g);
          c *= 1. - .6 * smoothstep(.03, .0, abs(fract(s / 6.) - .5));                                   // rings
          // rows of lamps left and right of the crown
          float row = min(abs(u - .36), abs(u - .64)), along = abs(fract(s / 4.) - .5) * 4.;
          float lamp = smoothstep(.013, .008, row) * smoothstep(.75, .7, along);
          float spill = exp(-row * 9.) * (.55 + .45 * smoothstep(2., 0., along));
          vec3 l = vec3(1., .82, .6) * (.16 + 1.1 * spill);
          vec3 col = c * l + vec3(4.4, 3.5, 2.5) * lamp;
          col += uEdge * .9 * smoothstep(26., 12., abs(vY - 1560.));
          gl_FragColor = vec4(col, 1.);
          ${FINISH}
        }`,
    }), ROWS);

    const hill = new THREE.Shape(), hole = new THREE.Path();
    const top = [[-7.5, 0], [-6.2, 1700], [-4.4, 4300], [-2.2, 6000], [0.4, 6700], [2.6, 5700], [4.8, 3900], [6.4, 1500], [7.5, 0]];
    hill.moveTo(top[0][0] * U, -60); for (const [x, y] of top) hill.lineTo(x * U, y); hill.lineTo(7.5 * U, -60);
    lining.forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, -50))); hole.lineTo(lining.at(-1)[0], -50);
    hill.holes.push(hole);
    this.portals = new Many(scene, new THREE.ShapeGeometry(hill), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...shared, uGround: { value: pal.ground } },
      vertexShader: 'varying vec3 vP; varying float vDepth; void main(){ vP = position; vec4 mv = viewMatrix * instanceMatrix * vec4(position, 1.); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: HEAD + `varying vec3 vP; uniform vec3 uGround;
        void main(){
          vec2 p = abs(vP.xy); float frame = step(p.x, ${((WALL + 0.62) * U).toFixed(1)}) * step(vP.y, 4700.);
          vec4 n = texture2D(uNoise, vP.xy / 5200.), f = texture2D(uNoise, vP.xy / 900.);
          vec3 earth = uGround * (.45 + 1.1 * n.g) * (.6 + .8 * f.g) + vec3(.02, .025, .012);
          vec3 wall = vec3(.4, .39, .37) * (.65 + .5 * n.g) * (.85 + .15 * step(.03, fract(vP.y / 620.)));
          vec3 l = uAmb * .8 + uSunCol * mix(.12, .55, uDay) + uLamp * .5 * exp(-vP.y / 3000.) * frame + uFlash * vec3(.4, .5, .7);
          gl_FragColor = vec4(mix(earth, wall, frame) * l + vec3(1., .8, .5) * frame * .35 * smoothstep(700., 0., abs(length(vec2(vP.x, max(vP.y - 1404., 0.) * 1.44)) - ${((WALL + 0.06) * U).toFixed(1)})), 1.);
          ${FINISH}
        }`,
    }), 4);
  }

  /** `clear`: the row around which nothing stands, so the garage camera sees the car */
  update(track, glows, clear, neon) {
    this.lamp.color.copy(pal.lamp).multiplyScalar(4);
    const all = [this.posts, this.heads, this.signs, this.ads, this.tunnel, this.portals, ...Object.values(this.flora)];
    for (const m of all) m.mesh.count = 0;
    const segs = track.segments, n = segs.length, L = pal.lamp, zone = zoneNow(G);
    for (let i = 0; i < ROWS - 1; i++) {
      const s = segs[path.segIndex[i]];
      if (s.tunnel) {
        const p = sample(i, 0, 0, ROADW), before = segs[(s.index + n - 1) % n].tunnel, after = segs[(s.index + 1) % n].tunnel;
        const k = this.tunnel.add(p, p.heading);
        if (k >= 0) this.seg.setX(k, s.index);
        if (!before) this.portals.add(p, p.heading);
        if (!after) this.portals.add(sample(i + 1, 0, 0, ROADW), p.heading);
        continue;
      }
      if (track.wild || !s.props.length || Math.abs(i - clear) < 14) continue;
      for (const pr of s.props) {
        const byCut = s.cut?.side === pr.side;            // a short cut runs where these would stand
        if (byCut && (pr.kind === 'sign' || (pr.kind === 'post' && cutOpen(s.cut, s.index)))) continue;
        if (pr.kind === 'post') {
          const p = sample(i, pr.side * (WALL + 0.05), 0, ROADW), yaw = p.heading + (pr.side < 0 ? Math.PI : 0);      // the arm (local +x) reaches over the road
          this.posts.add(p, yaw); this.heads.add(p, yaw);
          neon.lamp(p.x + Math.cos(yaw) * ARM, p.y + POST_H, p.z - Math.sin(yaw) * ARM);
          glows.add(p.x + Math.cos(yaw) * ARM, p.y + POST_H, p.z - Math.sin(yaw) * ARM, 620, L.r * 0.9, L.g * 0.9, L.b * 0.9);
        } else if (pr.kind === 'flora') {
          // one by the road, a couple further out where nobody built
          for (let k = 0; k < (zone.city > 0.5 ? 1 : 3); k++) {
            const r = hash(s.index * 3 + k * 977), side = k === 1 ? -pr.side : pr.side;
            if (!k && byCut) continue;
            if (zone.flora === 'none' || (zone.side === 'sea' && k)) break;
            this.flora[zone.flora].add(sample(i + hash(s.index + k) * 0.9, side * (k ? 2.8 + r * 7 : 2.02 + r * 0.35), -4, ROADW), s.index * 1.7 + k, (0.75 + r * 0.55) * (zone.flora === 'pine' ? 1.15 : 1));
          }
        } else {
          const p = sample(i, pr.side * 2.75, 0, ROADW), yaw = p.heading + Math.PI + pr.side * 0.22;       // facing the driver
          this.signs.add(p, yaw);
          const k = this.ads.add(p, yaw);
          if (k >= 0) this.cell.setX(k, s.index % ADS.length);
        }
      }
    }
    this.cell.needsUpdate = this.seg.needsUpdate = true;
    for (const m of all) m.mesh.instanceMatrix.needsUpdate = true;
  }
}
