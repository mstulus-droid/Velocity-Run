# Velocity Run

Synthwave endless racer for the browser, now in real 3D (Three.js). Weave
through traffic at 300+ km/h, chain near-miss combos, charge the nitro and hold
the throttle for as long as you last. UI in Indonesian and English.

Difficulty climbs slowly through endless levels: each gate raises the speed and
the traffic a little, and new hazards join along the way (lane changers from
level 2, trucks 3, side-by-side pairs 4, wrong-way drivers 6). The look changes
every two levels. A ×8 combo starts OVERDRIVE: six seconds of free nitro in
which you smash through traffic. Reaching a level for the first time unlocks a
car; there are ten, each with its own model and its own recorded engine (V6,
V8, V10, W12, V12 and more, see `src/cars.js`).

The world is a real road mesh with hills and bends,
a neon city either side, lamp posts, palms and billboards, low-poly cars with
lit tail lights, a striped synth sun over a mountain horizon, and bloom.

## Run it

No build step is required. The folder is a self-contained static site (three.js
is vendored in `vendor/` and wired up with an import map), so any static file
server pointed at the project root works — `Buka Aplikasi Lokal.bat` does
exactly that with Python on port 8950.

```bash
npm run serve        # same thing via node, http://localhost:8950
```

Development with hot reload, and an optional minified production build:

```bash
npm install
npm run dev          # vite, http://localhost:8950
npm run build        # outputs dist/
npm run preview      # serves the build on http://localhost:8951
```

## Controls

| Input | Action |
| --- | --- |
| `←` `→` / `A` `D` | Steer |
| `Shift` / `↑` / `W` | Nitro |
| `↓` / `S` | Brake; brake + steer hard = drift, keep steering to hold it |
| `Space` / `Enter` | Start / retry |
| `P` / `Esc` | Pause |
| `M` | Mute |
| Drag (touch) | Steer; round buttons are nitro and brake |

## Graphics quality

Picked from the device at boot (`tinggi` / `sedang` / `rendah`), switchable
from the pause menu, and dropped one step automatically if the frame rate can't
hold up during a run. Profiles live in `src/config.js` (`QUALITY`).

## Layout

```
index.html            HUD, overlays, styles, import map, module entry
src/
  config.js           tuning: gameplay constants (unchanged), render scale, camera, palette, quality
  drive.js            car physics: gearbox, brakes, tyre grip, drift
  levels.js           level length, difficulty curve, zone palettes
  cars.js             the garage: unlock level, colour and engine of each car
  track.js            procedural track (segments with curve + height)
  game.js             rules + state machine
  input.js audio.js   keyboard/touch; sound played from recordings
  sounds.js           where each engine loop and effect sits in assets/audio/*.mp3
  ui.js fx.js i18n.js DOM HUD, 2D overlay effects (sparks, pops, countdown), copy
  main.js             boot + loop + quality switching
  render/
    path.js           the visible window of track as a 3D curve; everything samples it
    road.js           road + ground meshes rebuilt from the path each frame
    sky.js            dome, sun, stars, mountain ridges (camera-following backdrop)
    city.js           instanced neon buildings
    props.js          lamp posts, palms, billboards
    vehicles.js       traffic geometry, materials, and the loader for assets/cars/*.bin
    atmos.js          zone palette blending, rain/snow/embers, speed lines
    tyres.js          tyre smoke and skid marks (kept in track coordinates)
    gates.js          neon arches: next level, distance record
    items.js          coins and pickups
    world.js          poses everything from game state; chase camera
    renderer.js       WebGL renderer + bloom
assets/audio, cars    engine loops, sound effects, car models; sources and licences in CREDITS.txt
vendor/               three.module.js + the post-processing addons used
tests/e2e/            playthrough smoke test and screenshot capture (Playwright)
```

Two coordinate systems meet in `config.js`: gameplay runs in the original 2D
units; the renderer stretches the z axis (`Z_STRETCH`) and tames hills
(`Y_SCALE`) so the world reads well in perspective, and draws traffic slightly
ahead of its logical spot so bumpers touch exactly when the crash triggers.

## Tests

```bash
npm run serve                 # in one terminal
npm run test:e2e              # boot, race, crash, game over, retry, pause, phone framing
node tests/e2e/balance.mjs    # bots of three skill levels: how far does each get?
npm run shots                 # writes review screenshots to tests/e2e/shots/
```

Both need Google Chrome installed (Playwright uses the `chrome` channel).
