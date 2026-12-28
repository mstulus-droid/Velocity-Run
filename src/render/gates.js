// The start, the checkpoints and the finish: a gantry over the road and a
// chequered line under it.

import * as THREE from 'three';
import { ROADW, SEGLEN, ROAD_ROWS, UNITS_PER_M } from '../config.js';
import { sample, rowForDz } from './path.js';
import { placed, concat, tinted } from './geo.js';
import { t as tr } from '../i18n.js';
import { pal } from './atmos.js';
import { ROAD_TOP } from './road.js';
import { CHECKPOINT } from '../races.js';
import { LINE, LAPS } from '../rumble.js';
import { track } from '../track.js';

const U = ROADW, HALF = 1.85, TOP = 3500, WIDE = 5200, TALL = 1300;
const plain = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Black and white squares, cols by rows, on a canvas area. */
function chequer(x, left, top, w, h, cols, rows) {
  for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) { x.fillStyle = (i + k) % 2 ? '#f4f4f4' : '#0a0a0c'; x.fillRect(left + (i * w) / cols, top + (k * h) / rows, w / cols + 1, h / rows + 1); }
}
function paintedLine() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  chequer(c.getContext('2d'), 0, 0, 1024, 128, 24, 3);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(U * 2.1, 1100), new THREE.MeshBasicMaterial({ map, color: 0x9a9a9a, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.rotation.x = -Math.PI / 2; m.position.y = ROAD_TOP + 6;
  return m;
}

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
    this.group.add(new THREE.Mesh(concat(bars), plain), panel, strip, paintedLine());
    this.group.visible = false;
    scene.add(this.group);
    this.label = '';
  }

  /** @param m metres ahead of the player */
  pose(m, big, color) {
    const dz = m * UNITS_PER_M;
    this.group.visible = dz > -SEGLEN * 40 && dz < (ROAD_ROWS - 4) * SEGLEN;
    if (!this.group.visible) return;
    if (big !== this.label) {
      this.label = big;
      const x = this.canvas.getContext('2d');
      x.fillStyle = '#0a0a0c'; x.fillRect(0, 0, 1024, 256);
      chequer(x, 0, 0, 1024, 52, 40, 2); chequer(x, 0, 204, 1024, 52, 40, 2);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = '900 136px Outfit, sans-serif';
      x.fillText(big, 512, 136);
      this.tex.needsUpdate = true;
    }
    this.line.color.copy(color).multiplyScalar(2.2);
    const p = sample(rowForDz(dz), 0, 0, ROADW);
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = p.heading + Math.PI;    // panel faces the oncoming driver
  }
}

const START = LINE;

export class Gates {
  constructor(scene) { this.start = new Gantry(scene); this.finish = new Gantry(scene); }
  update(G, racing) {
    if (!racing) { this.start.group.visible = this.finish.group.visible = false; return; }
    if (G.race.mode === 'rumble') {        // one gantry for the start, every lap and the finish: it is the same line
      const lap = track.length / UNITS_PER_M, k = Math.min(Math.max(0, Math.floor((G.distM - START - 20) / lap) + 1), LAPS);
      this.start.pose(START + k * lap - G.distM, k === 0 ? tr('startLine') : k === LAPS ? tr('finishLine') : tr('lap').replace('{n}', k + 1 + '/' + LAPS), pal.edge);
      this.finish.group.visible = false;
      return;
    }
    // once the start is behind, its gantry moves up to the next checkpoint
    const all = Math.ceil(G.raceLen / CHECKPOINT) - 1, at = Math.floor((G.distM - 20) / CHECKPOINT) + 1;
    if (G.race.mode === 'clock' && G.distM > START + 60) this.start.pose(at > all ? Infinity : at * CHECKPOINT - G.distM, tr('post').replace('{n}', at + '/' + all), pal.edge);
    else this.start.pose(START - G.distM, tr('startLine'), pal.edge);
    this.finish.pose(G.raceLen - G.distM, tr('finishLine'), pal.edge);
  }
}
