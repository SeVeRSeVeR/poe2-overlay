import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  loadTree: () => ipcRenderer.invoke('tree:load'),
  onClickThroughStateChange: (callback) => {
    ipcRenderer.on('overlay:clickthrough-state', (_event, state) => callback(state));
  },
  onInit: (callback) => {
    ipcRenderer.on('overlay:init', (_event, payload) => callback(payload));
  },
});