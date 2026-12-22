// Náhrada modulu electron pre test hlavného procesu bez Electronu
const os = require('os'); const path = require('path'); const fs = require('fs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-main-'));
const crypt = { on: true }, partitions = [], cleared = [];
const handlers = {}; const sent = []; const notes = [];
class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; } once(e, f) { return this.on(e, f); } emit(e, ...a) { (this.h[e] || []).forEach(f => f(...a)); } }
const app = Object.assign(new Emitter(), {
  getPath: k => (k === 'temp' ? os.tmpdir() : dir), setPath() {}, exit() {}, getVersion: () => '1.0.0', isPackaged: false, requestSingleInstanceLock: () => true, setAppUserModelId() {}, quit() {},
  whenReady: () => Promise.resolve(), dock: { hide() {}, show() {} }
});
class BrowserWindow extends Emitter {
  constructor(o) { super(); this.opts = o; this.webContents = Object.assign(new Emitter(), { send: (...a) => sent.push(a), setWindowOpenHandler(f) { this.openHandler = f; }, session: { setPermissionRequestHandler(f) { this.request = f; }, setPermissionCheckHandler(f) { this.check = f; } } }); BrowserWindow.all.push(this); }
  loadURL(u) { this.url = u; } show() {} hide() {} focus() {} isDestroyed() { return false; } isMinimized() { return false; } restore() {}
  static getAllWindows() { return BrowserWindow.all; }
}
BrowserWindow.all = [];
module.exports = {
  app, BrowserWindow,
  ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
  dialog: { showSaveDialog: async () => ({ canceled: true }), showOpenDialog: async () => ({ canceled: true, filePaths: [] }) },
  shell: { openExternal() {}, openPath() {} },
  Notification: class { static isSupported() { return true; } constructor(o) { this.o = o; } on() {} show() { notes.push(this.o); } },
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }), createFromBuffer: () => ({ isEmpty: () => false, resize: () => ({ toDataURL: () => 'data:image/png;base64,AA' }) }) },
  Menu: { buildFromTemplate: t => t, setApplicationMenu() {} },
  Tray: class { constructor() {} setToolTip() {} setContextMenu() {} on() {} setTitle() {} },
  protocol: { registerSchemesAsPrivileged() {}, handle(s, f) { handlers['protocol:' + s] = f; } },
  session: { defaultSession: { webRequest: { onBeforeRequest(f) { handlers['net:before'] = f; } } }, fromPartition: name => (partitions.push(name), { setUserAgent() {}, getUserAgent: () => 'Chrome', fetch: async () => { throw new Error('offline'); }, cookies: { get: async () => [] }, clearStorageData: async () => { cleared.push('cookies'); }, clearCache: async () => {}, on() {}, setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }) },
  safeStorage: { isEncryptionAvailable: () => crypt.on, encryptString: s => Buffer.from([...('X' + s)].reverse().join('')), decryptString: b => { const s = [...b.toString()].reverse().join(''); if (s[0] !== 'X') throw new Error('iný počítač'); return s.slice(1); } },
  __test: { handlers, sent, notes, dir, crypt, partitions, cleared }
};
