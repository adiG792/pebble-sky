const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("bobBridge", {
  onEvent: (fn) => ipcRenderer.on("bob:event", (_e, ev) => fn(ev)),
  openBar: () => ipcRenderer.send("bob:open-bar"),
  hover: (over) => ipcRenderer.send("bob:hover", !!over),
});
