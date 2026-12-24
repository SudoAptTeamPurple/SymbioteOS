// The only way from a page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
const CALLS = ["info", "fs", "spawn", "terminal", "input", "end", "kill", "resize", "trash", "show", "menu", "save", "db", "vault", "open-code"];
contextBridge.exposeInMainWorld("sosShell", {
  call: (name, ...args) => (CALLS.includes(name) ? ipcRenderer.invoke(`sos:${name}`, ...args) : Promise.reject(new Error("Unknown call."))),
  on: (listener) => { ipcRenderer.on("sos:event", (_event, message) => listener(message)); },
});
