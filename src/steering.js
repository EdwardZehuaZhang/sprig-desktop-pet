// Steering: how Sprig walks toward a spot.
//
// Copied in spirit from Desktop Goose (read from its code; see the teardown
// page). Sprig always has a target position. Every fixed step we:
//   1. turn his facing toward the target (not toward the way he is moving):
//      the facing direction moves a quarter of the way to the target's
//      direction each step, so he swings his whole body round to a new spot
//      before his momentum catches up, and a near about-turn hesitates and
//      then snaps round,
//   2. cap his velocity at his top speed,
//   3. if braking is on, ease his velocity down inside the stop radius, so
//      he slows to a halt on an exact spot (cards need that; wander turns it
//      off and stops dead instead, like the goose),
//   4. push him toward the target by his acceleration,
//   5. cap the speed again, then move him.
//
// This file has no DOM or Electron code, so the tests can run it in plain Node.

export const STEP = 1 / 60; // seconds per simulation step

export const WALK_SPEED = 50; // px per second. He's a plush with stubby legs.
export const WALK_ACCEL = 420; // px per second squared: top speed in about 0.12 s
export const RUN_SPEED = 120; // px per second, for zoomies and dashing over to the pointer
export const RUN_ACCEL = 1000;
export const ACCEL = WALK_ACCEL;
export const STOP_RADIUS = 40; // px. Inside this he brakes, when braking is on.
export const FACE_TURN = 0.25; // share of the way the facing moves toward the target each step

// Facing is an angle in degrees in screen space: 0 is right, 90 is down
// the screen (toward the viewer), 180 is left, 270 is up the screen.
export function createPet(x, y) {
  return {
    pos: { x, y },
    vel: { x: 0, y: 0 },
    target: { x, y },
    speed: WALK_SPEED,
    accel: ACCEL,
    brake: true, // slow down inside the stop radius (off: full speed, the task stops him)
    running: false, // in his fast gear, leaning forward
    facing: 90,
    distanceWalked: 0,
    // Which clip the model plays ("walk", "pull" or "push"), and an angle to
    // face regardless of which way he is moving (null: face where he goes).
    anim: "walk",
    lookAt: null,
  };
}

function capSpeed(v, max) {
  const len = Math.hypot(v.x, v.y);
  if (len > max) {
    v.x *= max / len;
    v.y *= max / len;
  }
}

// Shortest signed difference from angle a to angle b, in degrees, -180..180.
export function angleDiff(a, b) {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

// Move angle `from` part of the way toward `to`, going the short way round.
export function turnToward(from, to, share) {
  return (from + angleDiff(from, to) * share + 360) % 360;
}

// Unit vector for a screen angle in degrees, and back.
const unit = (deg) => ({ x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180) });
const angleOf = (v) => (((Math.atan2(v.y, v.x) * 180) / Math.PI) + 360) % 360;

export function stepSteering(pet, dt = STEP) {
  const dx = pet.target.x - pet.pos.x;
  const dy = pet.target.y - pet.pos.y;
  const dist = Math.hypot(dx, dy);

  if (pet.lookAt != null) {
    // Holding a card or watching something: keep facing it, even while
    // walking backwards.
    pet.facing = turnToward(pet.facing, pet.lookAt, FACE_TURN);
  } else if (dist > 1) {
    const f = unit(pet.facing);
    let tx = dx / dist;
    let ty = dy / dist;
    // A spot dead behind him gives the blend nothing to turn toward (the
    // goose freezes there); nudge it a little to one side so he turns round.
    if (f.x * tx + f.y * ty < -0.99) {
      tx -= f.y * 0.3;
      ty += f.x * 0.3;
    }
    const v = { x: f.x + (tx - f.x) * FACE_TURN, y: f.y + (ty - f.y) * FACE_TURN };
    if (Math.hypot(v.x, v.y) > 1e-6) pet.facing = angleOf(v);
  }

  capSpeed(pet.vel, pet.speed);

  if (pet.brake && dist < STOP_RADIUS) {
    const keep = dist / STOP_RADIUS;
    pet.vel.x *= keep;
    pet.vel.y *= keep;
  }

  if (dist > 0) {
    pet.vel.x += (dx / dist) * pet.accel * dt;
    pet.vel.y += (dy / dist) * pet.accel * dt;
  }

  capSpeed(pet.vel, pet.speed);

  const mx = pet.vel.x * dt;
  const my = pet.vel.y * dt;
  pet.pos.x += mx;
  pet.pos.y += my;
  pet.distanceWalked += Math.hypot(mx, my);
}

// Switch gears: walking, or his fast run (zoomies, dashing to the pointer).
export function setGear(pet, gear) {
  pet.running = gear === "run";
  pet.speed = pet.running ? RUN_SPEED : WALK_SPEED;
  pet.accel = pet.running ? RUN_ACCEL : WALK_ACCEL;
}

// Stop dead where he stands. Used once he is close enough to the target:
// with the target on top of him, the stop radius rule zeroes his velocity.
export function settle(pet) {
  pet.target.x = pet.pos.x;
  pet.target.y = pet.pos.y;
  pet.vel.x = 0;
  pet.vel.y = 0;
}
