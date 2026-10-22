// Bridge for the cards Sprig carries (camera, a friend's photo, focus timer,
// time's up). A card can ask for the camera, save and send a photo, show a
// friend's photo, start the focus timer, and give its answer. Nothing else.

const { contextBridge, ipcRenderer } = require("electron");

const query = new URLSearchParams(globalThis.location?.search ?? "");

contextBridge.exposeInMainWorld("card", {
  kind: query.get("kind") || "camera",
  data: JSON.parse(query.get("data") || "null"),
  // The character's name and card colours.
  theme: JSON.parse(query.get("theme") || "null"),
  demo: process.env.SPRIG_DEMO === "1",
  // Called once Sprig lets go of the card, so its buttons only work then.
  onReady: (fn) => ipcRenderer.on("card:ready", () => fn()),
  askCamera: () => ipcRenderer.invoke("card:ask-camera"),
  // Returns { file, sent }: where it was saved, and whether it went to friends.
  savePhoto: (dataUrl, replyTo) => ipcRenderer.invoke("card:save-photo", String(dataUrl), replyTo ? String(replyTo) : null),
  // A friend's photo for a "friend-photo" card, as a data URL.
  getPhoto: (id) => ipcRenderer.invoke("card:get-photo", String(id)),
  showPhoto: (file) => ipcRenderer.send("card:show-photo", String(file)),
  startTimer: (minutes) => ipcRenderer.send("card:start-timer", Number(minutes)),
  answer: (kind) => ipcRenderer.send("card:answer", String(kind)),
  close: () => ipcRenderer.send("card:close"),
});
