/* Çizici sürece yalnızca makine kimliği okuma işlevini açar. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('esleHw', { id: () => ipcRenderer.invoke('esle:hwid') });
