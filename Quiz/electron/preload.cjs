const { contextBridge, ipcRenderer, webUtils } = require('electron');

let cachedLocalMediaBaseUrl = '';
try {
  cachedLocalMediaBaseUrl = ipcRenderer.sendSync('get-local-media-base-url') || '';
} catch {
  cachedLocalMediaBaseUrl = '';
}

contextBridge.exposeInMainWorld('electron', {
  localMediaBaseUrl: cachedLocalMediaBaseUrl,
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file && typeof file.path === 'string' ? file.path : '';
    }
  },
  saveFile: (data) => ipcRenderer.invoke('dialog:saveFile', data),
  openFile: () => ipcRenderer.invoke('dialog:openFile'),
  readSetupFile: () => ipcRenderer.invoke('read-setup-file'),
  writeSetupFile: (data) => ipcRenderer.invoke('write-setup-file', data),
  onFileOpened: (callback) => {
    const subscription = (_event, data) => callback(data);
    ipcRenderer.on('file-opened', subscription);
    return () => ipcRenderer.removeListener('file-opened', subscription);
  },
  onSaveRequested: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('save-requested', subscription);
    return () => ipcRenderer.removeListener('save-requested', subscription);
  },
  onNewRequested: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('new-requested', subscription);
    return () => ipcRenderer.removeListener('new-requested', subscription);
  },
  broadcastState: (state) => ipcRenderer.send('broadcast-state', state),
  onStateUpdate: (callback) => {
    const subscription = (_event, state) => callback(state);
    ipcRenderer.on('state-update', subscription);
    return () => ipcRenderer.removeListener('state-update', subscription);
  },
  onViewportChanged: (callback) => {
    const subscription = () => callback();
    ipcRenderer.on('viewport-changed', subscription);
    return () => ipcRenderer.removeListener('viewport-changed', subscription);
  },
  getServerUrl: () => ipcRenderer.invoke('get-server-url'),
  getAllIpAddresses: () => ipcRenderer.invoke('get-all-ip-addresses'),
  getBroadcastInfo: () => ipcRenderer.invoke('get-broadcast-info'),
  openBroadcastPreview: (options) => ipcRenderer.invoke('open-broadcast-preview', options),
  getObsState: () => ipcRenderer.invoke('obs:get-state'),
  updateObsConfig: (config) => ipcRenderer.invoke('obs:update-config', config),
  setObsScene: (sceneName) => ipcRenderer.invoke('obs:set-scene', sceneName),
  controlObsRecord: (action) => ipcRenderer.invoke('obs:control-record', action),
  getObsScreenshot: (options) => ipcRenderer.invoke('obs:get-screenshot', options),
  onObsStateUpdate: (callback) => {
    const subscription = (_event, state) => callback(state);
    ipcRenderer.on('obs-state-update', subscription);
    return () => ipcRenderer.removeListener('obs-state-update', subscription);
  },
  onIpadConnectionStatus: (callback) => {
    const subscription = (_event, status) => callback(status);
    ipcRenderer.on('ipad-connection-status', subscription);
    return () => ipcRenderer.removeListener('ipad-connection-status', subscription);
  },
  findBuzzerIp: (currentIp) => ipcRenderer.invoke('find-buzzer-ip', currentIp),
  checkEsp32Status: (ip) => ipcRenderer.invoke('check-esp32-status', ip),
  esp32Leggi: (ip) => ipcRenderer.invoke('esp32-leggi', ip),
  esp32Sblocca: (ip) => ipcRenderer.invoke('esp32-sblocca', ip),
  saveAssetFile: (payload) => ipcRenderer.invoke('save-asset-file', payload),
  saveHtmlPdf: (payload) => ipcRenderer.invoke('save-html-pdf', payload),
  openHtmlPreview: (payload) => ipcRenderer.invoke('open-html-preview', payload),
  sendLaunchpadState: (state) => ipcRenderer.send('launchpad-state', state),
  sendLaunchpadPads: (pads) => ipcRenderer.send('launchpad-pads', pads),
  onLaunchpadCommand: (callback) => {
    const subscription = (_event, command) => callback(command);
    ipcRenderer.on('launchpad-command', subscription);
    return () => ipcRenderer.removeListener('launchpad-command', subscription);
  },
  onLaunchpadPadsFromRemote: (callback) => {
    const subscription = (_event, pads) => callback(pads);
    ipcRenderer.on('launchpad-pads-from-remote', subscription);
    return () => ipcRenderer.removeListener('launchpad-pads-from-remote', subscription);
  },
  editions: {
    list: () => ipcRenderer.invoke('editions:list'),
    getActive: () => ipcRenderer.invoke('editions:get-active'),
    activate: (editionId) => ipcRenderer.invoke('editions:activate', editionId),
    create: (payload) => ipcRenderer.invoke('editions:create', payload),
    duplicate: (sourceId, payload) => ipcRenderer.invoke('editions:duplicate', { sourceId, ...payload }),
    updateMeta: (editionId, updates) => ipcRenderer.invoke('editions:update-meta', { editionId, updates }),
    delete: (editionId) => ipcRenderer.invoke('editions:delete', editionId),
    pruneMedia: (editionId) => ipcRenderer.invoke('editions:prune-media', editionId),
    exportPackage: (editionId) => ipcRenderer.invoke('editions:export-package', editionId),
    importPackage: () => ipcRenderer.invoke('editions:import-package'),
    openFolder: (editionId) => ipcRenderer.invoke('editions:open-folder', editionId),
  },
});
