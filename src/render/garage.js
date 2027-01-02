// The garage: a room of its own with the player's car in the middle, and a
// camera that turns to whatever is being worked on. It is a separate scene, so
// nothing of the road is drawn meanwhile. The lights are the same kinds and
// number as on the road: the car's shaders then need no rebuilding on the way in.
//
// The car faces +z. Distances are render units, some 600 to the metre.

import * as THREE from 'three';
import { clamp } from '../config.js';
import { LOOKS } from '../cars.js';
import { placed, tinted, concat, shared } from './geo.js';
import { sweepBy, passBy } from './vehicles.js';

const W = 5200, D = 6200, H = 2750;            // half width, half depth, height of the room
const box = (w, h, l, x, y, z, hex, ry = 0) => tinted(placed(new THREE.BoxGeometry(w, h, l), x, y, z, 0, ry), hex);
const tube = (r, h, x, y, z, hex, rx = 0, rz = 0, n = 14) => tinted(placed(new THREE.CylinderGeometry(r, r, h, n), x, y, z, rx, 0, rz), hex);

/* ---------- what stands along the walls; every wall is built as if it were the back one, x along it, z into the room ---------- */
const LINE = 1500;                             // height of the neon tube along the walls
/** Painted wall, lighter towards the lamps and beside the neon tube, with a kick board and pillars. */
function shell(half, neon) {
  const ink = new THREE.Color(neon), g = placed(new THREE.PlaneGeometry(half * 2, H, 1, 30), 0, H / 2, 0), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 0.05 + 0.2 * (y / H) ** 1.4, n = 0.5 * Math.exp(-Math.abs(y - LINE) / 260); c.set([k + ink.r * n, k * 1.03 + ink.g * n, k * 1.12 + ink.b * n], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const parts = [g, box(half * 2, 170, 40, 0, 85, 20, 0x08090b)];
  for (let x = -half; x <= half; x += half / 2) parts.push(box(150, H, 120, x, H / 2, 60, 0x1c1f26));
  return parts;
}
function door() {
  const parts = [box(4300, 330, 330, 0, 2560, 165, 0x1b1d23), box(110, 2440, 150, -2090, 1220, 75, 0x2a2d35), box(110, 2440, 150, 2090, 1220, 75, 0x2a2d35)];
  for (let i = 0; i < 24; i++) parts.push(box(4070, 78, 60, 0, 50 + i * 101, 50, i % 2 ? 0x4c515c : 0x565c68));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) parts.push(box(90, 150, 10, s * 2090, 110 + i * 300, 152, 0xd8a400));       // warning marks on the frame
  parts.push(box(420, 60, 30, 0, 190, 90, 0x101114));
  return parts;
}
/** A roller cabinet `n` drawers high. */
function cabinet(x, hex, n = 6, w = 860) {
  const parts = [box(w, 150 + n * 180, 560, x, 170 + n * 90, 330, hex)];
  for (let i = 0; i < n; i++) parts.push(box(w - 70, 158, 14, x, 210 + i * 180, 616, hex), box(w - 180, 20, 26, x, 262 + i * 180, 628, 0xb8bcc4));
  for (const s of [-1, 1]) parts.push(tube(60, 60, x + s * (w / 2 - 90), 60, 500, 0x0a0a0c, 0, Math.PI / 2));
  parts.push(box(w + 20, 34, 580, x, 262 + n * 180, 330, 0x0d0e11));
  return parts;
}
function bench() {
  const parts = [box(2300, 70, 640, 0, 1010, 350, 0x5a3b22), box(2260, 40, 560, 0, 330, 340, 0x1d2026)];
  for (const x of [-1080, 1080]) for (const z of [80, 610]) parts.push(box(80, 980, 80, x, 490, z, 0x24272e));
  parts.push(box(300, 210, 240, -700, 1150, 330, 0x9c1222), box(200, 30, 60, -700, 1275, 330, 0x16171a));      // toolbox
  parts.push(box(170, 160, 330, 720, 1125, 430, 0x2f5f8c), box(250, 60, 90, 720, 1235, 430, 0x8a909c));         // vice
  for (let i = 0; i < 4; i++) parts.push(tube(58, 190, -200 + i * 150, 1140, 250, [0xd8a400, 0x1d6fb8, 0xb3b8c2, 0x9c1222][i]));
  for (let i = 0; i < 3; i++) parts.push(tube(150, 420, -760 + i * 420, 560, 340, [0x15171c, 0x14406a, 0x15171c][i]));
  return parts;
}
function tyre(x, y, z, rx, rz) {
  const t = tinted(placed(new THREE.TorusGeometry(235, 95, 10, 22), x, y, z, rx, 0, rz), 0x0c0c0e);
  return [t, tube(165, 130, x, y, z, 0x7d838f, rx + Math.PI / 2, rz, 16), tube(60, 150, x, y, z, 0x1a1c21, rx + Math.PI / 2, rz, 10)];
}
function tyreRack(x) {
  const parts = [];
  for (const s of [-1, 1]) for (const z of [70, 520]) parts.push(box(60, 2250, 60, x + s * 1050, 1125, z, 0xb01228));
  for (let r = 0; r < 3; r++) {
    for (const z of [130, 460]) parts.push(box(2100, 44, 44, x, 230 + r * 720, z, 0x30343d));
    for (let i = 0; i < 5; i++) parts.push(...tyre(x - 820 + i * 410, 560 + r * 720, 300, 0, 0));
  }
  return parts;
}
function bottles(x) {
  const parts = [box(1050, 60, 460, x, 60, 300, 0x24272e), box(1050, 50, 40, x, 760, 120, 0x24272e)];
  for (let i = 0; i < 4; i++) {
    const at = x - 375 + i * 250;
    parts.push(tube(100, 820, at, 500, 300, 0x1b62b4), tinted(placed(new THREE.SphereGeometry(100, 14, 8), at, 910, 300), 0x1b62b4), tube(34, 150, at, 1040, 300, 0xc8ccd4), box(120, 30, 30, at, 1120, 300, 0xc8ccd4));
  }
  return parts;
}
const drum = (x, z, hex) => [tube(280, 840, x, 420, z, hex, 0, 0, 20), tube(290, 26, x, 300, z, hex, 0, 0, 20), tube(290, 26, x, 560, z, hex, 0, 0, 20), tube(250, 16, x, 846, z, 0x15171c, 0, 0, 20)];

