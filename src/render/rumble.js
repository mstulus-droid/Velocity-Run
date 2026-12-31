// What the rumble puts on the road: boxes, oil, the mark where something is about
// to land, the bumper and the bolt. Every attack is seen to leave the car it comes from. All of it is in the scene from the start,
// so nothing has to be prepared in the middle of a race.

import * as THREE from 'three';
import { SEGLEN, SEG_R, ROADW, ROAD_ROWS, LIT, UNITS_PER_M, Z_STRETCH, clamp, rnd } from '../config.js';
import { sample, rowForDz } from './path.js';
import { placed, concat, tinted, shared, softDot, HEAD, FINISH } from './geo.js';
import { Many } from './props.js';
import { ROAD_TOP } from './road.js';
import { LOCK, WAVE_R, HOLD, ROCK_T, ROCK_LIFE, RAM_T, WIND } from '../rumble.js';
import { G, ST, wrapDz } from '../game.js';

const seen = (dz) => dz > -SEGLEN * 40 && dz < (ROAD_ROWS - 8) * SEGLEN;
function paint(w, draw) {
  const c = document.createElement('canvas'); c.width = c.height = w;
  draw(c.getContext('2d'));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}
/** The box: a dark face, a bright frame and a question mark on every side (a bolt there looked like a promise of thunder). */
const face = () => paint(128, (x) => {
  x.fillStyle = '#2a0f52'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#ffc42e'; x.lineWidth = 16; x.strokeRect(8, 8, 112, 112);
  x.strokeStyle = x.fillStyle = '#fff6d8'; x.lineWidth = 15; x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.arc(64, 48, 19, -2.9, 0.75); x.quadraticCurveTo(64, 68, 64, 77); x.stroke();
  x.beginPath(); x.arc(64, 98, 9, 0, 7); x.fill();
});
/** A puddle with ragged edges and the colours oil has in the light. */
const puddle = () => paint(256, (x) => {
  const blob = (r) => {
    x.beginPath();
    for (let i = 0; i <= 60; i++) { const a = (i / 60) * 6.2832, q = r * (0.86 + 0.09 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7)); x.lineTo(128 + Math.cos(a) * q, 128 + Math.sin(a) * q); }
  };
  blob(124); x.fillStyle = '#050507'; x.fill(); x.clip();
  x.strokeStyle = '#c56bff'; x.lineWidth = 22; x.stroke();       // a bright rim: from afar it is all one sees of it
  for (const [r, c] of [[112, '#7a2bd0'], [98, '#1c6cff'], [84, '#18c48a'], [70, '#e0b020'], [56, '#d0327a']]) { blob(r); x.strokeStyle = c; x.globalAlpha = 0.9; x.lineWidth = 9; x.stroke(); }
});
const target = () => paint(256, (x) => {
  x.strokeStyle = '#fff'; x.fillStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 18;
  x.beginPath(); x.arc(128, 128, 112, 0, 7); x.fill(); x.stroke();
  x.lineWidth = 12;
  for (const a of [0, 1.571, 3.142, 4.712]) { x.beginPath(); x.moveTo(128 + Math.cos(a) * 60, 128 + Math.sin(a) * 60); x.lineTo(128 + Math.cos(a) * 112, 128 + Math.sin(a) * 112); x.stroke(); }
});
/** A stone out of the volcano: a black crust, fire in its cracks. */
const crust = () => paint(256, (x) => {
  x.fillStyle = '#6f3520'; x.fillRect(0, 0, 256, 256); x.lineCap = 'round';
  for (const [w, c] of [[17, '#7a1a04'], [9, '#ff5a0c'], [4, '#ffe08a']]) {
    x.strokeStyle = c; x.lineWidth = w;
    for (let i = 0; i < 15; i++) { let a = i * 2.4, px = (i * 97) % 256, py = (i * 61) % 256; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { a += Math.sin(i * 7.3 + k * 2.1); px += Math.cos(a) * 30; py += Math.sin(a) * 30; x.lineTo(px, py); } x.stroke(); }
  }
});
/** The front of a blast: a soft ring, brightest at its outer edge. */
const wave = () => paint(256, (x) => {
  const g = x.createRadialGradient(128, 128, 40, 128, 128, 126);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,.22)'); g.addColorStop(0.9, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
});
/** What a hit leaves on the asphalt: soot and cracks that run outwards. */
const scar = () => paint(256, (x) => {
  const g = x.createRadialGradient(128, 128, 8, 128, 128, 120);
  g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.45, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#000'; x.lineCap = 'round';
  for (let i = 0; i < 11; i++) {
    let a = (i / 11) * 6.283 + rnd(-0.2, 0.2), px = 128, py = 128;
    for (let k = 0; k < 5; k++) { x.lineWidth = 9 - k * 1.7; x.beginPath(); x.moveTo(px, py); a += rnd(-0.45, 0.45); px += Math.cos(a) * 22; py += Math.sin(a) * 22; x.lineTo(px, py); x.stroke(); }
  }
});
const flat = (w, l = w) => placed(new THREE.PlaneGeometry(w, l), 0, 0, 0, -Math.PI / 2);

