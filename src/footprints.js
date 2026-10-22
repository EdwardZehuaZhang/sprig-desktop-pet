// Footprints: little round marks where Sprig's feet land.
//
// Same idea as Desktop Goose's footmarks: a ring of at most 64 marks, each
// living 8.5 s and shrinking away over its last second. The renderer adds one
// wherever his 3D model's foot comes down, so the marks sit under his feet
// and keep time with his walk.
//
// No DOM here, so the tests can run it in plain Node.

export const MAX_PRINTS = 64;
export const PRINT_LIFE = 8.5; // seconds
export const PRINT_FADE = 1; // seconds at the end of its life spent shrinking

export function createTrail() {
  return { prints: [] };
}

// A foot landed at page px (x, y). `now` is seconds since start.
export function addPrint(trail, x, y, now) {
  trail.prints.push({ x, y, born: now });
  if (trail.prints.length > MAX_PRINTS) trail.prints.shift();
}

// Drop prints that have lived out their life.
export function pruneTrail(trail, now) {
  while (trail.prints.length && now - trail.prints[0].born > PRINT_LIFE) trail.prints.shift();
}

// 1 for most of a print's life, falling to 0 over its last second.
export function printSize(print, now) {
  const left = PRINT_LIFE - (now - print.born);
  return Math.max(0, Math.min(1, left / PRINT_FADE));
}
