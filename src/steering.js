// Steering: how Sprig walks toward a spot.
//
// Sprig always has a target position. Every fixed step we:
//   1. cap his velocity at his top speed,
//   2. ease his velocity down when he is inside the stop radius, in
//      proportion to how close he is, so he slows to a halt instead of
//      sailing past,
//   3. push him toward the target by his acceleration,
//   4. cap the speed again so the push can't make him walk faster than
//      his top speed, then move him,
//   5. turn his facing a little toward the way he is moving.
//
// This file has no DOM or Electron code, so the tests can run it in plain Node.

export const STEP = 1 / 60; // seconds per simulation step

export const WALK_SPEED = 45; // px per second. He's a plush with stubby legs.
export const ACCEL = 500; // px per second squared. Heavy, soft starts and stops.
export const STOP_RADIUS = 40; // px. Inside this he starts braking.
export const FACE_TURN = 0.25; // share of the remaining turn taken each step
export const FACE_MIN_SPEED = 4; // px per second. Slower than this, keep the old facing.

// Facing is an angle in degrees in screen space: 0 is right, 90 is down
// the screen (toward the viewer), 180 is left, 270 is up the screen.
export function createPet(x, y) {
  return {
    pos: { x, y },
    vel: { x: 0, y: 0 },
    target: { x, y },
    speed: WALK_SPEED,
    accel: ACCEL,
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

export function stepSteering(pet, dt = STEP) {
  const dx = pet.target.x - pet.pos.x;
  const dy = pet.target.y - pet.pos.y;
  const dist = Math.hypot(dx, dy);

  capSpeed(pet.vel, pet.speed);

  if (dist < STOP_RADIUS) {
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

  const speedNow = Math.hypot(pet.vel.x, pet.vel.y);
  if (pet.lookAt != null) {
    // Holding a card: keep facing it, even while walking backwards.
    pet.facing = turnToward(pet.facing, pet.lookAt, FACE_TURN);
  } else if (speedNow > FACE_MIN_SPEED) {
    const heading = (Math.atan2(pet.vel.y, pet.vel.x) * 180) / Math.PI;
    pet.facing = turnToward(pet.facing, heading, FACE_TURN);
  }
}

// Stop dead where he stands. Used once he is close enough to the target:
// with the target on top of him, the stop radius rule zeroes his velocity.
export function settle(pet) {
  pet.target.x = pet.pos.x;
  pet.target.y = pet.pos.y;
  pet.vel.x = 0;
  pet.vel.y = 0;
}