/** The bumper: a fat red bar on two rams, wider than the car so that the driver sees it on both sides; its ends sweep back. */
function bumper() {
  const side = Math.PI / 2, bar = (r, l, x, z, turn, c) => tinted(placed(new THREE.CylinderGeometry(r, r, l, 16), x, 430, z, 0, turn, side), c);
  return new THREE.Mesh(concat([
    bar(250, 1500, 0, 1900, 0, 0xe01018), ...[-1, 1].flatMap((s) => [
      tinted(placed(new THREE.SphereGeometry(250, 16, 12), s * 750, 430, 1900), 0xe01018),
      bar(250, 700, s * 980, 1640, s * 0.85, 0xe01018), bar(262, 150, s * 1010, 1606, s * 0.85, 0xf4f4f4), bar(225, 130, s * 1255, 1326, s * 0.85, 0x16181c),
      bar(268, 150, s * 420, 1900, 0, 0xf4f4f4), tinted(placed(new THREE.CylinderGeometry(95, 95, 900, 10), s * 400, 400, 1400, side), 0xaab2bc),
    ]),
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.25, envMapIntensity: 1.3, emissive: 0x3a0406 }));
}
/** Lightning from one car to another, along the road and a little above it: two crossed ribbons, drawn anew every frame. */
const LINKS = 15;
class Arc {
  constructor(scene) {
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(LINKS * 2 * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', this.pos);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.35, 3), side: THREE.DoubleSide, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }
  /** a, b: [units ahead of the player, across]. `far`: how much of the way it has come, `k`: how thick. */
  draw(a, b, far, k, glows) {
    const out = this.pos.array; let at = 0, last = null;
    for (let i = 0; i <= LINKS; i++) {
      const f = (i / LINKS) ** 1.7 * far, loose = Math.sin(Math.min(1, f * 1.15) * Math.PI), p = sample(rowForDz(a[0] + (b[0] - a[0]) * f), a[1] + (b[1] - a[1]) * f + rnd(-0.24, 0.24) * loose, ROAD_TOP + 800 - 350 * f + 650 * loose + rnd(-450, 450) * loose, ROADW);
      const w = k * (30 + 0.0035 * Math.abs(a[0] + (b[0] - a[0]) * f) * Z_STRETCH), now = [p.x, p.y, p.z, w];
      if (last) for (const [ox, oy] of [[0, 1], [1, 0]]) for (const [q, s] of [[last, -1], [last, 1], [now, -1], [now, -1], [last, 1], [now, 1]]) { out[at++] = q[0] + ox * s * q[3]; out[at++] = q[1] + oy * s * q[3]; out[at++] = q[2]; }
      if (i % 3 === 0) glows.add(p.x, p.y, p.z, 500 + w * 4, 0.01 * k, 0.03 * k, 0.12 * k);
      last = now;
    }
    this.pos.needsUpdate = true; this.mesh.visible = true;
  }
}
/** The front of the shockwave: a shell of light that swells out of the car. */
function dome() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 12, 0, 6.2832, 0, Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
    vertexShader: 'varying vec3 vN, vV; varying float vH; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vH = position.y; vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: `uniform float uK; varying vec3 vN, vV; varying float vH;
      void main(){ float rim = pow(max(1. - abs(dot(normalize(vN), normalize(vV))), 0.), 1.6); gl_FragColor = vec4(vec3(.35, 1.5, 2.2) * (rim * .8 + .5 * pow(1. - vH, 5.) + .05) * uK, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.t = 9;
  return m;
}
/** Two crossed pairs of ribbons that zigzag down from the clouds; turned anew for every flicker. */
function bolt() {
  const pos = [], N = 14, H = 15000;
  for (const turn of [0, Math.PI / 2]) for (const [w, wild] of [[150, 900], [60, 2300]]) {
    let last = null;
    for (let i = 0; i <= N; i++) {
      const y = H * (1 - i / N), off = i === N ? 0 : (Math.random() - 0.5) * wild, a = [off - w, y], b = [off + w, y];
      if (last) for (const [x, up] of [last[0], last[1], a, a, last[1], b]) pos.push(x * Math.cos(turn), up, x * Math.sin(turn));
      last = [a, b];
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.8, 5), side: THREE.DoubleSide, fog: false }));
  m.frustumCulled = false;
  return m;
}

/** The twister: a funnel of dust open at the top, two skins turning at their own pace; the shader bends it and tears holes in it. */
const TALL = 8200;
function twister() {
  const skin = (wide, turn) => {
    const at = Array.from({ length: 25 }, (_, i) => { const h = i / 24; return new THREE.Vector2(wide * (480 * Math.exp(-h * 22) + 340 + 520 * h + 1700 * h ** 2.4), h * TALL); });
    return new THREE.Mesh(new THREE.LatheGeometry(at, 28), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...shared, uTurn: { value: turn }, uK: { value: 1 } },
      vertexShader: `uniform float uT, uK; varying float vDepth, vRim; varying vec2 vUv; varying vec3 vAt;
        void main(){
          vUv = uv; float h = position.y / ${TALL}.;
          vec3 p = position * vec3(uK, .25 + .75 * uK, uK);
          p.xz += h * vec2(sin(uT * 2.3 - h * 4.6), cos(uT * 1.9 - h * 3.9)) * 620.;
          vec4 mv = modelViewMatrix * vec4(p, 1.); vDepth = -mv.z; vAt = mv.xyz;
          vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: HEAD + `uniform float uTurn, uK; varying float vRim; varying vec2 vUv; varying vec3 vAt;
        void main(){
          float h = vUv.y;
          vec2 at = vec2(vUv.x * 2. - uT * uTurn, h * 1.1);
          float a = texture2D(uNoise, at + vec2(-h * 1.7, 0.)).g, b = texture2D(uNoise, vec2(vUv.x * 3. - uT * uTurn * 2.1 - h * 5., h * 4.2 - vUv.x * 2.)).b;
          float band = smoothstep(.36, .62, b), thick = .3 + .7 * smoothstep(.34, .6, a * .45 + b * .55);
          vec3 dust = mix(vec3(.13, .1, .075), vec3(.7, .57, .41), band * .8 + a * .2);
          vec3 light = uAmb * .75 + uSunCol * (.16 + .2 * vRim) + uLamp * .12 * (1. - h) + vec3(.05, .045, .04);
          gl_FragColor = vec4(dust * light + uFlash * .5, thick * smoothstep(.04, .5, min(vRim, abs(dot(normalize(cross(dFdx(vAt), dFdy(vAt))), normalize(vAt))))) * (1. - smoothstep(.6, 1., h)) * smoothstep(2200., 6500., vDepth) * .97 * uK);${FINISH}
        }`,
    }));
  };
  const g = new THREE.Group(); g.add(skin(0.62, 1.7), skin(1, 1.15));
  g.children.forEach((m, i) => { m.renderOrder = 5 + i; m.frustumCulled = false; });
  return g;
}
/** The golden spanner, standing on its ring. */
function spanner() {
  const s = new THREE.Shape(); s.moveTo(-70, -330); s.lineTo(70, -330); s.lineTo(70, 190); s.lineTo(210, 300); s.lineTo(210, 520); s.lineTo(95, 560); s.lineTo(95, 370); s.lineTo(-95, 370); s.lineTo(-95, 560); s.lineTo(-210, 520); s.lineTo(-210, 300); s.lineTo(-70, 190); s.lineTo(-70, -330);
  const m = new THREE.Mesh(concat([placed(new THREE.ExtrudeGeometry(s, { depth: 70, bevelEnabled: true, bevelSize: 16, bevelThickness: 16, bevelSegments: 1 }), 0, 0, -35), placed(new THREE.TorusGeometry(140, 58, 10, 22), 0, -440, 0)]),
    new THREE.MeshStandardMaterial({ color: 0xffb62a, roughness: 0.22, metalness: 0.9, envMapIntensity: 1.7, emissive: 0xff9a00, emissiveIntensity: 0.3 }));
  m.scale.setScalar(0.95);
  return m;
}

/** Glowing shards. They live on the road, like the smoke in tyres.js, so they stay where the hit was while the cars drive on; they fall and bounce. */
class Shards {
  constructor(scene, n) {
    this.p = Array.from({ length: n }, () => ({ life: 0 })); this.next = 0; this.live = false;
    this.pos = new Float32Array(n * 3).fill(-1e6); this.col = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 330, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: softDot() }));
    this.points.frustumCulled = false; this.points.layers.set(1);
    scene.add(this.points);
  }
  /** `n` of them from z, x: thrown `wide` lanes and `high` units a second, carried along the road at vz. */
  burst(z, x, n, { wide = 1, high = 4000, up = 200, along = 900, vz = 0, colors, life = 0.8 }) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283), k = Math.sqrt(Math.random()), c = colors[i % colors.length];
      this.p[this.next] = { z, x, up: up * rnd(0.3, 1.3), vz: vz + Math.sin(a) * k * along, vx: Math.cos(a) * k * wide, vup: rnd(0.15, 1) * high, life: 1, rate: 1 / (life * rnd(0.6, 1.3)), c };
      this.next = (this.next + 1) % this.p.length;
    }
    this.live = true;
  }
  update(dt) {
    if (!this.live) return;
    this.live = false;
    this.p.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt * p.rate; p.vup -= 9500 * dt; p.up += p.vup * dt; p.x += p.vx * dt; p.z += p.vz * dt;
        if (p.up < 30 && p.vup < 0) { p.up = 30; p.vup *= -0.45; p.vx *= 0.6; p.vz *= 0.8; }
      }
      const dz = p.life > 0 ? wrapDz(p.z) : 1e9;
      if (!seen(dz)) { p.life = 0; this.pos[i * 3 + 1] = -1e6; return; }
      this.live = true;
      const s = sample(rowForDz(dz), p.x, ROAD_TOP + p.up, ROADW), k = Math.min(1, p.life * 1.6);
      this.pos.set([s.x, s.y, s.z], i * 3); this.col.set([p.c[0] * k, p.c[1] * k, p.c[2] * k], i * 3);
    });
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.color.needsUpdate = true;
  }
}

const GOLD = [[2.6, 1.6, 0.25], [1.6, 0.5, 2.8], [2.6, 2.4, 1.6]], FIRE = [[3, 1.1, 0.2], [3, 2, 0.7], [1.2, 1.1, 1]], ZAP = [[0.7, 1.6, 4], [2.6, 3, 4]], ICE = [[0.3, 1.8, 2.6], [1.8, 2.6, 2.8]], OIL = [[1, 0.25, 1.9], [0.1, 0.5, 1.6], [0.5, 1.3, 0.6]], FOAM = [[0.5, 0.75, 0.85], [0.9, 1.05, 1.1], [0.25, 0.5, 0.6]], DUST = [[0.7, 0.5, 0.3], [0.4, 0.3, 0.2], [1, 0.85, 0.6]];
/** What each event in G.rum.fx looks like: shards, a wave over the road (how wide it gets, its colour), a scar, puffs of dust. */
const SHOW = {
  box: { n: 34, wide: 1.1, high: 4200, up: 700, colors: GOLD, wave: [2600, 1.4, 0.8, 0.2] },
  throw: { n: 12, wide: 0.4, high: 2600, up: 900, colors: ZAP, ride: true },
  discharge: { n: 22, wide: 0.5, high: 3400, up: 1100, colors: ZAP, ride: true, kick: [1.6, -500] },
  bumper: { n: 26, wide: 0.9, high: 3400, up: 500, ahead: 600, colors: FIRE, ride: true, kick: [-1.8, 300] },
  bump: { n: 60, wide: 2, high: 6600, along: 1500, up: 600, colors: FIRE, wave: [6400, 2.6, 1.3, 0.5], dust: 8, ride: true, kick: [2, 0] },
  spill: { n: 0, dust: 0, kick: [-1.2, 400] },
  shield: { n: 22, wide: 0.9, high: 2600, up: 500, colors: ICE, wave: [3600, 0.2, 1.3, 1.8], ride: true },
  block: { n: 46, wide: 1.7, high: 4600, up: 700, colors: ICE, wave: [5200, 0.4, 1.8, 2.4], ride: true },
  splash: { n: 26, wide: 0.7, high: 3000, colors: OIL },
  bolt: { n: 46, wide: 1.8, high: 6200, colors: ZAP, wave: [6200, 0.6, 1.3, 3], scar: 1700, dust: 6 },
  rock: { n: 44, wide: 1.7, high: 5600, along: 1200, colors: FIRE, wave: [5600, 2.6, 0.8, 0.15], scar: 2600, dust: 9 },
  surf: { n: 40, wide: 0.9, high: 4600, along: 1300, up: 900, colors: FOAM, dust: 5 },
  wave: { n: 60, wide: 2.6, high: 3200, along: 3400, colors: ICE, wave: [WAVE_R * Z_STRETCH * 2, 0.6, 1.9, 3], dome: true, dust: 8, ride: true, kick: [0, 1900] },
  whirl: { n: 20, wide: 0.7, high: 5200, colors: DUST, dust: 8, ride: true, kick: [1.4, -300] },
  twister: { n: 34, wide: 1.5, high: 7600, along: 1500, colors: DUST, dust: 10, ride: true },
  land: { n: 16, wide: 1, high: 2200, colors: FIRE, wave: [2800, 0.9, 0.7, 0.5], dust: 7, ride: true },
};

const POOL = 3;
export class Rumble {
  constructor(scene, shards) {
    const decal = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.boxes = new Many(scene, new THREE.BoxGeometry(640, 640, 640), new THREE.MeshBasicMaterial({ map: face() }), 20);
    this.boxes.mesh.layers.enable(LIT);
    this.oil = new Many(scene, flat(ROADW * 0.44, SEG_R * 3.4), decal(puddle()), 16);
    this.oil.mesh.renderOrder = 2;
    const lump = new THREE.IcosahedronGeometry(640, 2), P = lump.attributes.position;
    for (let i = 0; i < P.count; i++) { const k = 0.82 + 0.2 * Math.sin(P.getX(i) * 0.013 + 1) * Math.cos(P.getY(i) * 0.016) + 0.12 * Math.sin(P.getZ(i) * 0.021); P.setXYZ(i, P.getX(i) * k, P.getY(i) * k, P.getZ(i) * k); }
    this.stones = new Many(scene, lump, new THREE.MeshBasicMaterial({ map: crust(), color: new THREE.Color(1.7, 1.5, 1.4) }), 6);
    const pool = (make) => Array.from({ length: POOL }, () => { const m = make(); m.visible = false; scene.add(m); return m; }), mark = target();
    this.marks = pool(() => { const m = new THREE.Mesh(flat(1), decal(mark)); m.renderOrder = 3; return m; });
    this.rams = pool(bumper);                                // the first is ours: world.js puts it on the car
    this.arcs = Array.from({ length: POOL }, () => new Arc(scene)); this.domes = pool(dome);
    this.drips = new Many(scene, new THREE.SphereGeometry(62, 10, 8), new THREE.MeshStandardMaterial({ color: 0x120820, roughness: 0.12, metalness: 0.5, envMapIntensity: 1.6, emissive: 0x1c0636 }), 44);      // oil on its way out of the tail
    this.bolts = pool(bolt); this.funnels = pool(twister); this.keys = pool(spanner);
    this.bits = new Many(scene, new THREE.BoxGeometry(190, 40, 130), new THREE.MeshLambertMaterial({ color: 0x5a4630 }), 48);      // what it has torn loose
    this.dots = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(flat(1), decal(mark)); m.renderOrder = 3; m.visible = false; scene.add(m); return m; });      // the line a twister will take past the player
    const ring = wave(), burnt = scar();
    this.waves = pool(() => { const m = new THREE.Mesh(flat(1), decal(ring)); m.material.blending = THREE.AdditiveBlending; m.renderOrder = 4; m.t = 9; return m; });
    this.scars = pool(() => { const m = new THREE.Mesh(flat(1), decal(burnt)); m.renderOrder = 1; m.t = 9; return m; });
    this.spots = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(flat(1), decal(mark)); m.renderOrder = 3; m.visible = false; scene.add(m); return m; });      // where one will come down
    this.next = 0;
    this.shards = new Shards(scene, shards);
    // the rivals' shields: like the player's own
    const skin = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: shared.uT },
      vertexShader: 'varying vec3 vN, vV, vP; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vP = position; vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader: `uniform float uT; varying vec3 vN, vV, vP;
        void main(){ float rim = pow(max(1. - abs(dot(vN, vV)), 0.), 2.); float band = pow(.5 + .5 * sin(vP.z * 9. - uT * 6.), 8.);
          gl_FragColor = vec4(vec3(.25, 1.5, 2.) * (rim * .7 + band * .1), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), ball = new THREE.SphereGeometry(1, 20, 14);
    this.shells = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(ball, skin); m.scale.set(960, 780, 1750); m.visible = false; scene.add(m); return m; });
  }

