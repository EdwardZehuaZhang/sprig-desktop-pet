// The only bridge between Sprig's page and the main process: the page can
// say whether the pointer is over him, and nothing else.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sprigHost", {
  setOverPet: (over) => ipcRenderer.send("sprig:over-pet", Boolean(over)),
  debug: process.env.SPRIG_DEBUG === "1",
  log: (msg) => ipcRenderer.send("sprig:log", String(msg)),
});
