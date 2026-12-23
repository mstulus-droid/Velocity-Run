// Low-poly vehicles built from primitives and merged into one geometry with
// three material groups (body / dark trim / lights), so a car costs three draw
// calls whatever its colour.

import * as THREE from 'three';
import { CAR, COL } from '../config.js';
import { placed, concat } from './geo.js';

/** Pinch a geometry: scale x at each vertex by f(y, z), then re-light it. */
function pinch(geo, f) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * f(p.getY(i), p.getZ(i)));
  geo.computeVertexNormals();
  return geo;
}
const ramp = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** Merge [{geo, group}] into one geometry with a material group per part kind:
 *  0 body colour, 1 dark trim, 2 lights. */
function mergeParts(parts) {
  const byGroup = [0, 1, 2].map((grp) => parts.filter((p) => p.group === grp).map((p) => p.geo));
  const merged = byGroup.map((list) => (list.length ? concat(list) : null));
  const total = merged.reduce((n, g) => n + (g ? g.attributes.position.count : 0), 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const out = new THREE.BufferGeometry();
  let off = 0;
  merged.forEach((g, grp) => {
    if (!g) return;
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    uv.set(g.attributes.uv.array, off * 2);
    out.addGroup(off, n, grp);
    off += n;
    g.dispose();
  });
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/* ---------- shared materials ---------- */
/**
 * What the bodywork reflects: a bright horizon, dark sky, and rows of street
 * lamps overhead. world.js rolls it over the cars as the road goes by.
 */
function streetReflection() {
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  for (const [o, col] of [[0, '#0b0b16'], [0.36, '#2a2a40'], [0.485, '#b9b4d0'], [0.5, '#ffffff'], [0.515, '#3a3448'], [1, '#06060c']]) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 8;
  for (let i = 0; i < 10; i++) x.fillRect((i * W) / 10 + 8, H * (i % 2 ? 0.2 : 0.3), 22, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const envMap = streetReflection();
/** One rotation shared by every reflective material. */
export const envRoll = new THREE.Euler();
const reflective = (mat) => { mat.envMapRotation = envRoll; return mat; };

export const trimMat = reflective(new THREE.MeshPhongMaterial({ color: 0x0b0b16, shininess: 90, specular: 0x556677, envMap, combine: THREE.AddOperation, reflectivity: 0.3 }));
export const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b3b).multiplyScalar(2.2), toneMapped: false });
export const tailMatPlayer = new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.neonSoft).multiplyScalar(2.4), toneMapped: false });
export const brakeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8080).multiplyScalar(3.2), toneMapped: false });
export const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2c0).multiplyScalar(2.0), toneMapped: false });

export function bodyMaterial(hex) {
  return reflective(new THREE.MeshPhongMaterial({ color: hex, shininess: 70, specular: 0x7a6cdf, emissive: hex, emissiveIntensity: 0.06, envMap, combine: THREE.AddOperation, reflectivity: 0.26 }));
}

/* ---------- geometry ---------- */
let carGeo = null, truckGeo = null, playerGeo = null;

/**
 * A sports car in three reads: body-coloured tub with the belt line, a dark
 * glass cabin on top, and a body-coloured roof panel. Profiles are drawn in
 * (length, height) and extruded across the width; nose ends up at +z.
 */