  /** Lay something on the road, tilted the way the road goes. */
  lay(o, dz, x, up, half) {
    const row = rowForDz(dz), a = sample(row + half, x, 0, ROADW).y, b = sample(row - half, x, 0, ROADW).y, p = sample(row, x, ROAD_TOP + up, ROADW);
    o.position.set(p.x, p.y, p.z); o.rotation.set(-Math.atan2(a - b, half * 2 * SEG_R), p.heading, 0, 'YXZ');
  }

  update(dt, t, world, racing) {
    const { glows } = world;
    for (const m of [...this.marks, ...this.rams, ...this.arcs.map((a) => a.mesh), ...this.bolts, ...this.shells, ...this.funnels, ...this.keys, ...this.dots, ...this.spots]) m.visible = false;
    this.stones.mesh.count = this.boxes.mesh.count = this.oil.mesh.count = this.bits.mesh.count = this.drips.mesh.count = 0;
    if (racing && G.rum) {
      if (G.state === ST.COUNT) for (const m of [...this.waves, ...this.scars, ...this.domes]) m.t = 9;      // a new race, a clean road
      for (const e of G.rum.fx.splice(0)) this.play(e, world);
      this.pose(G.rum, dt, t, glows); this.twist(G.rum, dt, t, world); this.spanners(G.rum, t, glows); this.fallout(G.rum, dt, t, glows); this.bumpers(G.rum, t, glows);
    }
    this.shards.update(dt); this.spread(dt, racing && G.rum);
    this.drips.mesh.instanceMatrix.needsUpdate = this.stones.mesh.instanceMatrix.needsUpdate = this.bits.mesh.instanceMatrix.needsUpdate = this.boxes.mesh.instanceMatrix.needsUpdate = this.oil.mesh.instanceMatrix.needsUpdate = true;
  }

