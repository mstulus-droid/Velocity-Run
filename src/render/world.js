// The 3D world: owns every render piece and, once per frame, reads the game
// state and poses them — road, backdrop, city, props, traffic, the player car,
// and the chase camera.

import * as THREE from 'three';
import { ROADW, SEGLEN, SEG_R, ROAD_ROWS, CAM, CAR, COL, FOG, clamp, rnd } from '../config.js';
import { track } from '../track.js';
import { path, rebuildPath, sample, rowForDz } from './path.js';
import { Road } from './road.js';
import { Sky } from './sky.js';
import { Items } from './items.js';
import { Props } from './props.js';
import { City } from './city.js';
import { makePlayerCar, makeTrafficCar, makeTruck, tailMat, headMat, tailMatPlayer, brakeMat, envRoll, wearCar, loadCar } from './vehicles.js';
import { Smoke, SkidMarks } from './tyres.js';
import { Atmos, glidePalette, pal } from './atmos.js';
import { Gates } from './gates.js';
import { zoneOf } from '../levels.js';
import { CARS } from '../cars.js';
import { G, ST, wrapDz } from '../game.js';

const ROAD_TOP = 42;   // slab thickness, see road.js
// how far up the road the car sits on the title screen: clear of the tagline
// on wide screens, above the taller dashboard on phones
const menuRows = (aspect) => (aspect > 1 ? 2.4 : 10);
const VISIBLE_DZ = (ROAD_ROWS - 8) * SEGLEN;   // game units ahead still worth posing
// Traffic is drawn this many rows ahead of its logical spot so that bumpers
// touch exactly when the crash window (dz = 1.4 segments) triggers.
const visOffsetRows = (otherLength) => ((CAR.length + otherLength) / 2 - 1.4 * SEG_R) / SEG_R;
const VIS_OFFSET = { car: visOffsetRows(CAR.length), truck: visOffsetRows(CAR.truckLength) };

