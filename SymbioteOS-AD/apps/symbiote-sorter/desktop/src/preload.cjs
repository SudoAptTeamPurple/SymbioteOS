// The only way from the page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
const CALLS = ["info", "state", "vault", "save", "remove", "preview", "run", "stop", "runs", "files", "undo", "pick", "export", "import", "exit"];
contextBridge.exposeInMainWorld("sorterShell", {
  call: async (name, ...args) => {
    if (!CALLS.includes(name)) throw new Error("Unknown call.");
    const { value, error } = await ipcRenderer.invoke(`sorter:${name}`, ...args);
    if (error) throw new Error(error);
    return value;
  },
  on: (listener) => { ipcRenderer.on("sorter:event", (_event, message) => listener(message)); },
});
