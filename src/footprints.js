// Footprints: a trail of little three-toed prints behind Sprig as he walks.
//
// Same idea as Desktop Goose's footmarks: a ring of at most 64 marks, each
// living 8.5 s and shrinking away over its last second. One print lands
// every hop (every STRIDE px walked), alternating left and right foot, so the
// prints line up with the bob in the drawing.
//
// No DOM here, so the tests can run it in plain Node.

export const MAX_PRINTS = 64;
export const PRINT_LIFE = 8.5; // seconds
export const PRINT_FADE = 1; // seconds at the end of its life spent shrinking
export const STRIDE = 16; // px walked per print; matches the hop in the renderer
export const FOOT_SPREAD = 6; // px each foot sits to the side of his centre line
export const MIN_SPEED = 4; // px per second. Slower than this is shuffling, not stepping.

export function createTrail() {
  return { prints: [], nextAt: STRIDE, foot: 1 };
}

// Call once per fixed step. `now` is seconds since start.
export function stepTrail(trail, pet, now) {
  if (pet.distanceWalked >= trail.nextAt) {
    // Land on the next whole stride, so a slow step never skips a print.
    trail.nextAt = (Math.floor(pet.distanceWalked / STRIDE) + 1) * STRIDE;
    const speed = Math.hypot(pet.vel.x, pet.vel.y);
    if (speed >= MIN_SPEED) {
      const ux = pet.vel.x / speed;
      const uy = pet.vel.y / speed;
      trail.foot = -trail.foot;
      trail.prints.push({
        // To the side of the way he is walking. Screen y is depth on the
        // desktop floor, so sideways offsets along y are squashed.
        x: pet.pos.x - uy * FOOT_SPREAD * trail.foot,
        y: pet.pos.y + ux * FOOT_SPREAD * trail.foot * 0.5,
        angle: Math.atan2(uy, ux),
        born: now,
      });
      if (trail.prints.length > MAX_PRINTS) trail.prints.shift();
    }
  }
  while (trail.prints.length && now - trail.prints[0].born > PRINT_LIFE) trail.prints.shift();
}

// 1 for most of a print's life, falling to 0 over its last second.
export function printSize(print, now) {
  const left = PRINT_LIFE - (now - print.born);
  return Math.max(0, Math.min(1, left / PRINT_FADE));
}
