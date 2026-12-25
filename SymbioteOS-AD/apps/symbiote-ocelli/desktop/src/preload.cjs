// Only the first page (connect.html) gets these. The photo pages get nothing from the app.
const { contextBridge, ipcRenderer } = require("electron");
if (location.protocol === "file:") {
  contextBridge.exposeInMainWorld("ocelli", {
    state: () => ipcRenderer.invoke("state"),
    connect: (address) => ipcRenderer.invoke("connect", address),
  });
}