/** The lamps under the ceiling: six-sided cells of light tubes, over the car and round it. */
function honeycomb() {
  const r = 900, seen = new Set(), parts = [];
  for (let q = -2; q <= 2; q++) for (let s = -3; s <= 3; s++) {
    const cx = q * r * 1.5, cz = (s + (q & 1 ? 0.5 : 0)) * r * Math.sqrt(3);
    if (Math.abs(cz) > 4700) continue;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3, b = a + Math.PI / 3, x = cx + (Math.cos(a) + Math.cos(b)) * r / 2, z = cz + (Math.sin(a) + Math.sin(b)) * r / 2, key = Math.round(x / 9) + ':' + Math.round(z / 9);
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(placed(new THREE.BoxGeometry(r * 0.93, 34, 46), x, H - 160, z, 0, 0).translate(-x, 0, -z).rotateY(-(a + Math.PI / 6 + Math.PI / 2)).translate(x, 0, z));
    }
  }
  return concat(parts);
}

/** Lettering in light; drawn again once the font has arrived. */
function sign(w, h, draw) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const paint = () => { const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; draw(x, c.width, c.height); tex.needsUpdate = true; };
  paint(); document.fonts?.load("900 40px 'Orbitron'").then(paint);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: new THREE.Color(1.7, 1.7, 1.7) }));
}
const glowText = (x, text, px, cx, cy, ink) => {
  x.font = `italic 900 ${px}px Orbitron, sans-serif`; x.shadowColor = ink; x.shadowBlur = 34; x.strokeStyle = ink; x.lineWidth = 9; x.strokeText(text, cx, cy);
  x.shadowBlur = 0; x.fillStyle = '#fff'; x.fillText(text, cx, cy);
};
/** Tools hanging on the board over the bench. */
const pegboard = () => sign(2300, 900, (x, w, h) => {
  x.fillStyle = '#1b1e25'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#0c0d10'; for (let i = 14; i < w; i += 28) for (let k = 14; k < h; k += 28) x.fillRect(i, k, 5, 5);
  x.strokeStyle = '#9aa1ae'; x.fillStyle = '#9aa1ae'; x.lineCap = 'round';
  for (let i = 0; i < 7; i++) {                                            // spanners, from long to short
    const cx = 80 + i * 66, l = 270 - i * 24;
    x.lineWidth = 15 - i; x.beginPath(); x.moveTo(cx, 80); x.lineTo(cx, 60 + l); x.stroke();
    x.lineWidth = 11 - i * 0.6; for (const y of [66, 74 + l]) { x.beginPath(); x.arc(cx, y, 20 - i * 1.5, 0.9, 5.4); x.stroke(); }
  }
  for (let i = 0; i < 5; i++) { x.fillStyle = ['#c0152c', '#d8a400', '#1d6fb8', '#c0152c', '#2a9a50'][i]; x.fillRect(580 + i * 48, 50, 24, 100); x.fillStyle = '#9aa1ae'; x.fillRect(588 + i * 48, 150, 8, 120); }
  x.fillStyle = '#7a4a26'; x.fillRect(880, 90, 22, 230); x.fillStyle = '#9aa1ae'; x.fillRect(830, 55, 122, 46);
});

