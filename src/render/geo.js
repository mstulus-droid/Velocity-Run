// Small helpers shared by the mesh builders: geometry, one noise texture, and
// the fog and light snippets of the hand-written shaders.

import * as THREE from 'three';

/** Rotate then translate a geometry in place; returns it for chaining. */
export function placed(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz);
  geo.translate(x, y, z);
  return geo;
}

/** Give every vertex one colour, so parts of different colours can be merged. */
export function tinted(geo, hex) {
  const n = geo.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/**
 * Concatenate geometries into a single non-indexed one (position, normal, uv
 * and, when the parts are tinted, colour). The inputs are disposed.
 */
export function concat(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
    if (name === 'color' && !parts[0].attributes.color) continue;
    const a = new Float32Array(total * size);
    let off = 0;
    for (const g of parts) {
      if (g.attributes[name]) a.set(g.attributes[name].array, off * size);
      off += g.attributes.position.count;
    }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  for (const g of new Set([...geos, ...parts])) g.dispose();
  return out;
}

/** Same number for the same input, 0..1: what stands where along the road. */
export const hash = (n) => { let x = (n * 374761393 + 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };

/** Tiling noise. r: fine grain, g: soft clouds, b: other soft clouds, a: ripples. */
function makeNoise() {
  const S = 256, px = new Uint8Array(S * S * 4);
  const lattice = (n) => Float32Array.from({ length: n * n }, Math.random);
  const octave = (n) => {
    const g = lattice(n), f = n / S;
    return (x, y) => {
      const u = x * f, v = y * f, i = u | 0, j = v | 0;
      const a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), i1 = (i + 1) % n, j1 = (j + 1) % n;
      return (g[j * n + i] * (1 - s) + g[j * n + i1] * s) * (1 - t) + (g[j1 * n + i] * (1 - s) + g[j1 * n + i1] * s) * t;
    };
  };
  const fbm = (first, k) => { const o = Array.from({ length: k }, (_, i) => octave(first << i)); return (x, y) => o.reduce((sum, f, i) => sum + f(x, y) / 2 ** (i + 1), 0) / (1 - 0.5 ** k); };
  const g = fbm(4, 6), b = fbm(4, 6), a = fbm(16, 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    px[i] = 90 + Math.random() * 110 + (Math.random() < 0.04 ? 50 : 0);
    px[i + 1] = g(x, y) * 255; px[i + 2] = b(x, y) * 255; px[i + 3] = a(x, y) * 255;
  }
  const tex = new THREE.DataTexture(px, S, S);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
export const noise = { value: makeNoise() };

/** Uniforms every hand-written shader shares; world.js fills them each frame. */
export const shared = {
  uNoise: noise,
  uT: { value: 0 },
  uFog: { value: new THREE.Color() },
  uFogRange: { value: new THREE.Vector2(18000, 112000) },
  uAmb: { value: new THREE.Color() },         // light from the whole sky
  uLamp: { value: new THREE.Color() },        // street lamps
  uSunDir: { value: new THREE.Vector3(0, 0.2, 1) },
  uSunCol: { value: new THREE.Color() },
  uFlash: { value: 0 },                       // lightning
  uDay: { value: 0 },                         // 1 under a high sun, 0 from dusk till dawn
  uLava: { value: 0 },                        // 1 on the volcano: black rock that glows in its cracks
};
/** End of a fragment shader: fog, then what the output needs. `vDepth` is the view depth. */
export const FINISH = `
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uFog, smoothstep(uFogRange.x, uFogRange.y, vDepth));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
export const HEAD = 'uniform sampler2D uNoise; uniform float uT, uFlash, uDay, uLava; uniform vec3 uFog, uAmb, uLamp, uSunDir, uSunCol; uniform vec2 uFogRange; varying float vDepth;\n';

/** A white dot fading out, for glows and pools of light. */
let dot = null;
export function softDot() {
  if (dot) return dot;
  const S = 64;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const [o, a] of [[0, 1], [0.12, 0.62], [0.3, 0.26], [0.6, 0.07], [1, 0]]) g.addColorStop(o, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return (dot = new THREE.CanvasTexture(c));
}
