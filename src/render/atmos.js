// Everything that changes with the zone: one palette that glides from the look
// of the current zone to the next, plus rain, snow, embers and speed lines.

import * as THREE from 'three';
import { clamp, Z_STRETCH } from '../config.js';
import { ZONES } from '../levels.js';

const COLOR_KEYS = Object.keys(ZONES[0]).filter((k) => typeof ZONES[0][k] === 'number' && k !== 'aurora');

/** The palette on screen right now; the render pieces read it every frame. */
export const pal = { aurora: 0 };
for (const k of COLOR_KEYS) pal[k] = new THREE.Color(ZONES[0][k]);
const goal = new THREE.Color();

export function glidePalette(zone, dt) {
  const f = 1 - Math.exp(-dt * 1.3);
  for (const k of COLOR_KEYS) pal[k].lerp(goal.set(zone[k]), f);
  pal.aurora += (zone.aurora - pal.aurora) * f;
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
  rain: { x: 1500, y: -24000, smear: 0.03, alpha: 0.5, color: 0x9fd0ff },
  snow: { x: 900, y: -2200, smear: 0.007, alpha: 0.95, color: 0xffffff },
  ember: { x: -1200, y: 2600, smear: 0.012, alpha: 1, color: 0xff8a2a },
  warp: { x: 0, y: 0, smear: 0.07, alpha: 0.6, color: 0xc9b0ff },
};

export class Atmos {
  constructor(scene, quality) {
    this.weather = new Streaks(scene, quality.weather, new THREE.Vector3(26000, 13000, 30000));
    this.wind = new Streaks(scene, Math.round(quality.weather * 0.35), new THREE.Vector3(9000, 6500, 36000), 2400);
    this.kind = 'none';
    this.level = 0;
    this.gust = 0;
  }

  update(dt, camera, yaw, zone, speed, rush) {
    // let the old weather die down before the new kind starts
    const settled = this.kind === zone.weather;
    this.level = clamp(this.level + (settled ? dt : -dt) * 0.8, 0, 1);
    if (!settled && this.level === 0) this.kind = zone.weather;
    const w = WEATHER[this.kind];
    const vz = -speed * Z_STRETCH;
    if (w) {
      this.weather.mat.uniforms.uColor.value.set(w.color);
      this.weather.update(dt, camera, yaw, w.x, w.y, vz, w.smear, w.alpha * this.level);
    } else this.weather.mesh.visible = false;

    this.gust += (rush - this.gust) * Math.min(1, dt * 5);
    this.wind.mat.uniforms.uColor.value.copy(pal.lane);
    this.wind.update(dt, camera, yaw, 0, 0, vz * 1.5, 0.06, this.gust * 0.7);
  }
}
