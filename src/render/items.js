// Coins and the three pickups: nitro bottle, shield, medical kit. Small pools
// of spinning meshes, handed out each frame to whatever is on the road.

import * as THREE from 'three';
import { ROADW, SEGLEN, ROAD_ROWS } from '../config.js';
import { sample, rowForDz } from './path.js';
import { ROAD_TOP } from './road.js';
import { placed, tinted, concat } from './geo.js';
import { wrapDz } from '../game.js';

const VISIBLE_DZ = (ROAD_ROWS - 8) * SEGLEN;
const COIN_R = 300;

const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.75, envMapIntensity: 1.5 });
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.12 });
const lit = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
const mesh = (parts, mat) => new THREE.Mesh(concat(parts), mat);

function bottle() {
  const B = 0x0a4fd0, S = 0xc9ced6;
  const g = new THREE.Group();
  g.add(mesh([
    tinted(new THREE.CylinderGeometry(170, 170, 560, 24), B),
    tinted(placed(new THREE.SphereGeometry(170, 24, 10, 0, 6.3, 0, 1.571), 0, 280, 0), B),
    tinted(placed(new THREE.CylinderGeometry(52, 62, 130, 14), 0, 480, 0), S),
    tinted(placed(new THREE.BoxGeometry(230, 50, 50), 0, 550, 0), S),
  ], metal), new THREE.Mesh(new THREE.CylinderGeometry(174, 174, 150, 24, 1, true), lit(0x37d8ff, 2.2)));
  return g;
}
function kit() {
  const g = new THREE.Group(), W = 0xf4f4f2, R = 0xd3122f;
  const cross = [-1, 1].flatMap((s) => [tinted(placed(new THREE.BoxGeometry(300, 96, 12), 0, 0, s * 156), R), tinted(placed(new THREE.BoxGeometry(96, 300, 12), 0, 0, s * 156), R)]);
  g.add(mesh([tinted(new THREE.BoxGeometry(620, 460, 300), W), tinted(placed(new THREE.BoxGeometry(626, 26, 306), 0, 60, 0), 0x9aa0a6), tinted(placed(new THREE.TorusGeometry(110, 24, 8, 16, Math.PI), 0, 230, 0), 0x33363b), ...cross], matte));
  return g;
}
function shield() {
  const s = new THREE.Shape(); s.moveTo(0, 360); s.quadraticCurveTo(170, 270, 300, 270); s.quadraticCurveTo(310, -130, 0, -360); s.quadraticCurveTo(-310, -130, -300, 270); s.quadraticCurveTo(-170, 270, 0, 360);
  const g = new THREE.Group(), body = new THREE.ExtrudeGeometry(s, { depth: 60, bevelEnabled: true, bevelSize: 22, bevelThickness: 22, bevelSegments: 2 });
  g.add(mesh([tinted(placed(body, 0, 0, -30), 0x9fb0bd)], metal));
  const inner = new THREE.Mesh(placed(new THREE.ShapeGeometry(s), 0, 0, 56), lit(0x2dffb0, 1.5)); inner.scale.set(0.72, 0.72, 1);
  const back = inner.clone(); back.rotation.y = Math.PI;
  g.add(inner, back);
  return g;
}
const LOOK = { nitro: [bottle, [0.2, 0.8, 1]], shield: [shield, [0.15, 1, 0.65]], care: [kit, [1, 0.35, 0.4]] };

export class Items {
  constructor(scene) {
    const rim = placed(new THREE.CylinderGeometry(COIN_R, COIN_R, 56, 36), 0, 0, 0, Math.PI / 2);
    const face = (s) => [tinted(placed(new THREE.TorusGeometry(COIN_R * 0.8, 14, 6, 36), 0, 0, s * 30), 0xffe49a), ...[0, 1, 2].map((i) => tinted(placed(new THREE.BoxGeometry(56, COIN_R * 0.95, 16), 0, 0, s * 32, 0, 0, (i * Math.PI) / 3), 0xffe49a))];
    const coin = concat([tinted(rim, 0xffb62a), ...face(1), ...face(-1)]);
    const gold = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.9, envMapIntensity: 1.7, emissive: 0xff9a00, emissiveIntensity: 0.16 });
    this.coins = new THREE.InstancedMesh(coin, gold, 28);
    this.coins.frustumCulled = false;
    scene.add(this.coins);
    this.o = new THREE.Object3D();
    this.pickups = Object.fromEntries(Object.entries(LOOK).map(([k, [make]]) => { const g = make(); g.visible = false; scene.add(g); return [k, g]; }));
  }

  update(G, t, glows) {
    let n = 0;
    for (const c of G.coins) {
      const dz = wrapDz(c.z);
      if (n >= 28 || dz < -SEGLEN * 8 || dz > VISIBLE_DZ) continue;
      const p = sample(rowForDz(dz), c.x, ROAD_TOP + 430 + Math.sin(t * 4 + c.spin) * 60, ROADW);
      this.o.position.set(p.x, p.y, p.z); this.o.rotation.y = p.heading + t * 3 + c.spin; this.o.updateMatrix();
      this.coins.setMatrixAt(n++, this.o.matrix);
      glows.add(p.x, p.y, p.z, 560, 0.34, 0.2, 0.03);
    }
    this.coins.count = n;
    this.coins.instanceMatrix.needsUpdate = true;

    for (const k in this.pickups) this.pickups[k].visible = false;
    for (const pk of G.pickups) {
      const dz = wrapDz(pk.z), obj = this.pickups[pk.kind];
      if (dz < -SEGLEN * 8 || dz > VISIBLE_DZ || obj.visible) continue;
      const p = sample(rowForDz(dz), pk.x, ROAD_TOP + 640 + Math.sin(t * 3 + pk.z * 0.01) * 70, ROADW);
      obj.position.set(p.x, p.y, p.z);
      obj.rotation.set(0.12, p.heading + t * 1.8, 0.1);
      obj.visible = true;
      const c = LOOK[pk.kind][1], k = 0.75 + 0.25 * Math.sin(t * 5);
      glows.add(p.x, p.y, p.z, 1500, c[0] * k * 0.6, c[1] * k * 0.6, c[2] * k * 0.6);
    }
  }
}
