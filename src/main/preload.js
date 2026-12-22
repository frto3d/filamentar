/* Bezpečný most medzi oknom aplikácie a hlavným procesom. */
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const fn = (e, ...args) => cb(...args);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('api', {
  isDesktop: true,
  getData: () => ipcRenderer.invoke('data:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  upsert: (collection, item) => ipcRenderer.invoke('item:upsert', collection, item),
  remove: (collection, id) => ipcRenderer.invoke('item:remove', collection, id),
  saveJob: (job, opts) => ipcRenderer.invoke('job:save', job, opts),
  removeJob: (id, opts) => ipcRenderer.invoke('job:remove', id, opts),
  replaceData: (data) => ipcRenderer.invoke('data:replace', data),

  printerConnect: (id) => ipcRenderer.invoke('printer:connect', id),
  printerDisconnect: (id) => ipcRenderer.invoke('printer:disconnect', id),
  printerCommand: (id, name, arg) => ipcRenderer.invoke('printer:command', id, name, arg),
  printerTest: (cfg) => ipcRenderer.invoke('printer:test', cfg),
  printerTrust: (id) => ipcRenderer.invoke('printer:trust', id),
  printerSnapshots: () => ipcRenderer.invoke('printer:snapshots'),
  printerFinishNow: (id, status) => ipcRenderer.invoke('printer:finishNow', id, status),
  printerThumb: (id) => ipcRenderer.invoke('printer:thumb', id),
  printerRetrySlice: (id) => ipcRenderer.invoke('printer:retrySlice', id),
  printerRefreshHours: (id) => ipcRenderer.invoke('printer:refreshHours', id),
  reorderPrinters: (ids) => ipcRenderer.invoke('printers:reorder', ids),
  moveSpoolUsage: (fromId, toId, jobIds) => ipcRenderer.invoke('jobs:moveSpool', fromId, toId, jobIds),
  chooseWatchFolder: () => ipcRenderer.invoke('watch:choose'),
  clearWatchFolder: () => ipcRenderer.invoke('watch:clear'),
  chooseFfmpeg: () => ipcRenderer.invoke('ffmpeg:choose'),
  clearFfmpeg: () => ipcRenderer.invoke('ffmpeg:clear'),
  onSliceFile: on('slice:file'),
  onSliceOpen: on('slice:open'),
  cameraStart: (id) => ipcRenderer.invoke('camera:start', id),
  cameraStop: (id) => ipcRenderer.invoke('camera:stop', id),
  plugRead: (plug) => ipcRenderer.invoke('plug:read', plug),
  cloudStatus: () => ipcRenderer.invoke('cloud:status'),
  cloudLogin: (email, password, region) => ipcRenderer.invoke('cloud:login', email, password, region),
  cloudCode: (code) => ipcRenderer.invoke('cloud:code', code),
  cloudTfa: (code) => ipcRenderer.invoke('cloud:tfa', code),
  cloudToken: (token, region) => ipcRenderer.invoke('cloud:token', token, region),
  cloudWeb: (region) => ipcRenderer.invoke('cloud:web', region),
  cloudLogout: () => ipcRenderer.invoke('cloud:logout'),
  amsResolve: (id, key, action) => ipcRenderer.invoke('printers:amsResolve', id, key, action),
  cloudDevices: () => ipcRenderer.invoke('cloud:devices'),

  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  openFile: (opts) => ipcRenderer.invoke('file:open', opts),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  openDataFolder: () => ipcRenderer.invoke('shell:dataFolder'),
  qrSvg: (text) => ipcRenderer.invoke('qr:svg', text),
  mobilePreview: (changes) => ipcRenderer.invoke('mobile:preview', changes),
  mobileApply: (changes) => ipcRenderer.invoke('mobile:apply', changes),
  offlineHtml: () => ipcRenderer.invoke('offline:html'),
  notify: (title, body) => ipcRenderer.invoke('notify', title, body),
  updateStatus: () => ipcRenderer.invoke('update:status'),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: on('update:status'),

  onPrinterUpdate: on('printer:update'),
  onPrinterStatus: on('printer:status'),
  onPrinterInfo: on('printer:info'),
  onPrinterLog: on('printer:log'),
  onCommandResult: on('printer:cmdResult'),
  onCameraFrame: on('camera:frame'),
  onCameraError: on('camera:error'),
  onDataChanged: on('data:changed'),
  onAutoJob: on('job:auto'),
  onToast: on('app:toast'),
  onMenu: on('app:menu')
});
