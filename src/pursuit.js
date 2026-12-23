// The hunters: somebody else wants the heart. One black car at a time comes up
// from behind, tucks in, shows its intention, and rams.
//
//   chase  closing in from behind, weaving through the traffic you just passed
//   wind   right on the bumper, lights flashing: about a second to leave its line
//   ram    straight ahead at full tilt, it cannot steer any more
//   front  missed: it is ahead of you now, and open to being hit with nitro
//   drop   falls back past you to try again
//   down   wrecked
//
// `gap` is how far behind the player it is, centre to centre, in game units;
// negative = ahead. Bumpers touch at about BUMP.

import { clamp, rnd } from './config.js';

const BUMP = 870;
const TAIL = 1500;
const LOST = 11500;           // this far back it gives up

export const newHunt = () => ({ gap: 5000, x: rnd(-0.6, 0.6), v: 0, state: 'chase', t: 0, age: 0, yaw: 0, spin: 0, lock: 0, hits: 0, flash: false, into: null });

export function wreck(h) {
  h.state = 'down'; h.t = 0; h.flash = false;
  h.spin = rnd(5, 8) * (Math.random() < 0.5 ? -1 : 1);
}

/**
 * Advance the hunter. `traffic` is [{dz, x, halfW, car}] around the player.
 * Returns an event or null: 'wind', 'hit', 'miss', 'baited' (it drove into
 * traffic, see h.into), 'smashed' (you hit it with nitro), 'bumped', 'lost'
 * (shaken off) or 'gone' (the wreck is out of sight).
 */
export function updateHunt(h, G, traffic, dt) {
  const cruise = G.diff.speed;
  h.age += dt; h.t += dt;
  h.flash = h.state === 'wind' || h.state === 'ram';

  if (h.state === 'down') {
    h.v *= Math.exp(-dt * 1.4);
    h.yaw += h.spin * dt; h.spin *= Math.exp(-dt * 1.6);
    h.gap += (G.speed - h.v) * dt;
    return h.gap > LOST ? 'gone' : null;
  }

  let want = cruise * G.diff.huntSpeed, aim = h.x, rate = 1.15, pull = 1.8, event = null;
  if (h.state === 'chase') {
    // it always has a little more engine than you; nitro only buys time, traffic is what shakes it off
    want = Math.max(want, G.speed + (G.boosting ? 150 : 1300));
    if (h.gap < 3200) want = Math.min(want, G.speed + (h.gap - TAIL) * 1.6);
    aim = clamp(G.playerX, -1, 1);
    // thread through whatever is in the way: the line that stays clear longest
    const ahead = traffic.filter((c) => c.dz > -h.gap - 500 && c.dz + h.gap < 8000);
    let least = Infinity; const at = clamp(G.playerX, -1, 1);
    for (let x = -1; x <= 1.01; x += 0.1) {
      let cost = Math.abs(x - h.x) * 0.5 + Math.abs(x - at) * 0.4;
      for (const c of ahead) {
        const t = Math.max(c.dz + h.gap - 700, 0) / Math.max(h.v - c.car.speed, 800);          // when it gets there
        const mine = h.x + clamp(x - h.x, -1.7 * t, 1.7 * t);
        if (Math.abs(c.x - mine) < c.halfW + 0.33) cost += 3 / (t + 0.3);
      }
      if (cost < least) { least = cost; aim = x; }
    }
    rate = 1.7;
    // no way through yet: it lifts off rather than wreck itself, and only loses its head once it attacks
    for (const c of ahead) if (c.dz < -600 && Math.abs(c.x - h.x) < 0.6 && !c.car.oncoming) {   // drivers you already passed get out of its way
      c.car.yieldT = 0.5; c.car.signal = 0; c.car.changeT = 3;
      c.car.tx = clamp(c.x + (c.x > h.x || c.x < -0.6 ? 0.66 : -0.66), -0.66, 0.66);
    }
    for (const c of ahead) if (c.dz + h.gap > 0 && c.dz + h.gap < 1300 && Math.abs(c.x - h.x) < c.halfW + 0.3) { want = Math.min(want, Math.max(c.car.speed, 0) * 0.96); pull = 7; }
    if (h.gap < TAIL * 1.25 && h.t > 1.2 && !G.air) { h.state = 'wind'; h.t = 0; event = 'wind'; }
    if (h.gap > LOST) return 'lost';
  } else if (h.state === 'wind') {
    want = G.speed + (h.gap - TAIL) * 2; pull = 5;
    const left = G.diff.huntWind - h.t;
    if (left > 0.22) { aim = h.lock = G.playerX; rate = 1.5; } else aim = h.lock;
    if (left <= 0) { h.state = 'ram'; h.t = 0; h.v = G.speed + 2600; }
    if (h.gap > TAIL * 2.4) { h.state = 'chase'; h.t = 0; }      // outrun it with nitro
  } else if (h.state === 'ram') {
    want = G.speed + 5200; pull = 6; aim = h.lock; rate = 0.5;
    if (Math.abs(h.gap) < BUMP && Math.abs(h.x - G.playerX) < 0.5 && !G.air) {
      h.state = 'chase'; h.t = -1.5; h.hits++;
      h.gap = Math.max(h.gap, BUMP); h.v = G.speed * 0.72;
      return 'hit';
    }
    if (h.gap < -BUMP * 1.7) { h.state = 'front'; h.t = 0; event = 'miss'; }
  } else if (h.state === 'front') {
    want = G.speed * (h.gap < -2600 ? 0.9 : 1.02); pull = 3;
    if (h.t > 2.6) { h.state = 'drop'; h.t = 0; }
  } else {                                                        // drop
    want = G.speed * 0.72; pull = 3;
    aim = G.playerX + (G.playerX > 0 ? -0.75 : 0.75); rate = 1.6;
    if (h.gap > TAIL) { h.state = 'chase'; h.t = -0.6; }
  }
  h.v += (want - h.v) * Math.min(1, dt * pull);
  h.gap += (G.speed - h.v) * dt;
  const dx = clamp(aim - h.x, -rate * dt, rate * dt);
  h.x += dx;
  h.yaw += ((dt > 0 ? dx / dt : 0) * 0.12 - h.yaw) * Math.min(1, dt * 8);

  /* it meets traffic */
  if (h.state !== 'chase') for (const c of traffic) {
    if (Math.abs(c.dz + h.gap) < 620 && Math.abs(c.x - h.x) < c.halfW + 0.22) { wreck(h); h.into = c.car; return 'baited'; }
  }
  /* it meets the player's nose */
  if (h.state === 'front' && h.gap > -BUMP * 1.05 && h.gap < 0 && Math.abs(h.x - G.playerX) < 0.52) {
    if (G.boosting) { wreck(h); h.v = G.speed * 1.1; return 'smashed'; }
    h.state = 'drop'; h.t = 0;
    return 'bumped';
  }
  return event;
}
