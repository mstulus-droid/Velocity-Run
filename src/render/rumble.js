// What the rumble puts on the road: boxes, oil, the mark where something is about
// to land, the hammer and the bolt. All of it is in the scene from the start,
// so nothing has to be prepared in the middle of a race.

import * as THREE from 'three';
import { SEGLEN, SEG_R, ROADW, ROAD_ROWS, LIT, CAR, UNITS_PER_M } from '../config.js';
import { sample, rowForDz } from './path.js';
import { placed, concat, tinted } from './geo.js';
import { Many } from './props.js';
import { ROAD_TOP } from './road.js';
import { LOCK } from '../rumble.js';
import { G, wrapDz } from '../game.js';

const seen = (dz) => dz > -SEGLEN * 40 && dz < (ROAD_ROWS - 8) * SEGLEN;
function paint(w, draw) {
  const c = document.createElement('canvas'); c.width = c.height = w;
  draw(c.getContext('2d'));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}
/** The box: a dark face, a bright frame and a bolt on every side. */
const face = () => paint(128, (x) => {
  x.fillStyle = '#2a0f52'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#ffc42e'; x.lineWidth = 16; x.strokeRect(8, 8, 112, 112);
  x.fillStyle = '#fff6d8'; x.beginPath();
  for (const [a, b] of [[74, 24], [36, 72], [60, 72], [52, 106], [92, 56], [67, 56]]) x.lineTo(a, b);
  x.fill();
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
const flat = (w, l = w) => placed(new THREE.PlaneGeometry(w, l), 0, 0, 0, -Math.PI / 2);

const REACH = 4300;       // from the end of the handle to the middle of the head
function hammer() {
  const g = new THREE.Group(), side = Math.PI / 2;
  // the handle ends in the origin, the head is at the far end: turning the group swings it
  g.add(new THREE.Mesh(concat([
    tinted(placed(new THREE.CylinderGeometry(110, 130, 4200, 12), 0, 2100, 0), 0x6a3b18),
    tinted(placed(new THREE.CylinderGeometry(760, 760, 1900, 20), 0, REACH, 0, 0, 0, side), 0x9aa2ac),
    ...[-1, 1].map((s) => tinted(placed(new THREE.CylinderGeometry(840, 840, 260, 20), s * 880, REACH, 0, 0, 0, side), 0xffb020)),
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75, envMapIntensity: 1.5 })));
  return g;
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

const POOL = 3;
export class Rumble {
  constructor(scene) {
    const decal = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.boxes = new Many(scene, new THREE.BoxGeometry(640, 640, 640), new THREE.MeshBasicMaterial({ map: face() }), 20);
    this.boxes.mesh.layers.enable(LIT);
    this.oil = new Many(scene, flat(ROADW * 0.44, SEG_R * 3.4), decal(puddle()), 16);
    this.oil.mesh.renderOrder = 2;
    const pool = (make) => Array.from({ length: POOL }, () => { const m = make(); m.visible = false; scene.add(m); return m; }), mark = target();
    this.marks = pool(() => { const m = new THREE.Mesh(flat(1), decal(mark)); m.renderOrder = 3; return m; });
    this.hammers = pool(hammer); this.bolts = pool(bolt);
  }

  /** Lay something on the road, tilted the way the road goes. */
  lay(o, dz, x, up, half) {
    const row = rowForDz(dz), a = sample(row + half, x, 0, ROADW).y, b = sample(row - half, x, 0, ROADW).y, p = sample(row, x, ROAD_TOP + up, ROADW);
    o.position.set(p.x, p.y, p.z); o.rotation.set(-Math.atan2(a - b, half * 2 * SEG_R), p.heading, 0, 'YXZ');
  }

  update(t, glows, racing) {
    for (const m of [...this.marks, ...this.hammers, ...this.bolts]) m.visible = false;
    this.boxes.mesh.count = this.oil.mesh.count = 0;
    if (racing && G.rum) this.pose(G.rum, t, glows);
    this.boxes.mesh.instanceMatrix.needsUpdate = this.oil.mesh.instanceMatrix.needsUpdate = true;
  }

  pose(R, t, glows) {
    for (const b of R.boxes) {
      const dz = wrapDz(b.z);
      if (b.gone > 0 || !seen(dz)) continue;
      const { x, y, z, heading } = sample(rowForDz(dz), b.x, ROAD_TOP + 560 + Math.sin(t * 3 + b.x * 3) * 70, ROADW);
      this.boxes.add({ x, y, z }, heading + t * 1.6 + b.x);
      glows.add(x, y, z, 1100, 0.55, 0.3, 0.06);
    }
    for (const o of R.oils) {
      const dz = wrapDz(o.z), M = this.oil;
      if (!seen(dz) || M.mesh.count >= M.max) continue;
      this.lay(M.o, dz, o.x, 10, 1.3); M.o.scale.setScalar(Math.min(1, 0.2 + o.t * 3)); M.o.updateMatrix();
      M.mesh.setMatrixAt(M.mesh.count++, M.o.matrix);
      glows.add(M.o.position.x, M.o.position.y + 260, M.o.position.z, 1300, 0.5, 0.14, 0.9);
    }
    R.strikes.slice(0, POOL).forEach((s, i) => this.strike(s, i, t, glows));
    for (const r of G.rivals) if (r.shieldT > 0 && seen(r.dz)) { const p = sample(rowForDz(r.dz), r.x, ROAD_TOP + 450, ROADW); glows.add(p.x, p.y, p.z, 2100 + 200 * Math.sin(t * 9), 0.1, 0.7, 0.9); }
  }

  /** The mark first: blue while the bolt still follows, white once it does not; red and growing under the hammer. */
  strike(s, i, t, glows) {
    const dz = s.dist - G.distM * UNITS_PER_M, left = s.land - s.t, isBolt = s.kind === 'bolt', mark = this.marks[i];
    if (!seen(dz)) return;
    if (!s.done) {
      const w = isBolt ? 1900 : 900 + 2700 * (s.t / s.land);
      this.lay(mark, dz, s.x, 16, 1);
      mark.scale.set(w, 1, w * (isBolt ? 1 : (CAR.length * 1.7) / 2600));
      mark.material.color.setRGB(...(!isBolt ? [3, 0.35, 0.15] : s.t < LOCK ? [0.3, 1.2, 3] : [2.8, 2.8, 2.2])).multiplyScalar(0.7 + 0.3 * Math.sin(t * 24));
      mark.visible = true;
    }
    if (isBolt) {
      if (left > 0 || left < -0.34) return;
      const b = this.bolts[i], p = sample(rowForDz(dz), s.x, ROAD_TOP, ROADW);
      b.position.set(p.x, p.y, p.z); b.rotation.y = Math.floor(t * 22) * 2.4; b.visible = Math.sin(t * 70) > -0.6;
      // on ourselves it would fill the screen, cut off by the road: the flash is enough there
      if (s.target) glows.add(p.x, p.y + 500, p.z, 5200, 1, 1.4, 3);
      return;
    }
    // it stands beside the spot, comes down across the road, and is lifted off again
    const h = this.hammers[i], fall = Math.max(0, 1 - left / 0.32), up = Math.max(0, -left - 0.35) / 0.35, side = s.x > 0 ? 1 : -1;
    const q = sample(rowForDz(dz), s.x + (side * REACH) / ROADW, ROAD_TOP + 1050, ROADW);
    h.position.set(q.x, q.y, q.z);
    h.rotation.set(0, q.heading, -side * (s.done ? 1.5708 * (1 - up * 0.6) : -0.25 + 1.8208 * fall ** 3), 'YXZ');
    h.scale.setScalar(Math.max(0.01, Math.min(1, 0.3 + s.t * 3) * (1 - up))); h.visible = up < 1;
  }
}
