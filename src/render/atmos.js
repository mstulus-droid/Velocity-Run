// Everything that changes with the zone: one palette that glides from the look
// of the current zone to the next, plus rain, snow, embers and speed lines.

import * as THREE from 'three';
import { clamp, Z_STRETCH, SEGLEN, UNITS_PER_M } from '../config.js';
import { ZONES, zoneOf } from '../levels.js';
import { path } from './path.js';
import { G } from '../game.js';

const COLOR_KEYS = ['top', 'mid', 'low', 'fog', 'sunA', 'sunB', 'halo', 'edge', 'lamp', 'ground', 'asphalt', 'far', 'near', 'hemi', 'win', 'shade', 'shine'];
const NUMBERS = ['aurora', 'sun', 'sunY', 'sunK', 'cloud', 'stars', 'wet', 'city', 'neon', 'haze', 'day', 'wild', 'mist', 'lava'];
const PLAIN = { shade: 0xffffff, shine: 0xffffff, neon: 0, haze: 0, day: 0, wild: 0, mist: 0, lava: 0 };          // for the cities that do not say
const SIDES = ['sea', 'sand', 'snow'];          // the ground beside the road; none of them = paved

/** The palette on screen right now; the render pieces read it every frame. */
export const pal = {};
for (const k of COLOR_KEYS) pal[k] = new THREE.Color(ZONES[0][k] ?? PLAIN[k]);
for (const k of NUMBERS) pal[k] = ZONES[0][k] ?? PLAIN[k];
for (const k of SIDES) pal[k] = 0;
const goal = new THREE.Color();

/** `snap` jumps straight there: a new run may start in another city. */
export function glidePalette(zone, dt, snap) {
  const f = snap ? 1 : 1 - Math.exp(-dt * 1.3);
  for (const k of COLOR_KEYS) pal[k].lerp(goal.set(zone[k] ?? PLAIN[k]), f);
  for (const k of NUMBERS) pal[k] += ((zone[k] ?? PLAIN[k]) - pal[k]) * f;
  for (const k of SIDES) pal[k] += ((zone.side === k ? 1 : 0) - pal[k]) * f;
}

/* ---------- streaks: a box of short lines that wraps around the camera ---------- */
class Streaks {
  constructor(scene, n, box, hole = 0) {
    const seed = new Float32Array(n * 6), end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      seed.set(s, i * 6); seed.set(s, i * 6 + 3);
      end[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.box = box;
    this.off = new THREE.Vector3();
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uOff: { value: this.off }, uBox: { value: box }, uTail: { value: new THREE.Vector3() },
        uHole: { value: hole }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 },
      },
      vertexShader: `
        attribute float aEnd; uniform vec3 uOff, uBox, uTail; uniform float uHole; varying float vA;
        void main(){
          vec3 p = (fract(position + uOff) - .5) * uBox;
          float r = max(length(p.xy), 1.);
          p.xy *= (r + uHole) / r;
          vA = (1. - aEnd) * smoothstep(.5, .3, abs(p.z) / uBox.z);
          p.z += uBox.z * .5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p + uTail * aEnd, 1.);
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uAlpha; varying float vA;
        void main(){ gl_FragColor = vec4(uColor, vA * uAlpha); }`,
    });
    this.mesh = new THREE.LineSegments(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.layers.set(1);           // not worth drawing in the reflection
    scene.add(this.mesh);
  }

  /** vx/vy/vz: drift in render units per second, relative to the camera. */
  update(dt, camera, yaw, vx, vy, vz, exposure, alpha) {
    this.mesh.visible = alpha > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.position.copy(camera.position);
    this.mesh.rotation.y = yaw;
    const b = this.box, o = this.off;
    o.set((o.x + (vx * dt) / b.x) % 1, (o.y + (vy * dt) / b.y) % 1, (o.z + (vz * dt) / b.z) % 1);
    this.mat.uniforms.uTail.value.set(-vx, -vy, -vz).multiplyScalar(exposure);
    this.mat.uniforms.uAlpha.value = alpha;
  }
}

// drift (x, y), how long each line smears, brightness, colour
const WEATHER = {
  rain: { x: 1500, y: -26000, smear: 0.028, alpha: 0.3, color: 0xb8d4f0 },
  snow: { x: 900, y: -2200, smear: 0.007, alpha: 0.95, color: 0xffffff },
  petal: { x: 2600, y: -2600, smear: 0.016, alpha: 0.95, color: 0xff9ac4 },
  firefly: { x: 500, y: 260, smear: 0.006, alpha: 1, color: 0xd8ff5a },
  pollen: { x: 700, y: 180, smear: 0.004, alpha: 0.5, color: 0xfff6d8 },
  ember: { x: -1200, y: 2600, smear: 0.012, alpha: 1, color: 0xff8a2a },
};

export class Atmos {
  constructor(scene, quality) {
    this.weather = new Streaks(scene, quality.weather, new THREE.Vector3(26000, 13000, 30000));
    this.wind = new Streaks(scene, Math.round(quality.weather * 0.35), new THREE.Vector3(9000, 6500, 36000), 2400);
    this.kind = 'none';
    this.level = 0;
    this.gust = 0;
  }

  update(dt, camera, yaw, zone, speed, rush, inside) {
    // let the old weather die down before the new kind starts
    const settled = this.kind === zone.weather;
    this.level = clamp(this.level + (settled ? dt : -dt) * 0.8, 0, 1);
    if (!settled && this.level === 0) this.kind = zone.weather;
    const w = WEATHER[this.kind];
    const vz = -speed * Z_STRETCH;
    if (w) {
      this.weather.mat.uniforms.uColor.value.set(w.color);
      this.weather.update(dt, camera, yaw, w.x, w.y, vz, w.smear, w.alpha * this.level * (1 - inside));
    } else this.weather.mesh.visible = false;

    this.gust += (rush - this.gust) * Math.min(1, dt * 5);
    this.wind.mat.uniforms.uColor.value.set(0xbfd8ff);
    this.wind.update(dt, camera, yaw, 0, 0, vz * 1.5, 0.06, this.gust * 0.3);
  }
}
