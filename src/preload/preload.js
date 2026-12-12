import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  loadTree: () => ipcRenderer.invoke('tree:load'),
  loadGlossary: () => ipcRenderer.invoke('glossary:load'),
  loadHints: () => ipcRenderer.invoke('hints:load'),
  setFocusable: (focusable) => ipcRenderer.invoke('overlay:set-focusable', focusable),
  onClickThroughStateChange: (callback) => {
    ipcRenderer.on('overlay:clickthrough-state', (_event, state) => callback(state));
  },
  onInit: (callback) => {
    ipcRenderer.on('overlay:init', (_event, payload) => callback(payload));
  },
  // Маркет предмета из буфера обмена (main-процесс, src/market-eval.js)
  marketEvaluate: () => ipcRenderer.invoke('market:evaluate'),
  marketTradeSearch: (name) => ipcRenderer.invoke('market:trade-search', name),
  marketCopy: (text) => ipcRenderer.invoke('market:copy', text),
  marketOpenTrade: (url) => ipcRenderer.invoke('market:open-trade', url),
  onMarketItem: (callback) => {
    ipcRenderer.on('market:item', (_event, result) => callback(result));
  },
});