  play({ kind, z, x, v, me }, world) {
    const S = SHOW[kind], vz = S.ride ? v * 0.96 : 0;
    if (me && S.kick) { world.pitch.v += S.kick[0]; world.heave.v += S.kick[1]; }      // the car feels it go
    if (S.dome) Object.assign(this.domes[(this.next + 1) % POOL], { t: 0, z, x, vz: v });
    this.shards.burst(z + (S.ahead ?? 0), x, S.n, { ...S, vz });
    const m = this.next = (this.next + 1) % POOL;
    if (S.wave) Object.assign(this.waves[m], { t: 0, z, x, vz, look: S.wave });
    if (S.scar) Object.assign(this.scars[m], { t: 0, z, x, size: S.scar });
    for (let i = 0; i < (S.dust ?? 0); i++) world.smoke.puff(z + rnd(-300, 300), x + rnd(-0.35, 0.35), vz + rnd(-600, 600), 1);
  }

  /** Waves run out over the road, scars stay a while and fade. */
  spread(dt, on) {
    const put = (m, w, half, up) => { const dz = wrapDz(m.z); m.visible = !!on && seen(dz); if (m.visible) { this.lay(m, dz, m.x, up, half); m.scale.set(w, 1, w); } };
    for (const m of this.waves) {
      m.t += dt / 0.55; m.visible = false;
      if (m.t >= 1) continue;
      const [w, r, g, b] = m.look, k = (1 - m.t) ** 1.5;
      m.z += m.vz * dt; m.material.color.setRGB(r * k, g * k, b * k);
      put(m, 500 + (w - 500) * (1 - (1 - m.t) ** 3), 3, 60);
    }
    for (const m of this.domes) {
      m.t += dt / 0.6; m.visible = false;
      if (m.t >= 1) continue;
      m.z += m.vz * dt; put(m, 1, 3, 0);
      const r = 700 + (WAVE_R * Z_STRETCH - 700) * (1 - (1 - m.t) ** 2.4); m.scale.set(r, r * 0.42, r); m.material.uniforms.uK.value = (1 - m.t) ** 1.3;
    }
    for (const m of this.scars) {
      m.t += dt / 5; m.visible = false;
      if (m.t >= 1) continue;
      m.material.opacity = Math.min(1, (1 - m.t) * 2.5);
      put(m, m.size * Math.min(1, 0.6 + m.t * 40), 1.5, 8);
    }
  }

