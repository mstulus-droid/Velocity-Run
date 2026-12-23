// WebGL renderer + post-processing (bloom), with live quality switching.

import * as THREE from 'three';
import { EffectComposer } from '../../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../../vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../../vendor/addons/postprocessing/OutputPass.js';
import { CAM, COL, QUALITY, SKY_R } from '../config.js';

// Nitro rush: the edges of the frame smear outwards and split into red and blue.
const WarpShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main(){
      vec2 d = vUv - vec2(.5, .55);
      vec2 s = d * dot(d, d) * amount;
      vec3 c = vec3(0.);
      for (int i = 0; i < 7; i++) {
        vec2 u = vUv - s * float(i) / 6.;
        c += vec3(texture2D(tDiffuse, u - s * .18).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u + s * .18).b);
      }
      gl_FragColor = vec4(c / 7., 1.);
    }`,
};

export class Renderer {
  constructor(canvas, qualityKey) {
    const q = QUALITY[qualityKey];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance', alpha: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(COL.skyTop, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAM.fov, innerWidth / innerHeight, 30, SKY_R * 1.25);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.4, 0.82);
    this.composer.addPass(this.bloom);
    this.warp = new ShaderPass(WarpShader);
    this.warp.enabled = false;
    this.composer.addPass(this.warp);
    this.composer.addPass(new OutputPass());
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.setQuality(qualityKey);
    this.resize();
  }

  setQuality(key) {
    const q = QUALITY[key];
    this.qualityKey = key;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.maxPixelRatio));
    this.bloom.enabled = q.bloom;
    this.bloom.strength = q.bloomStrength;
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
  }

  /** Strength of the nitro smear, 0..1. */
  setWarp(k) {
    this.warp.enabled = k > 0.02 && !this.calm;
    this.warp.uniforms.amount.value = k * 0.55;
  }

  render() {
    if (this.bloom.enabled) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
