// Picking one of the 8 turnaround drawings from Sprig's facing angle.
//
// The turnaround goes clockwise from the front, one drawing per 45 degrees:
// s (front), se, e (his right side, nose pointing screen right), ne, n (back),
// nw, w (nose pointing screen left), sw. Checked against the drawings: in e
// his eye sits on the right edge of his head, in w on the left, and se and sw
// show his face turned right and left.
//
// Facing is in screen degrees (0 right, 90 down the screen, 180 left,
// 270 up). Walking down the screen means walking toward the viewer, so he
// shows his front; walking up the screen shows his back.

export const DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];

// Screen angle each drawing faces: s is 90, and each step round the
// turnaround is 45 degrees less (se 45, e 0, ne 315, n 270, ...).
export function dirForFacing(facing) {
  const index = Math.round((90 - facing) / 45);
  return DIRS[((index % 8) + 8) % 8];
}
