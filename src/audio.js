// Sound: nothing here is synthesised, every sound is cut from a recording
// (sources and licences in assets/CREDITS.txt).
//
// An engine is one long recording of a car pulling through its rev range, with
// a list of marks: moments, all at the same point of the engine's cycle, and
// the rpm at each. To sound at some rpm we keep laying short overlapping slices
// taken from around the matching marks, a whole number of cycles apart. So it
// is always the real car at (nearly) its real pitch, never one second of it
// stretched up and down.

import { ENGINES, SFX, LOOPS, MUSIC } from './sounds.js';
import { clamp, UNITS_PER_M } from './config.js';
import { gearsOf } from './drive.js';

const files = {};      // name -> promise of the encoded bytes
const buffers = {};    // name -> decoded AudioBuffer
const load = (name) => (files[name] ??= fetch(new URL(`../assets/audio/${name}.mp3`, import.meta.url)).then((r) => {
  if (!r.ok) throw new Error(`${name}.mp3: ${r.status}`);
  return r.arrayBuffer();
}));

const BANKS = ['sfx', 'sfx2', 'sfx3', 'crash', 'rumble', 'rumble2', 'loops', 'loops2'];
const LOUD = 0.62;           // master level, measured to land near -14 LUFS in a race
const AHEAD = 0.1;           // seconds of slices kept scheduled
const HANN = Float32Array.from({ length: 33 }, (_, i) => 0.5 - 0.5 * Math.cos((i / 32) * Math.PI * 2));
const OVERLAP = 6;           // slices sounding at once: fewer and the splices flutter
const pick = (n) => (Math.random() * n) | 0;
// Rounds off the peaks of the recording: thicker, and it carries over the wind and the music.
const SATURATE = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2.2) / Math.tanh(2.2));
const HEARD = 2;             // rivals that can be heard at a time, the nearest ones

/**
 * The recordings swell and fade as the car moves past the microphone, so marks
 * at nearly the same rpm can differ a lot in level, and hopping between them
 * would flutter. This gives every mark the gain that brings it to the usual
 * level of its neighbours in rpm.
 */
function levelMarks(marks, buffer) {
  const d = buffer.getChannelData(0), sr = buffer.sampleRate;
  const loud = marks.map(([t, rpm]) => {
    const half = (120 / rpm) * sr, a = Math.max(0, Math.round(t * sr - half)), b = Math.min(d.length, Math.round(t * sr + half));
    let sum = 0; for (let i = a; i < b; i++) sum += d[i] * d[i];
    return Math.sqrt(sum / (b - a)) || 1e-4;
  });
  return marks.map((m, i) => {
    const kin = loud.filter((_, k) => Math.abs(marks[k][1] / m[1] - 1) < 0.12).sort((x, y) => x - y);
    return [m[0], m[1], clamp(kin[kin.length >> 1] / loud[i], 0.4, 2.5)];
  });
}
const levelled = {};       // engine id -> { on, off } with gains

