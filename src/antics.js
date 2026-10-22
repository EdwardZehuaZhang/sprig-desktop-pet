// Antics: what Sprig does between stretches of wandering, drawn from a
// shuffled deck the way Desktop Goose draws its tasks.
//
//   zoomies   The goose's mud run, without the mud. He runs off the nearer
//             side of the screen, comes straight back, sprints at a random
//             spot for 2 seconds, then drops back to a walk and wanders on
//             without stopping.
//   visit     Dashes over to the pointer, stops a little short, looks at it
//             for a couple of seconds, then goes back to wandering.
//   look      Stands still and looks round: three turns to random headings.
//
// Each task has the same start()/run() shape as wander. A finished task can
// set `s.after` to options for the wander that follows.

import { settle, setGear } from "./steering.js";

export const SPRINT_TIME = 2; // seconds of sprinting after he comes back in
export const ZOOM_ARRIVE = 10; // px
export const VISIT_GAP = 45; // px he stops short of the pointer
export const VISIT_STARE = 2; // seconds looking at it
export const LOOK_TURNS = 3;

const rand = (min, max) => min + Math.random() * (max - min);
const lerp = (a, b, t) => a + (b - a) * t;
const near = (pet, r) => Math.hypot(pet.target.x - pet.pos.x, pet.target.y - pet.pos.y) < r;
const anywhere = (bounds) => ({ x: rand(bounds.left, bounds.right), y: rand(bounds.top, bounds.bottom) });

// `off`: how far past the screen edge his centre must be to be out of sight.
export function makeAntics(off) {
  const zoomies = {
    id: "zoomies",

    start(pet, bounds, view) {
      setGear(pet, "run");
      pet.brake = false;
      pet.lookAt = null;
      pet.anim = "walk";
      const left = pet.pos.x <= view.w / 2;
      // Off the nearer side, drifting 40% of the way toward the middle height.
      const y = Math.min(bounds.bottom, Math.max(bounds.top, lerp(pet.pos.y, view.h / 2, 0.4)));
      pet.target = { x: left ? -off : view.w + off, y };
      return { phase: "out", timer: 0 };
    },

    run(pet, s, dt, bounds) {
      if (s.phase === "out") {
        if (near(pet, ZOOM_ARRIVE)) {
          pet.target = anywhere(bounds);
          s.phase = "sprint";
          s.timer = SPRINT_TIME;
        }
        return "running";
      }
      // Sprinting: re-aim if he gets there, stop after 2 s.
      if (near(pet, ZOOM_ARRIVE)) pet.target = anywhere(bounds);
      s.timer -= dt;
      if (s.timer > 0) return "running";
      // Drop to a walk aimed a little ahead, and wander on from there.
      pet.target = {
        x: Math.min(bounds.right, Math.max(bounds.left, pet.pos.x + Math.sign(pet.vel.x || 1) * 40)),
        y: Math.min(bounds.bottom, Math.max(bounds.top, pet.pos.y + 4)),
      };
      setGear(pet, "walk");
      s.after = { carryOn: true };
      return "done";
    },
  };

  // start(pet, bounds, view, { pointer }) with the pointer in page px.
  const visit = {
    id: "visit",

    start(pet, bounds, view, opts = {}) {
      const p = opts.pointer;
      setGear(pet, "run");
      pet.brake = true;
      pet.lookAt = null;
      pet.anim = "walk";
      // Stand beside the pointer on whichever side he's coming from, feet a
      // little below it, so he ends up looking at it.
      const side = pet.pos.x < p.x ? -1 : 1;
      pet.target = {
        x: Math.min(bounds.right, Math.max(bounds.left, p.x + side * VISIT_GAP)),
        y: Math.min(bounds.bottom, Math.max(bounds.top, p.y + 30)),
      };
      return { phase: "go", timer: 0, pointer: { ...p } };
    },

    run(pet, s, dt) {
      if (s.phase === "go") {
        if (near(pet, 4)) {
          settle(pet);
          setGear(pet, "walk");
          const dx = s.pointer.x - pet.pos.x;
          const dy = s.pointer.y - (pet.pos.y - 40); // his eyes, not his feet
          pet.lookAt = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
          s.phase = "stare";
          s.timer = VISIT_STARE;
        }
        return "running";
      }
      s.timer -= dt;
      if (s.timer > 0) return "running";
      pet.lookAt = null;
      return "done";
    },
  };

  const look = {
    id: "look",

    start(pet) {
      settle(pet);
      pet.anim = "walk";
      return { turns: LOOK_TURNS, timer: 0 };
    },

    run(pet, s, dt) {
      s.timer -= dt;
      if (s.timer > 0) return "running";
      if (s.turns-- <= 0) {
        pet.lookAt = null;
        return "done";
      }
      // A new heading at least 60 degrees from the last.
      pet.lookAt = (pet.facing + (Math.random() < 0.5 ? -1 : 1) * rand(60, 150) + 360) % 360;
      s.timer = rand(0.8, 1.5);
      return "running";
    },
  };

  return { zoomies, visit, look };
}

// A deck like the goose's: each pass deals every card once in a shuffled
// order, so nothing comes up more often than it appears in the deck.
export function makeDeck(cards) {
  let order = [];
  return {
    next() {
      if (order.length === 0) {
        order = cards.slice();
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      }
      return order.shift();
    },
  };
}
