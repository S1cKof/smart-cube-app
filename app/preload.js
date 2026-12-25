const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('host', {
  load: () => ipcRenderer.invoke('load'),
  save: (data) => ipcRenderer.invoke('save', data),
  saveAnalysis: (text) => ipcRenderer.invoke('save-analysis', text),
  fastLink: (mac) => ipcRenderer.send('fast-link', mac),
  log: (text) => ipcRenderer.send('log', text),
  scan: (autoId) => ipcRenderer.send('scan', autoId || null),
  choose: (id) => ipcRenderer.send('choose', id),
  pickedId: () => ipcRenderer.invoke('picked-id'),
  setMini: (on) => ipcRenderer.send('mini', on),
  onMini: (fn) => ipcRenderer.on('mini', (_e, on) => fn(on)),
  onUpdate: (fn) => ipcRenderer.on('update', (_e, info) => fn(info)),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onDevices: (fn) => ipcRenderer.on('devices', (_e, list) => fn(list)),
});
