// Backdrop: one sky dome (gradient, sun or moon, drifting clouds, aurora,
// lightning), stars, two mountain ridges and a far skyline. The whole group
// rides along with the camera but never turns with it: in a bend sun, ridges and
// skyline sweep past exactly as fast as the road turns (`path.north`).
// Nothing here is fogged; the ridges melt into the fog colour at their foot.

import * as THREE from 'three';
import { SKY_R } from '../config.js';
import { pal } from './atmos.js';
import { path } from './path.js';
import { shared, softDot } from './geo.js';

const R = SKY_R;   // dome radius, inside the camera's far plane

/** The sky as a function of direction; also used to light the cars (vehicles.js). */
export const skyUniforms = () => ({
  ...shared,
  top: { value: pal.top }, mid: { value: pal.mid }, low: { value: pal.low }, halo: { value: pal.halo },
  sunA: { value: pal.sunA }, sunB: { value: pal.sunB },
  uSun: { value: new THREE.Vector4() },      // size, height, clouds, aurora
});
export const setSky = (u) => u.uSun.value.set(pal.sun * 0.3, pal.sunY, pal.cloud, pal.aurora);
export const SKY_GLSL = `
  uniform sampler2D uNoise; uniform float uT, uFlash, uDay;
  uniform vec3 top, mid, low, halo, sunA, sunB; uniform vec4 uSun;
  // one hanging curtain: a wavy lower hem that fades upwards, with fine rays
  float curtain(float a, float h, float hem, float k){
    float y = h - hem - .05 * sin(a * 3. * k + uT * .35) - .025 * sin(a * 7. * k - uT * .5);
    float rays = .55 + .45 * sin(a * 46. * k + 3. * sin(a * 9. + uT * .4));
    return smoothstep(0., .02, y) * exp(-max(y, 0.) * 9.) * rays;
  }
  vec3 sky(vec3 d){
    float h = clamp(d.y, 0., 1.);
    vec3 c = mix(low, mid, smoothstep(0., .16, h));
    c = mix(c, top, smoothstep(.1, .6, h));
    vec3 sd = normalize(vec3(0., uSun.y, 1.));
    float ang = acos(clamp(dot(d, sd), -1., 1.));
    float glow = exp(-ang * 5.5) * .75 + exp(-ang * 1.7) * .28;
    c += halo * glow * (uSun.x > .001 ? 1. : .35);
    if (uSun.w > .01) {
      float a = atan(d.x, d.z);
      c += uSun.w * (vec3(.05, .85, .45) * curtain(a, h, .16, 1.) + vec3(.35, .15, .8) * curtain(a + 1.7, h, .26, 1.)) * .6;
    }
    // the disc: softened at the rim, redder towards its foot; the moon keeps its seas
    float disc = 1. - smoothstep(uSun.x * .985, uSun.x * 1.015, ang);
    vec3 face = mix(sunB, sunA, smoothstep(-.9, .7, (d.y - sd.y) / max(uSun.x, .001)));
    if (uSun.y > .15 && uDay < .5) face *= .62 + .55 * texture2D(uNoise, d.xy * 9.).g;
    c = mix(c, face * 1.9, disc * step(.001, uSun.x));
    if (uSun.z > .02) {
      vec2 p = d.xz / (d.y + .13);
      float n = texture2D(uNoise, p * .035 + uT * .0012).g * .62 + texture2D(uNoise, p * .11 - uT * .002).b * .38;
      float cover = smoothstep(.62 - uSun.z * .3, .86 - uSun.z * .26, n) * smoothstep(-.01, .07, d.y);
      float thin = texture2D(uNoise, p * .035 + uT * .0012 + sd.xz * .012).g;       // brighter on the side facing the sun
      vec3 cloud = mix(mid * .55 + top * .5, low * .75 + halo * glow * 1.6, clamp(exp(-h * 5.) * .8 + (n - thin) * 2.5, 0., 1.));
      cloud = mix(cloud, mix(vec3(.5, .57, .66), vec3(1.15, 1.12, 1.06), clamp(.75 + (n - thin) * 3. - .5 * smoothstep(.5, .9, n), 0., 1.)), uDay);      // white by day, grey underneath
      cloud += uFlash * vec3(.55, .65, .9) * smoothstep(.4, .8, texture2D(uNoise, p * .02 + floor(uT) * .37).b);
      c = mix(c, cloud, cover * .92);
    }
    return c;
  }`;

