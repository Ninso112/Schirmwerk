// WICHTIG: Preload-Scripts werden von Electron 28 ausschließlich als
// CommonJS geladen — unabhängig von "type": "module" in der package.json.
// Deshalb .cjs-Endung und require() statt import.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  app: {
    getVersion: () => ipcRenderer.invoke('app:getVersion'),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (payload) => ipcRenderer.invoke('settings:set', payload),
    testConnection: (payload) => ipcRenderer.invoke('settings:testConnection', payload),
  },
  ipc: {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    send: (channel, ...args) => ipcRenderer.send(channel, ...args),
    on: (channel, listener) => {
      ipcRenderer.on(channel, listener);
      return () => {
        ipcRenderer.removeListener(channel, listener);
      };
    },
    once: (channel, listener) => {
      ipcRenderer.once(channel, listener);
    },
  },
});

