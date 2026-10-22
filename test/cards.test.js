// Checks the footprint trail and the card tasks without opening a window:
// prints cap and fade on time, a fetched card ends up fully on screen while
// he faces it, and a stowed card ends up fully off it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPet, stepSteering, STEP } from "../src/steering.js";
import { createTrail, addPrint, pruneTrail, printSize, PRINT_LIFE, MAX_PRINTS } from "../src/footprints.js";
import { makeCardTasks } from "../src/cards.js";

const view = { w: 1440, h: 860 };
const bounds = { left: 70, right: 1370, top: 120, bottom: 852 };
const CARD = { w: 280, h: 330 };

test("prints cap at 64, shrink over their last second and expire", () => {
  const trail = createTrail();
  for (let i = 0; i < 80; i++) addPrint(trail, i, 0, i * 0.1);
  assert.equal(trail.prints.length, MAX_PRINTS);
  assert.equal(trail.prints[0].x, 16, "the oldest prints go first");
  const p = trail.prints.at(-1);
  assert.equal(printSize(p, p.born + 1), 1);
  assert.ok(Math.abs(printSize(p, p.born + PRINT_LIFE - 0.5) - 0.5) < 1e-9);
  pruneTrail(trail, 7.9 + PRINT_LIFE + 0.01);
  assert.equal(trail.prints.length, 0);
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
    const { fetch } = makeCardTasks(CARD, 25, 100);
    const pet = createPet(startX, 600);
    const { events } = run(fetch, pet, { kind: "timer" }, "start");
    const types = events.map((e) => e.type);
    assert.equal(types[0], "card-open");
    assert.ok(types.includes("card-drop"));
    assert.ok(events[0].x < 0 || events[0].x + CARD.w > view.w, "starts partly off screen");
    const last = events.filter((e) => e.type === "card-move").at(-1);
    assert.ok(last.x >= 0 && last.x + CARD.w <= view.w, `dropped at x ${last.x}`);
    // Facing the card he pulled in (it sits on the side he came from), then back to normal.
    const cardSide = last.x + CARD.w / 2 < pet.pos.x ? 180 : 0;
    assert.ok(Math.abs(((pet.facing - cardSide + 540) % 360) - 180) < 5, `facing ${pet.facing}, card at ${cardSide}`);
    assert.equal(pet.anim, "walk");
    assert.equal(pet.lookAt, null);
    assert.ok(last.y >= 0, `dropped at y ${last.y}`);
  });
}

for (const cardX of [200, 950]) {
  test(`stow pushes a card off the nearest edge (card at x ${cardX})`, () => {
    const { stow } = makeCardTasks(CARD, 25, 100);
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