export class Sky {
  constructor(scene, quality) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms(),
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: SKY_GLSL + `
        varying vec3 vP;
        void main(){
          gl_FragColor = vec4(sky(normalize(vP)), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.renderOrder = -100;

    /* stars */
    const n = quality.stars, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.06 + Math.random() ** 0.7 * 0.9, r = R * 0.94;
      pos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
      const b = 0.25 + Math.random() ** 3 * 1.2, warm = Math.random();
      col.set([b * (warm < 0.2 ? 1.1 : 0.9), b * 0.95, b * (warm < 0.2 ? 0.75 : 1.1)], i * 3);
    }
    const sgeo = new THREE.BufferGeometry();
    sgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(sgeo, new THREE.PointsMaterial({
      size: 3.4, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true, map: softDot(), blending: THREE.AdditiveBlending,
    }));
    this.stars.renderOrder = -99;
    this.stars.layers.set(1);

    this.ridgeFar = makeRidge(R * 0.86, R * 0.1, 7, 'far');
    this.ridgeFar.renderOrder = -96;
    this.ridgeNear = makeRidge(R * 0.8, R * 0.055, 31, 'near');
    this.ridgeNear.renderOrder = -94;
    this.skyline = makeSkyline();
    this.skyline.renderOrder = -95;
    for (const m of [this.dome, this.stars, this.ridgeFar, this.ridgeNear, this.skyline]) { m.frustumCulled = false; this.group.add(m); }
    this.nextFlash = 4;
  }

  /** @param camPos camera world position */
  update(camPos, dt, t, storm) {
    this.group.position.copy(camPos);
    this.dome.rotation.y = path.north + path.sun;
    this.ridgeFar.rotation.y = this.ridgeNear.rotation.y = this.skyline.rotation.y = path.north;
    for (const m of [this.ridgeFar, this.ridgeNear]) { m.scale.y = 1 + 1.1 * pal.wild; m.material.uniforms.uWild.value = pal.wild; }
    this.stars.rotation.y = path.north + t * 0.004;
    this.stars.material.opacity = pal.stars;
    this.stars.visible = pal.stars > 0.02;
    setSky(this.dome.material.uniforms);
    this.skyline.visible = pal.city > 0.3;
    this.skyline.material.uniforms.uCity.value = pal.city;

    // lightning: two quick flickers every so often
    if (storm && dt > 0) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) this.nextFlash = 5 + Math.random() * 9;
      const f = this.nextFlash;
      shared.uFlash.value = f < 0.4 ? Math.max(0, Math.sin(f * 24)) * (f / 0.4) : 0;
    } else shared.uFlash.value = 0;
  }
}

const RING_VERT = 'varying float vH; varying vec2 vUv; void main(){ vH = uv.y; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';

/** A ring of jagged peaks around the viewer, periodic so it has no seam. */
function makeRidge(radius, amp, seed, key) {
  const N = 360, pos = [], uv = [], idx = [];
  const ph = (k) => (((seed * 9301 + k * 49297) % 233280) / 233280) * Math.PI * 2;
  const h = (a) => 0.3 + 0.28 * Math.abs(Math.sin(a * 3 + ph(1))) + 0.2 * Math.abs(Math.sin(a * 7 + ph(2))) + 0.13 * Math.abs(Math.sin(a * 13 + ph(3)))
    + 0.08 * Math.abs(Math.sin(a * 29 + ph(4))) + 0.04 * Math.abs(Math.sin(a * 71 + ph(5)));
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, x = Math.sin(a) * radius, z = -Math.cos(a) * radius;
    pos.push(x, -radius * 0.06, z, x, h(a) * amp, z);
    uv.push(i / N, 0, i / N, h(a));
    if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 3, b, b + 3, b + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, depthWrite: false, fog: false,
    uniforms: { ...shared, uCol: { value: pal[key] }, uWild: { value: 0 } },
    vertexShader: RING_VERT,
    fragmentShader: `
      uniform sampler2D uNoise; uniform vec3 uCol, uFog, uSunCol, uAmb; uniform float uWild, uDay, uLava; varying float vH; varying vec2 vUv;
      void main(){
        float rock = texture2D(uNoise, vec2(vUv.x * 26., vH * 1.4)).g;
        vec3 c = uCol * (.75 + .5 * rock);
        if (uWild > .01) {                      // the open country: faces towards and away from the sun, woods below, snow on top
          vec2 q = vec2(vUv.x * 34., vH * 2.1); float face = texture2D(uNoise, q).g + .5 * texture2D(uNoise, q * 3.1).b, next = texture2D(uNoise, q + vec2(.03, .02)).g + .5 * texture2D(uNoise, q * 3.1 + vec2(.05, .03)).b;
          vec3 light = uAmb * 1.1 + uSunCol * clamp(.42 + (face - next) * 4.5, 0., 1.);
          vec3 slope_ = mix(uCol * .9, vec3(.27, .27, .29), smoothstep(.34, .52, vH + (rock - .5) * .35));
          slope_ = mix(slope_, vec3(.88, .92, 1.), smoothstep(.6, .72, vH + (face - .75) * .5));
          c = mix(c, mix(slope_, vec3(.05, .038, .038) * (.6 + .8 * face), uLava) * light, uWild);
        }
        gl_FragColor = vec4(mix(uFog, c, smoothstep(.12, .62, vH) * mix(1., .8, uWild * uDay)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** Towers on the horizon, all in the shader: heights and lit windows by column. */
function makeSkyline() {
  const geo = new THREE.CylinderGeometry(R * 0.78, R * 0.78, R * 0.13, 64, 1, true);
  geo.translate(0, R * 0.05, 0);
  return new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, transparent: true,
    uniforms: { ...shared, uCol: { value: pal.near }, uWin: { value: pal.win }, uCity: { value: 1 } },
    vertexShader: RING_VERT,
    fragmentShader: `
      uniform vec3 uCol, uFog, uWin; uniform float uCity; varying vec2 vUv;
      float h1(float n){ return fract(sin(n * 91.345) * 47453.545); }
      void main(){
        vec3 c = vec3(0.); float a = 0.;
        for (int k = 0; k < 2; k++) {                       // a pale row behind a darker one
          float cols = k == 0 ? 260. : 190., x = vUv.x * cols, id = floor(x) + float(k) * 500.;
          float top = (k == 0 ? .5 : .36) + .5 * pow(h1(id), 3.) * (.6 + .4 * sin(id * .13));
          float in1 = step(vUv.y, top * uCity) * step(.06, fract(x)) ;
          if (in1 < .5) continue;
          vec2 cell = floor(vec2(fract(x) * 7., vUv.y * 90.));
          float lit = step(.72, h1(cell.x + cell.y * 17. + id * 3.));
          c = mix(uCol, uFog, k == 0 ? .7 : .45) + uWin * lit * (k == 0 ? .12 : .22);
          a = 1.;
        }
        gl_FragColor = vec4(mix(uFog, c, smoothstep(.1, .55, vUv.y)), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}
