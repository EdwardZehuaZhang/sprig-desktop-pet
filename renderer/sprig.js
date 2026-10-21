// Sprig's page: runs the simulation at a fixed 1/60 s step, draws him and
// his footprints on a full screen transparent canvas, and tells the main
// process whether the pointer is over his drawing so clicks only stop on him.

import { createPet, stepSteering, STEP } from "../src/steering.js";
import { DIRS, dirForFacing } from "../src/directions.js";
import { wander } from "../src/wander.js";
import { createTrail, stepTrail, printSize, STRIDE } from "../src/footprints.js";
import { makeCardTasks, nextAskDelay } from "../src/cards.js";

const host = window.sprigHost ?? {
  setOverPet() {},
  log() {},
  sendCard() {},
  onCardAnswer() {},
  onAskPhoto() {},
  onAskTimer() {},
  onWorking() {},
  onTimerDone() {},
  card: { w: 280, h: 330 },
  debug: false,
  demo: false,
};

// The turnaround drawings are 343 x 318 with his feet on the line y = 302,
// centred left to right. We draw them at about a third of that size.
const FRAME_W = 343;
const FRAME_H = 318;
const FEET_X = FRAME_W / 2;
const FEET_Y = 302;
const SCALE = 0.36;
const SPRITE_W = FRAME_W * SCALE;
const SPRITE_H = FRAME_H * SCALE;

// Walking bob until real walk cycle frames exist: one little hop every
// STRIDE px walked (shared with the footprints, so each landing leaves a
// print), and the bounce keeps pace with his feet at any speed.
const BOB_HEIGHT = 3; // px at full walking speed

// How solid a pixel of his drawing has to be to count as "on Sprig".
const HIT_ALPHA = 40;

const EDGE = 8; // px kept between Sprig and the screen edges

const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");

const frames = {}; // dir -> HTMLImageElement
const alpha = {}; // dir -> Uint8ClampedArray of the drawing's alpha, for hit testing

function loadFrames() {
  return Promise.all(
    DIRS.map(
      (dir) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            frames[dir] = img;
            const c = new OffscreenCanvas(FRAME_W, FRAME_H);
            const g = c.getContext("2d");
            g.drawImage(img, 0, 0);
            const rgba = g.getImageData(0, 0, FRAME_W, FRAME_H).data;
            const a = new Uint8ClampedArray(FRAME_W * FRAME_H);
            for (let i = 0; i < a.length; i++) a[i] = rgba[i * 4 + 3];
            alpha[dir] = a;
            resolve();
          };
          img.onerror = () => reject(new Error(`could not load sprig-${dir}.png`));
          img.src = `../assets/frames/sprig-${dir}.png`;
        }),
    ),
  );
}

// Screen size and the box his feet are allowed to stand in.
let view = { w: 0, h: 0, dpr: 1 };
let bounds = { left: 0, right: 0, top: 0, bottom: 0 };

