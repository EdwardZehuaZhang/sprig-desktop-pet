// Sprig's page: runs the simulation at a fixed 1/60 s step, draws him from
// his 3D model (renderer/model.js) over a 2D layer for his shadow and
// footprints, and tells the main process whether the pointer is over him so
// clicks only stop on him.

import { createPet, stepSteering, settle, setGear, STEP } from "../src/steering.js";
import { grab, hold, release, stepThrow } from "../src/throw.js";
import { dirForFacing } from "../src/directions.js";
import { wander } from "../src/wander.js";
import { createTrail, addPrint, pruneTrail, printSize } from "../src/footprints.js";
import { makeCardTasks, nextAskDelay } from "../src/cards.js";
import { makeAntics, makeDeck } from "../src/antics.js";
import { createModel, PX_PER_UNIT } from "./model.js";
import { createSounds } from "./sounds.js";

const host = window.sprigHost ?? {
  setOverPet() {},
  log() {},
  sendCard() {},
  onCardAnswer() {},
  onAskPhoto() {},
  onAskTimer() {},
  onWorking() {},
  onTimerDone() {},
  onFriendPhoto() {},
  onSound() {},
  loadModel: () => Promise.reject(new Error("no host")),
  character: () => Promise.reject(new Error("no host")),
  card: { w: 280, h: 330 },
  debug: false,
  demo: false,
};

// Footprint and shadow colours; the main process sends the character's own.
const colours = { print: "rgba(78, 150, 113, 0.5)", shadow: "rgba(20, 40, 30, 0.16)" };

// His size on screen, from the model: about 1.2 units wide and 1.15 tall.
const BODY_W = 1.2 * PX_PER_UNIT;
const BODY_H = 1.15 * PX_PER_UNIT;
const EDGE = 8; // px kept between Sprig and the screen edges

const ground = document.getElementById("ground"); // shadow and footprints
const ctx = ground.getContext("2d");
const modelCanvas = document.getElementById("model");
let model;

// Screen size and the box his feet are allowed to stand in.
let view = { w: 0, h: 0, dpr: 1 };
let bounds = { left: 0, right: 0, top: 0, bottom: 0 };

