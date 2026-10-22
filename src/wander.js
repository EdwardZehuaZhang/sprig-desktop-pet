// Wander: Sprig's calm default behaviour.
//
// He picks a random spot, walks toward it for one leg of 2 to 6 seconds,
// then pauses for 2 to 6 seconds before choosing the next spot. If a leg
// runs out of time before he gets there, he eases to a stop where he is
// rather than freezing mid-stride.
//
// Tasks share one shape so a task deck can be added later: start() returns
// a fresh state object, run() is called every fixed step and returns
// "running" or "done".

import { settle } from "./steering.js";

export const LEG_MIN = 2; // seconds
export const LEG_MAX = 6;
export const PAUSE_MIN = 2;
export const PAUSE_MAX = 6;
export const ARRIVE_RADIUS = 3; // px. This close counts as there.
export const BRAKE_DISTANCE = 20; // px ahead to aim for when a leg times out
export const MIN_HOP = 40; // px. Shorter walks look like twitching.
export const EDGE_MARGIN = 12; // px. Targets stay this far inside the box, since he can curve a little past a target as he turns.

const rand = (min, max) => min + Math.random() * (max - min);

// A random spot he can reach within this leg, kept inside the screen.
// `bounds` is the box his feet may stand in.
export function pickTarget(pet, bounds, legTime) {
  const reach = Math.max(MIN_HOP + 1, pet.speed * legTime);
  for (let tries = 0; tries < 20; tries++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = rand(MIN_HOP, reach);
    const x = pet.pos.x + Math.cos(angle) * dist;
    const y = pet.pos.y + Math.sin(angle) * dist;
    const m = EDGE_MARGIN;
    if (x >= bounds.left + m && x <= bounds.right - m && y >= bounds.top + m && y <= bounds.bottom - m) {
      return { x, y };
    }
  }
  // Stuck in a corner: head somewhere random on screen instead.
  return {
    x: rand(bounds.left + EDGE_MARGIN, bounds.right - EDGE_MARGIN),
    y: rand(bounds.top + EDGE_MARGIN, bounds.bottom - EDGE_MARGIN),
  };
}

export const wander = {
  id: "wander",

  start(pet) {
    settle(pet);
    pet.anim = "walk";
    pet.lookAt = null;
    // Stand still for a moment first so he doesn't bolt the instant he appears.
    return { phase: "pause", timer: rand(PAUSE_MIN, PAUSE_MAX) * 0.5, braking: false };
  },

  run(pet, s, dt, bounds) {
    s.timer -= dt;

    if (s.phase === "pause") {
      if (s.timer <= 0) {
        const leg = rand(LEG_MIN, LEG_MAX);
        pet.target = pickTarget(pet, bounds, leg);
        s.phase = "walk";
        s.timer = leg;
        s.braking = false;
      }
      return "running";
    }

    // Walking.
    const dist = Math.hypot(pet.target.x - pet.pos.x, pet.target.y - pet.pos.y);
    if (dist < ARRIVE_RADIUS) {
      settle(pet);
      s.phase = "pause";
      s.timer = rand(PAUSE_MIN, PAUSE_MAX);
      return "running";
    }

    if (s.timer <= 0 && !s.braking) {
      // Out of time for this leg: aim a short way ahead so the stop radius
      // brakes him gently, then let the arrival check above finish it.
      const speed = Math.hypot(pet.vel.x, pet.vel.y) || 1;
      pet.target = {
        x: pet.pos.x + (pet.vel.x / speed) * BRAKE_DISTANCE,
        y: pet.pos.y + (pet.vel.y / speed) * BRAKE_DISTANCE,
      };
      s.braking = true;
    }
    return "running";
  },
};
