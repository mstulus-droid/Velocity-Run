// The 3D world: owns every render piece and, once per frame, reads the game
// state and poses them: road, backdrop, city, props, traffic, the rivals, the
// player's car, and the cameras.

import * as THREE from 'three';
import { ROADW, SEGLEN, SEG_R, ROAD_ROWS, CAM, CAR, KINDS, LIT, UNITS_PER_M, clamp, rnd } from '../config.js';
import { track } from '../track.js';
import { path, rebuildPath, sample, rowForDz } from './path.js';
import { Road, ROAD_TOP } from './road.js';
import { Sky } from './sky.js';
import { Items } from './items.js';
import { Props } from './props.js';
import { City } from './city.js';
import { Neon } from './neon.js';
import { makePlayerCar, wearCar, loadCar, Fleet, Glows, Surroundings, sweepBy, passBy, tailMat, brakeMat } from './vehicles.js';
import { Smoke, SkidMarks } from './tyres.js';
import { Atmos, glidePalette, pal } from './atmos.js';
import { Gates } from './gates.js';
import { shared, softDot } from './geo.js';
import { zoneNow } from '../races.js';
import { Works } from './works.js';
import { Rumble } from './rumble.js';
import { SHIELD_T } from '../rumble.js';
import { tossY } from '../solid.js';
import { Bay } from './bay.js';
import { Wild } from './wild.js';
import { Garage } from './garage.js';
import { CARS, LOOKS } from '../cars.js';
import { lookOf } from '../save.js';
import { G, ST, wrapDz } from '../game.js';
import { lookAxis } from '../input.js';
import { drawnAhead } from '../solid.js';
import { CRUISE, shotAt, shiftOf } from '../attract.js';

const VISIBLE_DZ = (ROAD_ROWS - 8) * SEGLEN;   // game units ahead still worth posing
// Traffic is drawn this many rows ahead of its logical spot so that bumpers
// touch exactly when the crash window (dz = 1.4 segments) triggers.
const visOffset = (kind) => drawnAhead(kind) / SEG_R;

/** A car on its wheels: its place on the road, and `slope`, the pitch that puts both axles on the asphalt. */
function stand(row, lat, len = CAR.length) {
  const half = (len * 0.3) / SEG_R, a = sample(row + half, lat, ROAD_TOP, ROADW).y, b = sample(row - half, lat, ROAD_TOP, ROADW).y;
  return { ...sample(row, lat, ROAD_TOP, ROADW), y: (a + b) / 2, slope: -Math.atan2(a - b, half * 2 * SEG_R) };
}
/** That slope as [pitch, roll] of a car turned `yaw` away from the road's direction. */
const tiltOf = (slope, yaw) => [slope * Math.cos(yaw), slope * Math.sin(yaw)];
/** How far the front wheels turn to follow the road (drawn stronger than life, or nobody would see it). */
const bendAt = (row) => clamp((sample(row + 5).heading - sample(row - 1).heading) * 3, -0.45, 0.45);

