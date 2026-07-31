const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('turboRank', {
  getState: () => ipcRenderer.invoke('get-state'),
  getSteamAccounts: () => ipcRenderer.invoke('get-steam-accounts'),
  addAccount: p => ipcRenderer.invoke('add-account', p),
  removeAccount: id => ipcRenderer.invoke('remove-account', id),
  selectAccount: id => ipcRenderer.invoke('select-account', id),
  renameAccount: p => ipcRenderer.invoke('rename-account', p),
  manualResult: r => ipcRenderer.invoke('manual-result', r),
  undo: () => ipcRenderer.invoke('undo'),
  checkMatches: () => ipcRenderer.invoke('check-matches'),
  updateSettings: p => ipcRenderer.invoke('update-settings', p),
  setMode: compact => ipcRenderer.invoke('set-mode', compact),
  resetSeason: name => ipcRenderer.invoke('reset-season', { name }),
  exportCommunityProfile: () => ipcRenderer.invoke('export-community-profile'),
  openCommunitySite: () => ipcRenderer.invoke('open-community-site'),
  windowAction: a => ipcRenderer.invoke('window-action', a),
  onState: cb => ipcRenderer.on('state', (_e,v) => cb(v)),
  onResult: cb => ipcRenderer.on('result-animation', (_e,v) => cb(v)),
  onDota: cb => ipcRenderer.on('dota-status', (_e,v) => cb(v)),
  onCheck: cb => ipcRenderer.on('check-status', (_e,v) => cb(v))
});
