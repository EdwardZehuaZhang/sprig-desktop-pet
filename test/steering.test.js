// Checks the walking maths without opening a window: he stops without
// overshooting, never walks faster than his top speed, and picks the right
// drawing for each direction.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPet, stepSteering, WALK_SPEED, STEP } from "../src/steering.js";
import { dirForFacing } from "../src/directions.js";
import { wander, ARRIVE_RADIUS } from "../src/wander.js";

test("walks to a target and stops without passing it", () => {
  for (let trial = 0; trial < 500; trial++) {
    const pet = createPet(500, 500);
    const angle = Math.random() * Math.PI * 2;
    const dist = 40 + Math.random() * 400;
    pet.target = { x: 500 + Math.cos(angle) * dist, y: 500 + Math.sin(angle) * dist };
    // Toward the target from the start, measured along the straight line.
    const ux = (pet.target.x - pet.pos.x) / dist;
    const uy = (pet.target.y - pet.pos.y) / dist;

    let arrived = false;
    for (let i = 0; i < 60 * 30 && !arrived; i++) {
      stepSteering(pet);
      const along = (pet.target.x - pet.pos.x) * ux + (pet.target.y - pet.pos.y) * uy;
      assert.ok(along > 0, `trial ${trial}: passed the target at step ${i}`);
      const speed = Math.hypot(pet.vel.x, pet.vel.y);
      assert.ok(speed <= WALK_SPEED + 1e-9, `trial ${trial}: speed ${speed} over the cap`);
      arrived = Math.hypot(pet.target.x - pet.pos.x, pet.target.y - pet.pos.y) < ARRIVE_RADIUS;
    }
    assert.ok(arrived, `trial ${trial}: never arrived`);
  }
});

test("starting while moving sideways still curves in without overshoot", () => {
  const pet = createPet(0, 0);
  pet.vel = { x: 0, y: WALK_SPEED };
  pet.target = { x: 200, y: 0 };
  let arrived = false;
  for (let i = 0; i < 60 * 20 && !arrived; i++) {
    stepSteering(pet);
    assert.ok(pet.pos.x < 200, "went past the target");
    arrived = Math.hypot(200 - pet.pos.x, pet.pos.y) < ARRIVE_RADIUS;
  }
  assert.ok(arrived, "never arrived");
});

test("brakes smoothly instead of stopping dead", () => {
  const pet = createPet(0, 0);
  pet.target = { x: 300, y: 0 };
  let prevSpeed = 0;
  let biggestDrop = 0;
  while (300 - pet.pos.x > ARRIVE_RADIUS) {
    stepSteering(pet);
    const speed = Math.hypot(pet.vel.x, pet.vel.y);
    biggestDrop = Math.max(biggestDrop, prevSpeed - speed);
    prevSpeed = speed;
  }
  // No single 1/60 s step should lose more than a fifth of walking speed.
  assert.ok(biggestDrop < WALK_SPEED / 5, `speed dropped ${biggestDrop.toFixed(1)} px/s in one step`);
  assert.ok(prevSpeed < 12, `still doing ${prevSpeed.toFixed(1)} px/s on arrival`);
});

test("facing picks the matching turnaround drawing", () => {
  const cases = [
    [{ x: 0, y: 1 }, "s"],
    [{ x: 1, y: 1 }, "se"],
    [{ x: 1, y: 0 }, "e"],
    [{ x: 1, y: -1 }, "ne"],
    [{ x: 0, y: -1 }, "n"],
    [{ x: -1, y: -1 }, "nw"],
    [{ x: -1, y: 0 }, "w"],
    [{ x: -1, y: 1 }, "sw"],
  ];
  for (const [dir, expected] of cases) {
    const pet = createPet(0, 0);
    pet.target = { x: dir.x * 1000, y: dir.y * 1000 };
    for (let i = 0; i < 120; i++) stepSteering(pet);
    assert.equal(dirForFacing(pet.facing), expected, `walking ${JSON.stringify(dir)}`);
  }
});

test("facing turns gradually, not in one jump", () => {
  const pet = createPet(0, 0);
  pet.facing = 0; // facing right
  pet.vel = { x: -WALK_SPEED, y: 0 }; // but moving left
  pet.target = { x: -1000, y: 0 };
  stepSteering(pet);
  assert.ok(Math.abs(pet.facing - 180) > 90, "turned around in a single step");
});

test("wander alternates 2 to 6 s walks with 2 to 6 s pauses and stays on screen", () => {
  const bounds = { left: 70, right: 1400, top: 120, bottom: 900 };
  const pet = createPet(700, 500);
  const s = wander.start(pet);
  let phase = s.phase;
  let since = 0;
  const pauses = [];
  const walks = [];
  for (let i = 0; i < 60 * 60 * 10; i++) {
    wander.run(pet, s, STEP, bounds);
    stepSteering(pet);
    since += STEP;
    if (s.phase !== phase) {
      (phase === "pause" ? pauses : walks).push(since);
      phase = s.phase;
      since = 0;
    }
    assert.ok(pet.pos.x > bounds.left - 1 && pet.pos.x < bounds.right + 1, "left the screen sideways");
    assert.ok(pet.pos.y > bounds.top - 1 && pet.pos.y < bounds.bottom + 1, "left the screen vertically");
  }
  const later = pauses.slice(1); // the first pause is a short settle-in
  assert.ok(later.length > 20, "hardly ever paused");
  for (const p of later) assert.ok(p >= 2 - STEP && p <= 6 + STEP, `pause of ${p.toFixed(2)} s`);
  // A walk leg is 2 to 6 s, plus a moment to brake if time ran out first.
  for (const w of walks) assert.ok(w <= 6 + 1.5, `walk of ${w.toFixed(2)} s`);
});
