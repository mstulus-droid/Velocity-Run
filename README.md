# Velocity Run

A night-time street racer for the browser in real 3D (Three.js). Six drivers,
one finish line, a road full of traffic. UI in Indonesian and English.

- **The title screen is split in two**: REDLINE, street racing at night, and RUMBLE, circuits with weapons. Picking a side fills the screen with its world.
- **One level is one race** (4 to 8 km, about a minute). Finish in the top three
  and the next level opens. Eight cities, two levels each, then round again, faster.
- **Not every level is the same race**: in some the last car drops out every 20 seconds,
  some are against the clock from checkpoint to checkpoint, some are a duel for money.
- **Every city has a boss**, met in its second level. Beat them and their car is yours.
  The five best cars belong to nobody and have to be saved for.
- **The same people come back**: ten regulars with their own colours remember who beat whom. The one who beats
  you most follows you around and is the one waiting in a duel. Beaten bosses return in another car.
- **Your best time is there to beat**: the gap to it shows as you drive; a level always has the same road.
- **The race of the day**: one road, one car, one leaderboard for everybody, new every day.
- **RUMBLE** (the other half of the title screen): three laps of a closed circuit, no traffic, and boxes on the road with a power in
  them: a twister, lightning, a bumper that sends cars flying, a shockwave, oil, a shield. One is carried at a time; the rivals use them too, and each can be dodged. A map shows where everybody is.
  Three circuits, each with a trick of its own: in the bay at dusk a wave sweeps the side of the sea, over Pine Valley (by day or by night, its road crosses itself on a stone bridge) a balloon drops golden boxes, and at Dragon Crater lava rocks come down on the road.
  The **cup** is all three circuits against the same five for points, in three classes; winning one opens the next. Nine golden keys are hidden on the circuits.
- **The road has surprises**: short cuts behind the barrier, road works, rain halfway.
- **Five rivals** drive through the same traffic, use nitro, make mistakes and
  spin. Lean on them, or hit them from behind with nitro to take them out.
- **Money** comes from the finishing place, coins, style and side jobs. It buys
  sixteen real cars, from a Toyota AE86 to a McLaren MCL35M, with recorded engines. The
  workshop has nine parts in five stages each (engine, turbo, gearbox, tyres,
  aerodynamics, brakes, nitro tank, frame, coin magnet); they raise a car's class from D to S.
- **Every car drives like itself**: pull, braking, coasting, steering and how the tail comes round follow from the real
  car's power, weight, tyres and driven wheels, for the rivals too. Sources in `assets/CARS.md`.
- **Looks** are for sale too: paint, finish, stripes, rims, spoiler, underglow and
  the colour of the nitro flame. Trying on is free; an option bought once fits every car.
- **Risk pays**: near misses build a combo; x8 starts OVERDRIVE. Slipstream
  flings you past. Hitting the gas right on the green light gives a perfect start.
- **Nitro is bought, and it runs out**: the first car has none. Each tank step in
  the garage adds one bottle, a bottle is one 1.8 s burst, and only near misses,
  drifts, slipstreams, jumps, takedowns and blue pickups fill them again.
- **Cars are solid**: nobody drives through anybody, weight counts, and a crash never
  closes the whole road; wrecks roll to the shoulder.
- A wreck costs time, never the race.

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
| `←` `→` / `A` `D` | Steer: a tap is a nudge, holding turns harder; full lock at once while braking |
| `W` | Gas, held down; pressed right on the green light it is a perfect start |
| `Space` | Nitro, one bottle per press |
| Mouse | Look left and right; back to where it started = ahead |
| `E` | Rumble: use the power you carry |
| `S` | Brake; brake + steer hard = drift, keep steering to hold it |
| `Space` / `Enter` | Start / retry (in the menus) |
| `P` / `Esc` | Pause |
| `M` | Mute |
| Drag, or the arrow buttons (touch) | Steer |
| Pedals (touch) | Gas (large) and brake (small), held down; let go of the gas to roll. The small round button is nitro; in the rumble the one above it is your power |

## Graphics quality

Picked from the device at boot (`tinggi` / `sedang` / `rendah`), switchable
from the pause menu, and lowered automatically if the frame rate can't
hold up during a run (`tinggi` to `sedang`, then fewer pixels). Profiles live in `src/config.js` (`QUALITY`).

## Layout

