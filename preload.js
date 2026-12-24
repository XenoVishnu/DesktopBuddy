const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  ignoreMouse: (ignore) => ipcRenderer.send('win:ignore-mouse', ignore),
  moveBy: (dx, dy) => ipcRenderer.send('win:move-by', { dx, dy }),
  contextMenu: () => ipcRenderer.send('win:context-menu'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  chooseAvatar: () => ipcRenderer.invoke('avatar:choose'),
  ollamaModels: (url) => ipcRenderer.invoke('ollama:models', url),
  chat: (history) => ipcRenderer.invoke('chat:send', { history }),
  onDelta: (cb) => ipcRenderer.on('chat:delta', (_e, d) => cb(d)),
  onOpenSettings: (cb) => ipcRenderer.on('ui:open-settings', () => cb()),
  onResetChat: (cb) => ipcRenderer.on('ui:reset-chat', () => cb())
});