function carGeometry({ width, height, length, spoiler }) {
  const L = length, H = height, W = width;
  const LIFT = H * 0.16;   // ride height
  const bev = W * 0.035;

  // tub: nose (-L/2) → tail (+L/2), with the bonnet lower than the tail deck
  const s = new THREE.Shape();
  s.moveTo(-L * 0.5, 0);
  s.lineTo(-L * 0.5, H * 0.30);
  s.lineTo(-L * 0.44, H * 0.40);
  s.lineTo(-L * 0.10, H * 0.46);   // bonnet
  s.lineTo(-L * 0.04, H * 0.52);   // scuttle
  s.lineTo(L * 0.46, H * 0.56);    // belt line back to the tail
  s.lineTo(L * 0.5, H * 0.52);
  s.lineTo(L * 0.5, 0);
  s.closePath();
  const body = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
  body.translate(0, 0, -W / 2);
  body.rotateY(Math.PI / 2);
  body.translate(0, LIFT, 0);
  // shoulders lean in towards the glass, the nose narrows in plan
  pinch(body, (y, z) => (1 - 0.13 * ramp(y, LIFT + H * 0.3, LIFT + H * 0.56)) * (1 - 0.12 * ramp(z, L * 0.22, L * 0.52)));

  // cabin: dark glass wedge sitting on the belt line
  const g = new THREE.Shape();
  g.moveTo(-L * 0.06, H * 0.50);
  g.lineTo(L * 0.06, H * 0.98);    // windscreen
  g.lineTo(L * 0.28, H * 1.0);     // roof
  g.lineTo(L * 0.44, H * 0.58);    // rear glass
  g.closePath();
  const glass = new THREE.ExtrudeGeometry(g, { depth: W * 0.84, bevelEnabled: false });
  glass.translate(0, 0, -W * 0.42);
  glass.rotateY(Math.PI / 2);
  glass.translate(0, LIFT, 0);
  pinch(glass, (y) => 1 - 0.26 * ramp(y, LIFT + H * 0.5, LIFT + H));

  // roof panel in body colour over the flat part of the cabin
  const roof = new THREE.BoxGeometry(W * 0.62, H * 0.05, L * 0.20);
  roof.translate(0, LIFT + H * 1.0, -L * 0.17);

  const wheelR = H * 0.27, wheelW = W * 0.17;
  const wheel = () => new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 14);
  const wx = W * 0.5 - wheelW * 0.3, wz = L * 0.31;
  const lightZ = L * 0.5 + bev + 8;
  const parts = [
    { geo: body, group: 0 },
    { geo: roof, group: 0 },
    { geo: glass, group: 1 },
    // dark rear bumper and number plate recess
    { geo: placed(new THREE.BoxGeometry(W * 0.90, H * 0.15, 24), 0, LIFT + H * 0.06, -lightZ), group: 1 },
    { geo: placed(new THREE.BoxGeometry(W * 0.26, H * 0.13, 22), 0, LIFT + H * 0.24, -lightZ), group: 1 },
    // headlights (nose at +z)
    { geo: placed(new THREE.BoxGeometry(W * 0.22, H * 0.09, 16), -W * 0.30, LIFT + H * 0.34, lightZ), group: 2 },
    { geo: placed(new THREE.BoxGeometry(W * 0.22, H * 0.09, 16), W * 0.30, LIFT + H * 0.34, lightZ), group: 2 },
  ];
  for (const sx of [-1, 1]) {
    // flared arches over each wheel, and door mirrors
    for (const z of [-wz, wz]) {
      parts.push({ geo: placed(new THREE.TorusGeometry(wheelR * 1.16, W * 0.045, 6, 12, Math.PI), sx * W * (z > 0 ? 0.485 : 0.52), wheelR, z, 0, Math.PI / 2, 0), group: 0 });
      // the player's wheels are separate meshes that steer and spin
      if (!spoiler) parts.push({ geo: placed(wheel(), sx * wx, wheelR, z, 0, 0, Math.PI / 2), group: 1 });
    }
    parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.12, H * 0.1, L * 0.035), sx * W * 0.5, LIFT + H * 0.62, L * 0.02), group: 0 });
  }
  // tail is at -z, lights sit just proud of the bevelled face: the player has
  // a full-width light bar and exhausts, traffic a lamp on each side
  if (!spoiler) {
    for (const sx of [-1, 1]) parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.24, H * 0.13, 24), sx * W * 0.34, LIFT + H * 0.40, -lightZ), group: 2 });
  } else {
    parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.86, H * 0.17, 20), 0, LIFT + H * 0.41, -lightZ), group: 1 });
    parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.80, H * 0.055, 30), 0, LIFT + H * 0.44, -lightZ), group: 2 });
    for (const sx of [-1, 1]) {
      parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.20, H * 0.05, 30), sx * W * 0.30, LIFT + H * 0.36, -lightZ), group: 2 });
      parts.push({ geo: placed(new THREE.CylinderGeometry(H * 0.075, H * 0.075, 90, 12), sx * W * 0.26, LIFT + H * 0.07, -lightZ, Math.PI / 2), group: 1 });
      parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.03, H * 0.035, L * 0.5), sx * W * 0.53, LIFT + H * 0.05, 0), group: 2 });   // side skirts
    }
    parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.94, H * 0.06, L * 0.075), 0, LIFT + H * 0.86, -L * 0.45), group: 1 });
    parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.05, H * 0.26, L * 0.05), -W * 0.40, LIFT + H * 0.70, -L * 0.46), group: 1 });
    parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.05, H * 0.26, L * 0.05), W * 0.40, LIFT + H * 0.70, -L * 0.46), group: 1 });
  }
  return mergeParts(parts);
}