  /** Current running over a car that was struck: sparks that jump about its body. */
  crackle(x, y, z, glows, k) {
    for (let i = 0; i < 3; i++) glows.add(x + rnd(-560, 560), y + rnd(150, 850), z + rnd(-1100, 1100), rnd(260, 620), 0.8 * k, 1.5 * k, 3.4 * k);
  }

  pose(R, dt, t, glows) {
    for (const b of R.boxes) {
      const dz = wrapDz(b.z);
      if (b.gone > 0) { b.grown = 0; continue; }
      b.grown = Math.min(1, (b.grown ?? 1) + dt * 2.6);         // back again: it springs up a little too large
      if (!seen(dz)) continue;
      const air = Math.max(b.air ?? 0, 0), k = b.grown, size = (b.gold ? 1.45 : 1) * (1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2), near = clamp(1 - dz / 9000, 0, 1);
      const { x, y, z, heading } = sample(rowForDz(dz), b.x, ROAD_TOP + (b.gold ? 720 + 2300 * air : 560) + Math.sin(t * 3 + b.x * 3) * (70 + 60 * near), ROADW);
      if (b.gold) {                                          // a pillar of light over it, and the spot it is coming down on
        for (let q = 1; q < 6; q++) glows.add(x, y + q * 900, z, 900, 0.9 / q, 0.6 / q, 0.1 / q);
        if (air) { const m = this.spots[5]; this.lay(m, dz, b.x, 20, 1); m.scale.setScalar(1500); m.material.color.setRGB(2.4, 1.7, 0.3); m.visible = true; }
      }
      this.boxes.add({ x, y, z }, heading + t * 1.6 + b.x, size);
      const beat = 1 + near * 0.6 * Math.sin(t * 8 + b.x * 3);
      glows.add(x, y, z, 1100 * size, 0.55 * beat, 0.3 * beat, 0.06);
    }
    for (const o of R.oils) {
      const dz = wrapDz(o.z), M = this.oil;
      if (!seen(dz) || M.mesh.count >= M.max) continue;
      this.lay(M.o, dz, o.x, 10, 1.3); M.o.scale.setScalar(o.t < 0.9 ? Math.max(0.15, 1 - Math.exp(-o.t * 6) * Math.cos(o.t * 13)) : 1);      // slaps down and settles
      M.o.updateMatrix();
      M.mesh.setMatrixAt(M.mesh.count++, M.o.matrix);
      if (!o.by && o.t < 0.8) for (let i = 0; i < 44; i++) {  // ours is seen pouring out of the tail
        const s = (o.t - i * 0.009) / 0.4;
        if (s > 0 && s < 1) this.drips.add(sample(rowForDz(-430 - 900 * s), G.playerX + 0.16 * Math.sin(i * 2.4) * (0.4 + s), ROAD_TOP + 330 * (1 - s) + 3600 * s * (1 - s) * (0.6 + 0.4 * Math.cos(i * 1.7)), ROADW), 0, 0.7 + 0.6 * Math.abs(Math.sin(i * 3.1)));
      }
      glows.add(M.o.position.x, M.o.position.y + 260, M.o.position.z, 1300, 0.5, 0.14, 0.9);
    }
    R.strikes.slice(0, POOL).forEach((s, i) => this.strike(s, i, t, glows));
    G.rivals.forEach((r, i) => {
      if (!seen(r.dz) || !(r.shieldT > 0 || r.zapT > 0)) return;
      const p = sample(rowForDz(r.dz), r.x, ROAD_TOP + (r.toss ? r.toss.h * 0.5 : 0), ROADW);
      if (r.zapT > 0) this.crackle(p.x, p.y, p.z, glows, Math.min(1, r.zapT * 2));
      if (!(r.shieldT > 0) || (r.shieldT < 2 && Math.sin(t * 26) < 0)) return;      // flickers before it runs out
      const m = this.shells[i];
      m.position.set(p.x, p.y + 380, p.z); m.rotation.y = p.heading + r.yaw; m.visible = true;
      glows.add(p.x, p.y + 450, p.z, 1700, 0.05, 0.3, 0.4);
    });
    if (R.zapT > 0) { const p = sample(rowForDz(0), G.playerX, ROAD_TOP, ROADW); this.crackle(p.x, p.y, p.z, glows, Math.min(1, R.zapT * 2)); }
  }

