// The only way from the page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("storydeck", {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke("storydeck:call", name, ...args);
    if (r.ok) return r.value;
    throw new Error(r.error);
  },
  on: (listener) => { ipcRenderer.on("storydeck:event", (_event, message) => listener(message)); },
});
