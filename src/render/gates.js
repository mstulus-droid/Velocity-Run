// Road signs that mean something: a highway gantry where the next level or
// city begins, one at the player's distance record, and the hospital at the
// end of the route.

import * as THREE from 'three';
import { ROADW, SEGLEN, ROAD_ROWS, UNITS_PER_M } from '../config.js';
import { sample, rowForDz } from './path.js';
import { placed, concat, tinted } from './geo.js';
import { t as tr, LANG } from '../i18n.js';
import { ZONES, LAST_LEVEL, ROUTE_LEN, zoneIndex } from '../levels.js';
import { pal } from './atmos.js';
import { ROLL_OUT } from '../game.js';

const U = ROADW, HALF = 1.85, TOP = 3500, WIDE = 5200, TALL = 1300;
const plain = new THREE.MeshLambertMaterial({ vertexColors: true });

class Gantry {
  constructor(scene) {
    const steel = 0x5a5e64, bars = [];
    for (const s of [-1, 1]) {
      bars.push(tinted(placed(new THREE.BoxGeometry(150, TOP + 700, 150), s * U * HALF, (TOP + 700) / 2, 0), steel));
      bars.push(tinted(placed(new THREE.BoxGeometry(U * HALF * 2, 90, 90), 0, TOP + 350 + s * 330, -60), steel));
    }
    for (let i = -8; i < 8; i++) bars.push(tinted(placed(new THREE.BoxGeometry(50, 760, 50), (i + 0.5) * U * HALF * 0.125, TOP + 350, -60, 0, 0, i % 2 ? 0.6 : -0.6), steel));
    bars.push(tinted(placed(new THREE.BoxGeometry(WIDE + 90, TALL + 90, 50), 0, TOP + 330, 40), 0xd8dcde));
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024; this.canvas.height = 256;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.face = new THREE.MeshBasicMaterial({ map: this.tex });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, TALL), this.face);
    panel.position.set(0, TOP + 330, 70);
    // a thin line of light across the road, so the crossing is felt
    this.line = new THREE.MeshBasicMaterial();
    const strip = new THREE.Mesh(new THREE.BoxGeometry(U * HALF * 2, 34, 34), this.line);
    strip.position.set(0, TOP - 420, 20);
    this.group = new THREE.Group();
    this.group.add(new THREE.Mesh(concat(bars), plain), panel, strip);
    this.group.visible = false;
    scene.add(this.group);
    this.label = '';
  }

  /** @param m metres ahead of the player */
  pose(m, big, small, bg, color) {
    const dz = m * UNITS_PER_M;
    this.group.visible = dz > -SEGLEN * 40 && dz < (ROAD_ROWS - 4) * SEGLEN;
    if (!this.group.visible) return;
    if (big + small !== this.label) {
      this.label = big + small;
      const x = this.canvas.getContext('2d');
      x.fillStyle = bg; x.fillRect(0, 0, 1024, 256);
      x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(14, 14, 996, 228);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
      let s = 112; do { x.font = `900 ${s}px Outfit, sans-serif`; s -= 4; } while (x.measureText(big).width > 920);
      x.fillText(big, 512, small ? 104 : 134);
      x.font = '700 48px Outfit, sans-serif'; x.fillText(small, 512, 194);
      this.tex.needsUpdate = true;
    }
    this.line.color.copy(color).multiplyScalar(2.2);
    const p = sample(rowForDz(dz), 0, 0, ROADW);
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = p.heading + Math.PI;    // panel faces the oncoming driver
  }
}

/** RS Fajar: lit floors, a red cross, a canopy over the emergency entrance. */
function hospital() {
  const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#c9ced2'; x.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 8; r++) for (let k = 0; k < 12; k++) { x.fillStyle = (r * 7 + k * 5) % 11 < 7 ? '#fff0c8' : '#45525e'; x.fillRect(12 + k * 41.5, 20 + r * 61, 32, 36); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const wall = new THREE.MeshBasicMaterial({ map: tex, color: 0xb0b4b8 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff }), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff1428).multiplyScalar(2.4) });
  const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); g.add(o); };
  add(new THREE.BoxGeometry(6400, 7600, 9000), wall, 0, 3800, 0);
  add(new THREE.BoxGeometry(4200, 3000, 5200), wall, 0, 9000, 0);
  for (const s of [1, -1]) {                       // both flanks and the front towards the road
    add(new THREE.BoxGeometry(2300, 700, 60), red, 0, 9100, s * 2650); add(new THREE.BoxGeometry(700, 2300, 60), red, 0, 9100, s * 2650);
  }
  const roof = new THREE.MeshBasicMaterial({ color: 0x8d9296 }), post = new THREE.MeshBasicMaterial({ color: 0x565c62 }), sign = new THREE.MeshBasicMaterial({ color: 0xc4182c }), hall = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf0dcb4) });
  add(new THREE.BoxGeometry(2000, 240, 4200), roof, 4000, 2300, 0);
  add(new THREE.BoxGeometry(1900, 30, 4000), hall, 4000, 2170, 0);           // its lit ceiling
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(200, 2300, 200), post, 4800, 1150, s * 1900);
  add(new THREE.BoxGeometry(60, 560, 3000), sign, 5020, 2700, 0);
  add(new THREE.BoxGeometry(60, 420, 130), white, 5060, 2700, 0); add(new THREE.BoxGeometry(60, 130, 420), white, 5060, 2700, 0);
  add(new THREE.BoxGeometry(60, 1900, 3200), hall, 3230, 950, 0);            // the doors
  return g;
}

const GREEN = '#0c5a38', BLUE = '#0d3f7a', GOLD = new THREE.Color(0xffc21a);

export class Gates {
  constructor(scene) {
    this.level = new Gantry(scene);
    this.record = new Gantry(scene);
    this.hospital = hospital(); this.hospital.visible = false;
    scene.add(this.hospital);
  }
  update(G, racing) {
    this.hospital.visible = false;
    if (!racing) { this.level.group.visible = this.record.group.visible = false; return; }
    // keep showing the gate just driven through until it is behind the camera
    const passed = G.distM - G.levelStart < 80 && G.level > 1 && G.levelStart > G.startM;
    const next = G.level + (passed ? 0 : 1), z = ZONES[zoneIndex(next)], city = LANG === 'en' ? z.en : z.id;
    const last = next > LAST_LEVEL;
    this.level.pose((passed ? G.levelStart : G.levelEnd) - G.distM, last ? tr('hospital') : city, last ? 'IGD · EMERGENCY' : tr('level') + ' ' + next, last ? '#a80f26' : next % 2 ? GREEN : BLUE, pal.edge);
    if (G.best >= 300 && Math.abs(G.best - G.levelEnd) > 60) this.record.pose(G.best - G.distM, '★ ' + tr('record') + ' ★', '', '#6b4a00', GOLD);
    else this.record.group.visible = false;
    if (G.level === LAST_LEVEL) {
      const dz = (ROUTE_LEN + ROLL_OUT - G.distM) * UNITS_PER_M;
      if (dz < (ROAD_ROWS - 4) * SEGLEN) {
        const p = sample(rowForDz(dz), 3.9, 0, ROADW);
        this.hospital.visible = true;
        this.hospital.position.set(p.x, p.y, p.z); this.hospital.rotation.y = p.heading;
      }
    }
  }
}
