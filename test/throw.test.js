// Checks picking him up and throwing him without opening a window: a fast
// fling sends him off that way, he stays on the screen, lands and is back on
// his feet within a few seconds; a plain click and release just drops him.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createPet, STEP } from "../src/steering.js";
import { grab, hold, release, stepThrow, HOLD_LIFT } from "../src/throw.js";

const bounds = { left: 60, right: 1380, top: 110, bottom: 852 };

// Hold him at `from`, drag to `to` over `secs`, let go, and run until done.
function fling(from, to, secs) {
  const pet = createPet(from.x, from.y);
  let t = 0;
  const g = grab(pet, from, t);
  const steps = Math.max(1, Math.round(secs / STEP));
  for (let i = 1; i <= steps; i++) {
    t += STEP;
    hold(g, pet, { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }, t);
  }
  release(g, t);
  const start = { ...pet.pos };
  let maxLift = 0, landings = 0, onScreen = true, result, n = 0;
  while ((result = stepThrow(g, pet, STEP, bounds)) !== "done" && n < 60 / STEP) {
    n++;
    maxLift = Math.max(maxLift, g.lift);
    if (g.landed) { landings++; g.landed = false; }
    if (pet.pos.x < bounds.left || pet.pos.x > bounds.right || pet.pos.y < bounds.top || pet.pos.y > bounds.bottom) onScreen = false;
  }
  return { pet, start, maxLift, landings, onScreen, seconds: n * STEP, result };
}

test("a fast fling to the right sends him right and up, and he lands", () => {
  const r = fling({ x: 400, y: 600 }, { x: 560, y: 560 }, 0.1);
  assert.equal(r.result, "done");
  assert.ok(r.pet.pos.x > r.start.x + 100, `went right: ${r.pet.pos.x - r.start.x}`);
  assert.ok(r.maxLift > 80, `flew up: ${r.maxLift}`);
  assert.ok(r.landings >= 1);
  assert.ok(r.onScreen);
  assert.ok(r.seconds < 6, `back on his feet in ${r.seconds} s`);
});

test("thrown hard at the edge, he bounces off it and stays on the screen", () => {
  const r = fling({ x: 1200, y: 500 }, { x: 1400, y: 500 }, 0.05);
  assert.ok(r.onScreen);
  assert.ok(r.pet.pos.x <= bounds.right);
});

test("a click and release without moving just drops him", () => {
  const pet = createPet(500, 500);
  const g = grab(pet, { x: 500, y: 450 }, 0);
  hold(g, pet, { x: 500, y: 450 }, 0);
  release(g, 0.5);
  assert.equal(g.liftVel, 0);
  assert.equal(g.lift, HOLD_LIFT);
  let n = 0;
  while (stepThrow(g, pet, STEP, bounds) !== "done" && n < 600) n++;
  assert.ok(Math.abs(pet.pos.x - 500) < 1);
  assert.ok(n * STEP < 3);
});