/* ---------- 3D particles: nitro trail + off-road dust ---------- */
class Trail {
  constructor(scene, n) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 240, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false,
      blending: THREE.AdditiveBlending, map: softDot(), sizeAttenuation: true, fog: true, toneMapped: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -1e6;
  }
  emit(x, y, z, vx, vy, vz, r, g, b, life) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.maxLife[i] = life;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -1e6; continue; }
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.col[i * 3] *= 0.9 + f * 0.1; this.col[i * 3 + 1] *= 0.9 + f * 0.1; this.col[i * 3 + 2] *= 0.9 + f * 0.1;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
function softDot() {
  const S = 64;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

/** Damped spring; `kick` its velocity for a jolt. */
class Spring {
  constructor(stiff, damp) { this.k = stiff; this.c = damp; this.x = 0; this.v = 0; }
  to(target, dt) {
    this.v += ((target - this.x) * this.k - this.v * this.c) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

/* ---------- world ---------- */
export class World {
  constructor(scene, camera, quality) {
    this.scene = scene;
    this.camera = camera;
    this.warp = 0;          // nitro smear strength, read by main.js
    this.camBack = CAM.back;
    this.wasCrashed = false;
    this.viewH = innerHeight;   // drawing-buffer height, set by main.js
    this.quality = quality;

    scene.fog = new THREE.Fog(COL.fog, FOG.near, FOG.far);

    // Key light from the sun ahead (high, off to the left) so roofs and
    // flanks catch warm light; a cool fill from behind keeps the rear faces —
    // the ones the camera mostly sees — from going flat.
    const hemi = new THREE.HemisphereLight(0xd04ab0, 0x120722, 0.9);
    const sun = new THREE.DirectionalLight(0xffb377, 1.7);
    sun.position.set(-0.55, 0.9, 0.7).multiplyScalar(10000);
    const rim = new THREE.DirectionalLight(0x5ad8ff, 1.0);
    rim.position.set(0.45, 0.35, -1).multiplyScalar(10000);
    const amb = new THREE.AmbientLight(0x4a2a6a, 0.35);
    scene.add(hemi, sun, rim, amb);
    this.sun = sun; this.rim = rim; this.hemi = hemi;

    this.road = new Road(scene);
    this.sky = new Sky(scene, quality);
    this.items = new Items(scene);
    this.props = new Props(scene, quality);
    this.city = new City(scene, quality);
    this.atmos = new Atmos(scene, quality);
    this.gates = new Gates(scene);
    this.trail = quality.particles ? new Trail(scene, 260) : null;

    this.smoke = new Smoke(scene, quality.particles ? 90 : 36);
    this.skids = new SkidMarks(scene, 70);
    this.pitch = new Spring(150, 11);     // suspension: a little loose, so it settles after a jolt
    this.lean = new Spring(130, 10);
    this.heave = new Spring(210, 12);
    this.surge = new Spring(60, 13);      // the camera being left behind and catching up
    this.lastVx = 0;
    this.lastSlope = 0;

    this.player = makePlayerCar();
    scene.add(this.player);

    // traffic: one slot per possible car, each holding both body styles
    this.traffic = [];
    for (let i = 0; i < 34; i++) {
      const car = makeTrafficCar(0xffffff), truck = makeTruck(0xffffff);
      car.visible = truck.visible = false;
      // parts never move inside a car, and idle cars leave the scene entirely:
      // three.js would otherwise recompute hundreds of matrices a frame
      for (const o of [car, truck]) for (const part of o.children) { part.updateMatrix(); part.matrixAutoUpdate = false; }
      this.traffic.push({ car, truck, color: -1 });
    }

    this.camLat = 0;
    this.camYaw = 0;
    this.fov = CAM.fov;
    this.roll = 0;
    this._v = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._lastPos = -1;
  }

  update(dt, t) {
    rebuildPath(G.pos);
    const zone = zoneOf(G.level);
    glidePalette(zone, dt);
    this.scene.fog.color.copy(pal.fog);
    this.hemi.color.copy(pal.hemi);
    this.road.wet.value += ((zone.weather === 'rain' ? 1 : 0) - this.road.wet.value) * Math.min(1, dt);
    this.road.update(t);
    this.props.update(track);
    this.city.update(t);
    this.items.update(G, t);

    const playing = G.state === ST.COUNT || G.state === ST.PLAY || G.state === ST.CRASH || G.state === ST.PAUSE;
    const spdPct = clamp(G.speed / 11000, 0, 1);

    /* player car */
    // on the title screen the car cruises further up the road, so the chosen
    // paint shows in the gap between the title and the dashboard
    // (sample() reuses one object; later calls overwrite it, hence the copy)
    const pp = { ...sample(path.playerRow + (playing ? 0 : menuRows(this.camera.aspect)), playing ? G.playerX : Math.sin(t * 0.7) * 0.3, ROAD_TOP, ROADW) };
    this.gates.update(G, t, playing);
    const u = this.player.userData;
    this.player.visible = true;
    const { id, color: paint } = CARS[G.car];
    if (this.carId !== id) { this.carId = id; this.changeCar(id, paint); }
    const speed = playing ? G.speed : 2400;       // the title screen cruises at main.js's drift speed
    const step = Math.min(dt, 1 / 30);
    if (dt > 0) {
      const latG = clamp((G.vx - this.lastVx) / dt, -14, 14) * 0.5 + G.vx * 0.9 + G.slip * 3;
      this.lastVx = G.vx;
      const seg = track.segments[path.segIndex[path.playerRow | 0]];
      const slope = seg.y - seg.y0;
      if (G.knock) { this.lean.v -= G.knock * 2.6; this.heave.v += 500; G.knock = 0; }
      if (G.shifted) this.pitch.v += 0.35;        // lurch between gears
      this.heave.v -= (slope - this.lastSlope) * spdPct * 9;   // light over crests, heavy in dips
      this.lastSlope = slope;
      const rough = playing && speed > 0 ? (G.offroad ? 34 : 5) * Math.min(1, speed / 5000) : 0;
      this.pitch.to(clamp(-G.accel * 0.075, -0.075, 0.11), step);
      this.lean.to(clamp(-latG * 0.038, -0.16, 0.16), step);
      this.heave.to(rnd(-rough, rough) * 3, step);
    }
    this.player.position.set(pp.x, pp.y, pp.z);
    // positive slip = tail out to the left while turning right
    this.player.rotation.set(0, pp.heading - G.steerS * 0.08 - G.vx * 0.045 - G.slip, 0);
    u.sprung.position.y = clamp(this.heave.x, -45, 90);
    u.sprung.rotation.set(this.pitch.x, 0, this.lean.x);
    const locked = G.braking && !G.drift && Math.sin(t * 60) > 0;           // ABS chatter
    for (const w of u.wheels) {
      if (!locked) w.spin.rotation.x += Math.min((speed * 3 * dt) / w.r, 0.9) + (w.front ? 0 : G.skid * 0.4);
      if (w.front) w.hub.rotation.y = -G.steerS * 0.42 + G.slip * 1.15;     // countersteer in a drift
    }
    envRoll.x = (envRoll.x + dt * speed * 0.00045) % (Math.PI * 2);

    /* tyres: smoke and marks from the rear wheels */
    if (G.state !== this.lastState && G.state === ST.COUNT) this.skids.clear();
    this.lastState = G.state;
    const yaw = G.wreck && G.state >= ST.CRASH ? G.wreck.yaw : G.slip;
    for (let k = 0; k < 2; k++) {
      const lat = G.playerX + (k ? 1 : -1) * 0.246 * Math.cos(yaw) - 0.366 * Math.sin(yaw);
      const z = G.pos - 269 * Math.cos(yaw) + (k ? -1 : 1) * 180 * Math.sin(yaw);
      const on = playing && G.state !== ST.PAUSE && Math.abs(lat) < 1.42 ? G.skid : 0;
      if (dt > 0) this.skids.draw(k, z, lat, on);
      if (dt > 0 && on > 0.4 && Math.random() < on * dt * 55) this.smoke.puff(z, lat, G.speed * 0.72, on);
    }
    this.skids.update();
    this.smoke.update(dt, this.camera, this.viewH, pal.fog);

    if (G.state === ST.CRASH || (G.state === ST.OVER && G.wreck)) {
      // momentum carries on: game.js spins the wreck, here it also hops and rocks
      const since = 1.7 - Math.max(G.crashT, 0);
      this.player.rotation.y = pp.heading + G.wreck.yaw;
      const hop = since / 0.75;
      if (hop < 1) { u.sprung.position.y += Math.sin(hop * Math.PI) * CAR.height * 0.45; u.sprung.rotation.x -= Math.sin(hop * Math.PI) * 0.2; }
      if (!this.wasCrashed && G.state === ST.CRASH) {
        this.pitch.v += 3.2; this.lean.v += rnd(-3, 3);
        for (let i = 0; i < 16; i++) this.smoke.puff(G.pos + 300, G.playerX + rnd(-0.2, 0.2), G.speed * rnd(0.4, 1.1), 1);
        if (this.trail) for (let i = 0; i < 90; i++) {
          const a = rnd(0, 6.28), v = rnd(800, 5200), hot = Math.random();
          this.trail.emit(pp.x, pp.y + CAR.height * 0.6, pp.z + CAR.length * 0.4,
            Math.cos(a) * v, rnd(300, 5200), Math.sin(a) * v, 2.4, 0.5 + hot * 1.3, hot * 0.4, rnd(0.4, 1.1));
        }
      }
    }
    this.wasCrashed = G.state === ST.CRASH;
    const fever = G.fever > 0;
    const flameScale = G.boosting ? 0.9 + Math.random() * 0.35 : 0.001;
    for (const f of u.flames) f.scale.set(1, flameScale, 1);
    u.shell.visible = G.shield || fever;
    u.shell.material.color.set(fever ? 0xffb000 : COL.cyan);
    u.shell.material.opacity = fever ? 0.4 + 0.15 * Math.sin(t * 24) : 0.16;
    u.glow.material.color.set(fever ? 0xffb000 : paint);
    u.shell.rotation.y = t * 0.8;
    u.body.material[2] = G.braking ? brakeMat : tailMatPlayer;
    u.glow.material.opacity = 0.75 + 0.25 * Math.sin(t * 9);

    /* 3D particles */
    if (this.trail) {
      if (G.boosting && G.state === ST.PLAY) {
        const h = pp.heading;
        const bx = -Math.sin(h), bz = -Math.cos(h);   // backwards along the road
        for (const sx of [-0.26, 0.26]) {
          const ox = -Math.cos(h) * CAR.width * sx, oz = Math.sin(h) * CAR.width * sx;
          const cyan = Math.random() < 0.6;
          this.trail.emit(
            pp.x + ox + bx * CAR.length * 0.5, pp.y + CAR.height * 0.36, pp.z + oz + bz * CAR.length * 0.5,
            bx * 9000 + rnd(-300, 300), rnd(-100, 500), bz * 9000 + rnd(-300, 300),
            ...(fever ? [2.4, cyan ? 1.5 : 0.7, 0.2] : [cyan ? 0.2 : 1, cyan ? 1.9 : 1.6, 2.2]), rnd(0.18, 0.32));
        }
      }
      if (G.offroad && G.state === ST.PLAY && G.speed > 0) {
        const h = pp.heading;
        const side = G.playerX > 0 ? 1 : -1;
        const ox = -Math.cos(h) * CAR.width * 0.5 * side, oz = Math.sin(h) * CAR.width * 0.5 * side;
        this.trail.emit(pp.x + ox, pp.y + 40, pp.z + oz, rnd(-800, 800), rnd(300, 900), -Math.cos(h) * 3000, 0.55, 0.4, 0.75, rnd(0.3, 0.6));
      }
      this.trail.update(dt);
    }

    /* traffic */
    const cars = G.cars;
    for (let i = 0; i < this.traffic.length; i++) {
      const slot = this.traffic[i];
      const c = cars[i];
      if (!c || !playing) { slot.car.visible = slot.truck.visible = false; continue; }
      const dz = wrapDz(c.z);   // game units
      if (dz < -SEGLEN * 6 || dz > VISIBLE_DZ) { slot.car.visible = slot.truck.visible = false; continue; }
      const obj = c.truck ? slot.truck : slot.car;
      (c.truck ? slot.car : slot.truck).visible = false;
      if (slot.color !== c.color) {
        slot.color = c.color;
        for (const o of [slot.car, slot.truck]) {
          o.userData.body.material[0].color.set(c.color);
          o.userData.body.material[0].emissive.set(c.color);
        }
      }
      const p = sample(rowForDz(dz) + (c.truck ? VIS_OFFSET.truck : VIS_OFFSET.car), c.x, ROAD_TOP, ROADW);
      const lean = clamp((c.tx - c.x) * 0.6, -0.12, 0.12);
      obj.position.set(p.x, p.y + Math.sin(t * 17 + c.wobble) * 3, p.z);
      obj.rotation.set(0, p.heading - lean * 0.8, -lean * 0.5);
      if (c.fly) {
        obj.position.y += Math.max(0, c.fly.y);
        obj.rotation.set(c.fly.t * 5, p.heading + c.fly.spin * c.fly.t, c.fly.spin * c.fly.t * 0.8);
      } else if (c.oncoming) obj.rotation.y += Math.PI;
      if (c.wreck) obj.rotation.y += c.wreck.yaw;
      // traffic has weight too: nose dips under braking
      c.dip = (c.dip || 0) + ((c.braking ? 0.05 : 0) - (c.dip || 0)) * Math.min(1, dt * 6);
      if (!c.fly) obj.rotation.x = c.dip;
      const ud = obj.userData;
      ud.body.material[2] = c.oncoming ? headMat : c.braking || c.wreck ? brakeMat : tailMat;
      ud.beam.visible = !!c.oncoming;
      const turning = c.signal > 0 || Math.abs(c.tx - c.x) > 0.02;
      const lit = turning && !c.fly && Math.sin(t * 22) > -0.3;
      ud.blink[0].visible = lit && c.blink < 0;
      ud.blink[1].visible = lit && c.blink > 0;
      obj.visible = true;
    }

    for (const { car, truck } of this.traffic) for (const o of [car, truck]) {
      if (o.visible !== !!o.parent) o.visible ? this.scene.add(o) : this.scene.remove(o);
    }

    /* camera */
    const targetLat = G.playerX * 0.72 - G.slip * 0.22;      // swing out to show the car's flank in a drift
    this.camLat += (targetLat - this.camLat) * Math.min(1, dt * CAM.lag);
    // drop back when the nitro kicks in, close in on a wreck
    const wantBack = CAM.back * (G.state === ST.CRASH || G.state === ST.OVER ? 0.8 : G.boosting && playing ? 1.12 : 1);
    this.camBack += (wantBack - this.camBack) * Math.min(1, dt * 3);
    if (dt > 0) this.surge.to(playing ? clamp(G.accel, -1.3, 1.1) : 0, step);
    const camRow = path.playerRow - (this.camBack + this.surge.x * 620) / SEG_R;
    const cp = sample(camRow, this.camLat, ROAD_TOP + CAM.height, ROADW);
    this._camPos.set(cp.x, cp.y, cp.z);
    const lp = sample(path.playerRow + CAM.lookAhead, G.playerX * 0.35 + G.slip * 0.5, ROAD_TOP + CAM.lookUp - this.surge.x * 90, ROADW);
    this._target.set(lp.x, lp.y, lp.z);

    if (G.shake > 0) {
      const s = G.shake * 4;
      this._camPos.x += rnd(-s, s); this._camPos.y += rnd(-s, s);
      this._target.x += rnd(-s, s) * 0.5;
    }
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(this._target);
    // bank into corners and with the steer
    const wantRoll = -G.steerS * 0.045 + (path.heading[Math.min(path.heading.length - 1, (path.playerRow | 0) + 8)] - pp.heading) * 0.35;
    this.roll += (wantRoll - this.roll) * Math.min(1, dt * 5);
    this.camera.rotateZ(this.roll);

    // CAM.fov is the vertical fov for a 16:9 screen. Portrait phones keep the
    // same *horizontal* field of view (else the road would fill the whole
    // width), capped so it never turns into a fisheye.
    const aspect = this.camera.aspect;
    const hFov = 2 * Math.atan(Math.tan((CAM.fov * Math.PI) / 360) * (16 / 9));
    const baseFov = clamp((2 * Math.atan(Math.tan(hFov / 2) / aspect) * 180) / Math.PI, CAM.fov, 82);
    const wantFov = baseFov + (G.boosting ? CAM.fovBoost - CAM.fov : 0) + spdPct * 5;
    this.fov += (wantFov - this.fov) * Math.min(1, dt * 4);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }

    this.camYaw = pp.heading;
    const rush = G.boosting && playing ? 1 : 0;
    this.warp += (rush - this.warp) * Math.min(1, dt * 6);
    // the menu drifts at the attract-mode speed set in main.js
    this.atmos.update(dt, this.camera, this.camYaw, zone, playing ? G.speed : 2400, Math.max(rush, spdPct * 0.35));
    this.sky.update(this.camera.position, this.camYaw, dt, t);
  }

  async changeCar(id, paint) {
    const own = this.player.userData.own;
    let car = own;
    // a model that fails to load leaves the player in the game's own car
    if (id !== 'v10') try { car = await loadCar(id); } catch (e) { console.warn('car model', e); }
    if (this.carId !== id) return;             // another one was picked meanwhile
    wearCar(this.player, car);
    car.body.material[0].color.set(paint); car.body.material[0].emissive.set(paint);
  }

  /** Screen position (0..1) of a point on the track — used by the 2D sparks. */
  project(z, laneX) {
    const dz = wrapDz(z);
    const p = sample(rowForDz(dz), laneX, ROAD_TOP + 120, ROADW);
    this._v.set(p.x, p.y, p.z).project(this.camera);
    if (this._v.z > 1) return null;
    return { x: (this._v.x + 1) / 2, y: (1 - this._v.y) / 2 };
  }
}
