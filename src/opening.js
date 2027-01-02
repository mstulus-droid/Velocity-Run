// The Rhadzor Studio opening: when it plays, its clock, its sound, and the way out
// of it. What it looks like is render/intro.js.
//
// index.html covers the page with the poster while it loads and decides whether there is an opening
// at all (test drivers go straight to the game). The tap on Start lets the browser
// make sound; any tap or key after that skips. `?opening` forces it, and then
// __vr.opening.freeze(seconds) holds one moment for a picture.

import { clamp } from './config.js';
import { ZONES } from './levels.js';
import { G } from './game.js';
import { Snd } from './audio.js';
import { $ } from './i18n.js';
import { Intro, AT, LENGTH } from './render/intro.js';

const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
const FILES = 30;                      // models and textures the opening waits for, about
const STILL = 5;                       // the moment shown to those who asked for less motion

export class Opening {
  constructor(world, R, done) {
    Object.assign(this, { world, R, done, cover: $('opening'), state: 'loading', clock: 0, still: 0 });      // → waiting → playing → over
    this.scene = world.intro = new Intro(world);
    this.scene.lay(ZONES.find((z) => z.weather === 'rain'));
    this.key = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) this.press();
    };
    addEventListener('keydown', this.key, true);
    this.cover.onclick = () => this.press();
    this.prepare().catch((e) => { console.warn('opening skipped', e); this.finish(); });
  }
  bar(k) { this.cover.dataset.going = 1; this.cover.style.setProperty('--load', 0.4 + 0.6 * k); }      // the first 0.4 were the files, in index.html

  /** Everything loaded and every kind of moment drawn once, so that nothing is built in the middle of it. */
  async prepare() {
    const { world, R, scene } = this;
    this.bar(0.15);
    world.update(0, 0);
    for (let had = 0, since = Date.now(); !scene.ready; await rest(100)) {
      const n = performance.getEntriesByType('resource').filter((e) => e.name.includes('/assets/cars/')).length;
      if (n > had) { had = n; since = Date.now(); this.bar(0.15 + 0.35 * Math.min(1, n / FILES)); }
      if (Date.now() - since > 30000) throw new Error('the cars did not arrive');
    }
    world.update(0, 0);
    this.bar(0.55); await R.prepare();
    for (const [i, t] of [1.7, 2.9, 4.8, 5.9, 7.5, 0].entries()) {
      if (this.state === 'over') return;
      scene.t = t; this.draw(0); this.bar(0.75 + 0.05 * i); await rest(0);
    }
    this.state = 'waiting'; this.cover.classList.add('ready');
    Snd.ensure();                      // fetches and decodes; silent until the tap
    if (!this.forced && navigator.userActivation?.hasBeenActive) this.press();
  }
  get forced() { return new URLSearchParams(location.search).has('opening'); }

  press() {
    if (this.state === 'playing') this.finish();
    else if (this.state === 'waiting') this.play();
  }
  play() {
    Snd.ensure(); Snd.startEngine();
    this.state = 'playing'; this.cover.classList.add('on');
    this.scene.t = this.R.calm ? STILL : 0;
    this.cues = this.R.calm ? [[STILL, () => Snd.say('studio')]] : score();
  }

  /** One frame, from the game's loop. */
  frame(dt) {
    if (this.state === 'loading' || this.state === 'waiting') return;      // the poster hides it
    if (this.state === 'playing') {
      const s = this.scene, t = this.R.calm ? STILL : (s.t += dt);
      while (this.cues.length && this.cues[0][0] <= t) this.cues.shift()[1]();
      if (this.R.calm ? (this.still += dt) > 2.8 : t >= LENGTH) { this.finish(); return; }
      if (!this.R.calm) engine(t);
      this.cover.style.setProperty('--dark', clamp((t - AT.out) / (LENGTH - AT.out - 0.05), 0, 1));
    }
    this.draw(this.state === 'frozen' ? 0 : dt);
  }
  draw(dt) {
    this.clock += dt; this.world.update(dt, this.clock);
    this.R.setWarp(this.world.warp); this.R.render(this.world);
  }

  /** Hold one moment still, played up to without drawing so that its smoke is there. */
  freeze(t) {
    this.state = 'frozen'; this.cover.classList.add('on');
    for (this.scene.t = Math.max(0, t - 1.5); this.scene.t < t; this.scene.t += 1 / 60) { this.clock += 1 / 60; this.world.update(1 / 60, this.clock); }
    this.scene.t = t; this.draw(0);
  }

  finish() {
    if (this.state === 'over') return;
    this.state = 'over'; removeEventListener('keydown', this.key, true);
    this.cover.style.setProperty('--dark', 1); this.cover.classList.add('on');
    this.world.intro = null; this.scene.dispose();
    this.done();
    // the title screen draws a few frames behind the dark before it opens
    this.cover.style.pointerEvents = 'none';
    setTimeout(() => { this.cover.animate({ opacity: [1, 0] }, { duration: 550, easing: 'ease-out', fill: 'forwards' }).onfinish = () => this.cover.remove(); }, 120);
  }
}

/** [seconds, what is heard], in order. */
function score() {
  return [
    [AT.slide - 0.25, () => { Snd.overrun(); }],
    [AT.name - 0.35, () => Snd.play('tick', 0.5, 0.7)],
    [AT.name, () => { Snd.play('tick', 0.7, 0.55); Snd.play('boom', 0.35, 0.7); Snd.say('studio'); }],
    ...AT.pack.map((at, i) => [at - 0.5, () => { Snd.take('pass', 0.95, -0.55); if (i === 1) Snd.play('horn1', 0.25, 1, -0.5, 0.35); }]),
    [AT.go, () => Snd.take('shift', 0.5)],
    [AT.nitro, () => Snd.nitroGo()],
    [AT.nitro + 0.6, () => Snd.take('shift', 0.4)],
  ].sort((a, b) => a[0] - b[0]);
}
/** Rain, tyres and the player's own engine: coming, sliding, waiting, going. */
function engine(t) {
  const go = t - AT.go, near = t < 2.4 ? clamp(t / 2.4, 0, 1) ** 2 : go < 0.6 ? 1 : clamp(1 - (go - 0.6) / 1.3, 0.15, 1);
  const rpm = t < 2.4 ? 0.72 + 0.2 * (t / 2.4) : t < 3.6 ? 0.75 - 0.3 * (t - 2.4) : go < -1.3 ? 0.2 : go < 0 ? 0.25 + 0.5 * Math.abs(Math.sin((go + 1.3) * 4.8)) : 0.6 + 0.4 * ((go * 1.5) % 1);
  const load = (t > 2.4 && t < 3.3) || (t > 3.6 && go < -1.3) ? 0.15 : 1;
  if (Snd.eng) Snd.eng.bend = t < 2.4 ? 1.05 : go > 0.7 ? 0.94 : 1;
  Snd.eng?.set(clamp((rpm - 0.18) / 0.82, 0, 1), load, (0.45 + 0.4 * rpm) * near * (0.6 + 0.4 * load), 1400 + 9000 * near * rpm);
  Snd.setTyres(t > AT.slide && t < 3.75 ? 0.95 : go > 0 && go < 0.5 ? 0.8 : 0, 0, 0);
  Snd.setRain(1); Snd.bed('city', 0.2);
}
