// Cards: small windows Sprig drags onto the screen and pushes back off it.
//
// The same trick as Desktop Goose's CollectMeme. To bring a card in, he walks
// right off the nearest side of the screen, waits out of sight for a couple
// of seconds, then walks back in backwards, facing the card and pulling it
// with both hands. As soon as the whole card is just inside the edge he lets
// go and waits for an answer. To take a card away, he walks to its inner side
// and pushes it off the nearest edge.
//
// Cards he brings: the camera ("camera"), the focus timer offer ("timer")
// and the timer's "time's up" ("timer-done").
//
// The tasks never touch Electron. They queue events in `s.events` for the
// renderer to pass on ("card-open", "card-move", "card-drop", "card-close"),
// and the renderer writes her answer on the card into `s.answer`.

import { settle, WALK_SPEED } from "./steering.js";

export const ASK_MIN = 300; // seconds of wandering between camera asks
export const ASK_MAX = 720;
export const FETCH_SPEED = 80; // px per second, a purposeful trot to the edge
export const CARRY_SPEED = 55; // px per second, slower while pulling a card
export const AWAY_MIN = 2; // seconds out of sight before he comes back with the card
export const AWAY_MAX = 3.5;
export const WAIT_TIME = 40; // seconds he waits by a card before wandering off
export const ARRIVE_RADIUS = 3; // px
export const EDGE_GAP = 16; // px between a dropped card and the screen edge

const rand = (min, max) => min + Math.random() * (max - min);

export function nextAskDelay() {
  return rand(ASK_MIN, ASK_MAX);
}

// `card` is { w, h } in screen px. `hold` is how far from his centre the
// card's near edge sits, so his hands reach it. `off` is how far past the
// screen edge his centre has to be for him to be out of sight.
export function makeCardTasks(card, hold, off) {
  // Where the card is while he holds it: on the `side` of him, bottom at his feet.
  function cardAt(pet, side) {
    const x = side === "left" ? pet.pos.x - hold - card.w : pet.pos.x + hold;
    return { x: Math.round(x), y: Math.round(pet.pos.y - card.h + 2) };
  }

  const arrived = (pet) => Math.hypot(pet.target.x - pet.pos.x, pet.target.y - pet.pos.y) < ARRIVE_RADIUS;
  // High enough up the screen that a card fits above his feet.
  const footY = (y, bounds) => Math.min(bounds.bottom, Math.max(y, bounds.top, card.h + 12));
  const outside = (side, view) => (side === "left" ? -off : view.w + off);
  const face = (side) => (side === "left" ? 180 : 0);

  function finish(pet) {
    pet.speed = WALK_SPEED;
    pet.anim = "walk";
    pet.lookAt = null;
    return "done";
  }

  // Bring a card in. start(pet, bounds, view, { kind, data }).
  const fetch = {
    id: "fetch",

    start(pet, bounds, view, opts = {}) {
      const side = pet.pos.x < view.w / 2 ? "left" : "right";
      pet.speed = FETCH_SPEED;
      pet.brake = true;
      pet.running = false;
      pet.target = { x: outside(side, view), y: footY(pet.pos.y, bounds) };
      return { phase: "leave", kind: opts.kind ?? "camera", data: opts.data ?? null, side, timer: 0, events: [], answer: null };
    },

    run(pet, s, dt, bounds, view) {
      if (s.answer && s.phase !== "wait" && s.phase !== "end") s.phase = "end";

      switch (s.phase) {
        case "leave":
          // Walking off the edge of the screen.
          if (arrived(pet)) {
            settle(pet);
            s.phase = "away";
            s.timer = AWAY_MIN + Math.random() * (AWAY_MAX - AWAY_MIN);
          }
          return "running";

        case "away":
          // Out of sight, fetching it.
          s.timer -= dt;
          if (s.timer <= 0) {
            // Back he comes: facing the card, walking backwards, pulling it in.
            pet.facing = face(s.side);
            pet.lookAt = face(s.side);
            pet.anim = "pull";
            s.events.push({ type: "card-open", kind: s.kind, data: s.data, ...cardAt(pet, s.side) });
            // Let go once the whole card is just inside the edge.
            const x = s.side === "left" ? EDGE_GAP + card.w + hold : view.w - EDGE_GAP - card.w - hold;
            pet.speed = CARRY_SPEED;
            pet.target = { x, y: pet.pos.y };
            s.phase = "carry";
          }
          return "running";

        case "carry":
          s.events.push({ type: "card-move", ...cardAt(pet, s.side) });
          if (arrived(pet)) {
            settle(pet);
            s.events.push({ type: "card-drop" });
            // Let go, and stand looking at the card he brought.
            pet.anim = "walk";
            s.phase = "wait";
            s.timer = WAIT_TIME;
          }
          return "running";

        case "wait":
          s.timer -= dt;
          if (s.answer || s.timer <= 0) s.phase = "end";
          return "running";

        default:
          return finish(pet);
      }
    },
  };

  // Take a card away. start(pet, bounds, view, { rect }) with the card's
  // current { x, y } in page px.
  const stow = {
    id: "stow",

    start(pet, bounds, view, opts) {
      const rect = opts.rect;
      // Off whichever side of the screen is nearer the card.
      const side = rect.x + card.w / 2 < view.w / 2 ? "left" : "right";
      // Stand on the card's inner side, feet level with its bottom.
      const x = side === "left" ? rect.x + card.w + hold : rect.x - hold;
      pet.speed = FETCH_SPEED;
      pet.brake = true;
      pet.running = false;
      pet.target = { x: Math.min(bounds.right, Math.max(bounds.left, x)), y: footY(rect.y + card.h - 2, bounds) };
      return { phase: "go", side, from: { x: rect.x, y: rect.y }, timer: 0, events: [], answer: null };
    },

    run(pet, s, dt, bounds, view) {
      switch (s.phase) {
        case "go":
          if (arrived(pet)) {
            settle(pet);
            // Face the edge with the card in front of him, hands on it.
            pet.lookAt = face(s.side);
            pet.anim = "push";
            s.phase = "grab";
            s.timer = 0.35;
          }
          return "running";

        case "grab": {
          // Slide the card the last few px into his hands.
          s.timer -= dt;
          const k = Math.max(0, s.timer) / 0.35;
          const to = cardAt(pet, s.side);
          s.events.push({ type: "card-move", x: Math.round(to.x + (s.from.x - to.x) * k), y: Math.round(to.y + (s.from.y - to.y) * k) });
          if (s.timer <= 0) {
            // Push until the card is all the way off the screen.
            pet.speed = CARRY_SPEED;
            pet.target = { x: s.side === "left" ? hold - 4 : view.w - hold + 4, y: pet.pos.y };
            s.phase = "push";
          }
          return "running";
        }

        case "push":
          s.events.push({ type: "card-move", ...cardAt(pet, s.side) });
          if (arrived(pet)) {
            settle(pet);
            s.events.push({ type: "card-close" });
            s.phase = "end";
          }
          return "running";

        default:
          return finish(pet);
      }
    },
  };

  return { fetch, stow, cardAt };
}
