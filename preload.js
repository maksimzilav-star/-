const { contextBridge, ipcRenderer } = require('electron');
const on = (ch, cb) => ipcRenderer.on(ch, (_e, v) => cb(v));
contextBridge.exposeInMainWorld('api', {
  // оверлей
  ready: () => ipcRenderer.send('overlay-ready'),
  onSettings: (cb) => on('settings', cb),
  onLayout: (cb) => on('layout', cb),
  onPaused: (cb) => on('paused', cb),
  // окно настроек
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),
  applyPreset: (id) => ipcRenderer.invoke('apply-preset', id),
  onChanged: (cb) => on('settings-changed', cb),
  quit: () => ipcRenderer.send('quit-app'),
  info: () => ipcRenderer.invoke('info')
});
