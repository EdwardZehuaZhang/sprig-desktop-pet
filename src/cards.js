// Cards: small windows Sprig drags onto the screen and pushes back off it.
//
// The same trick as Desktop Goose's CollectMeme. To bring a card in, he walks
// to the nearest side of the screen, reaches off the edge for a moment, then
// walks back in dragging the card behind him. Once it is well onto the screen
// he lets go, turns to look at it, and waits for an answer. To take a card
// away, he walks to its inner side and pushes it off the nearest edge.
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
export const REACH_TIME = 1.2; // seconds spent reaching off the edge
export const WAIT_TIME = 40; // seconds he waits by a card before wandering off
export const SHOVE_TIME = 0.45; // seconds for the last shove off the edge
export const ARRIVE_RADIUS = 3; // px
export const PULL_IN = 0.18; // share of the screen width he pulls a card past its own width

const rand = (min, max) => min + Math.random() * (max - min);

export function nextAskDelay() {
  return rand(ASK_MIN, ASK_MAX);
}

// `card` is { w, h } in screen px. `hold` is how far from his centre the
// card's near edge sits, so the edge tucks behind his body.
export function makeCardTasks(card, hold) {
  // Where the card is while he holds it: on the `side` of him, bottom at his feet.
  function cardAt(pet, side) {
    const x = side === "left" ? pet.pos.x - hold - card.w : pet.pos.x + hold;
    return { x: Math.round(x), y: Math.round(pet.pos.y - card.h + 2) };
  }

  const arrived = (pet) => Math.hypot(pet.target.x - pet.pos.x, pet.target.y - pet.pos.y) < ARRIVE_RADIUS;
  // High enough up the screen that a card fits above his feet.
  const footY = (y, bounds) => Math.min(bounds.bottom, Math.max(y, bounds.top, card.h + 12));

  // Bring a card in. start(pet, bounds, view, { kind, data }).
  const fetch = {
    id: "fetch",

    start(pet, bounds, view, opts = {}) {
      const side = pet.pos.x < view.w / 2 ? "left" : "right";
      pet.speed = FETCH_SPEED;
      pet.target = { x: side === "left" ? bounds.left : bounds.right, y: footY(pet.pos.y, bounds) };
      return { phase: "fetch", kind: opts.kind ?? "camera", data: opts.data ?? null, side, timer: 0, events: [], answer: null };
    },

    run(pet, s, dt, bounds, view) {
      if (s.answer && s.phase !== "wait" && s.phase !== "end") s.phase = "end";

      switch (s.phase) {
        case "fetch":
          if (arrived(pet)) {
            settle(pet);
            // Face out of the screen and reach for what's there.
            pet.lookAt = s.side === "left" ? 180 : 0;
            pet.anim = "pull";
            s.phase = "reach";
            s.timer = REACH_TIME;
          }
          return "running";

        case "reach":
          s.timer -= dt;
          if (s.timer <= 0) {
            s.events.push({ type: "card-open", kind: s.kind, data: s.data, ...cardAt(pet, s.side) });
            // He keeps facing the card and walks backwards, pulling it in.
            const dropX = card.w + hold + view.w * PULL_IN;
            pet.speed = CARRY_SPEED;
            pet.target = { x: s.side === "left" ? dropX : view.w - dropX, y: pet.pos.y };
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
          pet.speed = WALK_SPEED;
          pet.anim = "walk";
          pet.lookAt = null;
          return "done";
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
      pet.target = { x: Math.min(bounds.right, Math.max(bounds.left, x)), y: footY(rect.y + card.h - 2, bounds) };
      return { phase: "go", side, from: { x: rect.x, y: rect.y }, timer: 0, events: [], answer: null };
    },

    run(pet, s, dt, bounds, view) {
      switch (s.phase) {
        case "go":
          if (arrived(pet)) {
            settle(pet);
            // Face the edge with the card in front of him, hands on it.
            pet.lookAt = s.side === "left" ? 180 : 0;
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
            pet.speed = CARRY_SPEED;
            pet.target = { x: s.side === "left" ? bounds.left : bounds.right, y: pet.pos.y };
            s.phase = "push";
          }
          return "running";
        }

        case "push":
          s.events.push({ type: "card-move", ...cardAt(pet, s.side) });
          if (arrived(pet)) {
            settle(pet);
            s.phase = "shove";
            s.timer = SHOVE_TIME;
            s.from = cardAt(pet, s.side);
          }
          return "running";

        case "shove": {
          // One last shove: the card slides the rest of the way off the screen.
          s.timer -= dt;
          const k = 1 - Math.max(0, s.timer) / SHOVE_TIME;
          const endX = s.side === "left" ? -card.w - 20 : view.w + 20;
          s.events.push({ type: "card-move", x: Math.round(s.from.x + (endX - s.from.x) * k * k), y: s.from.y });
          if (s.timer <= 0) {
            s.events.push({ type: "card-close" });
            s.phase = "end";
          }
          return "running";
        }

        default:
          pet.speed = WALK_SPEED;
          pet.anim = "walk";
          pet.lookAt = null;
          return "done";
      }
    },
  };

  return { fetch, stow, cardAt };
}