  /** Out it shoots, a little too far; it punches when it hits, and trembles before it goes. */
  bumpers(R, t, glows) {
    const out = (left) => { const age = RAM_T - left, k = Math.min(1, age / 0.3); return (left < 0.25 ? left / 0.25 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2) * (left < 1.2 && Math.sin(t * 40) > 0.3 ? 0.93 : 1); };
    const [own, ...pool] = this.rams;
    if (R.ramT > 0) {
      const k = out(R.ramT); own.visible = true; own.scale.set(0.5 + 0.5 * k, 0.5 + 0.5 * k, 1); own.position.set(0, 0, -900 * (1 - k) + 700 * Math.sin(Math.min(1, R.punchT / 0.3) * Math.PI));
      const p = sample(rowForDz(700), G.playerX, ROAD_TOP + 350, ROADW); glows.add(p.x, p.y, p.z, 2300, 0.55, 0.07, 0.04);
    }
    G.rivals.filter((r) => r.ramT > 0 && seen(r.dz)).slice(0, pool.length).forEach((r, i) => {
      const m = pool[i], k = out(r.ramT); this.lay(m, r.dz, r.x, 0, 2); m.rotateY(r.yaw); m.translateZ(-900 * (1 - k)); m.scale.set(0.5 + 0.5 * k, 0.5 + 0.5 * k, 1); m.visible = true;
      const p = sample(rowForDz(r.dz + 600), r.x, ROAD_TOP + 400, ROADW); glows.add(p.x, p.y, p.z, 2300, 0.7, 0.09, 0.05);
    });
    const r = R.rusher;
    if (r && r.soon < 2.6) this.path(r.line, r.soon < HOLD, t);
  }
  /** Dots running up the road where something is going to pass; white once it keeps its line. */
  path(x, locked, t) {
    this.dots.forEach((m, k) => {
      this.lay(m, 700 + k * 1000 - ((t * 2600) % 1000), x, 18, 0.5); m.scale.setScalar(760);
      m.material.color.setRGB(...(locked ? [2.8, 2.8, 2.2] : [2.6, 1.5, 0.45])); m.visible = true;
    });
  }

