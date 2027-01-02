// Velocity Run — entry point. Wires input, UI, the game loop and the renderer.

import { QUALITY, QUALITY_ORDER } from './config.js';
import { buildTrack, track } from './track.js';
import { Snd } from './audio.js';
import { $, t, applyLang, setLang } from './i18n.js';
import { initInput, input } from './input.js';
import * as FX from './fx.js';
import * as UI from './ui.js';
import { buyPart, buyCar, buyLook, wear, statsOf, save, store } from './save.js';
import { CARS } from './cars.js';
import { G, ST, update, newGame, toMenu, setScene, setCar, setLevel, showDaily, pauseGame, resumeGame } from './game.js';
import { act } from './attract.js';
import { openDay, beginRun, sendAgain, currentDaily } from './dayboard.js';
import { Renderer } from './render/renderer.js';
import { World } from './render/world.js';
import { dailyRace } from './races.js';
import { rumbleRace } from './rumble.js';
import { cupRace, picked } from './cup.js';
import { Opening } from './opening.js';

/* ---------- quality: pick once from the device, drop if the frame rate says so ---------- */
function detectQuality() {
  const saved = localStorage.getItem('vr_quality');
  if (saved && QUALITY[saved]) return saved;
  if (localStorage.getItem('vr_slow')) return 'rendah';            // even fewer pixels were not enough last time
  const touch = 'ontouchstart' in window;
  const small = Math.min(screen.width, screen.height) < 820;
  const weak = (navigator.hardwareConcurrency || 8) <= 4;
  if (touch && small) return weak ? 'rendah' : 'sedang';
  return weak ? 'sedang' : 'tinggi';
}
let qualityKey = detectQuality();

/* ---------- boot ---------- */
const gameCanvas = $('game');
const fxCanvas = $('fx');
buildTrack({ cuts: true, works: true });
const R = new Renderer(gameCanvas, qualityKey);
const world = new World(R, QUALITY[qualityKey]);
FX.initFx(fxCanvas);
FX.setProjector((z, x) => world.project(z, x));

addEventListener('resize', () => { R.resize(); FX.resizeFx(); });

function toggleMute() {
  Snd.setMuted(!Snd.muted);
  $('btnMute').textContent = Snd.muted ? '✕' : '♪';
}
$('btnMute').textContent = Snd.muted ? '✕' : '♪';

/* On a phone the race fills the screen, without the address bar. Browsers allow it only from a tap. */
const touch = matchMedia('(hover:none),(pointer:coarse)').matches;
function goFull() {
  const page = document.documentElement;
  if (!touch || document.fullscreenElement || !page.requestFullscreen) return;
  page.requestFullscreen({ navigationUI: 'hide' }).catch((e) => console.warn('fullscreen', e.message));
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) pauseGame(); });      // the back gesture leaves it

/** Off again: another rumble after a rumble or on its side of the title screen, else the race of the level. */
const again = () => newGame((G.state === ST.OVER ? G.race.mode === 'rumble' : G.side === 'rumble') ? picked(G.bestLevel, save.rum, true) : undefined);
const start = () => { goFull(); Snd.ensure(); again(); };
const isOn = (id) => $(id).classList.contains('on'), busy = () => isOn('shopOv') || isOn('dayOv');
initInput({
  canvas: fxCanvas,
  onStart: () => {
    if ((G.state !== ST.MENU && G.state !== ST.OVER) || busy()) return;
    if (G.state === ST.MENU && G.side === 'home') turnTo(document.activeElement === $('sideRumble') ? 'rumble' : 'race');
    else if (!turning) again();
  },
  onTogglePause: () => { if (busy()) toMenu(G.side); else G.state === ST.PAUSE ? resumeGame() : pauseGame(); },
  onToggleMute: toggleMute,
});

for (const id of ['btnPlay', 'btnRetry', 'rumStart']) $(id).onclick = start;

/* ---------- the two sides of the title screen ----------
   A still of the other world opens over the running one; behind it the track is
   rebuilt, then the still fades. */