/* ---------- 3D particles: nitro trail, crash sparks, dust ---------- */
class Trail {
  constructor(scene, n, size = 260) {
    this.n = n;
    this.pos = new Float32Array(n * 3).fill(-1e6);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: softDot() }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, r, g, b, life) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([r, g, b], i * 3);
    this.life[i] = life;
  }
  /** `fade`: how fast the colours die, `fall`: gravity */
  update(dt, fade = 5, fall = 0) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -1e6; continue; }
      this.vel[i * 3 + 1] -= fall * dt;
      for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt; this.col[i * 3 + k] *= Math.exp(-dt * fade); }
    }
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.color.needsUpdate = true;
  }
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
  constructor(R, quality) {
    const { scene, camera } = R;
    Object.assign(this, { R, scene, camera, quality, warp: 0, wet: 0, plane: ROAD_TOP, mirrorOn: false, showroom: false, inGarage: false, intro: null });
    scene.fog = new THREE.Fog(0, shared.uFogRange.value.x, shared.uFogRange.value.y);
    shared.uFog.value = scene.fog.color;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x0a0a0e, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    const cam = this.sun.shadow.camera;
    cam.left = -9000; cam.right = 9000; cam.top = 26000; cam.bottom = -9000; cam.near = 100; cam.far = 90000;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 40;
    this.fill = new THREE.DirectionalLight(0xffffff, 1);          // street light from behind and above: the side the camera sees
    scene.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);

    this.glows = new Glows(scene);
    this.road = new Road(scene);
    this.sky = new Sky(scene, quality);
    this.items = new Items(scene);
    this.props = new Props(scene, quality);
    this.city = new City(scene);
    this.neon = new Neon(scene);
    this.atmos = new Atmos(scene, quality);
    this.gates = new Gates(scene);
    this.works = new Works(scene);
    this.wild = new Wild(scene, quality, this.road.uniforms);
    this.bay = new Bay(scene);
    this.rumble = new Rumble(scene, quality.particles ? 260 : 90);
    this.around = new Surroundings(R.renderer, scene);
    this.trail = quality.particles ? new Trail(scene, 300) : null;
    this.sparks = new Trail(scene, 700, 620); this.shellT = 0;      // fireworks over the finish
    this.smoke = new Smoke(scene, quality.particles ? 90 : 36);
    this.skids = new SkidMarks(scene, 70);
    this.fleet = new Fleet(scene);
    this.player = makePlayerCar();
    scene.add(this.player); this.player.userData.sprung.add(this.rumble.rams[0]);

    this.pitch = new Spring(150, 11);     // suspension: a little loose, so it settles after a jolt
    this.lean = new Spring(130, 10);
    this.heave = new Spring(210, 12);
    this.surge = new Spring(60, 13);      // the camera being left behind and catching up
    this.lastVx = this.lastSlope = 0;
    this.camBack = CAM.back; this.camLat = 0; this.fov = CAM.fov; this.roll = 0; this.rolled = 0; this.glance = 0;
    this.inside = 0; this.zone = null; this.envT = 0;
    this._v = new THREE.Vector3(); this._target = new THREE.Vector3(); this._pos = new THREE.Vector3();
    for (const m of [this.neon.blades, this.city.mesh, this.glows.mesh, this.props.heads.mesh, this.props.ads.mesh]) m.layers.enable(LIT);
    this.garage = new Garage(R.renderer); R.rooms.push(this.garage.scene);
    this.setQuality(quality);
  }

  setQuality(q) {
    this.quality = q;
    this.garage.setQuality(q);
    this.sun.castShadow = q.shadow > 0;
    this.glows.strength.value = q.bloom ? 1 : 0.4;          // without the HDR frame overlapping glows clip to white
    this.wild.shafts.strength = q.bloom ? 1 : 0.3;          // the same for the sunbeams
    this.road.shade.visible = q.shadow > 0;
    if (q.shadow && this.sun.shadow.mapSize.x !== q.shadow) { this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
  }

  /** City, weather and light. */
  light(dt, t) {
    const zone = zoneNow(G), snap = this.zone === null || (G.state !== this.lastState && (G.state === ST.COUNT || G.state === ST.MENU)) || (G.state === ST.MENU && this.sideT !== G.sideT);
    this.sideT = G.sideT;
    glidePalette(zone, dt, snap);
    if (this.zone !== zone || snap) this.envT = 4;
    this.zone = zone;
    if (this.envT > 0) {                 // the reflections follow while the sky is changing
      const before = Math.ceil(this.envT / 0.8);
      this.envT -= snap ? 4 : dt;
      if (snap || Math.ceil(this.envT / 0.8) !== before) this.around.render();
    }
    const tunnel = track.segments[path.segIndex[Math.min(path.playerRow | 0, path.segIndex.length - 1)]].tunnel ? 1 : 0;
    this.inside += (tunnel - this.inside) * Math.min(1, dt * 9);
    const out = 1 - this.inside;
    shared.uT.value = t % 1000;
    this.scene.fog.color.copy(pal.fog);
    shared.uAmb.value.copy(pal.hemi).lerp(GREY, 0.35).multiplyScalar(0.34);
    shared.uLamp.value.copy(pal.lamp).multiplyScalar(1.5 * (1 - 0.97 * pal.day)); shared.uDay.value = pal.day; shared.uLava.value = pal.lava;
    shared.uSunCol.value.copy(pal.sunB).lerp(pal.sunA, 0.4).multiplyScalar(pal.sunK * 0.5);
    const yaw = path.north + path.sun;
    shared.uSunDir.value.set(Math.sin(yaw), Math.max(pal.sunY, 0.05) + 0.02, Math.cos(yaw)).normalize();
    this.hemi.color.copy(pal.hemi); this.hemi.intensity = 0.8 * (0.35 + 0.65 * out) + shared.uFlash.value * 3;
    this.sun.color.copy(pal.sunB).lerp(pal.sunA, 0.5); this.sun.intensity = pal.sunK * 1.7 * out;
    this.fill.color.copy(pal.lamp); this.fill.intensity = 0.7 * (1 - 0.7 * pal.day * out) + this.inside * 0.7;
    this.scene.environmentIntensity = 1.25 * (0.4 + 0.6 * out);
    this.scene.environmentRotation.y = sample(path.playerRow).heading;         // its facades stand along the road
    this.road.shade.material.opacity = clamp(0.2 + pal.sunK * 0.16, 0, 0.6) * out;
    this.wet = pal.wet;
  }

  /** Drive the player's car into the garage, or back out on the road. */
  park(on) {
    if (on === this.inGarage) return;
    this.inGarage = on;
    if (on) this.garage.enter(this.player); else this.garage.leave(this);
  }

  /** `free`: what the garage's panels leave open of the screen. */
  update(dt, t, free) {
    if (this.inGarage) {
      this.pickCar(); this.underglow(t);
      this.garage.update(dt, this, free);
      this.warp = 0; this.mirrorOn = false;
      return;
    }
    rebuildPath(G.pos);
    const racing = G.state !== ST.MENU, cast = !this.intro && (racing || !this.showroom);      // the title screen has company on the road too
    if (racing && this.shift) { this.shift = null; this.camera.clearViewOffset(); }
    this.light(dt, t);
    this.glows.begin();
    this.neon.begin();
    this.props.update(track, this.glows, this.showroom ? path.playerRow : -99, this.neon);
    this.city.update(this.neon, this.glows);
    this.neon.end();
    this.items.update(racing ? G : EMPTY, t, this.glows);
    this.wild.update(t, this.glows, this.camera);
    this.bay.update(t, this.glows, cast);
    this.gates.update(G, racing);
    this.works.update(t, this.glows, racing);
    this.rumble.update(dt, t, this, cast);
    this.road.uniforms.uKerb.value = cast && G.rum ? 1 : 0;
    this.poseTraffic(dt, t, cast);
    const pp = this.intro ? this.intro.pose(dt, this) : this.posePlayer(dt, t, racing);
    this.poseRivals(dt, t, cast);
    this.fireworks(dt, racing);
    this.fleet.end(); this.glows.end();
    this.road.update({
      car: { lat: racing ? G.playerX : pp.lat, row: racing ? path.playerRow : pp.row, on: this.intro ? 0 : 1 - 0.95 * pal.day * (1 - this.inside) },
      chaser: this.chaserLight, mirror: this.R.reflection, lightsOnly: this.R.q.lightsOnly, plane: this.plane = pp.ground, rain: this.zone.weather === 'rain' ? 1 : 0, lamps: 1 - this.inside,
    });
    if (this.intro) { this.smoke.update(dt, this.camera, this.R.renderer.domElement.height, pal.fog); this.intro.look(this, dt, t, pp); } else this.poseCamera(dt, t, racing, pp);
    this.lastState = G.state;
  }

  /** A shell every third of a second while a podium place rolls out. */
  fireworks(dt, racing) {
    this.sparks.points.visible = racing && (G.state === ST.ARRIVE || G.state === ST.OVER);
    if (!this.sparks.points.visible) return;
    this.sparks.update(dt, 1.1, 2600);
    if (G.rank > 3 || G.state !== ST.ARRIVE || (this.shellT -= dt) > 0) return;
    this.shellT = 0.32;
    const p = sample(path.playerRow + rnd(26, 44), rnd(-2.6, 2.6), rnd(5200, 9000), ROADW), c = new THREE.Color().setHSL(Math.random(), 0.9, 0.55).multiplyScalar(3);
    for (let i = 0; i < 80; i++) {
      const a = rnd(0, 6.283), h = rnd(-1, 1), v = rnd(4300, 5200), w = Math.sqrt(1 - h * h);
      this.sparks.emit(p.x, p.y, p.z, Math.cos(a) * w * v, h * v, Math.sin(a) * w * v, c.r, c.g, c.b, rnd(1, 1.7));
    }
    this.glows.add(p.x, p.y, p.z, 9000, c.r * 0.4, c.g * 0.4, c.b * 0.4);
  }

  posePlayer(dt, t, racing) {
    const row = path.playerRow;
    const lat = racing ? G.playerX : this.showroom ? 0 : Math.sin(t * 0.7) * 0.18;
    const pp = { ...stand(row, lat), lat, row };
    pp.ground = pp.y;
    const u = this.player.userData;
    this.pickCar();
    const speed = racing ? G.speed : CRUISE;
    const step = Math.min(dt, 1 / 30), spdPct = clamp(G.speed / 11000, 0, 1);
    if (dt > 0) {
      const latG = racing ? clamp((G.vx - this.lastVx) / dt, -14, 14) * 0.5 + G.vx * 0.9 + G.slip * 3 : 0;
      this.lastVx = G.vx;
      const seg = track.segments[path.segIndex[path.playerRow | 0]], slope = seg.y - seg.y0;
      if (G.knock) { this.lean.v -= G.knock * 2.6; this.heave.v += 500; G.knock = 0; }
      if (G.landed) { this.heave.v -= 1500; this.pitch.v += 1.4; G.landed = false; for (let i = 0; i < 8; i++) this.smoke.puff(G.pos + rnd(-300, 300), G.playerX + rnd(-0.3, 0.3), G.speed * 0.7, 0.8); }
      if (G.shifted) this.pitch.v += 0.35;        // lurch between gears
      this.heave.v -= (slope - this.lastSlope) * spdPct * 9;   // light over crests, heavy in dips
      this.lastSlope = slope;
      const rough = racing && speed > 0 && !G.air ? (G.offroad ? 34 : 4) * Math.min(1, speed / 5000) : 0;
      this.pitch.to(racing ? clamp(-G.accel * 0.15 * G.stats.soft, -0.075, 0.11) : 0, step);
      this.lean.to(clamp(-latG * 0.034 * G.stats.soft, -0.14, 0.14), step);
      this.heave.to(rnd(-rough, rough) * 3, step);
      this.rolled += (speed * dt) / UNITS_PER_M;
    }
    sweepBy(this.rolled, pp.heading, this._c = (this._c ?? new THREE.Color()).copy(pal.lamp).multiplyScalar(this.inside > 0.5 ? 1.4 : 1));
    passBy(1 - this.inside);

    const air = racing && G.air ? G.air : null;
    this.player.position.set(pp.x, pp.y + (air ? air.y : 0), pp.z);
    // positive slip = tail out to the left while turning right
    const yaw = racing ? -(G.steerS * 0.08 + G.vx * 0.045 + G.slip + G.wiggle) : 0, [px, pz] = tiltOf(pp.slope, yaw);
    this.player.rotation.set(air ? clamp(-air.vy / 26000, -0.2, 0.2) : px, pp.heading + yaw, air ? 0 : pz, 'YXZ');
    this.tossed = 0;
    if (racing && G.wreck && G.state !== ST.PLAY) this.crashed(dt, pp, u);
    this.wasCrashed = G.state === ST.CRASH;
    u.shadow.position.y = 4 - (air ? air.y : 0); u.shadow.visible = (!air || air.y < 700) && this.tossed < 60;
    u.glow.position.y = u.shadow.position.y + 3; this.underglow(t);
    u.sprung.position.y = clamp(this.heave.x, -45, 90) + (this.hop || 0); this.hop = 0;
    u.sprung.rotation.set(this.pitch.x, 0, this.lean.x);
    const locked = G.braking && !G.drift && Math.sin(t * 60) > 0;           // ABS chatter
    const bend = bendAt(row);
    for (const w of u.wheels) {
      if (!locked) w.spin.rotation.x += Math.min((speed * 3 * dt) / w.r, 0.9) + (w.front ? 0 : G.skid * 0.4);
      w.hub.rotation.y = !w.front ? 0 : clamp(bend + (racing ? -G.steerS * 0.42 + G.slip * 1.15 : 0), -0.75, 0.75);     // countersteer in a drift
    }

    /* lamps, flames, shield */
    const fever = G.fever > 0, braking = racing && G.braking, boost = racing && G.boosting;
    if (u.body) u.body.material[2] = braking ? brakeMat : tailMat;
    this.player.updateMatrixWorld();
    const o = { matrix: this.player.matrixWorld }, k = braking ? 1.1 : 0.3;
    for (const s of [-1, 1]) this.glows.on(o, s * (u.lamp?.x ?? 400), u.lamp?.y ?? 480, (u.lamp?.z ?? u.tail ?? -1300) - 20, braking ? 460 : 260, k, k * 0.07, k * 0.04);
    const size = boost ? 0.75 + Math.random() * 0.35 : 0;
    const hot = u.flameMat.uniforms.uHot.value.set(fever ? 0xff8a10 : (this.look && LOOKS.flame[this.look.flame].v) ?? 0x1a7dff).multiplyScalar(1.8);
    for (const f of u.flames) { f.visible = boost; f.scale.set(1, size || 1, 1); if (boost) this.glows.on(o, f.position.x, 260, f.position.z - 260, 720, hot.r * 0.65 + 0.12, hot.g * 0.65 + 0.12, hot.b * 0.65 + 0.12); }
    const running = G.rum && G.rum.shieldT < 2 && Math.sin(t * 26) < 0;      // the shield flickers before it runs out
    u.shell.visible = racing && ((G.shield && !running) || fever) && G.state !== ST.OVER;
    const fresh = G.rum && !fever ? clamp((SHIELD_T - G.rum.shieldT) / 0.35, 0, 1) - 1 : 0;      // it springs up round the car
    u.shell.scale.set(960, 780, 1750).multiplyScalar(1 + 2.7 * fresh ** 3 + 1.7 * fresh ** 2);
    u.shell.material.uniforms.uColor.value.set(fever ? 0xffa31a : 0x4fe3ff);

    this.tyres(dt, t, racing);
    if (this.trail) {
      if (boost && G.state === ST.PLAY && dt > 0) for (const s of [-1, 1]) {
        this._v.set(s * 300, 230, (u.tail ?? -1300) - 300).applyMatrix4(this.player.matrixWorld);
        const h = pp.heading;
        this.trail.emit(this._v.x, this._v.y, this._v.z, -Math.sin(h) * 9000 + rnd(-300, 300), rnd(-100, 500), -Math.cos(h) * 9000 + rnd(-300, 300), hot.r + 0.2, hot.g + 0.2, hot.b + 0.2, rnd(0.18, 0.32));
      }
      this.trail.update(dt);
    }
    return pp;
  }

  /** Momentum carries on: game.js spins the wreck, here it also hops and throws sparks. */
  crashed(dt, pp, u) {
    const since = G.crashFor - Math.max(G.crashT, 0), hop = since / 0.6;
    const [px, pz] = tiltOf(pp.slope, G.wreck.yaw);
    this.player.rotation.set(px, pp.heading + G.wreck.yaw, pz);
    const { toss, side } = G.wreck, up = Math.min(since / Math.min(0.8, G.crashFor * 0.9), 1);
    if (toss) {                              // thrown by a power: the whole car leaves the road, and some roll it right over
      this.tossed = 4 * up * (1 - up) * toss;
      this.player.position.y += this.tossed;
      if (G.wreck.twirl) this.player.rotation.y += side * 12.5664 * up * (2 - up);
      else if (toss > 1000) this.player.rotation.z += side * 6.2832 * up * up * (3 - 2 * up);
      if (up === 1 && G.wreck.toss) { G.wreck.toss = 0; this.heave.v -= 1900; this.pitch.v += 1.6; G.shake = Math.max(G.shake, 12); for (let i = 0; i < 8; i++) this.smoke.puff(G.pos + rnd(-200, 200), G.playerX + rnd(-0.3, 0.3), G.speed * 0.6, 1); }
    } else if (hop < 1) this.hop = Math.sin(hop * Math.PI) * 260;
    if (this.wasCrashed || G.state !== ST.CRASH) return;
    this.pitch.v += 3.2; this.lean.v += rnd(-3, 3);
    for (let i = 0; i < 16; i++) this.smoke.puff(G.pos + 300, G.playerX + rnd(-0.2, 0.2), G.speed * rnd(0.4, 1.1), 1);
    if (this.trail) for (let i = 0; i < 110; i++) {
      const a = rnd(0, 6.28), v = rnd(800, 5200), hot = Math.random();
      this.trail.emit(pp.x, pp.y + 350, pp.z + CAR.length * 0.4, Math.cos(a) * v, rnd(300, 5200), Math.sin(a) * v, 2.4, 0.6 + hot * 1.3, hot * 0.4, rnd(0.4, 1.1));
    }
  }

  /** Smoke and marks from the rear wheels, spray in the wet, dust on the shoulder. */
  tyres(dt, t, racing) {
    if (G.state !== this.lastState && G.state === ST.COUNT) this.skids.clear();
    const yaw = G.wreck && G.state === ST.CRASH ? G.wreck.yaw : G.slip, live = racing && dt > 0 && G.state !== ST.PAUSE;
    if (live) for (let k = 0; k < 2; k++) {
      const lat = G.playerX + (k ? 1 : -1) * 0.22 * Math.cos(yaw) - 0.366 * Math.sin(yaw);
      const z = G.pos - 269 * Math.cos(yaw) + (k ? -1 : 1) * 160 * Math.sin(yaw), on = G.air ? 0 : G.skid;
      this.skids.draw(k, z, lat, on * (1 - pal.wet * 0.7));
      if (on > 0.4 && Math.random() < on * dt * 55) this.smoke.puff(z, lat, G.speed * 0.72, on * (1 - pal.wet * 0.5));
      const spray = Math.max(pal.wet > 0.6 && !this.inside ? 0.34 : 0, G.offroad ? 0.7 : 0) * clamp(G.speed / 9000, 0, 1);
      if (spray && !G.air && Math.random() < spray * dt * 60) this.smoke.puff(z - 120, lat, G.speed * 0.8, spray * 0.7);
    }
    this.skids.update();
    this.smoke.update(dt, this.camera, this.R.renderer.domElement.height, pal.fog);
  }

  /** 1, or less for a vehicle standing between the camera and the player's car. */
  inTheWay(c, back, x, len, halfW, dt) {
    const blocks = G.state !== ST.MENU && back > 300 && back < this.camBack + len / 2 + 300 && Math.abs(x - G.playerX * 0.86) < halfW + 0.3 && G.state !== ST.OVER;
    return (c.see = (c.see ?? 1) + ((blocks ? 0.22 : 1) - (c.see ?? 1)) * Math.min(1, dt * 9));
  }

  poseTraffic(dt, t, racing) {
    const F = this.fleet, L = this.glows;
    F.begin();
    if (!racing) return;
    for (const c of G.cars) {
      const dz = wrapDz(c.z);
      if (dz < -SEGLEN * 44 || dz > VISIBLE_DZ) continue;
      const K = KINDS[c.kind], p = stand(rowForDz(dz) + visOffset(c.kind), c.x, K.len);
      const lean = clamp((c.tx - c.x) * 0.6, -0.12, 0.12);
      c.dip = (c.dip || 0) + ((c.braking ? 0.035 : 0) - (c.dip || 0)) * Math.min(1, dt * 6);        // nose dips under braking
      let y = p.y + Math.sin(t * 17 + c.wobble) * 3, rx = c.dip, ry = p.heading - lean * 0.8, rz = -lean * 0.3;
      if (c.fly) { y += Math.max(0, c.fly.y); rx = c.fly.t * 5; ry += c.fly.spin * c.fly.t; rz = c.fly.spin * c.fly.t * 0.8; }
      else if (c.oncoming) ry += Math.PI;
      if (c.wreck) ry += c.wreck.yaw;
      const tilt = tiltOf(p.slope, ry - p.heading);
      if (!c.fly) { rx += tilt[0]; rz += tilt[1]; }
      const blink = !c.fly && (c.signal > 0 || Math.abs(c.tx - c.x) > 0.02 || c.wreck) && Math.sin(t * 22) > -0.3;
      const left = blink && (c.wreck || c.blink < 0) ? 1 : 0, right = blink && (c.wreck || c.blink > 0) ? 1 : 0, brake = c.braking || c.wreck ? 1 : 0;
      const o = F.add(c.kind, p.x, y, p.z, rx, ry, rz, c.color, brake, left, right, p.y, this.inTheWay(c, -dz * 3 - visOffset(c.kind) * SEG_R, c.x, K.len, K.halfW, dt), tilt);
      const { tail, head } = F.lamps(c.kind), k = (brake ? 1.3 : 0.34) * c.see;
      for (const s of [1, -1]) {
        const on = s > 0 ? left : right;
        L.on(o, s * tail.x, tail.y, -K.len / 2 - 20, brake ? 560 : 400, ...(on ? [1.5 * c.see, 0.62 * c.see, 0.05] : [k, k * 0.06, k * 0.03]), -1);
        if (c.oncoming) L.on(o, s * head.x, head.y, K.len / 2 + 40, 1500, 1.5, 1.4, 1.2, 1);
        if (K.beacon && !c.fly && !c.wreck) L.on(o, s * 230, K.beacon[0], K.beacon[1], 1500 * Math.max(0, Math.sin(t * 15 + (s > 0 ? 0 : 3.14))), ...(s > 0 ? [0.15, 0.4, 2.4] : [2.4, 0.12, 0.08]));
        if (c.kind === 'ramp') L.on(o, s * 640, 1330, K.len * 0.32, 900 * Math.max(0, Math.sin(t * 9 + s)), 1.5, 0.75, 0.05);
      }
    }
  }

  poseRivals(dt, t, racing) {
    const F = this.fleet, L = this.glows;
    this.chaserLight = null; this.mirrorOn = false;
    if (!racing) return;
    this.mirrorOn = !!G.chased;
    for (const r of G.rivals) {
      const row = path.playerRow + r.dz / SEGLEN, kind = F.racer(r.car);
      if (row < 1 || row > ROAD_ROWS - 8) continue;
      const p = stand(row, r.x), tilt = tiltOf(p.slope, r.yaw), boost = r.boostT > 0 && r.v > 3000, brake = r.braking || r.spin ? 1 : 0;
      r.dip = (r.dip || 0) + ((r.braking ? 0.03 : boost ? -0.03 : 0) - (r.dip || 0)) * Math.min(1, dt * 6);
      const up = r.toss ? Math.min(r.toss.t / r.toss.T, 1) : 0, high = r.toss ? tossY(r.toss) : 0, turns = up ? (r.toss.turns ?? 0) * 6.2832 * up * (2 - up) : 0, roll = up ? r.toss.roll * 6.2832 * up * up * (3 - 2 * up) : 0;
      const o = F.add(kind, p.x, p.y + high + Math.sin(t * 19 + r.voice * 2 + r.pace * 90) * 3, p.z, r.dip + tilt[0], p.heading + r.yaw + turns, r.vx * 0.03 + tilt[1] + roll, r.color, brake, 0, 0, p.y, this.inTheWay(r, -r.dz * 3, r.x, CAR.length, 0.27, dt), tilt);
      const { tail, head } = F.lamps(kind), k = (brake ? 1.3 : 0.4) * r.see;
      for (const s of [-1, 1]) {
        L.on(o, s * tail.x, tail.y, -CAR.length / 2 - 20, brake ? 560 : 400, k, k * 0.06, k * 0.03, -1);
        L.on(o, s * head.x, head.y, CAR.length / 2 + 40, 460, 1.1, 1.05, 0.95, 1);
        if (boost) L.on(o, s * 280, 240, -CAR.length / 2 - 260, 950 * (0.8 + Math.random() * 0.4), 0.2, 0.55, 1.3);
      }
      if (r.boss) for (const s of [-1, 1]) L.on(o, s * 540, 90, 0, 640, 1.1, 0.7, 0.1);          // the champion's gold underglow
      if (r.dz < 0 && (!this.chaserLight || row > this.chaserLight.row)) this.chaserLight = { lat: r.x, row, on: 0.8 };      // its beams on the road beside us
      if (r.spin && !high && dt > 0 && Math.random() < dt * 40) this.smoke.puff(G.pos + r.dz, r.x, r.v * 0.8, 1);
      if (G.state === ST.COUNT && G.countT < 0.9 && Math.random() < dt * 25) this.smoke.puff(G.pos + r.dz - 300, r.x + (Math.random() < 0.5 ? 0.2 : -0.2), 0, 0.7);
    }
  }

  poseCamera(dt, t, racing, pp) {
    const cam = this.camera, spdPct = clamp(G.speed / 11000, 0, 1), step = Math.min(dt, 1 / 30), slow = Math.min(1, dt * 3);
    const over = G.state === ST.CRASH || G.state === ST.OVER, arriving = G.state === ST.ARRIVE;
    if (this.showroom) {                 // slowly round the car; the panel covers the right or the lower half
      if (this.shift) { this.shift = null; cam.clearViewOffset(); }
      const wide = cam.aspect > 1, a = pp.heading + 2.5 + t * 0.3, d = wide ? 5200 : 6800;
      // level with the road where the camera hangs, and clear of any crest between it and the car
      const back = (Math.cos(a - pp.heading) * d) / SEG_R;
      let y = Math.max(pp.y + 600, sample(pp.row + back).y + 1050);
      for (let k = 0.25; k < 1; k += 0.25) y = Math.max(y, sample(pp.row + back * k).y + 700);
      this._pos.set(pp.x + Math.sin(a) * d, y, pp.z + Math.cos(a) * d);
      const side = wide ? 1500 : 0;
      this._target.set(pp.x + Math.cos(a) * side, pp.y + (wide ? 250 : -1500), pp.z - Math.sin(a) * side);
      cam.position.copy(this._pos); cam.lookAt(this._target);
      this.setFov(wide ? 36 : 44, 1);
      this.warp = 0;
      this.finishCamera(dt, t, pp, 0, 0);
      return;
    }
    if (!racing) { this.poseTitle(dt, t, pp); return; }
    const beyond = Math.sign(G.playerX) * Math.max(Math.abs(G.playerX) - 1.3, 0);         // on a short cut: over there with the car
    const targetLat = racing ? G.playerX * 0.72 + beyond * 0.8 - G.slip * 0.22 : 0;      // swing out to show the car's flank in a drift
    this.camLat += (targetLat - this.camLat) * Math.min(1, dt * CAM.lag);
    // drop back when the nitro kicks in, close in on a wreck
    const wantBack = CAM.back * (this.tossed ? 1.25 : over ? 0.8 : arriving ? 1.3 : G.boosting && racing ? 1.12 : 1);
    this.camBack += (wantBack - this.camBack) * slow;
    this.lift = (this.lift || 0) + ((racing && G.air ? G.air.y * 0.55 : arriving ? 500 : 0) - (this.lift || 0)) * Math.min(1, dt * 7);
    if (dt > 0) this.surge.to(racing ? clamp(G.accel, -1.3, 1.1) : 0, step);
    // the mouse turns the head; the camera moves up to the roof meanwhile, so it stays over the road
    const live = G.state === ST.PLAY || G.state === ST.COUNT || G.state === ST.CRASH || G.state === ST.PAUSE;
    this.glance += ((live ? lookAxis() : 0) - this.glance) * Math.min(1, dt * 9);
    const g = this.glance * this.glance * (3 - 2 * Math.abs(this.glance));
    const cp = sample(path.playerRow - (this.camBack + this.surge.x * 620) * (1 - 0.45 * g) / SEG_R, this.camLat + (G.playerX - this.camLat) * g, ROAD_TOP + CAM.height - 250 * g + this.lift, ROADW);
    this._pos.set(cp.x, cp.y, cp.z);
    const lp = sample(path.playerRow + CAM.lookAhead, racing ? G.playerX * 0.35 + beyond * 0.9 + G.slip * 0.5 : 0, ROAD_TOP + CAM.lookUp - this.surge.x * 90 + this.lift * 0.5, ROADW);
    this._target.set(lp.x, lp.y, lp.z);
    if (G.shake > 0) {
      const s = G.shake * 4;
      this._pos.x += rnd(-s, s); this._pos.y += rnd(-s, s);
      this._target.x += rnd(-s, s) * 0.5;
    }
    cam.position.copy(this._pos);
    cam.lookAt(this._target);
    if (g) cam.rotateOnWorldAxis(UP, -Math.sign(this.glance) * g * 0.95);
    // bank into corners and with the steer
    const wantRoll = (racing ? -G.steerS * 0.045 : 0) + (path.heading[Math.min(path.heading.length - 1, (path.playerRow | 0) + 8)] - path.heading[path.playerRow | 0]) * 0.35;
    this.roll += (wantRoll - this.roll) * Math.min(1, dt * 5);
    cam.rotateZ(this.roll);

    // CAM.fov is the vertical fov for a 16:9 screen. Portrait phones keep the
    // same *horizontal* field of view (else the road would fill the whole
    // width), capped so it never turns into a fisheye.
    const hFov = 2 * Math.atan(Math.tan((CAM.fov * Math.PI) / 360) * (16 / 9));
    const base = clamp((2 * Math.atan(Math.tan(hFov / 2) / cam.aspect) * 180) / Math.PI, CAM.fov, 82);
    const rush = G.boosting && racing ? 1 : 0;
    this.setFov(base + (rush ? CAM.fovBoost - CAM.fov : 0) + (racing ? spdPct * 5 : 0), Math.min(1, dt * 4));
    this.warp += (rush - this.warp) * Math.min(1, dt * 6);
    this.finishCamera(dt, t, pp, racing ? G.speed : 2400, Math.max(rush, racing ? spdPct * 0.35 : 0));
  }
  /** The title screen: a few angles round the car, cut from one to the next (attract.js). */
  poseTitle(dt, t, pp) {
    const cam = this.camera, tall = cam.aspect < 1, [shot, k] = shotAt(G.side, tall, t - G.sideT, this.R.calm);
    const h = pp.heading, at = (v, [r, u, f]) => v.set(pp.x - Math.cos(h) * r + Math.sin(h) * f, pp.y + u, pp.z + Math.sin(h) * r + Math.cos(h) * f);
    cam.position.copy(at(this._pos, shot.from.map((a, i) => a + (shot.to[i] - a) * k)));
    // not under the road where it climbs towards the camera
    cam.position.y = Math.max(cam.position.y, sample(pp.row + (shot.from[2] + (shot.to[2] - shot.from[2]) * k) / SEG_R).y + ROAD_TOP + 260);
    cam.lookAt(at(this._target, shot.at)); cam.rotateZ(shot.roll);
    this.setFov(shot.fov, 1); this.warp = 0; this.camLat = 0; this.roll = 0;
    const want = shiftOf(G.side, tall), s = this.shift ??= [...want], f = 1 - Math.exp(-dt * 5);
    want.forEach((w, i) => { s[i] += (w - s[i]) * f; });
    cam.setViewOffset(innerWidth, innerHeight, -s[0] * innerWidth, -s[1] * innerHeight, innerWidth, innerHeight);
    this.finishCamera(dt, t, pp, CRUISE, 0.1);
  }
  setFov(want, f) {
    this.fov += (want - this.fov) * f;
    if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
  }
  /** What hangs on the camera: weather, sky, and the lights that travel along. */
  finishCamera(dt, t, pp, speed, rush) {
    const h = sample(path.playerRow).heading;
    this.atmos.update(dt, this.camera, h, this.zone, speed, rush, this.inside);
    this.sky.update(this.camera.position, dt, t, this.zone.weather === 'rain' && this.inside < 0.5);
    if (G.rum?.flash) shared.uFlash.value = G.rum.flash;
    const d = shared.uSunDir.value;
    this.sun.target.position.set(pp.x, pp.y, pp.z);
    this.sun.shadow.camera.up.set(Math.sin(h), 0, Math.cos(h));      // the long side of the shadow map lies up the road, wherever the sun is
    // shadows from a sun on the horizon would run for ever: light it from a little higher
    this.sun.position.set(pp.x + d.x * 40000, pp.y + Math.max(d.y, 0.42) * 40000, pp.z + d.z * 40000);
    this.fill.target.position.copy(this.sun.target.position);
    this.fill.position.set(pp.x - Math.sin(h) * 20000 + Math.cos(h) * 9000, pp.y + 26000, pp.z - Math.cos(h) * 20000 - Math.sin(h) * 9000);
  }

  /** Looking back from above the rear window. */
  poseRear(cam) {
    const p = { ...sample(path.playerRow - 1.6, G.playerX * 0.85, ROAD_TOP + 1150, ROADW) };
    const q = sample(path.playerRow - 22, G.playerX * 0.5, ROAD_TOP - 200, ROADW);
    cam.position.set(p.x, p.y, p.z);
    cam.lookAt(q.x, q.y, q.z);
  }

  underglow(t) {
    const { glow, shadow } = this.player.userData, neon = this.look && LOOKS.glow[this.look.glow].v, c = glow.material.color;
    glow.visible = !!neon && shadow.visible;
    if (neon === 'rainbow') c.setHSL((t * 0.25) % 1, 1, 0.55); else if (neon) c.set(neon);
    c.multiplyScalar(0.5);
  }

  pickCar() {
    const car = CARS[G.car];
    if (this.carId !== car.id) { this.carId = car.id; this.changeCar(car); }
  }

  async changeCar(car) {
    let worn;
    try { worn = await loadCar(car); } catch (e) { console.warn('car model', e); worn = await loadCar(CARS[0]); }
    if (this.carId !== car.id) return;     // another one was picked meanwhile
    this.worn = worn; this.dress();
    wearCar(this.player, worn);
  }

  /** Paint, stripes, rims and the rest as chosen in the garage. */
  dress() { this.look = lookOf(CARS[G.car]); this.worn?.wear(this.look); }

  /** The names over the cars ahead, nearest first: { x, y, name, boss, far } on the screen, far = 0 right in front .. 1 out of sight. */
  names() {
    const out = [], live = G.state === ST.PLAY || G.state === ST.PAUSE;
    if (live) for (const r of G.rivals.toSorted((a, b) => a.dz - b.dz)) {
      if (r.dz < 1200 || r.dz > NAMED || r.out) continue;
      const p = sample(path.playerRow + r.dz / SEGLEN, r.x, ROAD_TOP + 1250, ROADW);
      this._v.set(p.x, p.y, p.z).project(this.camera);
      if (this._v.z < 1) out.push({ x: (this._v.x + 1) / 2, y: (1 - this._v.y) / 2, name: r.name, boss: !!r.boss, far: r.dz / NAMED });
    }
    return out;
  }

  /** Screen position (0..1) of a point on the track — used by the 2D sparks. */
  project(z, laneX) {
    const p = sample(rowForDz(wrapDz(z)), laneX, ROAD_TOP + 120, ROADW);
    this._v.set(p.x, p.y, p.z).project(this.camera);
    if (this._v.z > 1) return null;
    return { x: (this._v.x + 1) / 2, y: (1 - this._v.y) / 2 };
  }
}
const NAMED = 16000;      // game units ahead within which a rival carries a name
const UP = new THREE.Vector3(0, 1, 0);
const GREY = new THREE.Color(0x8a8f9c);
const EMPTY = { coins: [], pickups: [] };
