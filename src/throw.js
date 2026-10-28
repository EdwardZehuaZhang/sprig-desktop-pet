// Picking Sprig up and throwing him, like grabbing the goose.
//
// Press on him and he dangles from the pointer. Let go and he flies off the
// way the pointer was moving, tumbling, lands, bounces once or twice, slides
// to a stop, sits dizzy for a moment and then wanders off again as if nothing
// happened. A plain click and release just drops him where he is.
//
// Positions are screen px. `pet.pos` stays the spot on the floor under him
// (where his shadow is); `lift` is how high above it he is drawn.
//
// No DOM here, so the tests can run it in plain Node.

export const HOLD_LIFT = 26; // px he dangles above his shadow while held
const GRAVITY = 2600; // px per second squared, pulling his lift down
const MAX_THROW = 2400; // px per second, fastest he can be thrown
const LAUNCH = 300; // px per second of upward lift for a gentle toss
const LAUNCH_PER_SPEED = 0.25; // extra lift per px/s of throw
const MAX_LAUNCH = 800;
const BOUNCE = 0.38; // share of the fall speed he bounces back up with
const MIN_BOUNCE = 260; // falling slower than this, he lands instead of bouncing
const SLIDE_DRAG = 1800; // px per second squared, slowing him on the floor
const WALL = 0.55; // share of the speed he keeps off a screen edge
const DIZZY = 1.4; // seconds he sits dizzy after landing
const HISTORY = 0.1; // seconds of pointer movement used for the throw

// Start holding him. `p` is the pointer, `t` the clock in seconds.
export function grab(pet, p, t) {
  return {
    mode: "held",
    lift: HOLD_LIFT,
    liftVel: 0,
    vx: 0,
    vy: 0,
    roll: 0, // radians, his tumble in the screen plane
    rollVel: 0,
    spin: 0, // degrees per second of turning while he flies
    clock: 0,
    off: { x: pet.pos.x - p.x, y: pet.pos.y - p.y },
    hist: [{ t, x: p.x, y: p.y }],
  };
}

// The pointer moved while he is held: he follows it, swinging a little.
export function hold(g, pet, p, t) {
  pet.pos.x = p.x + g.off.x;
  pet.pos.y = p.y + g.off.y + HOLD_LIFT;
  g.hist.push({ t, x: p.x, y: p.y });
  while (g.hist.length > 2 && t - g.hist[0].t > HISTORY) g.hist.shift();
}

// Let go: throw him the way the pointer was going.
export function release(g, t) {
  const first = g.hist[0];
  const last = g.hist[g.hist.length - 1];
  const span = Math.max(1 / 60, last.t - first.t);
  // A pointer that stopped before letting go throws nothing.
  const fresh = t - last.t < 0.06;
  let vx = fresh ? (last.x - first.x) / span : 0;
  let vy = fresh ? (last.y - first.y) / span : 0;
  const speed = Math.hypot(vx, vy);
  if (speed > MAX_THROW) {
    vx *= MAX_THROW / speed;
    vy *= MAX_THROW / speed;
  }
  const s = Math.min(speed, MAX_THROW);
  g.mode = "fly";
  // He is a plush, not a ball: air drag takes most of the throw's speed, and
  // thrown up the screen, most of it goes into height rather than distance.
  g.vx = vx * 0.5;
  g.vy = vy * 0.3;
  g.liftVel = s > 60 ? Math.min(MAX_LAUNCH, LAUNCH + s * LAUNCH_PER_SPEED - Math.min(0, vy) * 0.3) : 0;
  g.rollVel = Math.max(-14, Math.min(14, vx / 90));
  g.spin = s > 60 ? Math.sign(vx || 1) * Math.min(720, s * 0.5) : 0;
  return g;
}

// One step of flying, bouncing, sliding and sitting dizzy.
// Returns "fly" or "dizzy" while it goes on, then "done".
export function stepThrow(g, pet, dt, bounds) {
  g.clock += dt;
  if (g.mode === "fly") {
    pet.pos.x += g.vx * dt;
    pet.pos.y += g.vy * dt;
    g.liftVel -= GRAVITY * dt;
    g.lift += g.liftVel * dt;
    // The top of the screen is a ceiling: he bonks it and falls.
    const room = pet.pos.y - bounds.top;
    if (g.lift > room) {
      g.lift = Math.max(0, room);
      if (g.liftVel > 0) g.liftVel = 0;
    }
    pet.facing = (pet.facing + g.spin * dt + 360) % 360;
    g.roll += g.rollVel * dt;
    // Screen edges: he bounces off them.
    if (pet.pos.x < bounds.left) { pet.pos.x = bounds.left; g.vx = Math.abs(g.vx) * WALL; g.rollVel *= -1; }
    if (pet.pos.x > bounds.right) { pet.pos.x = bounds.right; g.vx = -Math.abs(g.vx) * WALL; g.rollVel *= -1; }
    if (pet.pos.y < bounds.top) { pet.pos.y = bounds.top; g.vy = Math.abs(g.vy) * WALL; }
    if (pet.pos.y > bounds.bottom) { pet.pos.y = bounds.bottom; g.vy = -Math.abs(g.vy) * WALL; }
    if (g.lift <= 0) {
      g.lift = 0;
      g.landed = true; // the page plays a pat for each touchdown
      if (-g.liftVel > MIN_BOUNCE) {
        g.liftVel = -g.liftVel * BOUNCE;
        g.vx *= 0.6;
        g.vy *= 0.6;
        g.rollVel *= 0.5;
        g.spin *= 0.4;
      } else {
        g.liftVel = 0;
        g.mode = "slide";
      }
    }
    return "fly";
  }
  if (g.mode === "slide") {
    const v = Math.hypot(g.vx, g.vy);
    const keep = v > 0 ? Math.max(0, v - SLIDE_DRAG * dt) / v : 0;
    g.vx *= keep;
    g.vy *= keep;
    pet.pos.x = Math.min(bounds.right, Math.max(bounds.left, pet.pos.x + g.vx * dt));
    pet.pos.y = Math.min(bounds.bottom, Math.max(bounds.top, pet.pos.y + g.vy * dt));
    // Roll back upright, the short way round.
    g.roll = Math.atan2(Math.sin(g.roll), Math.cos(g.roll)) * Math.max(0, 1 - 12 * dt);
    if (v < 5 && Math.abs(g.roll) < 0.02) {
      g.mode = "dizzy";
      g.clock = 0;
    }
    return "fly";
  }
  if (g.mode === "dizzy") {
    // A little wobble that dies away.
    g.roll = 0.14 * Math.sin(g.clock * 13) * Math.max(0, 1 - g.clock / DIZZY);
    if (g.clock >= DIZZY) {
      g.roll = 0;
      return "done";
    }
    return "dizzy";
  }
  return "fly";
}