/** Plays one engine recording at whatever rpm it is told. */
class Engine {
  constructor(ctx, id, to) {
    this.ctx = ctx; this.id = id; this.data = ENGINES[id];
    this.marks = levelled[id] ??= { on: levelMarks(this.data.on, buffers[id]), off: this.data.off && levelMarks(this.data.off, buffers[id]) };
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 4000;
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    const thick = ctx.createWaveShaper(), low = ctx.createBiquadFilter(), bite = ctx.createBiquadFilter();
    thick.curve = SATURATE;
    low.type = 'lowshelf'; low.frequency.value = 160; low.gain.value = 5;             // the thump in the chest
    bite.type = 'peaking'; bite.frequency.value = 2400; bite.Q.value = 0.8; bite.gain.value = 3;      // the rasp
    this.filter.connect(thick).connect(low).connect(bite).connect(this.gain).connect(this.pan).connect(to);
    this.bend = 1;                                       // Doppler
    this.idle = loopOf(ctx, buffers[id], this.data.idleLoop, this.filter);
    this.rpm = this.data.idle; this.load = 0; this.next = 0;
    this.timer = setInterval(() => this.fill(), 25);
  }
  /** at 0..1 of the rev range, load 0..1 how hard it pulls */
  set(at, load, vol, cutoff) {
    const { idle, top } = this.data, t = this.ctx.currentTime;
    this.rpm = idle + (top - idle) * clamp(at, 0, 1.06);
    this.load = load;
    this.gain.gain.setTargetAtTime(vol, t, 0.05); this.quiet = !vol;
    this.filter.frequency.setTargetAtTime(cutoff, t, 0.06);
    this.idle.src.playbackRate.setTargetAtTime(this.rpm / this.data.idleLoop[2], t, 0.04);
  }
  fill() {
    if (this.ctx.state !== 'running' || this.quiet) return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.01;
    while (this.next < now + AHEAD) this.slice();
  }
  slice() {
    const { idle } = this.data, { on, off } = this.marks;
    this.heard = (this.heard ?? this.rpm) + (this.rpm - (this.heard ?? this.rpm)) * 0.6;   // no steps between slices
    const rpm = this.heard, cycle = 120 / rpm;                  // two revs: every cylinder fires once
    const hop = Math.max(1, Math.round(0.018 / cycle)) * cycle;
    const from = idle * 1.1, to = Math.max(idle * 1.45, on[0][1] * 0.95);
    const low = clamp((rpm - from) / (to - from), 0, 1);                                    // idle loop hands over to the sweep
    this.idle.gain.gain.setTargetAtTime(Math.sqrt(1 - low), this.next, 0.05);
    const lift = off && rpm < off[0][1] * 1.05 && rpm > off[off.length - 1][1] * 0.95 ? 1 - this.load : 0;
    this.grain(on, rpm, hop, Math.sqrt(1 - lift) * low);
    if (lift > 0.02) this.grain(off, rpm, hop, Math.sqrt(lift) * low);
    this.next += hop;
  }
  grain(marks, rpm, hop, vol) {
    if (vol < 0.02) return;
    // any mark within a few percent will do: choosing freely among them keeps a
    // steady speed from repeating itself
    let near = marks.filter((m) => Math.abs(m[1] / rpm - 1) < 0.035);
    if (near.length < 4) near = [...marks].sort((a, b) => Math.abs(a[1] - rpm) - Math.abs(b[1] - rpm)).slice(0, 4);
    let mark = near[pick(near.length)];
    if (mark === this.last) mark = near[(near.indexOf(mark) + 1) % near.length];
    this.last = mark;
    const [at, was, even] = mark, rate = (rpm / was) * this.bend, len = hop * OVERLAP;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buffers[this.id]; s.playbackRate.value = rate;
    g.gain.value = 0;
    g.gain.setValueCurveAtTime(HANN.map((v) => (v * vol * even * 2) / OVERLAP), this.next, len);
    s.connect(g).connect(this.filter);
    let from = at - (len * rate) / 2;                       // centred on the mark, or whole cycles later at the very start
    while (from < 0) from += 120 / was;
    s.start(this.next, from, len * rate + 0.01);
  }
  stop() {
    clearInterval(this.timer);
    const t = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(t); this.gain.gain.setTargetAtTime(0, t, 0.08);
    this.idle.src.stop(t + 0.6);
  }
}

function loopOf(ctx, buffer, [start, len], to) {
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = buffer; src.loop = true; src.loopStart = start; src.loopEnd = start + len;
  gain.gain.value = 0;
  src.connect(gain).connect(to);
  src.start(0, start + Math.random() * len);
  return { src, gain };
}

