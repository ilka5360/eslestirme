/* Çizici sürece yalnızca makine kimliği okuma ve çıkış işlevlerini açar. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('esleHw', { id: () => ipcRenderer.invoke('esle:hwid') });
contextBridge.exposeInMainWorld('esleApp', {
  exit: () => ipcRenderer.invoke('esle:exit'),
  onCloseRequest: (cb) => ipcRenderer.on('esle:close-request', () => { ipcRenderer.invoke('esle:close-ack'); cb(); })
});
