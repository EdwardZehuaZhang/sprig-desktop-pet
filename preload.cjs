// The only bridge between Sprig's page and the main process: the page can
// say whether the pointer is over him, move the cards he carries, and hear
// about her answers, her work and her focus timer.

const { contextBridge, ipcRenderer } = require("electron");

// The camera card's size in screen px. The main process makes the window this
// size, and the camera task needs it to know where to hold it.
const CARD = { w: 280, h: 330 };

contextBridge.exposeInMainWorld("sprigHost", {
  setOverPet: (over) => ipcRenderer.send("sprig:over-pet", Boolean(over)),
  // { type: "card-open", kind, data, x, y }, { type: "card-move", x, y },
  // { type: "card-drop" } or { type: "card-close" }, in page px.
  sendCard: (msg) => ipcRenderer.send("sprig:card", msg),
  // Her answer on a card: { answer: "photo" | "start" | "dismiss" | "closed", rect }.
  onCardAnswer: (fn) => ipcRenderer.on("sprig:card-answer", (_e, msg) => fn(msg)),
  // The tray's "Ask for a photo now" and "Start a focus timer now".
  onAskPhoto: (fn) => ipcRenderer.on("sprig:ask-photo", () => fn()),
  onAskTimer: (fn) => ipcRenderer.on("sprig:ask-timer", () => fn()),
  // She has been working in one app for a while: { app }.
  onWorking: (fn) => ipcRenderer.on("sprig:working", (_e, msg) => fn(msg)),
  // A friend shared a photo: { from, id }.
  onFriendPhoto: (fn) => ipcRenderer.on("sprig:friend-photo", (_e, msg) => fn(msg)),
  // Her focus timer ran out: { minutes }.
  onTimerDone: (fn) => ipcRenderer.on("sprig:timer-done", (_e, msg) => fn(msg)),
  // The tray's Sounds switch: true or false.
  onSound: (fn) => ipcRenderer.on("sprig:sound", (_e, on) => fn(on)),
  // His 3D model, read from disk by the main process (pages can't fetch file:// URLs).
  loadModel: () => ipcRenderer.invoke("sprig:model"),
  // Who it is: { id, name, theme }, for footprint and shadow colours.
  character: () => ipcRenderer.invoke("sprig:character"),
  card: CARD,
  debug: process.env.SPRIG_DEBUG === "1",
  demo: process.env.SPRIG_DEMO === "1",
  log: (msg) => ipcRenderer.send("sprig:log", String(msg)),
});
