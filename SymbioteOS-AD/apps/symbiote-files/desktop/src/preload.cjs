// The only way from the page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
const CALLS = ["info", "places", "state", "view", "star", "vault", "list", "search", "stopSearch", "details", "text", "make", "rename", "check", "transfer", "tidyList", "tidy", "bin", "binList", "restore", "erase", "history", "record", "undo", "stop", "open", "copyPath", "sorter", "exit"];
contextBridge.exposeInMainWorld("desktopFiles", {
  call: async (name, ...args) => {
    if (!CALLS.includes(name)) throw new Error("Unknown call.");
    const { value, error } = await ipcRenderer.invoke(`files:${name}`, ...args);
    if (error) throw new Error(error);
    return value;
  },
  on: (listener) => { ipcRenderer.on("files:event", (_event, message) => listener(message)); },
});
