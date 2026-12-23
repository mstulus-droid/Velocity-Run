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
import { clamp } from './config.js';

const files = {};      // name -> promise of the encoded bytes
const buffers = {};    // name -> decoded AudioBuffer
const load = (name) => (files[name] ??= fetch(new URL(`../assets/audio/${name}.mp3`, import.meta.url)).then((r) => {
  if (!r.ok) throw new Error(`${name}.mp3: ${r.status}`);
  return r.arrayBuffer();
}));

const AHEAD = 0.1;           // seconds of slices kept scheduled
const HANN = Float32Array.from({ length: 33 }, (_, i) => 0.5 - 0.5 * Math.cos((i / 32) * Math.PI * 2));
const OVERLAP = 6;           // slices sounding at once: fewer and the splices flutter
const pick = (n) => (Math.random() * n) | 0;

/** Plays one engine recording at whatever rpm it is told. */
class Engine {
  constructor(ctx, id, to) {
    this.ctx = ctx; this.id = id; this.data = ENGINES[id];
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 4000;
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.filter.connect(this.gain).connect(this.pan).connect(to);
    this.idle = loopOf(ctx, buffers[id], this.data.idleLoop, this.filter);
    this.rpm = this.data.idle; this.load = 0; this.next = 0;
    this.timer = setInterval(() => this.fill(), 25);
  }
  /** at 0..1 of the rev range, load 0..1 how hard it pulls */
  set(at, load, vol, cutoff) {
    const { idle, top } = this.data, t = this.ctx.currentTime;
    this.rpm = idle + (top - idle) * clamp(at, 0, 1.06);
    this.load = load;
    this.gain.gain.setTargetAtTime(vol, t, 0.05);
    this.filter.frequency.setTargetAtTime(cutoff, t, 0.06);
    this.idle.src.playbackRate.setTargetAtTime(this.rpm / this.data.idleLoop[2], t, 0.04);
  }
  fill() {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.01;
    while (this.next < now + AHEAD) this.slice();
  }
  slice() {
    const { on, off, idle } = this.data;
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
    const [at, was] = mark, rate = rpm / was, len = hop * OVERLAP;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buffers[this.id]; s.playbackRate.value = rate;
    g.gain.value = 0;
    g.gain.setValueCurveAtTime(HANN.map((v) => (v * vol * 2) / OVERLAP), this.next, len);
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
  car: 'i4', eng: null, hunter: null, beds: null, tune: null, mood: '',

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;                                    // no audio on this device
      const c = (this.ctx = new AC());
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 1;
      this.out = c.createDynamicsCompressor();            // keeps a crash on top of a full-throttle engine from clipping
      this.out.threshold.value = -12; this.out.ratio.value = 5;
      this.out.connect(this.master).connect(c.destination);
      // the way a tunnel answers: an impulse response, mixed in only inside one
      this.room = c.createGain(); this.room.gain.value = 0;
      const echo = c.createConvolver(), ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
      echo.buffer = ir;
      this.bus = c.createGain();                          // everything that happens on the road
      this.bus.connect(this.out);
      this.bus.connect(this.room).connect(echo).connect(this.out);
      this.decode('sfx'); this.decode('loops'); this.decode(this.car);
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
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.03);
  },

  /* ---------- music ---------- */
  /** mood: 'menu', 'drive', 'tense' (hunted) or 'end' */
  music(mood) {
    this.mood = mood;
    if (!this.ctx) return;
    const track = this.musicOff ? null : MUSIC.find((m) => m.moods.includes(mood)) ?? null;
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
    if (!this.ctx || !buffers.sfx || !SFX[name]) return;
    const [start, len] = SFX[name];
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    s.buffer = buffers.sfx; s.playbackRate.value = rate;
    g.gain.value = vol; p.pan.value = clamp(pan, -1, 1);
    s.connect(g).connect(p).connect(this.bus);
    s.start(this.ctx.currentTime + when, start, len);
  },
  /** One of several takes, slightly retuned, so repeats do not sound stamped. */
  take(name, vol, pan = 0, rate = 1) {
    const n = Object.keys(SFX).filter((k) => k.replace(/\d+$/, '') === name).length;
    this.play(name + pick(n), vol, rate * (0.94 + Math.random() * 0.12), pan);
  },

  /* ---------- engine and road ---------- */
  setCar(id) {
    this.car = id;
    load(id); this.decode(id);
  },
  async startEngine() {
    if (!this.ctx) return;
    this.stopEngine();
    const run = (this.run = {}), id = this.car;
    await Promise.all([this.decode(id), this.decode('sfx'), this.decode('loops')]);
    if (this.run !== run) return;                       // stopped or restarted while decoding
    this.eng = new Engine(this.ctx, id, this.bus);
    this.beds = {};
    for (const k of ['squeal', 'gravel', 'wind', 'rain', 'heart']) this.beds[k] = loopOf(this.ctx, buffers.loops, LOOPS[k], k === 'heart' ? this.out : this.bus);
    this.decode('hunter');
  },
  bed(name, vol, rate) {
    if (!this.beds) return;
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
  setRoom(inside) { if (this.ctx) this.room.gain.setTargetAtTime(inside ? 0.16 : 0, this.ctx.currentTime, inside ? 0.12 : 0.3); },
  /** The heart is heard when it is in danger. */
  setHeart(cargo) { this.bed('heart', clamp((45 - cargo) / 40, 0, 1) * 0.9, 1 + clamp((45 - cargo) / 90, 0, 0.5)); },

  /* ---------- hunter ---------- */
  setHunt(h) {
    if (!h) { this.hunter?.stop(); this.hunter = null; return; }
    if (!this.hunter) {
      if (!buffers.hunter || !this.eng) return;
      this.hunter = new Engine(this.ctx, 'hunter', this.bus);
    }
    const near = clamp(1 - Math.abs(h.gap) / 8000, 0, 1);
    this.hunter.pan.pan.value = clamp(h.x * 0.8, -1, 1);
    this.hunter.set(h.state === 'ram' ? 1 : 0.35 + 0.45 * near, 1, near ** 1.5 * 0.85, 700 + 6000 * near);
  },
  huntStart() { this.play('horn0', 0.35, 0.8); this.music('tense'); },
  huntWind() { this.play('horn1', 0.75, 0.85); },
  huntEnd() { this.setHunt(null); this.music('drive'); },

  stopEngine() {
    this.run = null;
    this.setHunt(null);
    this.eng?.stop(); this.eng = null;
    if (!this.beds) return;
    const t = this.ctx.currentTime;
    for (const b of Object.values(this.beds)) { b.gain.gain.cancelScheduledValues(t); b.gain.gain.setTargetAtTime(0, t, 0.08); b.src.stop(t + 0.6); }
    this.beds = null;
  },
  /** Pause: the road goes silent, the music carries on quietly. */
  quiet(on) {
    if (!this.ctx) return;
    this.bus.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.05);
    this.bed('heart', 0);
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
  shift(hard) { this.take('shift', 0.4); if (hard) this.take('pop', 0.3); },
  scrape(side = 0) { this.take('scrape', 0.6, side * 0.6); this.take('hit', 0.45, side * 0.5); },
  hit() { this.take('hit', 0.9, 0, 0.9); this.take('scrape', 0.4); },
  warn() { this.play('horn0', 0.6); },
  pass(kind, side, tight) {
    const big = kind === 'truck' || kind === 'bus' || kind === 'ramp';
    this.take(big ? 'truck' : 'pass', tight ? 0.9 : 0.55, side * 0.8);
    if (tight && Math.random() < 0.4) big ? this.play('hornt', 0.4, 1, side * 0.8, 0.15) : this.take('horn', 0.3, side * 0.8);
  },
  combo(n) { if (n > 1) this.play('tick', 0.25 + 0.05 * n, 0.9 + n * 0.05); },
  sling() { this.take('pass', 0.5, 0, 1.25); },
  levelUp() { this.play('cheer', 0.45); this.play('airhorn', 0.25); },
  fever() { this.play('nitro', 0.6, 0.8); this.take('pop', 0.7); },
  smash() { this.take('crash', 0.7, 0, 1.1); this.play('glass', 0.4); },
  nitroGo() { this.play('nitro', 0.45); this.take('pop', 0.4); },
  shield() { this.play('pickup', 0.5); },
  care() { this.play('wrench', 0.5); this.play('pickup', 0.4); },
  jump() { this.take('land', 0.4, 0, 1.3); },
  land() { this.take('land', 0.9); },
  crash() { this.take('crash', 1); this.play('glass', 0.55); },
  /** The heart stops, the engine dies, and only the open radio line is left. */
  lost() { this.play('radio', 0.5, 0.9, 0, 0.9); this.play('radio', 0.35, 0.8, 0, 1.4); },
  radio() { this.play('radio', 0.3); },
  cash() { this.play('cash', 0.5); },
  count() { this.play('tick', 0.7); },
  go() { this.play('airhorn', 0.45); },
  best() { this.play('cheer', 0.6); },
};