/* ---------- where the camera goes: angle round the car (0 = in front), height, the point looked at, and how much must fit in ---------- */
const V = (yaw, pitch, x, y, z, wide, high) => ({ yaw, pitch, x, y, z, wide, high });
const VIEWS = {
  cars: V(0.62, 0.075, 0, 420, 0, 3700, 1650),
  front: V(0.42, 0.1, 0, 360, 600, 2500, 1150), rear: V(2.62, 0.12, 0, 380, -600, 2500, 1200), wheel: V(1.12, 0.05, 420, 260, 760, 1500, 850),
  side: V(1.35, 0.1, 0, 330, 0, 3000, 1150), over: V(0.5, 0.42, 0, 330, 0, 3000, 1700), low: V(1.0, 0.045, 0, 260, 0, 3000, 1150),
};
const LOOK_AT = {
  engine: 'front', turbo: 'front', gearbox: 'side', grip: 'wheel', aero: 'rear', brake: 'wheel', tank: 'rear', damper: 'side', magnet: 'front',
  paint: 'cars', finish: 'cars', stripe: 'over', rim: 'wheel', wing: 'rear', glow: 'low', flame: 'rear',
};

export class Garage {
  constructor(renderer) {
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030305);
    scene.fog = new THREE.Fog(0x030305, 15000, 30000);
    const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x16161c, 1.1), fill = new THREE.DirectionalLight(0xff9ab8, 0.9);
    this.key = new THREE.DirectionalLight(0xffffff, 1.5);
    this.key.position.set(900, 5600, 3200); fill.position.set(-5000, 1800, -4000);
    const s = this.key.shadow, c = s.camera;
    c.left = c.bottom = -2200; c.right = c.top = 2200; c.near = 1000; c.far = 9000; s.bias = -0.0006; s.normalBias = 18;
    scene.add(hemi, this.key, this.key.target, fill, fill.target);

    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2, envMapIntensity: 1 });
    const wall = (parts, x, z, turn, ...signs) => {
      const g = new THREE.Group(); g.add(new THREE.Mesh(concat(parts), solid), ...signs);
      g.position.set(x, 0, z); g.rotation.y = turn; scene.add(g);
      return g;
    };
    const tubes = (half, hex) => new THREE.Mesh(placed(new THREE.BoxGeometry(half * 2, 26, 26), 0, LINE, 135), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(3) }));
    const PINK = 0xff2e6e, BLUE = 0x18a8ff;
    const at = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };
    this.walls = [
      wall([...shell(W, PINK), ...door(), ...drum(-3150, 420, 0x14406a), ...drum(-3800, 460, 0x9c1222), ...drum(3300, 430, 0x24272e)], 0, -D, 0, at(sign(2900, 430, (x, w, h) => glowText(x, 'VELOCITY RUN', 104, w / 2, h / 2, '#ff2e6e')), 0, 2560, 335)),
      wall([...shell(D, BLUE), ...bench(), ...cabinet(-1850, 0x9c1222), ...cabinet(-2800, 0x9c1222, 9), ...cabinet(1900, 0x1d2026), ...cabinet(2850, 0x1d2026, 4)], -W, 0, Math.PI / 2, at(pegboard(), 0, 1960, 130), at(sign(1100, 330, (x, w, h) => glowText(x, 'BENGKEL', 170, w / 2, h / 2, '#18b8ff')), 0, 2560, 130), tubes(D, BLUE)),
      wall([...shell(D, PINK), ...tyreRack(-2300), ...tyreRack(300), ...bottles(2500), ...drum(3600, 420, 0xb06a00)], W, 0, -Math.PI / 2, at(sign(900, 420, (x, w, h) => glowText(x, 'NOS', 270, w / 2, h / 2, '#18b8ff')), 2500, 1950, 130), tubes(D, PINK)),
      wall([...shell(W, BLUE), ...cabinet(-3300, 0x1d2026, 9), ...cabinet(-2400, 0x1d2026, 9), ...cabinet(3000, 0x9c1222, 6)], 0, D, Math.PI, at(sign(2600, 700, (x, w, h) => glowText(x, 'RHADZOR', 170, w / 2, h / 2, '#ffb52e')), 0, 2150, 130), tubes(W, BLUE)),
    ];
    const roof = new THREE.Mesh(placed(new THREE.PlaneGeometry(W * 2, D * 2), 0, H, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x07080a }));
    const lamps = new THREE.Mesh(honeycomb(), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 2.5, 2.8) }));
    // the floor: dark lacquer that mirrors the room (renderer.js draws `uMirror` from below), with the bay painted on
    this.mirror = { value: null }; this.shine = { value: 0 };
    this.floor = new THREE.Mesh(placed(new THREE.PlaneGeometry(40000, 40000), 0, 0, 0, -Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { uNoise: shared.uNoise, uMirror: this.mirror, uShine: this.shine },
      vertexShader: `varying vec3 vP; varying vec4 vMir; varying vec3 vE;
        void main(){ vP = position; vE = cameraPosition - position; vMir = projectionMatrix * viewMatrix * vec4(position, 1.); gl_Position = vMir; }`,
      fragmentShader: `uniform sampler2D uNoise, uMirror; uniform float uShine; varying vec3 vP, vE; varying vec4 vMir;
        float line(float d, float w){ float a = fwidth(d); return 1. - smoothstep(w - a, w + a, abs(d)); }
        void main(){
          vec4 n = texture2D(uNoise, vP.xz / 5200.), f = texture2D(uNoise, vP.xz / 700.);
          float lit = exp(-dot(vP.xz, vP.xz) / 4.2e7);
          vec3 c = vec3(.034, .036, .043) * (.7 + .5 * n.g + .25 * f.r);
          vec2 cell = abs(fract(vP.xz / 2200. + .5) - .5) * 2200.;
          c *= 1. - .5 * max(line(1100. - cell.x, 7.), line(1100. - cell.y, 7.));                       // joints
          vec2 a = abs(vP.xz); float edge = max(a.x - 1250., a.y - 2050.);
          float bay = line(edge, 32.) * max(step(700., a.x) * step(1500., a.y), 0.);                     // the corners of the bay
          float hatch = step(a.x, 2050.) * step(-6450., vP.z) * step(vP.z, -5950.) * step(.5, fract((vP.x + vP.z) / 520.));
          c = mix(c, vec3(.62, .42, .02) * (.55 + .5 * f.r), max(bay, hatch) * .85);
          c *= .25 + 1.6 * lit;
          vec3 e = normalize(vE); float fr = .16 + .6 * pow(1. - e.y, 4.);
          vec2 uv = vMir.xy / vMir.w * .5 + .5; vec3 m = vec3(0.);
          float blur = .0012 + .0016 * n.g, grain = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))) - .5;       // scuffed, so never quite a mirror
          for (int i = -4; i <= 4; i++) m += min(texture2D(uMirror, vec2(uv.x + (fract(float(i) * .618) - .5) * blur * 2., 1. - uv.y + (float(i) + grain) * blur)).rgb, vec3(3.));
          c += m / 9. * fr * uShine * (.8 + .4 * n.b);
          gl_FragColor = vec4(mix(c, vec3(.0012, .0012, .002), smoothstep(6500., 12000., length(vP.xz))), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.floor.layers.set(1);                            // seen directly, not from below
    for (const m of [roof, lamps, this.floor]) { m.frustumCulled = false; scene.add(m); }

    /* what the bodywork reflects: the same lamps, long lights down the sides, a dark floor */
    const room = new THREE.Scene(), plain = (hex, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide });
    room.add(new THREE.Mesh(new THREE.SphereGeometry(12000, 20, 12), plain(0x14161c)), new THREE.Mesh(lamps.geometry, plain(0xeaf2ff, 5)));
    for (const x of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(9000, 420), plain(x < 0 ? 0xffe2cc : 0xd6e6ff, 3)); p.position.set(x * W, 1750, 0); p.rotation.y = Math.PI / 2; room.add(p); }
    for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(4200, 500), plain(0xffffff, 1.6)); p.position.set(0, 1900, z * D); room.add(p); }
    const ground = new THREE.Mesh(placed(new THREE.PlaneGeometry(24000, 24000), 0, -500, 0, -Math.PI / 2), plain(0x0c0d10)); room.add(ground);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.01, 10, 30000).texture; pmrem.dispose();
    scene.environmentIntensity = 1.05;

    this.part = 'cars'; this.now = null; this.turned = 0; this.tipped = 0; this.idle = 0;
    this._t = new THREE.Vector3();
  }

  setQuality(q) {
    this.key.castShadow = q.shadow > 0;
    if (q.shadow && this.key.shadow.mapSize.x !== q.shadow) { this.key.shadow.mapSize.set(q.shadow, q.shadow); this.key.shadow.map?.dispose(); this.key.shadow.map = null; }
  }

  /** Turn to a part or a look by its name, or to the whole car ('cars'). */
  show(part) { if (part !== this.part) { this.part = part; this.turned = this.tipped = 0; } }
  /** Dragging turns the car round. Pixels. */
  turn(dx, dy) { this.turned -= dx * 0.008; this.tipped = clamp(this.tipped + dy * 0.004, -0.3, 0.6); this.idle = 0; }

  enter(player) {
    this.scene.add(player);
    this.now = null; this.turned = this.tipped = 0; this.idle = 0; this.part = 'cars';
    player.position.set(0, 0, 0); player.rotation.set(0, 0, 0);
    const u = player.userData;
    u.sprung.position.y = 0; u.sprung.rotation.set(0, 0, 0);
    u.shadow.position.y = 4; u.glow.position.y = 7; u.shadow.visible = true; u.shell.visible = false;
  }

  /** `free`: the part of the screen the panels leave open, as { x, y, w, h } in pixels. */
  update(dt, world, free) {
    const u = world.player.userData, cam = world.camera, view = VIEWS[LOOK_AT[this.part] ?? this.part];
    for (const w of u.wheels) if (w.front) w.hub.rotation.y = 0.42;
    const flame = this.part === 'flame' && world.look ? LOOKS.flame[world.look.flame].v ?? 0x1a7dff : null;
    if (flame !== null) u.flameMat.uniforms.uHot.value.set(flame).multiplyScalar(1.8);
    for (const f of u.flames) { f.visible = flame !== null; f.scale.set(1, 0.42 + Math.random() * 0.14, 1); }
    sweepBy(0, 0, BLACK); passBy(0);

    this.idle += dt;
    if (this.part === 'cars' && this.idle > 2.5) this.turned += dt * 0.16;
    const portrait = innerHeight > innerWidth, fov = portrait ? 46 : 34, k = 2 * Math.tan((fov * Math.PI) / 360);
    // far enough away for the subject to fit in the open part of the screen
    const dist = Math.max((view.wide * innerHeight) / free.w, (view.high * innerHeight) / free.h) / k;
    const want = { yaw: view.yaw + this.turned, pitch: clamp(view.pitch + this.tipped, 0.03, 0.75), x: view.x, y: view.y, z: view.z, dist };
    const n = this.now ??= { ...want, yaw: want.yaw - 0.7, dist: dist * 0.8 }, f = 1 - Math.exp(-dt * 5);
    // the short way round
    const gap = want.yaw - n.yaw; if (Math.abs(gap) > Math.PI) n.yaw += Math.round(gap / (2 * Math.PI)) * 2 * Math.PI;
    for (const key in n) n[key] += (want[key] - n[key]) * f;
    this._t.set(n.x, n.y, n.z);
    cam.position.set(n.x + Math.sin(n.yaw) * Math.cos(n.pitch) * n.dist, Math.min(Math.max(n.y + Math.sin(n.pitch) * n.dist, 130), H - 450), n.z + Math.cos(n.yaw) * Math.cos(n.pitch) * n.dist);
    cam.lookAt(this._t);
    cam.fov = fov;
    cam.setViewOffset(innerWidth, innerHeight, innerWidth / 2 - (free.x + free.w / 2), innerHeight / 2 - (free.y + free.h / 2), innerWidth, innerHeight);
    // a wall between the camera and the car is left out
    const p = cam.position;
    this.walls[0].visible = p.z > -D + 700; this.walls[1].visible = p.x > -W + 700; this.walls[2].visible = p.x < W - 700; this.walls[3].visible = p.z < D - 700;
  }

  leave(world) {
    world.scene.add(world.player);
    for (const f of world.player.userData.flames) f.visible = false;
    world.camera.clearViewOffset();
    world.camera.fov = world.fov; world.camera.updateProjectionMatrix();
  }
}
const BLACK = new THREE.Color(0);
