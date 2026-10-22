// Wander: Sprig's default behaviour, following Desktop Goose's rules (read
// from its code).
//
// He picks a spot anywhere on the screen, but no further than 1 to 6
// seconds' walk away, and walks straight at it at full speed. Within 12 px he
// stops dead and pauses for 1 to 2 seconds (now and then a longer 4 to 8),
// shuffling the last few px onto the exact spot. Then the next spot. Because
// far spots get cut short along the line, his walks are long and straight
// and drift toward the middle of the screen.
//
// After 25 to 45 seconds of this (20 the first time) he is done, even mid
// walk, and the page gives him something else to do from his deck of antics.
//
// Tasks share one shape: start() returns a fresh state object, run() is
// called every fixed step and returns "running" or "done".

import { settle, setGear, WALK_SPEED } from "./steering.js";

export const LEG_MIN = 1; // seconds of walking a spot can be away
export const LEG_MAX = 6;
export const PAUSE_MIN = 1; // seconds
export const PAUSE_MAX = 2;
export const LONG_PAUSE_CHANCE = 0.2;
export const LONG_PAUSE_MIN = 4;
export const LONG_PAUSE_MAX = 8;
export const ARRIVE_RADIUS = 12; // px. This close, he stops dead.
export const SHUFFLE_SPEED = 6; // px per second while shuffling onto the exact spot
export const MIN_HOP = 30; // px. Shorter walks look like twitching.
export const EDGE_MARGIN = 12; // px. Spots stay this far inside the box.
export const WANDER_MIN = 25; // seconds before he moves on to an antic
export const WANDER_MAX = 45;
export const FIRST_WANDER = 20;

const rand = (min, max) => min + Math.random() * (max - min);

// A spot anywhere in `bounds` (the box his feet may stand in), pulled in
// along the line if it is more than `legTime` seconds' walk away.
export function pickTarget(pet, bounds, legTime) {
  const reach = WALK_SPEED * legTime;
  const m = EDGE_MARGIN;
  for (let tries = 0; tries < 20; tries++) {
    let x = rand(bounds.left + m, bounds.right - m);
    let y = rand(bounds.top + m, bounds.bottom - m);
    const dx = x - pet.pos.x;
    const dy = y - pet.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist < MIN_HOP) continue;
    if (dist > reach) {
      x = pet.pos.x + (dx / dist) * reach;
      y = pet.pos.y + (dy / dist) * reach;
    }
    return { x, y };
  }
  return { x: rand(bounds.left + m, bounds.right - m), y: rand(bounds.top + m, bounds.bottom - m) };
}

function startPause(pet, s) {
  // Stop dead, then shuffle slowly onto the exact spot during the pause.
  pet.vel.x = 0;
  pet.vel.y = 0;
  pet.speed = SHUFFLE_SPEED;
  pet.brake = true;
  s.phase = "pause";
  s.timer = Math.random() < LONG_PAUSE_CHANCE ? rand(LONG_PAUSE_MIN, LONG_PAUSE_MAX) : rand(PAUSE_MIN, PAUSE_MAX);
}

function startWalk(pet, s, bounds) {
  setGear(pet, "walk");
  pet.brake = false;
  pet.target = pickTarget(pet, bounds, rand(LEG_MIN, LEG_MAX));
  s.phase = "walk";
}

let firstWander = true;

export const wander = {
  id: "wander",

  // opts.carryOn: keep walking to the target he already has (after zoomies)
  // instead of standing still first.
  start(pet, bounds, view, opts = {}) {
    pet.anim = "walk";
    pet.lookAt = null;
    setGear(pet, "walk");
    const s = { phase: "pause", timer: 0, left: firstWander ? FIRST_WANDER : rand(WANDER_MIN, WANDER_MAX) };
    firstWander = false;
    if (opts.carryOn) {
      pet.brake = false;
      s.phase = "walk";
    } else {
      settle(pet);
      startPause(pet, s);
      s.timer *= 0.5; // a short moment before the first walk
    }
    return s;
  },

  run(pet, s, dt, bounds) {
    s.left -= dt;
    if (s.left <= 0) return "done";

    if (s.phase === "pause") {
      s.timer -= dt;
      if (s.timer <= 0) startWalk(pet, s, bounds);
      return "running";
    }

    // Walking: full speed until he's there, then a dead stop.
    if (Math.hypot(pet.target.x - pet.pos.x, pet.target.y - pet.pos.y) < ARRIVE_RADIUS) startPause(pet, s);
    return "running";
  },
};

// For tests: make the next wander count as the first one again.
export function resetWander() {
  firstWander = true;
}
