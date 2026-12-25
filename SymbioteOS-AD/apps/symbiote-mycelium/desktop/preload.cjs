// The only way from the page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("notesShell", {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke("notes:call", name, ...args);
    if (r.ok) return r.value;
    throw new Error(r.error);
  },
  on: (listener) => { ipcRenderer.on("notes:event", (_event, message) => listener(message)); },
});
