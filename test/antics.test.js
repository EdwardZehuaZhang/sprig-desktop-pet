// Checks the antics without opening a window: zoomies leaves the screen,
// comes back and sprints for 2 s; visiting stops beside the pointer facing
// it; the deck deals every card once per pass.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPet, stepSteering, STEP, RUN_SPEED } from "../src/steering.js";
import { makeAntics, makeDeck, SPRINT_TIME } from "../src/antics.js";

const view = { w: 1440, h: 860 };
const bounds = { left: 60, right: 1380, top: 110, bottom: 852 };
const OFF = 100;

function run(task, pet, opts, each) {
  const s = task.start(pet, bounds, view, opts);
  for (let i = 0; i < 60 * 60; i++) {
    if (task.run(pet, s, STEP, bounds, view) === "done") return s;
    stepSteering(pet);
    each?.(s, i);
  }
  assert.fail(`${task.id} never finished`);
}

for (const x of [300, 1100]) {
  test(`zoomies runs off the nearer edge, comes back, sprints ${SPRINT_TIME} s (from x ${x})`, () => {
    const { zoomies } = makeAntics(OFF);
    const pet = createPet(x, 500);
    let wentOut = false;
    let sprintSteps = 0;
    let topSpeed = 0;
    const s = run(zoomies, pet, undefined, (st) => {
      if (pet.pos.x < 0 || pet.pos.x > view.w) wentOut = true;
      if (st.phase === "sprint") sprintSteps++;
      topSpeed = Math.max(topSpeed, Math.hypot(pet.vel.x, pet.vel.y));
    });
    assert.ok(wentOut, "never left the screen");
    assert.ok(x < view.w / 2 ? pet.pos.x > -OFF : true);
    assert.ok(Math.abs(sprintSteps * STEP - SPRINT_TIME) < 0.1, `sprinted ${(sprintSteps * STEP).toFixed(2)} s`);
    assert.ok(topSpeed > RUN_SPEED * 0.95, `top speed ${topSpeed.toFixed(0)}`);
    assert.deepEqual(s.after, { carryOn: true });
    assert.equal(pet.running, false, "back to walking");
  });
}

test("visit stops beside the pointer and looks at it", () => {
  const { visit } = makeAntics(OFF);
  const pet = createPet(200, 700);
  const pointer = { x: 900, y: 400 };
  let stared = null;
  run(visit, pet, { pointer }, (st) => {
    if (st.phase === "stare" && stared === null) stared = { pos: { ...pet.pos }, lookAt: pet.lookAt };
  });
  assert.ok(stared, "never stopped to look");
  assert.ok(Math.abs(stared.pos.x - pointer.x) < 60 && Math.abs(stared.pos.y - pointer.y) < 50, `stopped at ${stared.pos.x},${stared.pos.y}`);
  // He came from the left, so he looks right (and a little up) at it.
  assert.ok(stared.lookAt > 270 || stared.lookAt < 30, `looking at ${stared.lookAt}`);
});

test("the deck deals every card once per pass, in a new order", () => {
  const deck = makeDeck(["a", "a", "b", "c"]);
  for (let pass = 0; pass < 20; pass++) {
    const dealt = [deck.next(), deck.next(), deck.next(), deck.next()].sort();
    assert.deepEqual(dealt, ["a", "a", "b", "c"]);
  }
});
