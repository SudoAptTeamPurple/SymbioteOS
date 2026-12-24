// The only way from the page to the main process. Every call is checked again there.
const { contextBridge, ipcRenderer } = require("electron");
const CALLS = ["info", "state", "address", "search", "suggest", "more", "video", "reload", "comments", "channel", "playlist", "find", "newest", "history", "watched", "forget", "follow", "list", "makeList", "dropList", "keep", "set", "official", "copyLink", "openVideo", "openLink", "importChannels", "exportChannels"];
contextBridge.exposeInMainWorld("tube", {
  call: async (name, ...args) => {
    if (!CALLS.includes(name)) throw new Error("Unknown call.");
    const { value, error } = await ipcRenderer.invoke(`tube:${name}`, ...args);
    if (error) throw new Error(error);
    return value;
  },
  on: (listener) => { ipcRenderer.on("tube:event", (_event, message) => listener(message)); },
});