let turning = 0;
function turnTo(side) {
  if (G.side === side || turning) return;
  Snd.ensure(); if (side === 'race') Snd.rev(); else Snd.thunder(0.5, 0);
  UI.turnMenu(side);
  turning = setTimeout(() => {
    turning = 0;
    if (G.state !== ST.MENU || busy()) { G.side = side; return; }      // something else was opened meanwhile; closing it leads to this side
    setScene(side);
  }, UI.TURN);
}
$('sideRace').onclick = () => turnTo('race');
$('sideRumble').onclick = () => turnTo('rumble');
UI.onPickRumble((i) => { save.rum = i; store(); setScene('rumble'); });
addEventListener('keydown', (e) => {
  if (G.state === ST.MENU && !busy() && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) turnTo(e.code === 'ArrowLeft' ? 'race' : 'rumble');
});
addEventListener('pointerdown', (e) => { if (!$('setup').contains(e.target)) $('setup').open = false; });
$('btnNext').onclick = () => { setLevel(G.level + 1); start(); };
for (const id of ['btnMenu', 'btnQuit']) $(id).onclick = () => toMenu();
$('btnPrev').onclick = () => setLevel(G.level - 1);
$('btnUp').onclick = () => setLevel(G.level + 1);
$('btnResume').onclick = () => { goFull(); resumeGame(); };
$('btnPause').onclick = pauseGame;
$('btnMute').onclick = toggleMute;
$('credits').href = new URL('../assets/CREDITS.txt', import.meta.url);      // asked for by the CC BY recordings and models
// the graphics driver can drop the picture; three.js brings it back, the race waits
gameCanvas.addEventListener('webglcontextlost', pauseGame);
gameCanvas.addEventListener('webglcontextrestored', () => { world.envT = 4; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

/* ---------- garage ---------- */
function openShop() {
  if (G.state !== ST.MENU) toMenu();
  Snd.ensure();
  UI.shopTab('cars', G);
  UI.show('menu', false); UI.show('shopOv', true);
}
$('btnShop').onclick = $('btnOverShop').onclick = openShop;
$('btnShopClose').onclick = $('btnDayClose').onclick = () => toMenu(G.side);

// dragging beside the panels turns the car round
let finger = null, from = null;
$('shopOv').addEventListener('pointerdown', (e) => { if (e.target === $('shopOv')) { finger = e.pointerId; from = e; } });
addEventListener('pointermove', (e) => { if (e.pointerId === finger) { world.garage.turn(e.clientX - from.clientX, e.clientY - from.clientY); from = e; } });
// else Chrome takes a quick swipe for scrolling and swallows the tap that follows
$('shopOv').addEventListener('touchmove', (e) => { if (e.target === $('shopOv')) e.preventDefault(); }, { passive: false });
for (const end of ['pointerup', 'pointercancel']) addEventListener(end, (e) => { if (e.pointerId === finger) finger = null; });

/* ---------- the race of the day ---------- */
function daily() {
  showDaily(currentDaily());
  UI.show('menu', false);
  openDay(G, null, daily);
}
$('btnDaily').onclick = () => { Snd.ensure(); daily(); };
$('dayStart').onclick = () => { if (beginRun()) { goFull(); Snd.ensure(); newGame(currentDaily()); } };
$('dayAgain').onclick = sendAgain;

UI.buildShop({
  onCar: (i) => { setCar(i); Snd.ensure(); Snd.rev(); },
  onPick: (name) => { world.garage.show(name); UI.showCars(G); },
  onBuy: (id) => { if (buyPart(id)) { G.stats = statsOf(CARS[G.car]); Snd.cash(true); UI.showCars(G); } },
  onLook: (kind, i) => { wear(CARS[G.car], kind, i); world.dress(); Snd.tryOn(kind); UI.showCars(G); },
});
$('btnBuyLook').onclick = () => { if (buyLook(CARS[G.car])) { world.dress(); Snd.cash(true); UI.showCars(G); } };
$('btnBuyCar').onclick = () => { if (buyCar(CARS[G.car])) { Snd.cash(); setCar(G.car); Snd.rev(); } };

/* ---------- language, music, graphics ---------- */
const quality = { tinggi: 'gfxHigh', sedang: 'gfxMid', rendah: 'gfxLow' };
function refreshLabels() {
  $('btnQuality').textContent = t('graphics') + ': ' + t(quality[qualityKey]);
  document.querySelectorAll('.btnSteer').forEach((b) => { b.textContent = t('steering') + ': ' + t(input.arrows ? 'arrows' : 'drag'); });
  document.body.classList.toggle('arrows', input.arrows);
  document.querySelectorAll('.btnMusic').forEach((b) => { b.textContent = t('music') + ': ' + t(Snd.musicOff ? 'off' : 'on'); });
}
const switchLang = (l) => { setLang(l); refreshLabels(); UI.showMenu(G); };
$('langId').onclick = () => switchLang('id');
$('langEn').onclick = () => switchLang('en');
document.querySelectorAll('.btnMusic').forEach((b) => { b.onclick = () => { Snd.setMusicOff(!Snd.musicOff); Snd.ensure(); refreshLabels(); }; });

document.querySelectorAll('.btnSteer').forEach((b) => {
  b.onclick = () => { input.arrows = !input.arrows; localStorage.setItem('vr_steer', input.arrows ? 'panah' : 'geser'); refreshLabels(); };
});

function applyQuality(key, remember) {
  qualityKey = key;
  R.setQuality(key);
  world.setQuality(QUALITY[key]);
  if (remember) { localStorage.setItem('vr_quality', key); R.prepare(); }
  refreshLabels();
}
$('btnQuality').onclick = () => {
  const i = QUALITY_ORDER.indexOf(qualityKey);
  applyQuality(QUALITY_ORDER[(i + 1) % QUALITY_ORDER.length], true);
};

/* ---------- loop ---------- */
let last = performance.now();
let slowFrames = 0;
const chosen = localStorage.getItem('vr_quality') !== null;      // the player picked a setting: leave it alone
function loop(now) {
  requestAnimationFrame(loop);
  // rAF timestamps can precede the performance.now() taken at boot, so clamp
  // both ends: never negative, never a giant catch-up step after a tab switch.
  let dt = (now - last) / 1000;
  const rawDt = dt;
  last = now;
  if (dt < 0) dt = 0;
  if (dt > 0.05) dt = 0.05;
  if (opening) { opening.frame(dt); return; }
  if (G.state !== ST.PAUSE) update(dt);
  if (G.state === ST.MENU) act(G, dt);      // the drive behind the title screen
  world.showroom = isOn('dayOv') && G.state === ST.MENU;
  world.park(isOn('shopOv'));
  world.update(G.state === ST.PAUSE ? 0 : dt, G.t, world.inGarage ? UI.shopView() : null);
  R.setWarp(world.warp);
  R.render(world);
  FX.drawFx({ countdown: G.state === ST.COUNT ? G.countT : 0, names: world.names() });

  // Auto-downgrade: a sustained stretch under ~38 fps while actually racing
  // steps the picture down (never up — flapping looks worse than low). Only in
  // ways that rebuild no shaders: going to `rendah` froze the race for 8 seconds.
  if (!chosen && G.state === ST.PLAY) {
    if (rawDt > 0.026) slowFrames++; else slowFrames = Math.max(0, slowFrames - 2);
    if (slowFrames > 120) {
      if (qualityKey === 'tinggi') applyQuality('sedang', false);
      else if (R.scale > 0.6) R.setScale(R.scale * 0.8);
      else if (qualityKey === 'sedang') localStorage.setItem('vr_slow', '1');
      slowFrames = 0;
    }
  }
}

applyLang();
refreshLabels();
const title = () => { toMenu('home'); world.update(0, 0); };
// index.html has taken the cover away where there is no opening
let opening = null;
if ($('opening')) opening = new Opening(world, R, () => { opening = null; buildTrack({ cuts: true, works: true }); title(); });
else { title(); R.prepare(); }         // also what is out of sight, or the first pickup stops the race for a moment
requestAnimationFrame(loop);

// exposed for the e2e scripts
window.__vr = { opening, goFull, G, ST, newGame, setLevel, setScene, setCar, dailyRace, rumbleRace, cupRace, toMenu, update, input, world, renderer: R, track, save, cars: CARS, Snd };
