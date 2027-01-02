// WebGL renderer: the road's reflection, the frame itself with bloom, and the
// rear-view mirror on top. Which of these run depends on the quality setting.

import * as THREE from 'three';
import { EffectComposer } from '../../vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../../vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../../vendor/addons/postprocessing/OutputPass.js';
import { CAM, LIT, QUALITY, SKY_R } from '../config.js';
import { ghosts } from './vehicles.js';
import { pal } from './atmos.js';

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

const BACK = 0x05060c, PLAIN = new THREE.Color(1, 1, 1);

export class Renderer {
  constructor(canvas, qualityKey) {
    const q = QUALITY[qualityKey];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance', alpha: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(BACK, 1);

    this.scene = new THREE.Scene();
    this.rooms = [];                                 // other scenes the same picture can show: the garage
    this.camera = new THREE.PerspectiveCamera(CAM.fov, innerWidth / innerHeight, 60, SKY_R * 1.25);
    this.camera.layers.enable(1);                    // layer 1: seen directly but left out of the reflection

    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.antialias ? 4 : 0 }));
    this.composer.addPass(this.shot = new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.55, 0.9);
    // one undefined pixel (0/0 somewhere in a material) would be blurred over the whole frame and turn it black
    // (tested by its bits: compilers drop comparisons that only a NaN would fail)
    // and one absurdly bright pixel (a glint on wet asphalt) would become a white square: no more than 24
    const pick = this.bloom.materialHighPassFilter, line = 'vec4 texel = texture2D( tDiffuse, vUv );';
    pick.fragmentShader = pick.fragmentShader.replace(line, line + ' if (any(equal(floatBitsToUint(texel) & 0x7f800000u, uvec4(0x7f800000u)))) texel = vec4(0.); texel = min(texel, vec4(24.));');
    this.composer.addPass(this.bloom);
    this.warp = new ShaderPass(WarpShader);
    this.warp.enabled = false;
    this.composer.addPass(this.warp);
    // the city's own tint, last of all: one colour for the dark parts, one for the bright
    const out = new OutputPass(), m = out.material; this.tint = m.uniforms;
    m.uniforms.uShade = { value: pal.shade }; m.uniforms.uShine = { value: pal.shine };
    m.fragmentShader = m.fragmentShader.slice(0, m.fragmentShader.lastIndexOf('}')).replace('varying vec2 vUv;', 'varying vec2 vUv; uniform vec3 uShade, uShine;') + `
      const vec3 EYE = vec3(.2126, .7152, .0722);
      gl_FragColor.rgb *= mix(uShade / dot(uShade, EYE), uShine / dot(uShine, EYE), smoothstep(.05, .6, dot(gl_FragColor.rgb, EYE)));
    }`;
    this.composer.addPass(out);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* reflection: the same scene from under the road */
    this.under = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.underCam = new THREE.PerspectiveCamera();

    /* mirror: rendered small, drawn flipped behind the frame the HUD puts there */
    this.rear = new THREE.WebGLRenderTarget(640, 160, { type: THREE.HalfFloatType, samples: 4 });
    this.rearCam = new THREE.PerspectiveCamera(17, 4, 300, 60000);
    this.rearCam.layers.enable(1);
    this.glass = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { map: { value: this.rear.texture } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = vec2(1. - uv.x, uv.y); gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(map, vUv).rgb * 1.5 + vec3(.006, .008, .012), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    }));
    this.glass.frustumCulled = false;
    this.glassScene = new THREE.Scene(); this.glassScene.add(this.glass);
    this.frame = document.getElementById('mirror');

    this.setQuality(qualityKey);
  }

  setQuality(key) {
    const q = this.q = QUALITY[key];
    this.scale = 1;
    this.qualityKey = key;
    this.renderer.shadowMap.enabled = q.shadow > 0;
    this.bloom.enabled = q.bloom;
    this.bloom.strength = q.bloomStrength;
    this.resize();
  }

  /** Fewer pixels, same picture: unlike another quality setting this rebuilds no shaders. */
  setScale(k) { this.scale = k; this.resize(); }

  /** Build the shaders the current setting needs without holding up the page. */
  async prepare() {
    this.waiting = true;
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.bloom.enabled ? this.composer.readBuffer : null);      // tone mapping is part of the shader
    const ready = Promise.all([this.scene, ...this.rooms].map((s) => this.renderer.compileAsync(s, this.camera)));
    this.renderer.setRenderTarget(before);
    this.renderer.compile(this.glassScene, this.rearCam);      // the mirror: else its first look back stops the race for a moment
    try { await ready; } finally { this.waiting = false; }
  }

  resize() {
    const w = innerWidth, h = innerHeight, r = Math.min(window.devicePixelRatio || 1, this.q.maxPixelRatio) * this.scale;
    this.renderer.setPixelRatio(r);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(r);
    this.composer.setSize(w, h);
    if (this.q.mirror) this.under.setSize(Math.round(w * r * this.q.mirror), Math.round(h * r * this.q.mirror));
  }

  /** The texture wet roads look into, or null on settings without one. A phone that cannot keep up loses it first. */
  get reflection() { return this.q.mirror && !(this.q.lightsOnly && this.scale < 1) ? this.under.texture : null; }

  /** Strength of the nitro smear, 0..1. */
  setWarp(k) {
    this.warp.enabled = (k > 0.02 || !this.warm) && !this.calm;      // once at the start, so that the first nitro finds it built
    this.warp.uniforms.amount.value = k * 0.45;
  }

  /** `scene` reflected in the plane y = `h`, or only the things in it on `layer`; road.js flips it back when it reads it. */
  renderUnder(h, scene, layer) {
    const c = this.camera, u = this.underCam;
    c.updateMatrixWorld();
    const e = c.matrixWorld.elements;
    // right stays, up and back are mirrored; negating up as well keeps it a rotation
    u.matrixAutoUpdate = false; u.layers.set(layer);
    u.matrix.set(
      e[0], -e[4], e[8], e[12],
      -e[1], e[5], -e[9], 2 * h - e[13],
      e[2], -e[6], e[10], e[14],
      0, 0, 0, 1);
    u.matrixWorld.copy(u.matrix); u.matrixWorldInverse.copy(u.matrix).invert(); u.matrixWorldAutoUpdate = false;
    u.projectionMatrix.copy(c.projectionMatrix); u.projectionMatrix.elements[9] *= -1;      // a picture moved up (setViewOffset) moves down in here
    u.projectionMatrixInverse.copy(u.projectionMatrix).invert();
    const shadows = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setRenderTarget(this.under);
    if (layer === LIT) this.renderer.setClearColor(0, 1);      // the lights are added to the road's own sky colour
    this.renderer.render(scene, u);
    this.renderer.setClearColor(BACK, 1);
    this.renderer.setRenderTarget(null);
    this.renderer.shadowMap.autoUpdate = shadows;
  }

  render(world) {
    if (this.waiting) return;
    const room = world.inGarage ? world.garage : null, scene = this.shot.scene = room ? room.scene : this.scene;
    const plain = room || world.intro;      // the logo keeps its own colours
    this.tint.uShade.value = plain ? PLAIN : pal.shade; this.tint.uShine.value = plain ? PLAIN : pal.shine;
    if (room) {
      room.mirror.value = this.under.texture; room.shine.value = this.q.mirror ? 1 : 0;
      if (this.q.mirror) this.renderUnder(0, scene, 0);
    } else if (this.reflection && world.wet > 0.05) this.renderUnder(world.plane, scene, this.q.lightsOnly ? LIT : 0);
    if (this.bloom.enabled) { this.composer.render(); this.warm = true; }
    else this.renderer.render(scene, this.camera);
    if (world.mirrorOn) this.renderRear(world);
  }

  renderRear(world) {
    const box = this.frame.getBoundingClientRect(), r = this.renderer;
    world.poseRear(this.rearCam);
    r.shadowMap.autoUpdate = false;
    ghosts.uGhost.value = 0;
    r.setRenderTarget(this.rear); r.render(this.scene, this.rearCam); r.setRenderTarget(null);
    ghosts.uGhost.value = 1;
    r.shadowMap.autoUpdate = true;
    r.autoClear = false;
    r.setViewport(box.left + 3, innerHeight - box.bottom + 3, box.width - 6, box.height - 6);
    r.render(this.glassScene, this.rearCam);
    r.setViewport(0, 0, innerWidth, innerHeight);
    r.autoClear = true;
  }
}
