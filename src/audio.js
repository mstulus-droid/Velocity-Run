// Web Audio synth — every sound in the game is generated, no files.
// Ported verbatim from the 2D build.

export const Snd = {
  ctx: null,
  muted: localStorage.getItem('vr_muted') === '1',
  eng: null, engGain: null, eng2: null, tyre: null, tyreGain: null,

  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  tone(f0, f1, dur, type, vol, when = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  },

  noise(dur, vol, freq = 900) {
    if (this.muted || !this.ctx) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq; s.buffer = buf;
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    s.connect(f).connect(g).connect(this.ctx.destination); s.start();
  },

  whoosh() {
    if (this.muted || !this.ctx) return;
    const dur = 0.2, n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    const t = this.ctx.currentTime;
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3400, t + dur);
    const g = this.ctx.createGain(); g.gain.value = 0.2;
    s.connect(f).connect(g).connect(this.ctx.destination); s.start();
  },

  startEngine() {
    if (!this.ctx || this.eng) return;
    const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = 55;
    o2.type = 'square'; o2.frequency.value = 27;
    f.type = 'lowpass'; f.frequency.value = 320;
    g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g).connect(this.ctx.destination);
    o.start(); o2.start();
    this.eng = o; this.eng2 = o2; this.engGain = g; this.engFilter = f;

    // tyre squeal: looped noise squeezed into a narrow band
    const n = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, n, n), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(), bp = this.ctx.createBiquadFilter(), tg = this.ctx.createGain();
    src.buffer = buf; src.loop = true;
    bp.type = 'bandpass'; bp.frequency.value = 950; bp.Q.value = 7;
    tg.gain.value = 0;
    src.connect(bp).connect(tg).connect(this.ctx.destination); src.start();
    this.tyre = src; this.tyreBand = bp; this.tyreGain = tg;
  },
  /** rpm 0..1 within the gear, so the note climbs and drops with every shift */
  setEngine(rpm, boost = false) {
    if (!this.eng) return;
    const t = this.ctx.currentTime, f = 42 + rpm * 118 + (boost ? 18 : 0);
    this.eng.frequency.setTargetAtTime(f, t, 0.025);
    this.eng2.frequency.setTargetAtTime(f / 2, t, 0.025);
    this.engFilter.frequency.setTargetAtTime(260 + rpm * 620, t, 0.04);
    this.engGain.gain.setTargetAtTime(this.muted || rpm === 0 ? 0 : 0.035 + rpm * 0.045, t, 0.03);
  },
  /** level 0..1 */
  setTyres(level) {
    if (!this.tyre) return;
    const t = this.ctx.currentTime;
    this.tyreGain.gain.setTargetAtTime(this.muted || level < 0.2 ? 0 : level * 0.28, t, 0.05);
    this.tyreBand.frequency.setTargetAtTime(780 + level * 380, t, 0.08);
  },
  stopEngine() {
    if (this.eng) {
      try { this.eng.stop(); this.eng2.stop(); this.tyre.stop(); } catch (e) { /* already stopped */ }
      this.eng = null; this.eng2 = null; this.engGain = null; this.tyre = null; this.tyreGain = null;
    }
  },

  coin(run = 0) { const f = 1320 * 2 ** (run / 12); this.tone(f, f * 1.5, 0.09, 'triangle', 0.13); },
  shift() { this.noise(0.05, 0.1, 420); },
  scrape() { this.noise(0.3, 0.3, 2600); this.tone(190, 80, 0.14, 'square', 0.14); },
  warn() { [0, 0.18, 0.36].forEach((w) => this.tone(740, 520, 0.14, 'square', 0.12, w)); },
  levelUp() { [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.2, 'sawtooth', 0.07, i * 0.07)); },
  fever() { this.tone(180, 1800, 0.7, 'sawtooth', 0.13); [784, 988, 1175].forEach((f, i) => this.tone(f, f, 0.25, 'square', 0.07, 0.25 + i * 0.09)); },
  smash() { this.noise(0.28, 0.35, 1500); this.tone(220, 60, 0.25, 'square', 0.16); },
  nitroGo() { this.tone(280, 1400, 0.5, 'sawtooth', 0.13); },
  shield() { this.tone(500, 1000, 0.2, 'sine', 0.15); },
  tick(combo) { this.tone(560 + combo * 90, 560 + combo * 90, 0.07, 'square', 0.1); },
  mile() { this.tone(660, 660, 0.1, 'triangle', 0.14); this.tone(990, 990, 0.16, 'triangle', 0.14, 0.1); },
  crash() { this.noise(0.5, 0.55, 600); this.tone(160, 40, 0.5, 'sawtooth', 0.3); },
  count() { this.tone(440, 440, 0.12, 'square', 0.12); },
  go() { this.tone(880, 880, 0.3, 'square', 0.15); },
  best() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.14, 'triangle', 0.15, i * 0.09)); },
};