export const Snd = {
  ctx: null, out: null,
  muted: localStorage.getItem('vr_muted') === '1',
  musicOff: localStorage.getItem('vr_music') === '0',
  car: 'i4', eng: null, others: [], beds: null, tune: null, mood: '', level: 1,

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;                                    // no audio on this device
      const c = (this.ctx = new AC());
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : LOUD;
      this.out = c.createDynamicsCompressor();            // keeps a crash on top of a full-throttle engine from clipping
      this.out.threshold.value = -12; this.out.ratio.value = 5;
      const top = (this.top = c.createDynamicsCompressor());           // and nothing gets past full scale
      top.threshold.value = -5; top.knee.value = 0; top.ratio.value = 20; top.attack.value = 0.001; top.release.value = 0.08;
      this.out.connect(this.master).connect(top).connect(c.destination);
      // the way a tunnel answers: an impulse response, mixed in only inside one
      this.room = c.createGain(); this.room.gain.value = 0;
      const echo = c.createConvolver(), ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
      echo.buffer = ir;
      this.bus = c.createGain();                          // everything that happens on the road
      this.bus.connect(this.out);
      this.hum = c.createGain(); this.hum.connect(this.bus);      // engines, tyres and surroundings: they give way to a crash
      this.bus.connect(this.room).connect(echo).connect(this.out);
      for (const f of BANKS) this.decode(f); this.decode(this.car);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.mood) this.music(this.mood);
  },

  async decode(name) {
    if (buffers[name] || !this.ctx) return buffers[name];
    const bytes = await load(name);
    return (buffers[name] ??= await this.ctx.decodeAudioData(bytes.slice(0)));
  },

  setMuted(on) {
    this.muted = on;
    localStorage.setItem('vr_muted', on ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0 : LOUD, this.ctx.currentTime, 0.03);
  },

  /* ---------- music ---------- */
  /** mood: 'menu', 'race' or 'end'; every level has the next song of the race list */
  music(mood, level = this.level) {
    this.mood = mood; this.level = level;
    if (!this.ctx) return;
    const songs = MUSIC.filter((m) => m.moods.includes(mood)), track = this.musicOff ? null : songs[(level - 1) % songs.length];
    if (this.tune?.track === track) return;
    const t = this.ctx.currentTime, old = this.tune;
    if (old?.track) { old.gain.gain.setTargetAtTime(0, t, 0.5); setTimeout(() => old.el.pause(), 2500); }
    this.tune = { track };
    if (!track) return;
    const el = new Audio(new URL(`../assets/music/${track.file}`, import.meta.url)), gain = this.ctx.createGain();
    el.loop = true;
    gain.gain.value = 0; gain.gain.setTargetAtTime(track.vol ?? 0.3, t, 0.8);
    this.ctx.createMediaElementSource(el).connect(gain).connect(this.master);
    el.play().catch((e) => console.warn('music', e.message));
    Object.assign(this.tune, { el, gain });
  },
  setMusicOff(off) {
    this.musicOff = off;
    localStorage.setItem('vr_music', off ? '0' : '1');
    this.music(this.mood);
  },

  /* ---------- one-shots ---------- */
  play(name, vol = 1, rate = 1, pan = 0, when = 0) {
    const [start, len, file = 'sfx'] = SFX[name] ?? [];
    if (!this.ctx || !buffers[file] || !len) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    s.buffer = buffers[file]; s.playbackRate.value = rate;
    g.gain.value = vol; p.pan.value = clamp(pan, -1, 1);
    s.connect(g).connect(p).connect(this.bus);
    s.start(this.ctx.currentTime + when, start, len);
  },
  /** One of several takes, slightly retuned, so repeats do not sound stamped. */
  take(name, vol, pan = 0, rate = 1) {
    const n = Object.keys(SFX).filter((k) => k.replace(/\d+$/, '') === name).length;
    this.play(name + pick(n), vol, rate * (0.94 + Math.random() * 0.12), pan);
  },

  /** A whole file, once: the studio's name in the opening. */
  async say(name, vol = 1.1) {
    const buffer = await this.decode(name); if (!buffer) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = buffer; g.gain.value = vol;
    s.connect(g).connect(this.out); s.start();
  },

  /* ---------- engine and road ---------- */
  setCar(id) {
    this.car = id;
    load(id); this.decode(id);
  },
  /** `wild`: a race in the open country, whose sounds are only fetched for it. */
  async startEngine(rivals = [], wild = false) {
    if (!this.ctx) return;
    this.stopEngine();
    const run = (this.run = {}), id = this.car;
    await Promise.all([id, ...BANKS, ...(wild ? ['wild'] : [])].map((f) => this.decode(f)));
    if (this.run !== run) return;                       // stopped or restarted while decoding
    this.eng = new Engine(this.ctx, id, this.hum);
    this.beds = {};
    for (const k of Object.keys(LOOPS)) { const from = buffers[LOOPS[k][2] ?? 'loops']; if (from) this.beds[k] = loopOf(this.ctx, from, LOOPS[k], this.hum); }
    // everybody else has the engine of the car they drive
    const ids = rivals.map((r) => r.car.id);
    await Promise.all(ids.map((k) => this.decode(k)));
    if (this.run === run) this.others = ids.map((k) => new Engine(this.ctx, k, this.hum));
  },
  bed(name, vol, rate) {
    if (!this.beds?.[name]) return;
    const b = this.beds[name], t = this.ctx.currentTime;
    b.gain.gain.setTargetAtTime(vol, t, 0.07);
    if (rate) b.src.playbackRate.setTargetAtTime(rate, t, 0.08);
  },
  /** rpm 0..1 within the gear; load 0..1 is how hard the engine pulls */
  setEngine(rpm, boost = false, load = 1) {
    this.eng?.set(clamp((rpm - 0.18) / 0.82, 0, 1) * (boost ? 1.05 : 1), load,
      (0.5 + 0.4 * rpm) * (0.55 + 0.45 * load), 1800 + 9000 * load * (0.35 + 0.65 * rpm) + (boost ? 5000 : 0));
  },
  /** squeal, gravel and speed, all 0..1 */
  setTyres(squeal, gravel = 0, speed = 0) {
    this.bed('squeal', squeal < 0.25 ? 0 : squeal * 0.45, 0.9 + squeal * 0.18);
    this.bed('gravel', gravel * 0.7);
    this.bed('wind', clamp(speed, 0, 1.4) ** 2 * 0.55, 0.8 + speed * 0.4);
  },
  setRain(k) { this.bed('rain', k * 0.35); },
  /** Somebody else's emergency: 0..1 how near, and on which side. */
  setSiren(near, side) {
    if (!this.ctx || near < 0.15 || this.ctx.currentTime < this.sirenAt) return;
    this.sirenAt = this.ctx.currentTime + SFX.siren[1] * 0.96;
    this.play('siren', near ** 1.5 * 0.4, 1, side * 0.7);
  },
  sirenAt: 0,
  /** What the place itself sounds like behind the racing: the sea, the town, the night, people at the line. */
  setPlace(zone, tunnel, crowd = 0, water = 0) {
    const out = tunnel ? 0 : 1;
    this.bed('crowd', crowd * 0.4);
    this.bed('sea', zone.side === 'sea' ? 0.3 * out : 0);
    this.bed('city', zone.side !== 'sea' ? Math.min(zone.city, 1) * 0.22 * out : 0);
    this.bed('night', zone.city < 0.5 && !zone.day && !zone.lava && zone.weather !== 'snow' ? 0.22 * out : 0);
    this.bed('birds', zone.day ? 0.34 * out : 0); this.bed('water', zone.lava ? 0 : water * 0.5 * out);
    if (zone.side === 'sea' && out && Math.random() < 0.0012) this.play('gull', 0.25, 1, Math.random() * 1.6 - 0.8);
  },
  setRoom(inside) { if (this.ctx) this.room.gain.setTargetAtTime(inside ? 0.16 : 0, this.ctx.currentTime, inside ? 0.12 : 0.3); },

  /* ---------- the other cars ---------- */
  /** The nearest rivals: louder as it closes in, left or right, and its pitch drops as it goes by. */
  setRivals(G, t) {
    const heard = [...G.rivals].sort((a, b) => Math.abs(a.dz) - Math.abs(b.dz)).slice(0, HEARD);
    this.others.forEach((eng, i) => {
      const r = G.rivals.find((o) => o.voice === i), near = heard.includes(r) ? clamp(1 - Math.abs(r.dz) / 9000, 0, 1) : 0;
      if (near <= 0) { eng.set(0, 0, 0, 800); return; }
      const rel = r.v / G.diff.speed, waiting = r.v < 200;
      const rpm = waiting ? 0.3 + 0.35 * Math.abs(Math.sin(t * (4 + i) + i * 2)) : clamp(rel / (gearsOf(r.car.gears).find((g) => g.top > rel)?.top ?? 1.55), 0.25, 1);
      const away = ((r.v - G.speed) / UNITS_PER_M) * clamp(r.dz / 600, -1, 1);      // metres per second it is leaving at
      eng.bend = clamp(340 / (340 + away), 0.85, 1.18);
      eng.pan.pan.setTargetAtTime(clamp((r.x - G.playerX) * 0.9, -0.9, 0.9), this.ctx.currentTime, 0.05);
      eng.set(rpm, r.braking || r.spin ? 0.1 : 1, near ** 1.6 * (waiting ? 0.3 : 0.75), 900 + 9000 * near);
    });
  },

  stopEngine() {
    this.run = null;
    for (const e of [this.eng, ...this.others]) e?.stop();
    this.eng = null; this.others = [];
    if (!this.beds) return;
    const t = this.ctx.currentTime;
    for (const b of Object.values(this.beds)) { b.gain.gain.cancelScheduledValues(t); b.gain.gain.setTargetAtTime(0, t, 0.08); b.src.stop(t + 0.6); }
    this.beds = null;
  },
  /** Pause: the road goes silent, the music carries on quietly. */
  quiet(on) {
    if (!this.ctx) return;
    this.bus.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.05);
  },
  /** Blip the throttle once: how the chosen car sounds, on the title screen. */
  async rev() {
    if (!this.ctx) return;
    await this.startEngine();
    const run = this.run, t0 = performance.now();
    const step = () => {
      if (this.run !== run || !run) return;             // the race started, or another car was picked
      const s = (performance.now() - t0) / 1000;
      if (s > 2.8) { this.stopEngine(); return; }
      this.setEngine(s < 0.4 ? 0.18 : s < 1.5 ? 0.18 + 0.8 * Math.min(1, (s - 0.4) / 0.9) : Math.max(0.18, 0.98 - (s - 1.5) * 0.9), false, s > 0.4 && s < 1.5 ? 1 : 0.1);
      setTimeout(step, 30);
    };
    step();
  },

  /* ---------- events ---------- */
  coin() { this.take('coin', 0.4); },
  shift(hard, boost) { this.take('shift', 0.4); if (hard) this.take('pop', boost ? 0.65 : 0.45); },
  /** Unburnt fuel going off in the exhaust. */
  overrun() { for (let i = 0, at = 0.05; i < 2 + pick(3); i++, at += 0.06 + Math.random() * 0.13) this.play('pop' + pick(4), 0.25 + Math.random() * 0.3, 0.85 + Math.random() * 0.4, 0, at); },
  overtake(lead) { this.take('pass', 0.45); this.play('pickup', lead ? 0.5 : 0.25); if (lead) this.play('cheer', 0.3); },
  /** Panel against panel; `hard` 0-1. */
  scrape(side = 0, hard = 0.4) { this.take('scrape', 0.35 + 0.3 * hard, side * 0.6); this.take('bump', 0.35 + 0.55 * hard, side * 0.5); },
  cone(side) { this.play('cone', 0.3, 1.5, side * 0.5); },
  warn() { this.play('horn0', 0.6); },
  pass(kind, side, tight) {
    const big = kind === 'truck' || kind === 'bus' || kind === 'ramp';
    this.take(big ? 'truck' : 'pass', tight ? 0.9 : 0.55, side * 0.8);
    if (tight && Math.random() < 0.4) big ? this.play('hornt', 0.4, 1, side * 0.8, 0.15) : this.take('horn', 0.3, side * 0.8);
  },
  combo(n) { if (n > 1) this.play('tick', 0.25 + 0.05 * n, 0.9 + n * 0.05); },
  sling() { this.take('pass', 0.5, 0, 1.25); },
  finish(podium) { this.take('pass', 0.6); if (podium) { this.play('cheer', 0.7); this.play('airhorn', 0.35); } },
  fever() { this.play('nitro', 0.6, 0.8); this.take('pop', 0.7); },
  /** Metal folding: the harder, the louder and the deeper. Windows only go in a heavy one. */
  smash(hard = 0.6, side = 0) {
    this.take('crash', 0.75 + 0.25 * hard, side * 0.4, 1.08 - 0.12 * hard); this.take('bump', 0.5 + 0.4 * hard, side * 0.4, 0.8);
    if (hard > 0.75) this.play('glass', 0.4, 1, side * 0.4, 0.05);
    if (!this.ctx) return;
    const g = this.hum.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.4 - 0.25 * hard, t, 0.01); g.setTargetAtTime(1, t + 0.25 + 0.5 * hard, 0.3);
  },
  nitroGo() { this.play('nitro', 0.45); this.take('pop', 0.4); },
  bottle() { this.play('pickup', 0.4, 1.25); },
  empty() { this.play('tick', 0.5, 0.6); },
  shield() { this.play('pickup', 0.5); },
  /* the rumble; `near` 0-1 */
  thunder(near, side) { this.take('thunder', 0.25 + 0.75 * near ** 2, side); },
  anvil(near, side) { this.take('anvil', 0.9 * near ** 2, side, 0.72); this.take('bump', 0.9 * near ** 2, side, 0.7); },
  boom(near, side) { this.play('boom', 1.1 * near ** 2, 0.94 + Math.random() * 0.12, side); },
  setTwister(near, side) {
    this.bed('twister', near ** 1.5 * 0.9, 0.95 + 0.15 * near);
    if (near > 0.55 && Math.random() < 0.02) this.play('metal', 0.25 * near, 0.7 + Math.random() * 0.5, side);      // what it carries knocks about
  },
  oil() { this.play('oil', 0.7); },
  block() { this.take('anvil', 0.5, 0, 1.25); },
  jump() { this.take('land', 0.4, 0, 1.3); },
  land() { this.take('land', 0.9); },
  blow() { this.take('blow', 0.4); },
  tryOn(kind) { const s = { paint: 'spray', finish: 'spray', stripe: 'spray', rim: 'airgun' }[kind] ?? 'metal'; this.play(s, 0.4); },
  fireworks() { for (let i = 0; i < 6; i++) this.play('firework' + (i % 2), 0.3 + Math.random() * 0.2, 0.9 + Math.random() * 0.2, Math.random() * 1.4 - 0.7, 0.2 + i * 0.42); },
  cash(part) { this.play('cash', 0.5); if (part) this.play('wrench', 0.6, 1, 0, 0.25); },
  count() { this.play('tick', 0.7); },
  go() { this.play('airhorn', 0.45); },
};