  twist(R, dt, t, world) {
    const here = G.distM * UNITS_PER_M;
    R.twists.slice(0, POOL).forEach((w, i) => {
      const dz = w.dist - here, g = this.funnels[i];
      if (w.soon < 2.2) this.path(w.x, w.soon < HOLD, t);
      if (w.by === null && w.t < WIND * 1.4) {              // ours winds up round the car, and is let go from its nose
        const s = w.t / (WIND * 1.4);
        for (let n = 0; n < 18; n++) {
          const a = n * 0.349 + t * 16, r = 1250 * (1 - 0.6 * s), q = sample(rowForDz(dz * s ** 2 * 0.7 + (Math.sin(a) * r) / Z_STRETCH), G.playerX + (Math.cos(a) * r) / ROADW, ROAD_TOP + 150 + 700 * ((n * 0.37 + s * 2) % 1), ROADW);
          this.bits.o.rotation.set(t * 5 + n, t * 4 + n * 2, n); this.bits.o.position.set(q.x, q.y, q.z); this.bits.o.scale.setScalar(0.5 + 0.12 * (n % 4)); this.bits.o.updateMatrix();
          if (this.bits.mesh.count < this.bits.max) this.bits.mesh.setMatrixAt(this.bits.mesh.count++, this.bits.o.matrix);
        }
        if (dt > 0) for (let n = 0; n < 3; n++) { const a = t * 16 + n * 2.1; world.smoke.puff(G.pos + Math.sin(a) * 420, G.playerX + Math.cos(a) * 0.5, G.speed, 0.8); }
      }
      if (!seen(dz)) return;
      const p = sample(rowForDz(dz), w.x, ROAD_TOP, ROADW), k = clamp(Math.min(w.t * 2.5, (5 - w.t) * 2), 0.02, 1);
      g.position.set(p.x, p.y, p.z); g.visible = true;
      for (const m of g.children) m.material.uniforms.uK.value = k;
      if (dz > 400) for (let n = 0; n < 16; n++) {           // nothing thrown about between the camera and our car
        const h = (n * 0.137 + t * (0.1 + 0.02 * (n % 4))) % 1, a = n * 2.4 + t * (7 - 3 * h), far = (520 + 1500 * h * h) * k;
        this.bits.o.rotation.set(t * 5 + n, t * 4 + n * 2, n); this.bits.o.position.set(p.x + Math.cos(a) * far, p.y + 120 + h * 5200 * k, p.z + Math.sin(a) * far); this.bits.o.scale.setScalar((0.6 + 0.25 * (n % 4)) * k); this.bits.o.updateMatrix();
        if (this.bits.mesh.count < this.bits.max) this.bits.mesh.setMatrixAt(this.bits.mesh.count++, this.bits.o.matrix);
      }
      if (dt > 0) for (let n = 0; n < 2; n++) world.smoke.puff(G.pos + dz + rnd(-260, 260), w.x + rnd(-0.32, 0.32), w.v * 0.9, 1);
      if (dt > 0 && Math.random() < dt * 9) this.shards.burst(G.pos + dz, w.x, 3, { wide: 0.6, high: 7000, along: 700, vz: w.v, colors: DUST });
    });
  }
  /** Stones out of the crater: a glowing spot first, then it comes down in a slant and lies there burning. */
  fallout(R, dt, t, glows) {
    R.rocks.slice(0, 6).forEach((o, i) => {
      const dz = wrapDz(o.z), left = ROCK_T - o.t, S = this.stones, q = S.o;
      if (!seen(dz)) return;
      const air = Math.max(left, 0), p = sample(rowForDz(dz), o.x, ROAD_TOP + 190 + 17000 * air, ROADW), fade = clamp((ROCK_LIFE - o.t) * 1.2, 0, 1);
      q.position.set(p.x + 5200 * air, p.y, p.z + 3600 * air); q.rotation.set(o.x * 9 + air * 7, o.x * 5, air * 5); q.scale.setScalar(air ? 1 : fade); q.updateMatrix(); S.mesh.setMatrixAt(S.mesh.count++, q.matrix);
      if (air) {
        const m = this.spots[i]; this.lay(m, dz, o.x, 20, 1); m.scale.setScalar(1500 + 900 * (1 - air / ROCK_T)); m.material.color.setRGB(3.2, 0.9, 0.12).multiplyScalar(0.65 + 0.35 * Math.sin(t * 20)); m.visible = true;
        for (let k = 0; k < 5; k++) { const w = 1 - k * 0.18; glows.add(q.position.x + 520 * k, q.position.y + 1700 * k * 0.55, q.position.z + 360 * k, 1700 * w, 1.6 * w, 0.5 * w, 0.08 * w); }
      } else {
        const k = fade * (0.8 + 0.2 * Math.sin(t * 9 + i)); glows.add(p.x, p.y + 900, p.z, 1900, 0.5 * k, 0.14 * k, 0.02 * k);
        if (dt > 0 && Math.random() < dt * 5) this.shards.burst(o.z, o.x, 2, { wide: 0.3, high: 3200, up: 300, along: 200, colors: FIRE, life: 0.6 });
      }
    });
  }
  /** Only near by do they give themselves away with a glint. */
  spanners(R, t, glows) {
    R.keys.forEach((k, i) => {
      const dz = wrapDz(k.z), m = this.keys[i];
      if (!seen(dz)) return;
      const p = sample(rowForDz(dz), k.x, ROAD_TOP + 760 + Math.sin(t * 3 + i) * 70, ROADW), near = clamp(1 - dz / 9000, 0, 1);
      m.position.set(p.x, p.y, p.z); m.rotation.set(0, p.heading + t * 2.2, 0.35); m.visible = true;
      glows.add(p.x, p.y, p.z, 900, 0.7 * near, 0.45 * near, 0.08 * near);
    });
  }

