# Velocity Run

A night-time courier racer for the browser in real 3D (Three.js). There is a
donor heart on the passenger seat; Naya, nine, is waiting for it six cities
away, and it only keeps until dawn. UI in Indonesian and English.

What pulls the player along:

- **The heart is the health bar.** A wreck does not end the run, it costs cargo
  condition; at 0 % the run is over. Medical kits and level gates give some back.
- **Risk pays.** Near misses build a combo and refill the nitro; ×8 starts
  OVERDRIVE (six seconds of smashing through traffic). Sitting in a car's
  slipstream and pulling out late flings you past it. Drifts pay too.
- **Hunters** come up from behind (watch the mirror), flash, and ram. Leave
  their line, let them run into traffic, or hit them back with nitro.
- **Car carriers** with the ramp down: drive up and fly over the traffic.
- **A route with an end**: twelve levels, 27.9 km, hospital. After a delivery the
  next night runs the same road harder. A run may start from any city reached.
- **Between runs**: coins buy workshop parts, three side jobs, ten cars.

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
  config.js           scale, camera, traffic kinds, quality profiles
  levels.js           route, difficulty curve, the six cities (light, weather, plants)
  cars.js             the garage: unlock level, colour, engine and character of each car
  save.js             money, workshop parts, side jobs, furthest city (localStorage)
  track.js            procedural track (segments with curve, height, tunnels)
  drive.js            car physics: gearbox, brakes, tyre grip, drift, barriers
  pursuit.js          the hunters: chase, wind up, ram, get baited
  game.js             rules + state machine
  input.js audio.js   keyboard/touch; sound played from recordings
  sounds.js           where each engine sweep, effect and song sits in assets/
  ui.js fx.js i18n.js DOM HUD and cards, 2D overlay effects, all copy
  main.js             boot + loop + quality switching
  render/
    path.js           the visible window of track as a 3D curve; everything samples it
    road.js           asphalt (wet, reflecting), markings, barriers, ground, sea, tunnels
    sky.js            sky, sun, clouds, aurora, stars, mountains
    city.js props.js  buildings (one instanced box, facade in the shader); lamps, plants, billboards
    vehicles.js       model loader, paint, instanced traffic, lamp glows
    tyres.js items.js smoke and skid marks; coins and pickups
    atmos.js          palette blending between cities, rain/snow/embers
    gates.js          gantries at level ends and the record; the hospital
    world.js          poses everything from game state; cameras
    renderer.js       reflection pass, HDR frame + bloom, rear-view mirror
assets/               car models, recordings, music; sources and licences in CREDITS.txt
tools/                how the car models were packed (pack-cars.py, simplify.mjs)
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
npm run test:e2e              # wreck, game over, workshop, pause, the ending, phone framing
node tests/e2e/balance.mjs 10 2   # 10 runs by bots of three skill levels, from city 2
npm run perf                  # frame time and draw calls per quality setting
npm run shots                 # writes review screenshots to tests/e2e/shots/
```

They need Google Chrome installed (Playwright uses the `chrome` channel).
