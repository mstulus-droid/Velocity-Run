// Sound: nothing here is synthesised, every sound is cut from a recording
// (sources and licences in assets/CREDITS.txt).
//
// An engine is a handful of loops, each held at one known rpm. All of them run
// at once, retuned to the current rpm, and only the two recorded nearest to it
// are audible.

import { ENGINES, SFX } from './sounds.js';

const files = {};      // name -> promise of the encoded bytes
const buffers = {};    // name -> decoded AudioBuffer
const load = (name) => (files[name] ??= fetch(new URL(`../assets/audio/${name}.mp3`, import.meta.url)).then((r) => {
  if (!r.ok) throw new Error(`${name}.mp3: ${r.status}`);
  return r.arrayBuffer();
}));

export const Snd = {
  ctx: null, out: null,
  muted: localStorage.getItem('vr_muted') === '1',
  car: 'i4',
  eng: null,           // { id, loops: [{ src, gain, rpm }], filter, gain }
  tyre: null, gravel: null,

  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; /* no audio on this device */ }
      this.out = this.ctx.createDynamicsCompressor();     // keeps a crash on top of a full-throttle engine from clipping
      this.out.threshold.value = -10; this.out.ratio.value = 6;
      this.out.connect(this.ctx.destination);
      this.decode('sfx'); this.decode(this.car);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },

  async decode(name) {
    if (buffers[name] || !this.ctx) return buffers[name];
    const bytes = await load(name);
    return (buffers[name] ??= await this.ctx.decodeAudioData(bytes.slice(0)));
  },

  /** Pick the engine that goes with a car. */
  setCar(id) {
    this.car = id;
    load('sfx'); load(id);
    this.decode(id);
  },

  /* ---------- one-shots ---------- */
  play(name, vol = 1, rate = 1, when = 0) {
    if (this.muted || !this.ctx || !buffers.sfx) return;
    const [start, len] = SFX[name];
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buffers.sfx; s.playbackRate.value = rate;
    g.gain.value = vol;
    s.connect(g).connect(this.out);
    s.start(this.ctx.currentTime + when, start, len);
  },
  /** One of several takes, slightly retuned, so repeats do not sound stamped. */
  take(name, n, vol) { this.play(name + ((Math.random() * n) | 0), vol, 0.92 + Math.random() * 0.16); },

  loop(buffer, [start, len], to) {
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer; src.loop = true; src.loopStart = start; src.loopEnd = start + len;
    gain.gain.value = 0;
    src.connect(gain).connect(to);
    src.start(0, start + Math.random() * len);
    return { src, gain };
  },

  /* ---------- engine ---------- */
  async startEngine() {
    if (!this.ctx) return;
    this.stopEngine();
    const id = this.car, run = (this.run = {});
    await Promise.all([this.decode(id), this.decode('sfx')]);
    if (this.run !== run) return;                       // stopped or restarted while decoding
    const filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    filter.type = 'lowpass'; filter.frequency.value = 3000;
    gain.gain.value = 0;
    filter.connect(gain).connect(this.out);
    const loops = ENGINES[id].loops.map((l) => ({ ...this.loop(buffers[id], l, filter), rpm: l[2] }));
    this.eng = { id, loops, filter, gain };
    this.tyre = this.loop(buffers.sfx, SFX.squeal, this.out);
    this.gravel = this.loop(buffers.sfx, SFX.gravel, this.out);
  },

  /** rpm 0..1 within the gear (0 = silence); load 0..1 is how hard the engine pulls */
  setEngine(rpm, boost = false, load = 1) {
    if (!this.eng) return;
    const { idle, top } = ENGINES[this.eng.id], t = this.ctx.currentTime;
    const at = (idle + (top - idle) * Math.max(0, (rpm - 0.18) / 0.82)) * (boost ? 1.05 : 1);
    const loops = this.eng.loops;
    let hi = loops.findIndex((l) => l.rpm > at);
    if (hi < 0) hi = loops.length - 1;
    const lo = Math.max(hi - 1, 0);
    const mix = hi === lo ? 1 : Math.min(1, Math.max(0, Math.log(at / loops[lo].rpm) / Math.log(loops[hi].rpm / loops[lo].rpm)));
    loops.forEach((l, i) => {
      const v = i === hi ? Math.sin((mix * Math.PI) / 2) : i === lo ? Math.cos((mix * Math.PI) / 2) : 0;
      l.gain.gain.setTargetAtTime(v, t, 0.03);
      l.src.playbackRate.setTargetAtTime(at / l.rpm, t, 0.025);
    });
    this.eng.filter.frequency.setTargetAtTime(1100 + 7000 * load * (0.3 + 0.7 * rpm) + (boost ? 5000 : 0), t, 0.06);
    this.eng.gain.gain.setTargetAtTime(this.muted || rpm === 0 ? 0 : (0.42 + 0.4 * rpm) * (0.6 + 0.4 * load), t, 0.05);
  },
  /** squeal and gravel, both 0..1 */
  setTyres(squeal, gravel = 0) {
    if (!this.tyre) return;
    const t = this.ctx.currentTime;
    this.tyre.gain.gain.setTargetAtTime(this.muted || squeal < 0.2 ? 0 : squeal * 0.5, t, 0.05);
    this.tyre.src.playbackRate.setTargetAtTime(0.88 + squeal * 0.2, t, 0.08);
    this.gravel.gain.gain.setTargetAtTime(this.muted ? 0 : gravel * 0.8, t, 0.06);
  },
  stopEngine() {
    this.run = null;
    if (!this.eng) return;
    const t = this.ctx.currentTime;
    for (const l of [...this.eng.loops, this.tyre, this.gravel]) { l.gain.gain.cancelScheduledValues(t); l.gain.gain.setTargetAtTime(0, t, 0.05); l.src.stop(t + 0.4); }
    this.eng = this.tyre = this.gravel = null;
  },
  /** Blip the throttle once: how the chosen car sounds, on the title screen. */
  async rev() {
    if (this.muted || !this.ctx) return;
    await this.startEngine();
    const run = this.run, t0 = performance.now();
    const step = () => {
      if (this.run !== run || !run) return;             // the race started, or another car was picked
      const s = (performance.now() - t0) / 1000;
      if (s > 2.3) { this.stopEngine(); return; }
      this.setEngine(s < 1.1 ? 0.18 + 0.82 * Math.min(1, s / 0.9) : Math.max(0.18, 1 - (s - 1.1) * 0.9), false, s < 1.1 ? 1 : 0.15);
      setTimeout(step, 30);
    };
    step();
  },

  /* ---------- events ---------- */
  coin(run = 0) { this.play('coin', 0.55, 2 ** (run / 12)); },
  shift(hard) { this.play('shift', 0.5); if (hard) this.take('pop', 3, 0.35); },
  scrape() { this.play('scrape', 0.75); this.play('hit', 0.5, 1.2); },
  warn() { this.play('horn', 0.6); },
  levelUp() { this.play('cheer', 0.55); [0, 4, 7, 12].forEach((n, i) => this.play('ding', 0.22, 2 ** (n / 12), i * 0.09)); },
  fever() { this.play('nitro', 0.6, 0.8); this.play('cheer', 0.6); this.take('pop', 3, 0.7); },
  smash() { this.play('crash', 0.55, 1.15); },
  nitroGo() { this.play('nitro', 0.4); this.take('pop', 3, 0.45); },
  shield() { this.play('ding', 0.35, 0.75); },
  whoosh() { this.take('pass', 3, 0.7); },
  tick(combo) { this.play('ding', 0.18, 2 ** ((combo * 2 - 2) / 12)); },
  mile() { this.play('cheer', 0.45); },
  crash() { this.play('crash', 1); },
  count() { this.play('ding', 0.35); },
  go() { this.play('ding', 0.45, 2); },
  best() { this.play('cheer', 0.6); },
};