/** Tyre plus a pale five-spoke rim, axle along x. */
function wheelMeshes() {
  const R = CAR.height * 0.27, T = CAR.width * 0.18;
  const tyre = placed(new THREE.CylinderGeometry(R, R, T, 20), 0, 0, 0, 0, 0, Math.PI / 2);
  const rim = [];
  for (let i = 0; i < 5; i++) rim.push(placed(new THREE.BoxGeometry(T * 1.06, R * 1.3, R * 0.2), 0, 0, 0, (i * Math.PI) / 5, 0, 0));
  rim.push(placed(new THREE.CylinderGeometry(R * 0.2, R * 0.2, T * 1.1, 10), 0, 0, 0, 0, 0, Math.PI / 2));
  const rubber = new THREE.MeshLambertMaterial({ color: 0x15131c });
  const alloy = reflective(new THREE.MeshPhongMaterial({ color: 0x9a98ac, shininess: 80, envMap, combine: THREE.AddOperation, reflectivity: 0.3 }));
  return { tyre, rim: concat(rim), rubber, alloy, R };
}

function truckGeometry({ truckWidth: W, truckHeight: H, truckLength: L }) {
  const wheelR = H * 0.14, wheelW = W * 0.14;
  const wheel = () => new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 12);
  const wx = W * 0.5 - wheelW * 0.3;
  // nose at +z: cab in front, cargo box behind it
  const parts = [
    { geo: placed(new THREE.BoxGeometry(W, H * 0.72, L * 0.66), 0, wheelR + H * 0.36 + 10, -L * 0.14), group: 0 },   // cargo box
    { geo: placed(new THREE.BoxGeometry(W * 0.94, H * 0.5, L * 0.26), 0, wheelR + H * 0.25 + 10, L * 0.34), group: 0 }, // cab
    { geo: placed(new THREE.BoxGeometry(W * 0.9, H * 0.22, 16), 0, wheelR + H * 0.36 + 10, L * 0.47 + 6), group: 1 },  // windscreen
    { geo: placed(new THREE.BoxGeometry(W * 0.96, wheelR * 0.8, L * 0.9), 0, wheelR + 6, 0), group: 1 },              // chassis
  ];
  for (const z of [L * 0.36, -L * 0.16, -L * 0.36]) {
    parts.push({ geo: placed(wheel(), -wx, wheelR, z, 0, 0, Math.PI / 2), group: 1 });
    parts.push({ geo: placed(wheel(), wx, wheelR, z, 0, 0, Math.PI / 2), group: 1 });
  }
  parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.22, H * 0.06, 16), -W * 0.34, wheelR + H * 0.08, -L * 0.47 - 4), group: 2 });
  parts.push({ geo: placed(new THREE.BoxGeometry(W * 0.22, H * 0.06, 16), W * 0.34, wheelR + H * 0.08, -L * 0.47 - 4), group: 2 });
  return mergeParts(parts);
}