function fitCanvas() {
  view = { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  canvas.width = Math.round(view.w * view.dpr);
  canvas.height = Math.round(view.h * view.dpr);
  bounds = {
    left: SPRITE_W / 2 + EDGE,
    right: view.w - SPRITE_W / 2 - EDGE,
    top: FEET_Y * SCALE + EDGE,
    bottom: view.h - EDGE,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Simulation state.
let pet;
let task = wander;
let taskState;
let clock = 0; // seconds of simulation since start
const trail = createTrail();

// Cards (the camera, the focus timer) are their own windows, drawn by the
// main process. The tasks only need their size, and to tuck the near edge
// behind his body.
const cards = makeCardTasks(host.card, SPRITE_W * 0.2);
// Seconds until he next fetches the camera. (With SPRIG_DEMO=1 the main
// process asks for the first one a few seconds after the screen is unlocked.)
let askIn = nextAskDelay();
// Jobs waiting for him to finish what he is doing, e.g. a timer that ran out
// while he was fetching the camera.
const queue = [];

function setTask(next, opts) {
  task = next;
  taskState = task.start(pet, bounds, view, opts);
  if (host.debug) host.log(`task ${task.id}${opts?.kind ? " " + opts.kind : ""}`);
}

// Start a job now if he's only wandering, otherwise after what he's doing.
function want(next, opts) {
  if (task === wander) setTask(next, opts);
  else queue.push([next, opts]);
}

const busyWithCard = () => task !== wander || queue.length > 0;

function startPet() {
  fitCanvas();
  pet = createPet(view.w * 0.5, view.h * 0.8);
  taskState = task.start(pet, bounds, view);
}

// Her answer on a card he brought ("photo", "start", "dismiss" or "closed").
// "start" means she started the focus timer: he takes the card away again.
host.onCardAnswer(({ answer, rect }) => {
  if (task !== cards.fetch || taskState.answer) return;
  taskState.answer = answer;
  if (answer === "start" && rect) queue.unshift([cards.stow, { rect }]);
});
// Tray menu: "Ask for a photo now" and "Start a focus timer now".
host.onAskPhoto(() => !busyWithCard() && setTask(cards.fetch, { kind: "camera" }));
host.onAskTimer(() => !busyWithCard() && setTask(cards.fetch, { kind: "timer", data: { app: null } }));
// The main process noticed she has been working for a while in one app.
host.onWorking(({ app }) => {
  if (!busyWithCard()) setTask(cards.fetch, { kind: "timer", data: { app } });
});
// Her focus timer ran out: bring the "time's up" card back in.
host.onTimerDone(({ minutes }) => want(cards.fetch, { kind: "timer-done", data: { minutes } }));

function tick(dt) {
  clock += dt;
  const result = task.run(pet, taskState, dt, bounds, view);
  if (taskState.events) {
    for (const e of taskState.events) host.sendCard(e);
    taskState.events.length = 0;
  }
  if (result === "done") {
    const wasCamera = task === cards.fetch && taskState.kind === "camera";
    const [next, opts] = queue.shift() ?? [wander];
    setTask(next, opts);
    if (wasCamera) askIn = nextAskDelay();
  } else if (task === wander) {
    askIn -= dt;
    if (askIn <= 0) {
      askIn = nextAskDelay();
      setTask(cards.fetch, { kind: "camera" });
    }
  }
  stepSteering(pet, dt);
  stepTrail(trail, pet, clock);
  // Never let him wander off the glass, even if the screen shrinks under him.
  pet.pos.x = clamp(pet.pos.x, bounds.left, bounds.right);
  pet.pos.y = clamp(pet.pos.y, bounds.top, bounds.bottom);
}

// Where his drawing sits this frame, in screen px. Shared by drawing and
// hit testing so they always agree.
function placement() {
  const speed = Math.hypot(pet.vel.x, pet.vel.y);
  const effort = Math.min(1, speed / pet.speed);
  const hop = Math.abs(Math.sin((pet.distanceWalked / STRIDE) * Math.PI));
  const bob = hop * BOB_HEIGHT * effort;
  const dir = dirForFacing(pet.facing);
  return {
    dir,
    bob,
    x: pet.pos.x - FEET_X * SCALE,
    y: pet.pos.y - FEET_Y * SCALE - bob,
  };
}

function draw() {
  const p = placement();
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);

  drawFootprints();

  // A soft shadow under his feet that tightens a touch as he hops up.
  const shrink = 1 - p.bob / (BOB_HEIGHT * 6);
  ctx.save();
  ctx.fillStyle = "rgba(20, 40, 30, 0.16)";
  ctx.beginPath();
  ctx.ellipse(pet.pos.x, pet.pos.y - 2, SPRITE_W * 0.3 * shrink, SPRITE_W * 0.07 * shrink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(frames[p.dir], p.x, p.y, SPRITE_W, SPRITE_H);

  if (host.debug) {
    ctx.strokeStyle = "rgba(200, 60, 60, 0.6)";
    ctx.beginPath();
    ctx.arc(pet.target.x, pet.target.y, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// One print: a round heel pad and three toes, pointing the way he walked,
// laid flat on the desktop floor (squashed top to bottom like his shadow).
function drawPrint(print) {
  const k = printSize(print, clock) * SCALE * 3.4;
  if (k <= 0) return;
  ctx.save();
  ctx.translate(print.x, print.y);
  ctx.scale(1, 0.55);
  ctx.rotate(print.angle);
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.4, 2.9, 0, 0, Math.PI * 2);
  for (const [tx, ty] of [[4.3, -2.6], [5.3, 0], [4.3, 2.6]]) {
    ctx.moveTo(tx + 1.25, ty);
    ctx.arc(tx, ty, 1.25, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

function drawFootprints() {
  ctx.fillStyle = "rgba(78, 150, 113, 0.55)"; // Deep Mint, a little darker so it reads on white
  for (const print of trail.prints) drawPrint(print);
}

// Pointer tracking and click-through.
let pointer = null; // last known pointer position, or null when it left
let overPet = false;

function pointerOnSprig() {
  if (!pointer) return false;
  const p = placement();
  const u = Math.floor((pointer.x - p.x) / SCALE);
  const v = Math.floor((pointer.y - p.y) / SCALE);
  if (u < 0 || v < 0 || u >= FRAME_W || v >= FRAME_H) return false;
  return alpha[p.dir][v * FRAME_W + u] > HIT_ALPHA;
}

function updateHover() {
  const now = pointerOnSprig();
  if (now !== overPet) {
    overPet = now;
    host.setOverPet(now);
    document.body.style.cursor = now ? "grab" : "";
    if (host.debug) host.log(`pointer ${now ? "over" : "off"} Sprig, clicks ${now ? "caught" : "pass through"}`);
  }
}

window.addEventListener("mousemove", (e) => {
  pointer = { x: e.clientX, y: e.clientY };
  updateHover();
});
document.addEventListener("mouseleave", () => {
  pointer = null;
  updateHover();
});
window.addEventListener("resize", fitCanvas);

// Fixed step loop: the screen may refresh at 60, 120 or anything else, but
// the simulation always advances in 1/60 s steps so his speed never changes.
let last = 0;
let carry = 0;
let lastLog = 0;

function frame(now) {
  if (last === 0) last = now;
  // After a long stall (laptop asleep), don't try to catch up all at once.
  carry += Math.min(0.25, (now - last) / 1000);
  last = now;
  while (carry >= STEP) {
    tick(STEP);
    carry -= STEP;
  }
  draw();
  updateHover();

  if (host.debug && now - lastLog > 1000) {
    lastLog = now;
    const speed = Math.hypot(pet.vel.x, pet.vel.y);
    host.log(
      `${task.id}/${taskState.phase} pos ${pet.pos.x.toFixed(1)},${pet.pos.y.toFixed(1)} ` +
        `target ${pet.target.x.toFixed(1)},${pet.target.y.toFixed(1)} ` +
        `speed ${speed.toFixed(1)} facing ${pet.facing.toFixed(0)} frame ${dirForFacing(pet.facing)}`,
    );
  }
  requestAnimationFrame(frame);
}

loadFrames()
  .then(() => {
    startPet();
    if (host.debug) host.log(`ready, screen ${view.w}x${view.h} at ${view.dpr}x, camera in ${askIn.toFixed(0)} s`);
    requestAnimationFrame(frame);
  })
  .catch((err) => host.log(`failed to start: ${err.message}`));
