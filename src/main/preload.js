'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const events = ['progress', 'game', 'toast', 'optifine', 'window', 'config', 'player'];
contextBridge.exposeInMainWorld('versus', {
  call: (cmd, arg) => ipcRenderer.invoke('versus', cmd, arg),
  on: (name, fn) => { if (events.includes(name)) ipcRenderer.on(name, (_e, data) => fn(data)); },
  pathOf: (file) => webUtils.getPathForFile(file),
});