```
index.html            HUD, overlays, styles, import map, module entry
src/
  config.js           scale, camera, traffic kinds, quality profiles
  levels.js           race length, rivals' pace, prizes, difficulty curve, the eight cities (light, weather, plants)
  cars.js             the garage: price, colour, engine and character of each car; the looks for sale
  save.js             money, cars, parts and looks bought, best times, side jobs (localStorage)
  track.js            procedural track (segments with curve, height, tunnels)
  drive.js            car physics: gearbox, brakes, tyre grip, drift, barriers
  solid.js            car against car: turned boxes, momentum by weight, wrecks clear the lanes
  races.js            which kind of race a level is, the bosses, stakes, checkpoints, the race of the day
  minimap.js          the circuit from above, with a dot for everybody
  rumble.js           the rumble: the circuits, the boxes, the six powers and the way out of each, the golden spanners
  cup.js              three rumbles for points: classes, standing, prize
  ghost.js            your best run, recorded every 0.1 s, for the time gap
  daily.js            what page and server agree on for the race of the day
  dayboard.js         its panel, and the talk with the server
  rivals.js           the other five: who they are, what they say, grid, steering through traffic, spins, places
  game.js             rules + state machine
  input.js audio.js   keyboard/touch; sound played from recordings
  sounds.js           where each engine sweep (one per car, assets/audio/<id>.mp3), effect and song sits in assets/
  ui.js fx.js i18n.js DOM HUD and cards, 2D overlay effects, all copy
  icons.js            line drawings on the garage tiles
  main.js             boot + loop + quality switching
  opening.js          what follows the poster (assets/poster, originals in poster/): the Rhadzor Studio opening: when it plays, its sound, skipping it (?opening forces it)
  render/
    path.js           the visible window of track as a 3D curve; everything samples it
    road.js           asphalt (wet, reflecting), markings, barriers, ground, sea, tunnels
    sky.js            sky, sun, clouds, aurora, stars, mountains
    city.js props.js  buildings (one instanced box, facade in the shader); lamps, plants, billboards
    neon.js           lit signs, shop names and the light under the lamps, for cities with `neon`/`haze`
    vehicles.js       model loader, paint, instanced traffic, lamp glows
    tyres.js items.js smoke and skid marks; coins and pickups
    atmos.js          palette blending between cities, rain, snow, petals, fireflies, embers
    gates.js          start and finish gantries
    intro.js          what the opening looks like: the logo across a wet street, the car, its beams
    garage.js         the garage: a room of its own, and where its camera looks for each part
    rumble.js         boxes, spanners, oil, marks, bumper, bolt, twister and wave of the rumble; shards, waves and scars of every hit
    bay.js            the harbour of the bay circuit: big wheel, lighthouse, boats, and the wave over the wall
    land.js           the open country of Pine Valley and Dragon Crater: hills, gorge, river bed, lava, and the light on them
    plants.js         its trees, bushes and grass, made of cards of leaves
    wild.js           what stands there: river, fall, stone viaduct, lanterns, camps, balloons, birds; the volcano
    works.js          road works, crates and signs of the short cuts
    world.js          poses everything from game state; cameras
    renderer.js       reflection pass, HDR frame + bloom, rear-view mirror
functions/api/daily.js  the leaderboard (Cloudflare Pages Function + D1); migrations/ holds its tables
assets/               car models, recordings, music; sources and licences in CREDITS.txt
tools/                how the car models were packed (pack-real.py, simplify-real.mjs; the fire engine: pack-cars.py)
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
node tests/cars.mjs           # every car against the figures of the real one (no server needed)
npm run test:e2e              # wreck, takedown, winning, garage, losing, pause, phone framing
node tests/e2e/balance.mjs 10 6 1 2   # 10 races by bots of three skill levels: level 6, car 1, parts at 2
node tests/e2e/career.mjs regular 40 1   # the economy: a bot starts with nothing and spends what it wins over 40 races
node tests/e2e/races.mjs      # rules of every kind of race, bosses, ghost, short cuts, road works, rain
node tests/e2e/rumble.mjs 6 3 1 1   # the rumble's rules, then 6 races per bot: level 3, car 1, parts at 1 (CLASS=0..2: in a class of the cup)
node tests/e2e/opening.mjs    # the opening: played, skipped, held still, and nothing left behind
node tests/e2e/solid.mjs      # nobody inside anybody, no accident closes the road
npm run perf                  # frame time and draw calls per quality setting
npm run shots                 # writes review screenshots to tests/e2e/shots/
```

The leaderboard is tested against a local copy of the server, never the live one:

```bash
npx wrangler d1 migrations apply velocity-run --local
npx wrangler pages dev . --port 8970
node tests/e2e/daily-api.mjs   # what the server accepts and refuses
node tests/e2e/daily-race.mjs  # one whole race from button to board
```

They need Google Chrome installed (Playwright uses the `chrome` channel).