function fitCanvas() {
  view = { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  ground.width = Math.round(view.w * view.dpr);
  ground.height = Math.round(view.h * view.dpr);
  model?.resize(view.w, view.h, view.dpr);
  bounds = {
    left: BODY_W / 2 + EDGE,
    right: view.w - BODY_W / 2 - EDGE,
    top: BODY_H + EDGE,
    bottom: view.h - EDGE,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Simulation state.
let pet;
let task = wander;
let taskState;
let clock = 0; // seconds of simulation since start
let lean = 0; // 0 standing tall, 1 leaning forward at a run
let pointer = null; // last known pointer position, or null when it left
const trail = createTrail();

// Cards (the camera, the focus timer) are their own windows, drawn by the
// main process. The tasks only need their size, and how far from his centre
// the card's near edge sits so his hands reach it.
const cards = makeCardTasks(host.card, BODY_W * 0.22, BODY_W);
// What he does between stretches of wandering, dealt from a shuffled deck
// like the goose's. The first one is always zoomies, so the fun one comes early.
const antics = makeAntics(BODY_W);
const deck = makeDeck([antics.zoomies, antics.zoomies, antics.visit, antics.visit, antics.look]);
let firstAntic = true;

// Little sounds: a soft pat on every footfall and a chirp whenever he starts
// something new, like the goose's pats and honks. The tray menu turns them off.
const sounds = createSounds();
host.onSound((on) => sounds.setOn(on));

// Seconds until he next fetches the camera. (With SPRIG_DEMO=1 the main
// process asks for the first one a few seconds after the screen is unlocked.)
let askIn = nextAskDelay();
// Jobs waiting for him to finish what he is doing, e.g. a timer that ran out
// while he was fetching the camera.
const queue = [];

function setTask(next, opts) {
  task = next;
  taskState = task.start(pet, bounds, view, opts);
  if (task !== wander) sounds.chirp();
  if (host.debug) host.log(`task ${task.id}${opts?.kind ? " " + opts.kind : ""}`);
}

// Start a job now if he's only wandering, otherwise after what he's doing.
function want(next, opts) {
  if (task === wander) setTask(next, opts);
  else queue.push([next, opts]);
}

// The next antic from the deck. Visiting the pointer needs to know where it
// is; if it has never been seen, deal again.
function nextAntic() {
  let next = firstAntic ? antics.zoomies : deck.next();
  firstAntic = false;
  if (next === antics.visit && !pointer) next = deck.next();
  if (next === antics.visit && !pointer) next = antics.look;
  return [next, next === antics.visit ? { pointer } : undefined];
}

// Picked up by the pointer, flying after a throw, or sitting dizzy after
// landing (src/throw.js). null the rest of the time.
let held = null;

// Busy with a card, or one is already waiting its turn.
const isCard = (t) => t === cards.fetch || t === cards.stow;
const busyWithCard = () => isCard(task) || queue.some(([t]) => isCard(t));

function startPet() {
  fitCanvas();
  pet = createPet(view.w * 0.5, view.h * 0.8);
  taskState = task.start(pet, bounds, view);
  // The film's recording rig steers its pointer to him with this.
  if (host.demo) window.sprigAt = () => ({ x: pet.pos.x, y: pet.pos.y - (held ? held.lift : 0), h: BODY_H, task: task.id, held: held?.mode ?? null });
}

// Her answer on a card he brought ("photo", "start", "dismiss" or "closed").
// "start" means she started the focus timer: he takes the card away again.
host.onCardAnswer(({ answer, rect }) => {
  if (task !== cards.fetch || taskState.answer) return;
  taskState.answer = answer;
  if (answer === "start" && rect) queue.unshift([cards.stow, { rect }]);
  // She wants to answer a friend's photo: off he goes for the camera.
  if (answer === "reply") queue.unshift([cards.fetch, { kind: "camera", data: { replyTo: taskState.data?.from } }]);
});
// Tray menu: "Ask for a photo now" and "Start a focus timer now".
host.onAskPhoto(() => !busyWithCard() && want(cards.fetch, { kind: "camera" }));
host.onAskTimer(() => !busyWithCard() && want(cards.fetch, { kind: "timer", data: { app: null } }));
// The main process noticed she has been working for a while in one app.
host.onWorking(({ app }) => {
  if (!busyWithCard()) want(cards.fetch, { kind: "timer", data: { app } });
});
// A friend shared a photo: carry it in.
host.onFriendPhoto(({ from, id }) => want(cards.fetch, { kind: "friend-photo", data: { from, id } }));
// Her focus timer ran out: bring the "time's up" card back in.
host.onTimerDone(({ minutes }) => want(cards.fetch, { kind: "timer-done", data: { minutes } }));

function tick(dt) {
  clock += dt;
  pruneTrail(trail, clock);
  if (held) {
    lean = 0;
    if (held.mode === "held") return;
    const r = stepThrow(held, pet, dt, bounds);
    if (held.landed) {
      held.landed = false;
      sounds.pat();
    }
    if (r === "done") {
      held = null;
      settle(pet);
      setGear(pet, "walk");
      pet.lookAt = null;
      pet.anim = "walk";
      // He gets over it: back to wandering, then whatever comes next.
      setTask(wander);
    }
    return;
  }
  const result = task.run(pet, taskState, dt, bounds, view);
  if (taskState.events) {
    for (const e of taskState.events) host.sendCard(e);
    taskState.events.length = 0;
  }
  if (result === "done") {
    const wasCamera = task === cards.fetch && taskState.kind === "camera";
    const after = taskState.after;
    if (queue.length) setTask(...queue.shift());
    else if (task === wander) setTask(...nextAntic());
    else setTask(wander, after);
    if (wasCamera) askIn = nextAskDelay();
  } else if (task === wander) {
    askIn -= dt;
    if (askIn <= 0) {
      askIn = nextAskDelay();
      setTask(cards.fetch, { kind: "camera" });
    }
  }
  stepSteering(pet, dt);
  // His forward lean eases in while he runs, about half a second to settle.
  lean += ((pet.running ? 1 : 0) - lean) * 0.075;
  // Keep him on the glass, give or take one body width past the side edges:
  // fetching and stowing cards takes him out there, and wandering walks him
  // back in rather than snapping him.
  const reach = bounds.left + BODY_W;
  pet.pos.x = clamp(pet.pos.x, bounds.left - reach, bounds.right + reach);
  pet.pos.y = clamp(pet.pos.y, bounds.top, bounds.bottom);
}

// Ground layer: a soft shadow under him, and his footprints.
function drawGround() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.clearRect(0, 0, view.w, view.h);

  ctx.fillStyle = colours.print; // the character's deep colour, a little see-through so it reads on white
  for (const p of trail.prints) {
    const r = 2.6 * printSize(p, clock);
    if (r <= 0) continue;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = colours.shadow;
  ctx.beginPath();
  // Lifted off the floor, his shadow shrinks.
  const shrink = 1 / (1 + (held ? held.lift : 0) / 160);
  ctx.ellipse(pet.pos.x, pet.pos.y - 1, BODY_W * 0.36 * shrink, BODY_W * 0.09 * shrink, 0, 0, Math.PI * 2);
  ctx.fill();

  if (host.debug) {
    ctx.strokeStyle = "rgba(200, 60, 60, 0.6)";
    ctx.beginPath();
    ctx.arc(pet.target.x, pet.target.y, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// Pointer tracking and click-through (pointer is declared up top).
let overPet = false;

function pointerOnSprig() {
  if (!pointer) return false;
  // While he is held the window keeps the pointer, wherever it goes.
  if (held?.mode === "held") return true;
  // Cheap box check first (where he is drawn, lifted or not); only then ask the model.
  const feet = pet.pos.y - (held ? held.lift : 0);
  if (Math.abs(pointer.x - pet.pos.x) > BODY_W * 0.7 || pointer.y > feet + 6 || pointer.y < feet - BODY_H * 1.3) return false;
  return model.hit(pointer.x, pointer.y);
}

function updateHover() {
  const now = pointerOnSprig();
  if (now !== overPet) {
    overPet = now;
    host.setOverPet(now);
    document.body.style.cursor = now ? (held?.mode === "held" ? "grabbing" : "grab") : "";
    if (host.debug) host.log(`pointer ${now ? "over" : "off"} Sprig, clicks ${now ? "caught" : "pass through"}`);
  }
}

window.addEventListener("mousemove", (e) => {
  pointer = { x: e.clientX, y: e.clientY };
  if (held?.mode === "held") hold(held, pet, pointer, clock);
  updateHover();
});
// Press on him to pick him up (not while he's busy with a card), let go to throw.
window.addEventListener("mousedown", (e) => {
  if (e.button !== 0 || !model || held || isCard(task)) return;
  pointer = { x: e.clientX, y: e.clientY };
  if (!pointerOnSprig()) return;
  held = grab(pet, pointer, clock);
  pet.vel.x = pet.vel.y = 0;
  hold(held, pet, pointer, clock);
  sounds.chirp();
  document.body.style.cursor = "grabbing";
  if (host.debug) host.log("picked up");
});
window.addEventListener("mouseup", (e) => {
  if (held?.mode !== "held") return;
  pointer = { x: e.clientX, y: e.clientY };
  release(held, clock);
  document.body.style.cursor = "";
  if (host.debug) host.log(`thrown ${Math.hypot(held.vx, held.vy).toFixed(0)} px/s`);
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
  const dt = Math.min(0.25, (now - last) / 1000);
  carry += dt;
  last = now;
  while (carry >= STEP) {
    tick(STEP);
    carry -= STEP;
  }

  // Held or flying he flails with his arms out; dizzy he just stands.
  const flailing = held && held.mode !== "dizzy";
  const landed = model.update(dt, {
    pos: pet.pos,
    facing: pet.facing,
    clip: flailing ? "push" : pet.anim,
    speed: held ? 0 : Math.hypot(pet.vel.x, pet.vel.y),
    lean,
    lift: held ? held.lift : 0,
    roll: held ? held.roll : 0,
  });
  for (const p of held ? [] : landed) {
    addPrint(trail, p.x, p.y, clock);
    // Out of sight past the edge, his feet make no sound.
    if (p.x > 0 && p.x < view.w) sounds.pat();
  }
  drawGround();
  model.render();
  updateHover();

  if (host.debug && now - lastLog > 1000) {
    lastLog = now;
    const speed = Math.hypot(pet.vel.x, pet.vel.y);
    host.log(
      `${task.id}/${taskState.phase} ${pet.anim} pos ${pet.pos.x.toFixed(1)},${pet.pos.y.toFixed(1)} ` +
        `target ${pet.target.x.toFixed(1)},${pet.target.y.toFixed(1)} ` +
        `speed ${speed.toFixed(1)} facing ${pet.facing.toFixed(0)} (${dirForFacing(pet.facing)}) prints ${trail.prints.length}`,
    );
  }
  requestAnimationFrame(frame);
}

host
  .character()
  .then((c) => Object.assign(colours, c.theme))
  .catch(() => {})
  .then(() => host.loadModel())
  .then((data) => createModel(modelCanvas, data))
  .then((m) => {
    model = m;
    startPet();
    if (host.debug) host.log(`ready, screen ${view.w}x${view.h} at ${view.dpr}x, camera in ${askIn.toFixed(0)} s`);
    requestAnimationFrame(frame);
  })
  .catch((err) => host.log(`failed to start: ${err.message}`));
