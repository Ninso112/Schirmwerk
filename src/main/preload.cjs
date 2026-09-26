// WICHTIG: Preload-Scripts werden von Electron ausschließlich als
// CommonJS geladen — unabhängig von "type": "module" in der package.json.
// Deshalb .cjs-Endung und require() statt import.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  ipc: {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    on: (channel, listener) => {
      // Nicht das rohe Event weiterreichen: event.sender ist der volle
      // ipcRenderer (Electron-Sicherheitscheckliste). Die Oberfläche braucht
      // nur die Nutzdaten; der Platzhalter hält die Signatur (event, …args).
      const weiter = (_event, ...args) => listener({}, ...args);
      ipcRenderer.on(channel, weiter);
      return () => {
        ipcRenderer.removeListener(channel, weiter);
      };
    },
  },
});
