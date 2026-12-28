// Neon for the cities that have it (`neon` and `haze` in levels.js): signs that
// stick out of the facades, shop names for city.js, and the light under the
// street lamps that hangs in the rain. One texture, two instanced meshes.

import * as THREE from 'three';
import { ROADW, SEG_R } from '../config.js';
import { sample } from './path.js';
import { hash, shared, HEAD, FINISH } from './geo.js';
import { pal } from './atmos.js';

// what a smart city centre has: the first four belong on towers, the rest on low buildings
const BLADES = [['HOTEL', '#ffd9a0'], ['PLAZA', '#7fdcff'], ['BANK', '#e8f0ff'], ['CINEMA', '#ff6a7e'], ['COFFEE', '#ffc987'], ['GALLERY', '#e8f0ff'], ['APOTEK', '#6fe8a8'], ['BISTRO', '#ff9a8a']];
const SHOPS = [['KOPI RADEN', '#ffd9a0'], ['LARAS BOUTIQUE', '#f4e6ff'], ['ARUNA GALLERY', '#e8f0ff'], ['TOKO BUKU', '#ffe9c4'], ['SENJA BISTRO', '#ffb49a'], ['RADEN WATCHES', '#ffe2a8'], ['APOTEK KOTA', '#8ff0bc'], ['KOTA EYEWEAR', '#a4e4ff']];
const TOWER = 7500;       // height from which a building counts as one
const N = 8, S = 1024;

/** Upper half: the upright signs, 8 side by side. Lower half: the shop names, 2 x 4. */
function signTexture() {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const draw = () => {
    const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
    const panel = (l, t, w, h, ink, letters) => {
      x.save(); x.beginPath(); x.rect(l, t, w, h); x.clip();
      x.fillStyle = '#0b0c12'; x.fillRect(l, t, w, h);
      x.shadowColor = ink; x.shadowBlur = 16; x.strokeStyle = x.fillStyle = ink; x.lineWidth = 6;
      x.strokeRect(l + 11, t + 11, w - 22, h - 22);
      letters(); x.restore();
    };
    BLADES.forEach(([word, ink], i) => panel(i * 128, 0, 128, 512, ink, () => {
      const step = 460 / word.length;
      x.font = `900 ${Math.min(92, step * 1.12)}px Outfit, sans-serif`;
      [...word].forEach((ch, k) => x.fillText(ch, i * 128 + 64, 30 + step * (k + 0.5)));
    }));
    SHOPS.forEach(([word, ink], i) => {
      const l = (i % 2) * 512, t = 512 + (i >> 1) * 128;
      panel(l, t, 512, 128, ink, () => {
        let s = 84; do { x.font = `900 ${s}px Outfit, sans-serif`; s -= 3; } while (x.measureText(word).width > 440);
        x.fillText(word, l + 256, t + 68);
      });
    });
    tex.needsUpdate = true;
  };
  draw(); document.fonts.ready.then(draw);
  return tex;
}
export const signs = { value: signTexture() };

const W = 900, H = 3600, MAX = 56;       // an upright sign, render units
const LAMPS = 24, CONE = 3500;

export class Neon {
  constructor(scene) {
    this.o = new THREE.Object3D();
    this.ink = BLADES.map(([, ink]) => new THREE.Color(ink));

    const face = new THREE.PlaneGeometry(W, H);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    face.setAttribute('aCell', this.cell);
    this.blades = new THREE.InstancedMesh(face, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...shared, uSigns: signs, uNeon: (this.on = { value: 0 }) },
      vertexShader: `attribute float aCell; varying vec2 vUv; varying float vDepth;
        void main(){ vUv = vec2((aCell + uv.x) / ${N}., .5 + uv.y * .5); vec4 mv = viewMatrix * instanceMatrix * vec4(position, 1.); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: HEAD + `uniform sampler2D uSigns; uniform float uNeon; varying vec2 vUv;
        void main(){
          gl_FragColor = vec4(texture2D(uSigns, vUv).rgb * mix(.3, 1.45, uNeon), 1.);
          ${FINISH}
        }`,
    }), MAX);

    // the cone of light under a lamp: brightest where one looks through most of it
    const cone = new THREE.CylinderGeometry(130, 1500, CONE, 20, 1, true); cone.translate(0, -CONE / 2, 0);
    this.cones = new THREE.InstancedMesh(cone, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, uHaze: (this.haze = { value: 0 }) },
      vertexShader: `varying vec3 vN, vW; varying float vDown, vDepth;
        void main(){ vDown = 1. - uv.y; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(instanceMatrix) * normal; vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: HEAD + `uniform float uHaze; varying vec3 vN, vW; varying float vDown;
        void main(){
          float through = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
          float mist = .6 + .8 * texture2D(uNoise, vec2((vW.x + vW.z) / 9000., vW.y / 7000. + uT * .05)).g;
          float a = through * through * pow(max(1. - vDown, 0.), 1.5) * mist * smoothstep(2500., 7000., vDepth) * (1. - smoothstep(uFogRange.x, uFogRange.y, vDepth));
          gl_FragColor = vec4(uLamp * a * uHaze * .3, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), LAMPS);
    this.cones.renderOrder = 4; this.cones.layers.set(1);        // too faint to draw a second time in the reflection
    for (const m of [this.blades, this.cones]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  }

  begin() { this.blades.count = this.cones.count = 0; this.on.value = pal.neon; this.haze.value = pal.haze; }

  put(mesh, max, p, yaw, scale) {
    if (mesh.count >= max) return -1;
    this.o.position.set(p.x, p.y, p.z); this.o.rotation.set(0, yaw, 0); this.o.scale.setScalar(scale); this.o.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.o.matrix);
    return mesh.count++;
  }

  /** A sign on the near corner of a building: `k` its number, `edge` its street front (lane units), `d` its depth, `h` its height. */
  hang(k, row, side, edge, d, h, glows) {
    const size = Math.min(0.6 + hash(k + 37) * 0.3, (h - 2100) / H);
    if (pal.neon < 0.05 || size < 0.4 || hash(k + 31) > 0.4) return;       // most buildings have none
    const at = row - (d / SEG_R) * (0.1 + hash(k + 41) * 0.35);
    if (at < 0) return;
    const p = sample(at, side * (edge - (W * size) / 2 / ROADW - 0.03), 1900 + (H * size) / 2, ROADW), cell = ((k / 24 | 0) + side + 1) % 4 + (h > TOWER ? 0 : 4);       // never the same word twice in a row
    const n = this.put(this.blades, MAX, p, p.heading + Math.PI, size);
    if (n < 0) return;
    this.cell.setX(n, cell);
    const c = this.ink[cell], g = 0.1 * pal.neon;
    glows.add(p.x, p.y, p.z, 2300 * size, c.r * g, c.g * g, c.b * g);
  }

  /** The lit air under a street lamp. */
  lamp(x, y, z) { if (pal.haze > 0.05) this.put(this.cones, LAMPS, { x, y, z }, 0, 1); }

  end() { this.blades.instanceMatrix.needsUpdate = this.cones.instanceMatrix.needsUpdate = this.cell.needsUpdate = true; }
}
