const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('native', {
  download: (url, name) => ipcRenderer.send('download', url, name),
  onDownloadDone: (cb) => ipcRenderer.on('download-done', (e, state) => cb(state))
});