  /** The mark first: blue while the bolt still follows, white once it does not. It gathers on the roof of whoever sends it, and leaps from there. */
  strike(s, i, t, glows) {
    const dz = s.dist - G.distM * UNITS_PER_M, left = s.land - s.t, mark = this.marks[i];
    const fromDz = s.by ? s.by.dz : 0, fromX = s.by ? s.by.x : G.playerX, open = s.kind === 'bolt' && fromDz > -300 && seen(fromDz);      // from behind the camera it would run across the lens
    if (open && s.t < s.land + 0.1) {
      const p = sample(rowForDz(fromDz), fromX, ROAD_TOP, ROADW), k = Math.min(1, s.t / s.land);
      glows.add(p.x, p.y + 950, p.z, 450 + 350 * k, 0.15 * k, 0.15 + 0.25 * k, 0.5 + 0.7 * k); if (Math.random() < 0.3) this.crackle(p.x, p.y, p.z, glows, 0.1 + 0.15 * k);
    }
    if (open && left > -0.4 && s.t > LOCK * 0.5) {          // it feels its way first, then it is there at once
      const end = [clamp(dz, -SEGLEN * 30, (ROAD_ROWS - 12) * SEGLEN), s.x], feel = left > 0.1;
      if (!feel || Math.sin(t * 60) > -0.2) this.arcs[i].draw([fromDz - 90, fromX], end, feel ? 0.25 + 0.5 * (s.t / s.land) : 1 - Math.max(left, 0) * 3, feel ? 0.35 : 1.25, glows);
    }
    if (!seen(dz)) return;
    if (s.kind === 'wave') {                                // a red ring grows round whoever is about to set it off, as far as it will reach
      if (s.done) return;
      if (!s.by) {                                          // ours is drawn in under the car before it goes
        this.lay(mark, 0, G.playerX, 24, 2); mark.scale.setScalar(5200 * (1 - s.t / s.land) + 900); mark.material.color.setRGB(0.5, 1.8, 2.8); mark.visible = true;
        return;
      }
      const k = Math.min(1, s.t / s.land);
      this.lay(mark, dz, s.x, 24, 2);
      mark.scale.setScalar(WAVE_R * Z_STRETCH * 2 * (1 - (1 - k) ** 3)); mark.material.color.setRGB(3, 0.35, 0.15).multiplyScalar(0.6 + 0.4 * Math.sin(t * (12 + 26 * k)));
      mark.visible = true;
      return;
    }
    if (!s.done) {
      // the bolt's aim closes in until it locks
      this.lay(mark, dz, s.x, 16, 1);
      mark.scale.setScalar(1900 + 2600 * (1 - Math.min(1, s.t / LOCK)) ** 2);
      mark.material.color.setRGB(...(s.t < LOCK ? [0.3, 1.2, 3] : [2.8, 2.8, 2.2])).multiplyScalar(0.7 + 0.3 * Math.sin(t * 24));
      mark.rotateY(t * 3);
      mark.visible = true;
    }
    if (left > 0 || left < -0.34) return;
    const p = sample(rowForDz(dz), s.x, ROAD_TOP, ROADW);
    // on ourselves it would fill the screen, cut off by the road: the flash is enough there
    if (s.target) glows.add(p.x, p.y + 500, p.z, 3400, 0.5, 0.8, 1.8);
    if (open) return;
    const b = this.bolts[i];                                 // sent by somebody out of sight: out of the clouds
    b.position.set(p.x, p.y, p.z); b.rotation.y = Math.floor(t * 22) * 2.4; b.visible = Math.sin(t * 70) > -0.6;
  }
}
