// Checks the footprint trail and the card tasks without opening a window:
// prints land one per stride and fade on time, a fetched card ends up fully
// on screen, and a stowed card ends up fully off it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPet, stepSteering, STEP } from "../src/steering.js";
import { createTrail, stepTrail, printSize, STRIDE, PRINT_LIFE, MAX_PRINTS } from "../src/footprints.js";
import { makeCardTasks } from "../src/cards.js";

const view = { w: 1440, h: 860 };
const bounds = { left: 70, right: 1370, top: 120, bottom: 852 };
const CARD = { w: 280, h: 330 };

test("one print per stride, alternating feet, gone after their life", () => {
  const pet = createPet(100, 500);
  pet.target = { x: 1300, y: 500 };
  const trail = createTrail();
  let t = 0;
  for (let i = 0; i < 60 * 4; i++) {
    t += STEP;
    stepSteering(pet);
    stepTrail(trail, pet, t);
  }
  const expected = Math.floor(pet.distanceWalked / STRIDE);
  assert.ok(Math.abs(trail.prints.length - expected) <= 2, `${trail.prints.length} prints for ${expected} strides`);
  // Walking right: feet alternate above and below his line.
  const sides = trail.prints.slice(-4).map((p) => Math.sign(p.y - 500));
  assert.deepEqual(sides, [sides[0], -sides[0], sides[0], -sides[0]]);
  assert.equal(printSize(trail.prints[0], trail.prints[0].born + 1), 1);
  assert.ok(printSize(trail.prints[0], trail.prints[0].born + PRINT_LIFE - 0.5) < 1);
  // Keep walking long enough that old prints expire and the ring caps.
  for (let i = 0; i < 60 * 20; i++) {
    t += STEP;
    if (i % 600 === 0) pet.target = { x: pet.pos.x < 700 ? 1300 : 100, y: 500 };
    stepSteering(pet);
    stepTrail(trail, pet, t);
  }
  assert.ok(trail.prints.length <= MAX_PRINTS);
  assert.ok(trail.prints.every((p) => t - p.born <= PRINT_LIFE));
});

function run(task, pet, opts, answerAt) {
  const s = task.start(pet, bounds, view, opts);
  const events = [];
  for (let i = 0; i < 60 * 120; i++) {
    if (answerAt && s.phase === "wait") s.answer = answerAt;
    const r = task.run(pet, s, STEP, bounds, view);
    events.push(...s.events);
    s.events.length = 0;
    if (r === "done") return { s, events };
    stepSteering(pet);
  }
  assert.fail(`${task.id} never finished, stuck in ${s.phase}`);
}

for (const startX of [300, 1200]) {
  test(`fetch brings a card fully onto the screen (starting at x ${startX})`, () => {
    const { fetch } = makeCardTasks(CARD, 25);
    const pet = createPet(startX, 600);
    const { events } = run(fetch, pet, { kind: "timer" }, "start");
    const types = events.map((e) => e.type);
    assert.equal(types[0], "card-open");
    assert.ok(types.includes("card-drop"));
    assert.ok(events[0].x < 0 || events[0].x + CARD.w > view.w, "starts partly off screen");
    const last = events.filter((e) => e.type === "card-move").at(-1);
    assert.ok(last.x >= 0 && last.x + CARD.w <= view.w, `dropped at x ${last.x}`);
    assert.ok(last.y >= 0, `dropped at y ${last.y}`);
  });
}

for (const cardX of [200, 950]) {
  test(`stow pushes a card off the nearest edge (card at x ${cardX})`, () => {
    const { stow } = makeCardTasks(CARD, 25);
    const pet = createPet(700, 600);
    const { events } = run(stow, pet, { rect: { x: cardX, y: 300 } });
    assert.equal(events.at(-1).type, "card-close");
    const last = events.filter((e) => e.type === "card-move").at(-1);
    assert.ok(last.x + CARD.w <= 0 || last.x >= view.w, `left at x ${last.x}`);
    // The first move picks the card up where it was, without a jump.
    const first = events.find((e) => e.type === "card-move");
    assert.ok(Math.abs(first.x - cardX) < 30 && Math.abs(first.y - 300) < 30, `picked up at ${first.x},${first.y}`);
  });
}
