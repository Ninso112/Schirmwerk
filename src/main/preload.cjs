// WICHTIG: Preload-Scripts werden von Electron ausschließlich als
// CommonJS geladen — unabhängig von "type": "module" in der package.json.
// Deshalb .cjs-Endung und require() statt import.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  ipc: {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    on: (channel, listener) => {
      ipcRenderer.on(channel, listener);
      return () => {
        ipcRenderer.removeListener(channel, listener);
      };
    },
  },
});
