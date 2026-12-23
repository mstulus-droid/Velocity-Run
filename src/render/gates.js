// Neon arches over the road: one at the end of every level, one at the
// player's distance record.

import * as THREE from 'three';
import { ROADW, SEGLEN, ROAD_ROWS, UNITS_PER_M } from '../config.js';
import { sample, rowForDz } from './path.js';
import { placed, concat } from './geo.js';
import { t as tr } from '../i18n.js';
import { pal } from './atmos.js';

const U = ROADW, HALF = 2.05, TOP = 1.32;

class Gate {
  constructor(scene) {
    this.neon = new THREE.MeshBasicMaterial({ toneMapped: false });
    const dark = new THREE.MeshLambertMaterial({ color: 0x1a0d2c });
    const both = (f) => [f(-1), f(1)];
    const frame = concat([
      ...both((s) => placed(new THREE.BoxGeometry(U * 0.16, U * TOP, U * 0.16), s * U * HALF, (U * TOP) / 2, 0)),
      placed(new THREE.BoxGeometry(U * HALF * 2.1, U * 0.36, U * 0.1), 0, U * TOP, 0),
    ]);
    const tubes = concat([
      ...both((s) => placed(new THREE.BoxGeometry(U * 0.035, U * TOP, U * 0.2), s * U * (HALF - 0.1), (U * TOP) / 2, 0)),
      ...both((s) => placed(new THREE.BoxGeometry(U * HALF * 2.1, U * 0.03, U * 0.13), 0, U * (TOP + s * 0.19), 0)),
    ]);
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 128;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(U * 2.72, U * 0.34), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false }));
    panel.position.set(0, U * TOP, U * 0.06);
    this.group = new THREE.Group();
    this.group.add(new THREE.Mesh(frame, dark), new THREE.Mesh(tubes, this.neon), panel);
    this.group.visible = false;
    scene.add(this.group);
    this.label = '';
  }

  /** @param m metres ahead of the player */
  pose(m, label, color, t) {
    const dz = m * UNITS_PER_M;
    this.group.visible = dz > -SEGLEN * 9 && dz < (ROAD_ROWS - 4) * SEGLEN;
    if (!this.group.visible) return;
    if (label !== this.label) {
      this.label = label;
      const x = this.canvas.getContext('2d');
      x.clearRect(0, 0, 1024, 128);
      x.font = '900 92px Orbitron, sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#fff';
      x.fillText(label, 512, 68);
      this.tex.needsUpdate = true;
    }
    this.neon.color.copy(color).multiplyScalar(1.7 + 0.5 * Math.sin(t * 7));
    const p = sample(rowForDz(dz), 0, 0, ROADW);
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = p.heading + Math.PI;    // panel faces the oncoming driver
  }
}

const GOLD = new THREE.Color(0xffc21a);

export class Gates {
  constructor(scene) {
    this.level = new Gate(scene);
    this.record = new Gate(scene);
  }
  update(G, t, racing) {
    if (!racing) { this.level.group.visible = this.record.group.visible = false; return; }
    // keep showing the gate just driven through until it is behind the camera
    const passed = G.distM - G.levelStart < 30 && G.level > 1;
    this.level.pose((passed ? G.levelStart : G.levelEnd) - G.distM, tr('level') + ' ' + (G.level + (passed ? 0 : 1)), pal.edge, t);
    if (G.best >= 300) this.record.pose(G.best - G.distM, '★ ' + tr('record') + ' ★', GOLD, t);
    else this.record.group.visible = false;
  }
}
