// Checks the hide-for-a-while logic without opening a window: a timed hide runs
// out on time, an open ended one never does, and the tray label says which.

import { test } from "node:test";
import assert from "node:assert/strict";
import hide from "../src/hide.cjs";

const { HIDE_CHOICES, startHide, hideExpired, hideLabel } = hide;

test("a timed hide runs out exactly when it should", () => {
  const h = startHide(1000, 60 * 60 * 1000);
  assert.equal(h.until, 1000 + 3600000);
  assert.equal(hideExpired(h, h.until - 1), false);
  assert.equal(hideExpired(h, h.until), true);
});

test("a hide with no end time never runs out, and no hide is never expired", () => {
  const h = startHide(1000, null);
  assert.equal(h.until, null);
  assert.equal(hideExpired(h, 1e15), false);
  assert.equal(hideExpired(null, 1e15), false);
});

test("the label gives a clock time, or says it lasts until he is brought back", () => {
  const at = new Date(2026, 9, 29, 9, 5).getTime();
  assert.equal(hideLabel(startHide(at - 3600000, 3600000)), "Hidden until 09:05");
  assert.equal(hideLabel(startHide(at, null), "DeepSeek-chan"), "Hidden until you bring DeepSeek-chan back");
  assert.equal(hideLabel(null), "");
});

test("the tray offers timed choices and one with no end", () => {
  assert.ok(HIDE_CHOICES.some((c) => c.ms === 60 * 60 * 1000));
  assert.equal(HIDE_CHOICES.filter((c) => c.ms === null).length, 1);
});
