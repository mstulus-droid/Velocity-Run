// What stands on the road itself: cones and striped boards round road works,
// crates on a short cut, and the arrow where the short cut turns off. Things
// that were hit fly off (`fly`, set by game.js).

import * as THREE from 'three';
import { SEGLEN, ROADW, ROAD_ROWS, CAR, SEG_R } from '../config.js';
import { track, MOUTH } from '../track.js';
import { sample, rowForDz } from './path.js';
import { placed, concat, tinted } from './geo.js';
import { Many } from './props.js';
import { ROAD_TOP, WALL } from './road.js';
import { G, wrapDz } from '../game.js';

const box = (w, h, d, x, y, z, hex, rz = 0) => tinted(placed(new THREE.BoxGeometry(w, h, d), x, y, z, 0, 0, rz), hex);
const ORANGE = 0xff5a10, WHITE = 0xf2f2ee, RED = 0xd01818;

function cone() {
  const slice = (y0, y1, hex) => { const r = (y) => 150 * (1 - y / 760), h = y1 - y0; return tinted(placed(new THREE.CylinderGeometry(r(y1), r(y0), h, 12), 0, y0 + h / 2, 0), hex); };
  return concat([box(400, 40, 400, 0, 20, 0, 0x2a2a2c), slice(40, 240, ORANGE), slice(240, 400, WHITE), slice(400, 520, ORANGE), slice(520, 640, WHITE), slice(640, 710, ORANGE)]);
}
function board() {
  const parts = [];
  for (const s of [-1, 1]) parts.push(box(60, 1000, 60, s * 500, 500, 0, 0x8a8d92), box(70, 40, 520, s * 500, 20, 0, 0x3a3c40));
  for (const y of [420, 820]) {
    parts.push(box(1260, 240, 46, 0, y, 0, WHITE));
    for (let i = -2; i <= 2; i++) parts.push(box(120, 236, 54, i * 250, y, 0, RED, 0));
  }
  for (const s of [-1, 1]) parts.push(box(120, 130, 90, s * 500, 1060, 0, 0xffa010));
  return concat(parts);
}
function crate() {
  const parts = [], one = (x, y, z, s) => {
    parts.push(box(s, s, s, x, y + s / 2, z, 0x8a5c2e));
    for (const k of [-1, 1]) parts.push(box(s + 24, 60, s + 24, x, y + s / 2 + k * (s / 2 - 30), z, 0xb8834a), box(60, s, s + 24, x + k * (s / 2 - 30), y + s / 2, z, 0xb8834a));
  };
  one(0, 0, 0, 480); one(20, 480, 30, 400); one(-30, 0, 620, 440);
  return concat(parts);
}
/** A green board with chevrons pointing to `side`. */
function arrow(side) {
  const parts = [box(90, 1500, 90, 0, 750, 90, 0x5a5e64), box(1300, 760, 60, 0, 1500, 0, 0x0c7a48), box(1220, 680, 64, 0, 1500, 0, 0x0a9a58)];
  // seen from the front, facing the driver, the road's right is the board's left (the board is turned round)
  for (const x of [-340, 0, 340]) for (const k of [-1, 1]) parts.push(box(300, 90, 76, x, 1500 + k * 100, 0, 0xffffff, k * side * 0.8));
  return concat(parts);
}

export class Works {
  constructor(scene) {
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.cone = new Many(scene, cone(), plain, 70); this.board = new Many(scene, board(), plain, 12); this.crate = new Many(scene, crate(), plain, 12);
    const lit = new THREE.MeshBasicMaterial({ vertexColors: true });          // the arrow shines by itself: it has to be seen in time
    this.left = new Many(scene, arrow(-1), lit, 3); this.right = new Many(scene, arrow(1), lit, 3);
    for (const m of [this.cone, this.board, this.crate]) m.mesh.castShadow = true;
  }
  update(t, glows, racing) {
    const all = [this.cone, this.board, this.crate, this.left, this.right];
    for (const m of all) m.mesh.count = 0;
    if (racing) this.pose(t, glows);
    for (const m of all) m.mesh.instanceMatrix.needsUpdate = true;
  }
  pose(t, glows) {
    for (const o of track.things) {
      let dz = wrapDz(o.z), x = o.x, y = ROAD_TOP, tilt = 0;
      if (o.fly) {
        const a = G.t - o.fly.t;
        if (a > 1.5) continue;
        dz += o.fly.v * 0.9 * a; x += o.fly.dir * 1.3 * a; y += Math.max(0, 3600 * a - 5200 * a * a); tilt = a * 9 * o.fly.dir;
      }
      if (dz < -SEGLEN * 44 || dz > (ROAD_ROWS - 8) * SEGLEN) continue;
      const m = this[o.kind], p = sample(rowForDz(dz) + (CAR.length / 2 - 1.4 * SEG_R) / SEG_R + 0.4, x, y, ROADW);
      if (m.mesh.count >= m.max) continue;
      m.o.position.set(p.x, p.y, p.z); m.o.rotation.set(tilt * 0.7, p.heading, tilt); m.o.scale.setScalar(1); m.o.updateMatrix();
      m.mesh.setMatrixAt(m.mesh.count++, m.o.matrix);
      if (o.kind === 'board' && !o.fly && Math.sin(t * 9 + o.z) > 0) for (const s of [-1, 1]) glows.add(p.x + Math.cos(p.heading) * s * 500, p.y + 1060, p.z - Math.sin(p.heading) * s * 500, 900, 1.6, 0.75, 0.05);
    }
    for (const c of track.cuts) {
      const dz = wrapDz((c.from + MOUTH) * SEGLEN);
      if (dz < -SEGLEN * 44 || dz > (ROAD_ROWS - 8) * SEGLEN) continue;
      const p = sample(rowForDz(dz) - 0.5, c.side * (WALL + 0.05), ROAD_TOP, ROADW);
      (c.side < 0 ? this.left : this.right).add(p, p.heading);
    }
  }
}