/* ---------- blob shadow ---------- */
let shadowTex = null;
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const S = 128;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.62)'); g.addColorStop(0.6, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}
const shadowMat = () => new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, fog: true });

export function makeShadow(w, l) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.25, l * 1.1), shadowMat());
  m.rotation.x = -Math.PI / 2;
  m.position.y = 3;
  m.renderOrder = 2;
  return m;
}

/* ---------- public factories ---------- */
/* blinkers and the pool of light on the road, shared by all traffic */
const blinkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a00).multiplyScalar(3), toneMapped: false });
const poolMats = {};
function poolMat(hex, opacity) {
  return (poolMats[hex] ??= new THREE.MeshBasicMaterial({
    map: glowTexture(), color: hex, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}
function addLights(root, w, h, l) {
  // userData.blink[0] is the driver's left, [1] the right; local +x is left
  root.userData.blink = [1, -1].map((s) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * 0.13, h * 0.26, l * 0.05), blinkMat);
    m.position.set(s * w * 0.5, h * 0.5, -l * 0.49);
    m.visible = false;
    root.add(m);
    return m;
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, l * 1.1), poolMat(0xff2020, 0.8));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 6, -l * 0.8); pool.renderOrder = 3;
  root.add(pool);
  // wrong-way cars show their nose: white lamps and a long beam
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, l * 3), poolMat(0xfff0c0, 1));
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 7, l * 1.7); beam.renderOrder = 3; beam.visible = false;
  root.add(beam);
  root.userData.beam = beam;
}

export function makeTrafficCar(hex) {
  if (!carGeo) carGeo = carGeometry({ width: CAR.width, height: CAR.height, length: CAR.length, spoiler: false });
  const mesh = new THREE.Mesh(carGeo, [bodyMaterial(hex), trimMat, tailMat]);
  const root = new THREE.Group();
  root.add(mesh, makeShadow(CAR.width, CAR.length));
  root.userData.body = mesh;
  addLights(root, CAR.width, CAR.height, CAR.length);
  return root;
}

export function makeTruck(hex) {
  if (!truckGeo) truckGeo = truckGeometry(CAR);
  const mesh = new THREE.Mesh(truckGeo, [bodyMaterial(hex), trimMat, tailMat]);
  const root = new THREE.Group();
  root.add(mesh, makeShadow(CAR.truckWidth, CAR.truckLength));
  root.userData.body = mesh;
  addLights(root, CAR.truckWidth, CAR.truckHeight, CAR.truckLength);
  return root;
}

