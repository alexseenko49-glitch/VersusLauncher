'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  run: (cmd) => ipcRenderer.send('overlay', cmd),
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
});
