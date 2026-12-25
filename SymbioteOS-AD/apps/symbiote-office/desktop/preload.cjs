// The only way from the page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
const CALLS = ["info", "launch", "folder", "list", "recent", "star", "open", "read", "write", "create", "saveAs", "cancelSave", "drafts", "draft", "readDraft", "dropDraft", "dirty", "pdf", "print", "reveal", "link", "clip", "paste", "exit", "stay"];
contextBridge.exposeInMainWorld("officeShell", {
  call: async (name, ...args) => {
    if (!CALLS.includes(name)) throw new Error("Unknown call.");
    const { value, error } = await ipcRenderer.invoke(`office:${name}`, ...args);
    if (error) throw new Error(error);
    return value;
  },
  on: (listener) => { ipcRenderer.on("office:event", (_event, message) => listener(message)); },
});
