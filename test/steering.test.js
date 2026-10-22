// Checks the walking maths without opening a window: he stops without
// overshooting, never walks faster than his top speed, and picks the right
// drawing for each direction.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPet, stepSteering, WALK_SPEED, STEP } from "../src/steering.js";
import { dirForFacing } from "../src/directions.js";
import { wander, resetWander, ARRIVE_RADIUS } from "../src/wander.js";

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

test("wander walks straight at full speed, stops dead, pauses 1 to 8 s, stays on screen and ends", () => {
  resetWander();
  const bounds = { left: 70, right: 1400, top: 120, bottom: 900 };
  const pet = createPet(700, 500);
  const s = wander.start(pet, bounds);
  assert.equal(s.left, 20, "the first wander lasts 20 s");
  s.left = 60 * 10; // run it for ten minutes
  let phase = s.phase;
  let since = 0;
  const pauses = [];
  let fullSpeedSteps = 0;
  let walkSteps = 0;
  for (let i = 0; i < 60 * 60 * 10; i++) {
    const r = wander.run(pet, s, STEP, bounds);
    if (r === "done") break;
    stepSteering(pet);
    since += STEP;
    if (s.phase === "walk") {
      walkSteps++;
      if (Math.hypot(pet.vel.x, pet.vel.y) > WALK_SPEED * 0.95) fullSpeedSteps++;
    }
    if (s.phase !== phase) {
      if (phase === "pause") pauses.push(since);
      phase = s.phase;
      since = 0;
    }
    assert.ok(pet.pos.x > bounds.left - 1 && pet.pos.x < bounds.right + 1, "left the screen sideways");
    assert.ok(pet.pos.y > bounds.top - 1 && pet.pos.y < bounds.bottom + 1, "left the screen vertically");
  }
  const later = pauses.slice(1); // the first pause is a short settle-in
  assert.ok(later.length > 40, `hardly ever paused (${later.length})`);
  for (const p of later) assert.ok(p >= 1 - STEP && p <= 8 + STEP, `pause of ${p.toFixed(2)} s`);
  const short = later.filter((p) => p <= 2 + STEP).length / later.length;
  assert.ok(short > 0.6, `only ${(short * 100).toFixed(0)}% of pauses were short`);
  assert.ok(fullSpeedSteps / walkSteps > 0.8, "should walk at full speed nearly all the way");

  // A fresh (not first) wander ends after 25 to 45 s, even mid walk.
  const s2 = wander.start(pet, bounds);
  assert.ok(s2.left >= 25 && s2.left <= 45, `wander of ${s2.left} s`);
});