export function makePlayerCar() {
  if (!playerGeo) playerGeo = carGeometry({ width: CAR.width, height: CAR.height, length: CAR.length, spoiler: true });
  const root = new THREE.Group();
  // the body rides on springs above wheels that stay on the road
  const sprung = new THREE.Group();
  root.add(sprung, makeShadow(CAR.width, CAR.length));
  const W4 = wheelMeshes();
  const own = {
    body: new THREE.Mesh(playerGeo, [bodyMaterial(0xe6006a), trimMat, tailMatPlayer]),
    wheels: [true, false].flatMap((front) => [-1, 1].map((sx) => makeWheel(
      [new THREE.Mesh(W4.tyre, W4.rubber), new THREE.Mesh(W4.rim, W4.alloy)],
      sx * CAR.width * (front ? 0.43 : 0.47), W4.R, CAR.length * 0.31 * (front ? 1 : -1), W4.R, front))),
  };

  // underglow — additive pink pool of light on the road
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CAR.width * 1.9, CAR.length * 1.3), new THREE.MeshBasicMaterial({
    map: glowTexture(), color: COL.neon, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 5; glow.renderOrder = 3;
  root.add(glow);

  // headlights sweeping the road ahead
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(CAR.width * 2.4, CAR.length * 5), poolMat(0xbfe8ff, 0.3));
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 6, CAR.length * 2.8); beam.renderOrder = 3;
  root.add(beam);

  // nitro flames: two cones out the back, scaled by boost
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(COL.cyan).multiplyScalar(2.6), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const flames = [];
  for (const sx of [-0.26, 0.26]) {
    // cone tip points down -y by default; tilt so it trails out behind (-z)
    const f = new THREE.Mesh(new THREE.ConeGeometry(CAR.width * 0.09, CAR.length * 0.5, 10, 1, true), flameMat);
    f.rotation.x = Math.PI / 2;
    f.position.set(CAR.width * sx, CAR.height * 0.36, -CAR.length * 0.5 - CAR.length * 0.25);
    f.scale.set(1, 0.001, 1);
    sprung.add(f); flames.push(f);
  }

  // shield: translucent shell
  const shell = new THREE.Mesh(new THREE.SphereGeometry(CAR.length * 0.62, 20, 14), new THREE.MeshBasicMaterial({
    color: COL.cyan, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, wireframe: true, toneMapped: false,
  }));
  shell.scale.set(0.62, 0.45, 1);
  shell.position.y = CAR.height * 0.55;
  shell.visible = false;
  root.add(shell);

  root.userData = { sprung, glow, flames, shell };
  wearCar(root, own);
  root.userData.own = own;
  return root;
}

function makeWheel(meshes, x, y, z, r, front) {
  const hub = new THREE.Group(), spin = new THREE.Group();
  spin.add(...meshes);
  hub.add(spin);
  hub.position.set(x, y, z);
  return { hub, spin, front, r };
}

/** Swap the player's bodywork and wheels; everything else on the car stays. */
export function wearCar(root, car) {
  const u = root.userData;
  if (u.body) { u.sprung.remove(u.body); for (const w of u.wheels) root.remove(w.hub); }
  u.body = car.body; u.wheels = car.wheels;
  u.sprung.add(car.body);
  for (const w of car.wheels) root.add(w.hub);
}

const paintedTrim = reflective(new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0x556677, envMap, combine: THREE.AddOperation, reflectivity: 0.22 }));
const models = {};
/**
 * A car model from assets/cars. File: uint32 header length, JSON header, then
 * for all vertices int16 positions (1/8 unit), int8 normals, uint8 linear
 * colours, four values each. The body has a group for paint, trim and glass,
 * tail lights and headlights; each wheel is centred on its own hub.
 */
export const loadCar = (id) => (models[id] ??= (async () => {
  const res = await fetch(new URL(`../../assets/cars/${id}.bin`, import.meta.url));
  if (!res.ok) throw new Error(`${id}.bin: ${res.status}`);
  const buf = await res.arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true), n = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const at = 4 + hl, V = n.verts;
  const raw = new Int16Array(buf, at, V * 4), nor = new Int8Array(buf, at + V * 8, V * 4), col = new Uint8Array(buf, at + V * 12, V * 4);
  const part = ({ start, count }) => {
    const g = new THREE.BufferGeometry(), a = start * 4, b = (start + count) * 4;
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(raw.subarray(a, b), (v) => v / 8), 4));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(a, b), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(col.slice(a, b).map((v, i) => (i % 4 === 3 ? 255 : v)), 4, true));
    return g;
  };
  const geo = part(n.body);
  for (const [s, c, m] of n.body.groups) if (c) geo.addGroup(s, c, m);
  return {
    body: new THREE.Mesh(geo, [bodyMaterial(0xffffff), paintedTrim, tailMatPlayer, headMat]),
    wheels: n.wheels.map((w) => makeWheel([new THREE.Mesh(part(w), paintedTrim)], w.x, w.y, w.z, w.r, w.front)),
  };
})());

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const S = 128;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
