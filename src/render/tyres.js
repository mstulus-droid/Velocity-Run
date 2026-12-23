// Tyre smoke and skid marks. Both live in track coordinates (distance along the
// road + sideways offset), so they stay where they were made while the car
// drives away from them.

import * as THREE from 'three';
import { ROADW, SEGLEN } from '../config.js';
import { sample, rowForDz } from './path.js';
import { wrapDz } from '../game.js';

import { ROAD_TOP } from './road.js';

export class Smoke {
  constructor(scene, n) {
    this.n = n;
    this.p = Array.from({ length: n }, () => ({ life: 0 }));
    this.next = 0;
    this.pos = new Float32Array(n * 3);
    this.look = new Float32Array(n * 2);     // size, opacity
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aLook', new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color() }, uScale: { value: 1 } },
      vertexShader: `
        attribute vec2 aLook; uniform float uScale; varying float vA;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * mv;
          // test depth as if a little nearer, or the road slices each puff in half
          vec4 n = projectionMatrix * (mv + vec4(0., 0., 1500., 0.));
          if (n.w > 30.) gl_Position.z = n.z / n.w * gl_Position.w;
          gl_PointSize = min(aLook.x * uScale / max(-mv.z, 1.), 420.);
          vA = aLook.y * smoothstep(500., 2200., -mv.z);     // no puff right in the lens
        }`,
      fragmentShader: `
        uniform vec3 uColor; varying float vA;
        void main(){
          float d = length(gl_PointCoord - .5) * 2.;
          gl_FragColor = vec4(uColor * (1.15 - .4 * gl_PointCoord.y), vA * pow(max(1. - d, 0.), 1.4));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.layers.set(1);
    scene.add(this.points);
  }

  /** z: track position, lat: lane units, vz: initial carry along the road (game units/s) */
  puff(z, lat, vz, strength) {
    this.p[this.next] = {
      z, lat, vz, up: 30, vlat: (Math.random() - 0.5) * 0.35, vup: 260 + Math.random() * 500,
      life: 1, rate: 1 / (0.45 + Math.random() * 0.5), a: 0.32 * strength, size: 190 + Math.random() * 130,
    };
    this.next = (this.next + 1) % this.n;
  }

  update(dt, camera, viewH, tint) {
    this.mat.uniforms.uColor.value.setRGB(0.55, 0.55, 0.6).lerp(tint, 0.6);
    this.mat.uniforms.uScale.value = viewH / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      if (p.life > 0) {
        p.life -= dt * p.rate;
        p.vz *= Math.exp(-dt * 3); p.z += p.vz * dt;
        p.lat += p.vlat * dt; p.up += p.vup * dt;
      }
      const dz = p.life > 0 ? wrapDz(p.z) : -1e9;
      if (dz < -SEGLEN * 30) { p.life = 0; this.look[i * 2 + 1] = 0; continue; }
      const s = sample(rowForDz(dz), p.lat, ROAD_TOP + p.up, ROADW);
      this.pos[i * 3] = s.x; this.pos[i * 3 + 1] = s.y; this.pos[i * 3 + 2] = s.z;
      this.look[i * 2] = p.size * (1 + (1 - p.life) * 3.2);
      this.look[i * 2 + 1] = p.a * Math.min(1, p.life * 1.4);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aLook.needsUpdate = true;
  }
}

const HALF = 0.032;      // half a tyre's width in lane units

export class SkidMarks {
  constructor(scene, n) {
    this.n = n;
    this.q = Array.from({ length: n }, () => null);
    this.next = 0;
    this.last = [null, null];
    this.pos = new Float32Array(n * 12);
    this.alpha = new Float32Array(n * 4);
    const idx = [];
    for (let i = 0; i < n; i++) { const b = i * 4; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0., 0., 0., vA); }',
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.layers.set(1);
    scene.add(this.mesh);
  }

  /** Extend the mark of one wheel to its current spot; strength 0 lifts the tyre. */
  draw(wheel, z, lat, strength) {
    const from = this.last[wheel];
    if (strength < 0.25) { this.last[wheel] = null; return; }
    if (from && Math.abs(wrapDz(z) - wrapDz(from.z)) < 50) return;     // too short to bother
    const to = { z, lat, a: strength * 0.75 };
    if (from) { this.q[this.next] = [from, to]; this.next = (this.next + 1) % this.n; }
    this.last[wheel] = to;
  }
  clear() { this.q.fill(null); this.last = [null, null]; }

  update() {
    for (let i = 0; i < this.n; i++) {
      const q = this.q[i];
      if (!q) { this.pos.fill(0, i * 12, i * 12 + 12); continue; }
      if (wrapDz(q[1].z) < -SEGLEN * 30) { this.q[i] = null; continue; }
      for (let e = 0; e < 2; e++) for (let k = 0; k < 2; k++) {
        const v = i * 4 + e * 2 + k;
        const s = sample(rowForDz(wrapDz(q[e].z)), q[e].lat + (k ? HALF : -HALF), ROAD_TOP + 5, ROADW);
        this.pos[v * 3] = s.x; this.pos[v * 3 + 1] = s.y; this.pos[v * 3 + 2] = s.z;
        this.alpha[v] = q[e].a;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
}
