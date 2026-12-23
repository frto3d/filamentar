/*
 * Filamentár – hlavný proces Electronu.
 */
const { app, BrowserWindow, ipcMain, dialog, shell, Notification, nativeImage, Menu, Tray, session, safeStorage, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');

const models = require('../shared/models');
const calc = require('../shared/calc');
const parsers = require('../shared/parsers');
const { Store, uid, publicPrinter } = require('./store');
const { PrinterConnection, testConnection } = require('./bambu');
const { createCameraStream, isFfmpeg } = require('./camera');
const { fetchPrintFile } = require('./ftp');
const { readPlug } = require('./plug');
const { JobTracker } = require('./tracker');
const { BambuCloud, REGIONS } = require('./cloud');
const { setupUpdater } = require('./updater');
const mobileSync = require('../shared/mobilesync');
const { buildOfflineHtml } = require('./offline-build');
const { createSecrets } = require('./secrets');
const { lanHost } = require('./lan');
const sanitize = require('../shared/sanitize');
const pageProtocol = require('./page-protocol');

/** Ten istý HMS kód sa pripomenie najskôr po 6 hodinách. */
const HMS_REPEAT_MS = 6 * 60 * 60 * 1000;

const isMac = process.platform === 'darwin';

// Dáta sú vždy v priečinku „Filamentár“, nech sa aplikácia volá akokoľvek
// (musí byť nastavené pred zámkom jednej inštancie).
app.setPath('userData', path.join(app.getPath('appData'), 'Filamentár'));
// Skúšobné spustenie zostavenej aplikácie pred vydaním: prázdne dočasné dáta, načíta okno a skončí (0 = v poriadku).
const selfTest = process.argv.includes('--self-test');
if (selfTest) app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'filamentar-test-')));
// Vydaná aplikácia sa nespustí s ladením na diaľku – iný program by cez neho čítal obsah okna.
if (app.isPackaged && process.argv.some(a => /^--?(remote-debugging|inspect|debug)/i.test(a))) app.exit(1);
pageProtocol.register(protocol); // musí byť pred spustením aplikácie
let win = null;
let tray = null;
let quitting = false;
let shownBackgroundHint = false;
let store = null;
let tracker = null;
let cloud = null;
let updater = null;
let bambuSession = null;
const connections = new Map();
const cameras = new Map();
const logs = new Map();
const lastSent = new Map();

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); showWindow(); } });
if (process.platform === 'win32') app.setAppUserModelId('sk.filamentar.app');

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

// obsluhy volaní z okna
const handlers = new Map();
function handle(channel, fn) {
  const guarded = (e, ...args) => {
    if (!trustedSender(e)) throw new Error('Nepovolené volanie.');
    return fn(e, ...args);
  };
  handlers.set(channel, guarded); ipcMain.handle(channel, guarded);
}
const PAGE_URL = pageProtocol.PAGE_URL;
const isOwnPage = url => String(url || '').split(/[?#]/)[0] === PAGE_URL;
/** Volania prijíma len z hlavného rámca vlastného okna aplikácie. */
function trustedSender(e) {
  const f = e && e.senderFrame;
  return !!(win && !win.isDestroyed() && e.sender === win.webContents && f && !f.parent && isOwnPage(f.url));
}


function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title, body, silent: false }).show(); } catch (e) { /* */ }
  send('app:toast', { title, body });
}

function log(printer, text) {
  const id = printer.id || printer;
  const arr = logs.get(id) || [];
  arr.push({ t: Date.now(), text });
  while (arr.length > 80) arr.shift();
  logs.set(id, arr);
  send('printer:log', id, { t: Date.now(), text });
}

/** Zhrnutie prebiehajúcej tlače pre okno – bez náhľadu (ten sa pošle zvlášť, raz). */
function activeSummary(act, state) {
  if (!act) return null;
  const sl = act.slice;
  const pid = Object.keys(store.data.runtime.active).find(k => store.data.runtime.active[k] === act);
  const printer = pid ? store.get('printers', pid) : null;
  const progress = sl && state ? calc.sliceProgress(sl, state, sl.layers) : null;
  // keď tlačiareň chvíľu nehlási stav, živý odpočet ostane podľa posledného známeho priebehu
  const useProg = progress || (sl ? calc.sliceProgress(sl, { percent: act.maxPercent || 0, layer: act.maxLayer || 0 }, sl.layers) : null);
  return {
    progress,
    // živý odpočet: koľko sa doteraz minulo z ktorej cievky (do skladu sa zapíše na konci tlače)
    use: tracker && printer ? tracker.liveUse(printer, act, state, useProg) : [],
    key: act.key, name: act.name, startedAt: act.startedAt, joinedMidPrint: !!act.joinedMidPrint,
    sliceState: act.sliceState || (act.sliceTried ? 'missing' : 'pending'),
    slice: sl ? { timeS: sl.timeS, weightG: sl.weightG, filaments: sl.filaments, source: sl.source || 'file' } : null,
    hasThumb: !!(sl && sl.thumbnail),
    printerMapping: act.printerMapping || null,
    layerHeight: sl && sl.layerHeight ? sl.layerHeight : null,
    firstLayerHeight: sl && sl.firstLayerHeight ? sl.firstLayerHeight : null,
    // farby výtlačku po vrstvách (ilustrácia)
    bands: tracker ? tracker.colorBands(act, state, printer) : []
  };
}

function makeThumb(bytes) {
  try {
    const img = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (img.isEmpty()) return null;
    return img.resize({ width: 220, quality: 'good' }).toDataURL();
  } catch (e) { return null; }
}

// ---------- Tlačiarne ----------
/** Tlačiareň sa po vypnutí znova ozvala: vypýtať celý stav a pri ňom skontrolovať ručne nastavené sloty AMS. */
function markPrinterBack(id) {
  const c = connections.get(id);
  if (!c) return;
  const p = store.get('printers', id);
  if (p) log(p, 'Tlačiareň je znova zapnutá – kontrolujem AMS.');
  c.backPending = Date.now();
  c.pushAll();
}

/** Cez Bambu účet: či je tlačiareň zapnutá, hlási cloud. Zmena z vypnutej na zapnutú = tlačiareň bola vypnutá. */
const cloudOnline = new Map();
async function pollCloudOnline() {
  const cloudPrinters = store.data.printers.filter(p => p.connection === 'cloud' && connections.has(p.id) && p.serial);
  if (!cloudPrinters.length || !cloud || !cloud.status().loggedIn) return;
  let devices;
  try { devices = await cloud.devices(); } catch (e) { return; }
  cloudPrinters.forEach(p => {
    const d = devices.find(x => x.serial === p.serial);
    if (!d) return;
    const was = cloudOnline.get(p.serial);
    cloudOnline.set(p.serial, d.online);
    if (was === false && d.online) markPrinterBack(p.id);
  });
}

function startConnection(printer) {
  stopConnection(printer.id);
  if (!printer.connect) return;
  printer = withCode(store.get('printers', printer.id) || printer);
  const conn = new PrinterConnection(printer, { getCloudCredentials: () => cloud.mqttCredentials() });
  connections.set(printer.id, conn);
  conn.on('pin', (service, fp, name) => rememberPin(printer.id, service, fp, name));
  conn.on('status', s => {
    send('printer:status', printer.id, s);
    if (s.status === 'connected') {
      log(printer, 'Pripojené k tlačiarni.');
      // v sieti spojenie vedie priamo k tlačiarni: opätovné pripojenie = tlačiareň bola vypnutá alebo reštartovaná
      if (conn._wasConnected && printer.connection !== 'cloud') markPrinterBack(printer.id);
      conn._wasConnected = true;
    }
    if (s.status === 'error') log(printer, s.error);
  });
  conn.on('info', info => send('printer:info', printer.id, info));
  conn.on('commandResult', r => {
    const ok = r.result === 'success' || r.result === 'SUCCESS' || r.result === 0;
    if (!ok) log(printer, `Príkaz ${r.command} bol odmietnutý${r.reason ? ' (' + r.reason + ')' : ''}. Na ovládanie treba zapnutý Developer Mode.`);
    send('printer:cmdResult', printer.id, Object.assign({ ok }, r));
  });
  let lastHms = '';
  conn.on('update', state => {
    const cfg = store.get('printers', printer.id) || printer;
    tracker.handleUpdate(cfg, state).catch(e => log(printer, 'Chyba záznamu tlače: ' + e.message));
    // po reštarte tlačiarne skontrolovať ručne nastavené sloty, keď príde celý stav (najneskôr po 2 min)
    const back = !!conn.backPending && (conn.lastFullAt >= conn.backPending || Date.now() - conn.backPending > 120000);
    if (back) conn.backPending = 0;
    tracker.syncAms(cfg, state, { back });
    const hmsKey = state.hms.map(h => h.code).join(',') + '|' + state.printError;
    if (hmsKey !== lastHms) {
      lastHms = hmsKey;
      // ten istý kód najviac raz za 6 hodín (niektoré hlásenia sa objavujú a miznú dookola), bežné priebežné hlásenia vôbec
      const now = Date.now();
      const seen = store.data.runtime.hmsNotified = store.data.runtime.hmsNotified || {};
      Object.keys(seen).forEach(k => { if (now - seen[k] > HMS_REPEAT_MS) delete seen[k]; });
      const fresh = state.hms.map(h => models.hmsInfo(h.code)).filter(h => !h.routine && !seen[printer.id + '|' + h.code]);
      if (fresh.length) {
        fresh.forEach(h => { seen[printer.id + '|' + h.code] = now; log(cfg, `Hlásenie HMS ${h.code}${h.text ? ': ' + h.text : h.area ? ' (' + h.area + ')' : ''}`); });
        store.save();
        if (store.data.settings.notifyErrors) notify(`Upozornenie tlačiarne ${cfg.name || cfg.model}`, fresh.map(h => `HMS ${h.code}${h.text ? ' – ' + h.text : h.area ? ' (' + h.area + ')' : ''}`).join('\n'));
      }
    }
    // do okna najviac 2,5× za sekundu – a posledná zmena vždy (aj keď prišla tesne po predošlej)
    const push = () => {
      lastSent.set(printer.id, Date.now());
      updateTrayTitle();
      const snap = conn.snapshot();
      send('printer:update', printer.id, snap, activeSummary(store.data.runtime.active[printer.id], snap.state));
    };
    const wait = 400 - (Date.now() - (lastSent.get(printer.id) || 0));
    if (wait <= 0) push();
    else if (!conn._uiTimer) conn._uiTimer = setTimeout(() => { conn._uiTimer = null; if (connections.get(printer.id) === conn) push(); }, wait);
  });
  conn.connect();
}

function stopConnection(id) {
  const c = connections.get(id);
  if (c) { clearTimeout(c._uiTimer); c.removeAllListeners(); c.disconnect(); connections.delete(id); }
  stopCamera(id);
  send('printer:status', id, { status: 'disconnected', error: '' });
}

function stopCamera(id) {
  const cam = cameras.get(id);
  if (cam) { cam.removeAllListeners(); cam.stop(); cameras.delete(id); }
}

// ---------- Okno ----------
function createWindow() {
  const theme = store.data.settings.theme;
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1080, minHeight: 680,
    title: 'Filamentár',
    backgroundColor: theme === 'dark' ? '#151b24' : '#eef1f5',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    icon: path.join(__dirname, '../../build/icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
      spellcheck: false
    }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(PAGE_URL);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // bočné tlačidlo myši „späť“ vo Windows
  win.on('app-command', (e, cmd) => { if (cmd === 'browser-backward') send('app:menu', 'back'); });
  win.webContents.on('will-navigate', (e, url) => { if (!isOwnPage(url)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
  win.webContents.on('will-attach-webview', e => e.preventDefault());
  // stránka smie len kopírovať text do schránky – žiadna kamera, mikrofón, poloha ani upozornenia prehliadača
  const allowed = perm => perm === 'clipboard-sanitized-write';
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(allowed(perm)));
  win.webContents.session.setPermissionCheckHandler((wc, perm) => allowed(perm));
  win.on('close', e => {
    if (!quitting && store.data.settings.runInBackground !== false) {
      e.preventDefault();
      win.hide();
      if (isMac && app.dock) app.dock.hide();
      if (!shownBackgroundHint) {
        shownBackgroundHint = true;
        notify('Filamentár beží na pozadí', 'Tlače sa zaznamenávajú ďalej. Aplikáciu ukončíš cez ikonu v lište.');
      }
    }
  });
  win.on('closed', () => { win = null; });
}

function showWindow() {
  if (!win) createWindow();
  if (isMac && app.dock) app.dock.show();
  win.show(); win.focus();
}

function createTray() {
  try {
    const iconFile = path.join(__dirname, '../../build', isMac ? 'trayTemplate.png' : 'tray.png');
    let img = nativeImage.createFromPath(iconFile);
    if (img.isEmpty()) return;
    if (isMac) img.setTemplateImage(true);
    tray = new Tray(img);
    tray.setToolTip('Filamentár');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Otvoriť Filamentár', click: showWindow },
      { type: 'separator' },
      { label: 'Ukončiť', click: () => { quitting = true; app.quit(); } }
    ]));
    tray.on('click', showWindow);
  } catch (e) { /* lišta nie je kritická */ }
}

function updateTrayTitle() {
  if (!tray) return;
  const running = [...connections.values()].map(c => c.snapshot()).filter(s => s.state.gcodeState === 'RUNNING');
  const tip = running.length ? running.map(s => `${s.state.subtaskName}: ${s.state.percent} %`).join('\n') : 'Filamentár';
  tray.setToolTip(tip);
  if (isMac) tray.setTitle(running.length === 1 ? ` ${running[0].state.percent} %` : '');
}

function buildMenu() {
  const template = [
    ...(isMac ? [{
      label: 'Filamentár', submenu: [
        { role: 'about', label: 'O aplikácii Filamentár' }, { type: 'separator' },
        { role: 'hide', label: 'Skryť Filamentár' }, { role: 'hideOthers', label: 'Skryť ostatné' }, { role: 'unhide', label: 'Zobraziť všetko' }, { type: 'separator' },
        { role: 'quit', label: 'Ukončiť Filamentár' }
      ]
    }] : []),
    {
      label: 'Súbor', submenu: [
        { label: 'Exportovať zálohu…', click: () => exportBackup() },
        { label: 'Obnoviť zo zálohy…', click: () => send('app:menu', 'import-backup') },
        { type: 'separator' },
        { label: 'Otvoriť priečinok s dátami', click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        isMac ? { role: 'close', label: 'Zavrieť okno' } : { label: 'Ukončiť', accelerator: 'Ctrl+Q', click: () => { quitting = true; app.quit(); } }
      ]
    },
    { label: 'Úpravy', submenu: [{ role: 'undo', label: 'Späť' }, { role: 'redo', label: 'Znova' }, { type: 'separator' }, { role: 'cut', label: 'Vystrihnúť' }, { role: 'copy', label: 'Kopírovať' }, { role: 'paste', label: 'Prilepiť' }, { role: 'selectAll', label: 'Vybrať všetko' }] },
    { label: 'Zobraziť', submenu: [{ role: 'reload', label: 'Obnoviť' }, ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Vývojárske nástroje' }]), { type: 'separator' }, { role: 'resetZoom', label: 'Pôvodná veľkosť' }, { role: 'zoomIn', label: 'Zväčšiť' }, { role: 'zoomOut', label: 'Zmenšiť' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Celá obrazovka' }] },
    { label: 'Okno', submenu: [{ role: 'minimize', label: 'Minimalizovať' }, { role: 'zoom', label: 'Zväčšiť okno' }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function exportBackup() {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Exportovať zálohu', defaultPath: `filamentar-zaloha-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'Záloha Filamentára', extensions: ['json'] }]
  });
  if (canceled || !filePath) return { ok: false };
  const data = store.snapshot(); delete data.active;
  fs.writeFileSync(filePath, JSON.stringify(data, null, 1));
  return { ok: true, path: filePath };
}

// ---------- Bambu účet ----------
const secret = createSecrets(safeStorage);

/** Tlačiareň s čitateľným prístupovým kódom – len v hlavnom procese, na chvíľu spojenia. */
const withCode = p => Object.assign({}, p, { accessCode: p.accessCode ? secret.decrypt(p.accessCode) || '' : '' });

/** Zapamätá si odtlačok certifikátu tlačiarne (prvé spojenie). */
function rememberPin(id, service, fp, name) {
  const p = store.get('printers', id);
  if (!p || (p.tlsPins && p.tlsPins[service])) return;
  p.tlsPins = Object.assign({}, p.tlsPins, { [service]: fp });
  store.save();
  if (service === 'mqtt') {
    log(p, 'Certifikát tlačiarne zapamätaný. Prístupový kód sa odteraz posiela len jej.');
    if (/^[0-9A-Z]{15}$/.test(name || '') && p.serial && name !== p.serial) log(p, `Pozor: na adrese ${p.ip} sa hlási tlačiareň so sériovým číslom končiacim na ${name.slice(-4)}. Skontroluj IP adresu.`);
  }
}

// ---------- Odpracované hodiny tlačiarní ----------
const HOURS_MAX_AGE = 24 * 3600 * 1000; // celú históriu z Bambu cloudu najviac raz za deň (šetrne k ich serveru)
const hoursBusy = new Set();

/** Načíta odpracované hodiny z histórie Bambu cloudu (len tlačiarne pripojené cez účet). */
async function refreshPrinterHours(printerId, force) {
  const p = store.get('printers', printerId);
  if (!p || models.connectionOf(p) !== 'cloud' || !p.serial || !cloud || !cloud.status().loggedIn) return { ok: false, message: 'Hodiny z Bambu cloudu sa načítajú pri tlačiarni pripojenej cez Bambu účet.' };
  const st = p.hoursStats || {};
  if (!force && st.fetchedAt && Date.now() - new Date(st.fetchedAt).getTime() < HOURS_MAX_AGE) return { ok: true, cached: true };
  if (hoursBusy.has(printerId)) return { ok: false, message: 'Hodiny sa práve načítavajú.' };
  hoursBusy.add(printerId);
  try {
    const man = p.hoursManual && p.hoursManual.at ? p.hoursManual : null;
    const r = await cloud.printHours(p.serial, man ? new Date(man.at).getTime() : null);
    store.mutate(d => {
      const x = d.printers.find(y => y.id === printerId);
      if (!x) return;
      x.hoursStats = { cloudHours: r.hours, cloudCount: r.count, cloudSince: r.since, fetchedAt: new Date().toISOString() };
      // ručne zadaný stav: z cloudu len tlače po dátume zadania
      if (man && x.hoursManual && x.hoursManual.at === man.at) Object.assign(x.hoursStats, { afterAt: man.at, afterHours: r.hoursAfter, afterCount: r.countAfter });
    }, 'printers');
    checkLifetime(printerId);
    return { ok: true, hours: r.hours, count: r.count };
  } catch (e) {
    return { ok: false, message: 'Hodiny z Bambu cloudu sa nepodarilo načítať: ' + (e.message || e) };
  } finally { hoursBusy.delete(printerId); }
}

/** Po dokončenej tlači pripočíta jej čas hneď (celá história sa prepočíta pri ďalšom načítaní). */
function addJobHours(job) {
  const p = job && store.get('printers', job.printerId);
  if (!p || !p.hoursStats || !p.hoursStats.fetchedAt || !job.cost) return;
  store.mutate(d => {
    const x = d.printers.find(y => y.id === p.id);
    if (!x) return;
    const h = Number(job.cost.hours || 0);
    const st = Object.assign({}, x.hoursStats, { cloudHours: Math.round((Number(x.hoursStats.cloudHours) + h) * 100) / 100, cloudCount: (x.hoursStats.cloudCount || 0) + 1 });
    const man = x.hoursManual;
    if (man && st.afterAt === man.at && new Date(job.finishedAt || job.date).getTime() > new Date(man.at).getTime()) Object.assign(st, { afterHours: Math.round((Number(st.afterHours || 0) + h) * 100) / 100, afterCount: (st.afterCount || 0) + 1 });
    x.hoursStats = st;
  }, 'printers');
}

/** Upozorní raz, keď tlačiareň prekročí 90 % odhadovanej životnosti. */
function checkLifetime(printerId) {
  const p = store.get('printers', printerId);
  if (!p) return;
  const h = calc.printerHours(p, store.data.jobs, 0);
  // prekročenie odhadovanej životnosti: raz upozorniť
  if (h.total > h.life && !p.lifeOverAt) {
    store.mutate(d => { const x = d.printers.find(y => y.id === printerId); if (x) x.lifeOverAt = new Date().toISOString(); }, 'printers');
    notify(`${p.name || p.model}: životnosť prekročená`, `Odpracované ${Math.round(h.total)} h, odhadovaná životnosť ${Math.round(h.life)} h (prekročená o ${Math.round(h.total - h.life)} h). Tlačiareň môže fungovať ďalej – sleduj údržbu v Tlačiarňach.`);
  } else if (h.total <= h.life && p.lifeOverAt) {
    store.mutate(d => { const x = d.printers.find(y => y.id === printerId); if (x) delete x.lifeOverAt; }, 'printers');
  }
  if (h.pct >= 0.9 && !p.lifeWarnedAt) {
    store.mutate(d => { const x = d.printers.find(y => y.id === printerId); if (x) x.lifeWarnedAt = new Date().toISOString(); }, 'printers');
    notify(`${p.name || p.model}: ${Math.round(h.pct * 100)} % životnosti`, `Odpracované ${Math.round(h.total)} h z ${Math.round(h.life)} h. Zváž servis (tryska, remene, ložiská) alebo uprav životnosť v nastaveniach tlačiarne.`);
  } else if (h.pct < 0.9 && p.lifeWarnedAt) {
    store.mutate(d => { const x = d.printers.find(y => y.id === printerId); if (x) delete x.lifeWarnedAt; }, 'printers');
  }
  // údržba: keď sa blíži (alebo už nastal) ďalší krok, raz upozorniť s odporúčaním
  const fresh = calc.maintenancePlan(p, h.total).filter(t => t.status !== 'ok' && (p.maintNotified || {})[t.key] !== t.due);
  if (fresh.length) {
    store.mutate(d => { const x = d.printers.find(y => y.id === printerId); if (x) { x.maintNotified = Object.assign({}, x.maintNotified); fresh.forEach(t => { x.maintNotified[t.key] = t.due; }); } }, 'printers');
    fresh.forEach(t => log(p, `Údržba: ${t.title} – ${t.status === 'due' ? 'je čas' : 'o ' + t.left + ' h'} (pri ${t.due} h). ${t.text}`));
    notify(`${p.name || p.model}: údržba`, fresh.map(t => `${t.title} – ${t.status === 'due' ? 'je čas' : 'o ' + t.left + ' h'}`).join('\n') + '\nPodrobnosti v Tlačiarňach → Opotrebenie.');
  }
}

// prístupové kódy tlačiarní z Bambu účtu – len v pamäti hlavného procesu
const cloudCodes = new Map();
async function clearBambuSession() {
  try { await bambuSession.clearStorageData(); await bambuSession.clearCache(); } catch (e) { /* */ }
}

/** Tlačiareň z formulára: kontrola adries, prístupový kód zašifrovať, prázdny kód = nechať uložený. */
function preparePrinter(item) {
  delete item.hasAccessCode; delete item.tlsPins;
  if (item.ip) lanHost(item.ip);
  if (item.plug && item.plug.ip) lanHost(item.plug.ip);
  const old = item.id ? store.get('printers', item.id) : null;
  let code = typeof item.accessCode === 'string' ? item.accessCode.trim() : '';
  delete item.accessCode;
  if (item.clearAccessCode) { delete item.clearAccessCode; item.accessCode = ''; return; }
  const serial = item.serial !== undefined ? item.serial : old && old.serial;
  const typed = !!code;
  if (!code && !(old && old.accessCode) && serial && cloudCodes.has(serial)) code = cloudCodes.get(serial);
  if (code) {
    const ok = /^[\x21-\x7e]{1,64}$/.test(code), enc = ok ? secret.encrypt(code) : null;
    if (typed && !ok) throw new Error('Prístupový kód obsahuje nepovolené znaky.');
    if (typed && !enc) throw new Error('Systém neponúka bezpečné uloženie prístupového kódu, preto som ho neuložil.');
    if (enc) item.accessCode = enc;
  }
  // iná tlačiareň alebo adresa = iný certifikát
  if (old && ((item.ip !== undefined && item.ip !== old.ip) || (item.serial !== undefined && item.serial !== old.serial))) item.tlsPins = undefined;
}

function setupCloud() {
  // len v pamäti – prihlasovacie cookies sa na disk nezapisujú; zvyšok zo starších verzií sa zmaže
  try { fs.rmSync(path.join(app.getPath('userData'), 'Partitions', 'bambu'), { recursive: true, force: true }); } catch (e) { /* */ }
  bambuSession = session.fromPartition('bambu', { cache: false });
  bambuSession.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  bambuSession.setPermissionCheckHandler(() => false);
  bambuSession.on('will-download', e => e.preventDefault());
  bambuSession.setUserAgent(bambuSession.getUserAgent() + ' Filamentar/' + app.getVersion());
  // token zo starej verzie bez šifrovania: zašifrovať, a keď to systém nevie, neponechať ho na disku
  const acc = store.data.cloud;
  if (acc && !secret.isEncrypted(acc.token)) {
    const plain = acc.token ? secret.decrypt(acc.token) : null, enc = plain ? secret.encrypt(plain) : null;
    if (enc) acc.token = enc; else store.data.cloud = { region: acc.region || 'global' };
    store.save(true);
  }
  cloud = new BambuCloud({
    store,
    userAgent: 'Filamentar/' + app.getVersion(),
    fetch: (url, init) => {
      const headers = Object.assign({}, init && init.headers);
      delete headers['User-Agent'];
      return bambuSession.fetch(url, Object.assign({}, init, { headers }));
    },
    encrypt: secret.encrypt,
    decrypt: secret.decrypt,
    getCookie: async name => {
      const list = await bambuSession.cookies.get({ name });
      const c = list.find(x => /bambulab\.(com|cn)$/.test(String(x.domain).replace(/^\./, '')) && x.value && x.value.length > 20);
      return c ? c.value : null;
    }
  });
}

/** Prihlásenie na webe Bambu Lab v okne aplikácie – poradí si aj s kódmi a overením „nie som robot“. */
function webLogin(region) {
  const r = REGIONS[region] || REGIONS.global;
  cloud.pendingRegion = region || 'global';
  return new Promise(resolve => {
    const w = new BrowserWindow({
      width: 480, height: 760, parent: win || undefined, modal: false, title: 'Prihlásenie do Bambu Lab',
      autoHideMenuBar: true, webPreferences: { session: bambuSession, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, devTools: false }
    });
    let done = false;
    const finish = res => { if (done) return; done = true; clearInterval(timer); if (!w.isDestroyed()) w.close(); if (res.status !== 'ok') clearBambuSession(); resolve(res); };
    const timer = setInterval(async () => {
      try {
        const tok = await cloud.getCookie('token');
        if (tok) finish(await cloud.loginWithToken(tok, '', region));
      } catch (err) { finish({ status: 'error', message: err.message }); }
    }, 1500);
    w.on('closed', () => finish({ status: 'cancel', message: 'Prihlásenie bolo zrušené.' }));
    const httpsOnly = url => /^https:\/\//i.test(url);
    w.webContents.setWindowOpenHandler(({ url }) => { if (httpsOnly(url)) w.loadURL(url); return { action: 'deny' }; });
    w.webContents.on('will-navigate', (e, url) => { if (!httpsOnly(url)) e.preventDefault(); });
    w.webContents.on('will-redirect', (e, url) => { if (!httpsOnly(url)) e.preventDefault(); });
    w.loadURL(r.web + (region === 'china' ? '/zh/sign-in' : '/en/sign-in'));
  });
}

async function fetchImage(url) {
  try {
    if (!/^https:\/\//i.test(String(url || ''))) return null;
    const res = await bambuSession.fetch(url, { credentials: 'omit' });
    if (!res.ok || Number(res.headers.get('content-length')) > 20 * 1024 * 1024) return null;
    return makeThumb(new Uint8Array(await res.arrayBuffer()));
  } catch (e) { return null; }
}

// ---------- Sledovaný priečinok so súbormi zo slicera ----------
let watcher = null;
const watchTimers = new Map();
const watchSeen = new Map();

function startWatch() {
  if (watcher) { try { watcher.close(); } catch (e) { /* */ } watcher = null; }
  const dir = store.data.settings.watchFolder;
  if (!dir) return;
  try {
    if (!fs.statSync(dir).isDirectory()) return;
    watcher = fs.watch(dir, { persistent: false }, (ev, name) => {
      if (!name || !/\.3mf$/i.test(String(name))) return;
      const full = path.join(dir, String(name));
      clearTimeout(watchTimers.get(full));
      watchTimers.set(full, setTimeout(() => handleSliceFile(full, 0), 1500));
    });
    watcher.on('error', () => { /* priečinok mohol zmiznúť */ });
  } catch (e) { /* priečinok neexistuje */ }
}

async function handleSliceFile(full, attempt) {
  let st;
  try { st = fs.statSync(full); } catch (e) { return; }
  if (!st.isFile() || st.size < 100 || st.size > 300 * 1024 * 1024) return;
  await new Promise(r => setTimeout(r, 700));
  let st2;
  try { st2 = fs.statSync(full); } catch (e) { return; }
  if (st2.size !== st.size && attempt < 10) { setTimeout(() => handleSliceFile(full, attempt + 1), 1000); return; } // slicer ešte zapisuje
  const key = full + ':' + st2.mtimeMs + ':' + st2.size;
  if (watchSeen.has(key)) return;
  watchSeen.set(key, Date.now());
  let buf, parsed;
  try { buf = fs.readFileSync(full); parsed = await parsers.parse3mf(buf, { thumbnails: false }); } catch (e) { return; }
  if (!parsed.sliced) return; // projekt bez narezania – nič neoznamujeme
  const p = parsed.plates[0];
  const name = parsed.projectName || path.basename(full).replace(/\.gcode\.3mf$|\.3mf$/i, '');
  const h = Math.floor(p.timeS / 3600), m = Math.round((p.timeS % 3600) / 60);
  const body = `${h ? h + ' h ' : ''}${m} min · ${Math.round(p.weightG)} g${parsed.plates.length > 1 ? ` · ${parsed.plates.length} dosky` : ''}`;
  send('slice:file', { name: path.basename(full), data: new Uint8Array(buf) });
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title: `Narezané: ${name}`, body: body + ' – klikni a uvidíš cenu' });
      n.on('click', () => { showWindow(); send('slice:open'); });
      n.show();
    }
  } catch (e) { /* */ }
}

// ---------- IPC ----------
function registerIpc() {
  handle('data:get', () => ({
    data: store.snapshot(),
    app: { version: app.getVersion(), platform: process.platform, dataPath: app.getPath('userData') }
  }));

  handle('settings:set', (e, patch) => store.setSettings(sanitize.settingsPatch(patch, models.DEFAULT_SETTINGS)));

  handle('item:upsert', (e, collection, item) => {
    item = sanitize.clean(item);
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Neplatný záznam.');
    if (collection === 'printers') preparePrinter(item);
    const before = item.id ? JSON.stringify(store.get(collection, item.id) || {}) : null;
    const saved = store.upsert(collection, item);
    // zostatok zadaný ručne (váženie, úprava): ďalej sa údaj z AMS porovnáva s ním
    if (collection === 'spools' && item.remaining !== undefined && (!before || Math.abs(Number(JSON.parse(before).remaining) - Number(saved.remaining)) >= 0.05)) { if (before || item.lastWeighed) models.amsRebase(saved); }
    if (collection === 'printers') {
      const b = before ? JSON.parse(before) : {};
      const connChanged = ['ip', 'serial', 'accessCode', 'connect', 'connection', 'readOnly'].some(k => b[k] !== saved[k]);
      if (connChanged || !connections.has(saved.id)) { if (saved.connect) startConnection(saved); else stopConnection(saved.id); }
      else { const c = connections.get(saved.id); if (c) c.cfg = withCode(saved); }
      return publicPrinter(saved);
    }
    return saved;
  });

  handle('item:remove', (e, collection, id) => {
    if (collection === 'printers') { stopConnection(id); delete store.data.runtime.active[id]; }
    return store.remove(collection, id);
  });

  handle('job:save', (e, job, opts) => {
    opts = opts || {};
    job = sanitize.clean(job);
    const settings = store.data.settings;
    const old = job.id ? store.get('jobs', job.id) : null;
    store.mutate(d => {
      // vrátiť predchádzajúci odpočet
      if (old && Array.isArray(old.deducted)) {
        old.deducted.forEach(x => { const sp = d.spools.find(s => s.id === x.spoolId); if (sp) calc.returnGrams(sp, x.grams, old.deductedAt || old.created); });
      }
      job.deducted = [];
      // doplnky zo skladu (magnety, lepidlo …): vrátiť predchádzajúci odpočet, pri odpočte odpočítať znova
      if (old) calc.restoreSupplies(d, old.deductedSupplies);
      const canDeduct = !!opts.deduct && job.status !== 'quote' && !calc.isQuote(job); // odhad nikdy nič neodpočíta
      job.deductedSupplies = canDeduct ? calc.deductSupplies(d, job) : [];
      // kedy sa spotreba odpočítala – pri úprave staršieho záznamu sa čas nemení (zlúčenie s vážením v mobile)
      // odhad alebo plán, z ktorého sa ešte neodpočítavalo, dostane čas až pri skutočnom odpočte
      const had = old && ((old.deducted || []).length || (old.deductedSupplies || []).length);
      job.deductedAt = (had && (old.deductedAt || old.created)) || new Date().toISOString();
      if (canDeduct) {
        const runs = calc.jobScale(job);
        (job.filaments || []).forEach(f => {
          const sp = d.spools.find(s => s.id === f.spoolId);
          const g = Math.round(((Number(f.grams) || 0) * runs + (f === job.filaments[0] ? (Number(job.purgeG) || 0) * runs : 0)) * 10) / 10;
          if (!sp || g <= 0) return;
          sp.ownRemaining = true;
          if (!models.amsCovers(sp, job.deductedAt)) sp.remaining = Math.max(0, Math.round((Number(sp.remaining) - g) * 10) / 10);
          job.deducted.push({ spoolId: sp.id, grams: g });
        });
      }
      const ctxFor = jb => ({ settings, printer: d.printers.find(p => p.id === jb.printerId) || null, spools: d.spools });
      job.cost = calc.isQuote(job) ? calc.quoteSummary(calc.computeQuote(job, ctxFor)) : calc.computeJob(job, ctxFor(job));
    }, 'spools');
    const saved = store.upsert('jobs', job);
    if ((old && (old.deductedSupplies || []).length) || job.deductedSupplies.length) store._emit('supplies');
    tracker.checkLowStock();
    return saved;
  });

  // Zle priradená cievka v AMS: presun spotreby vo zvolených záznamoch na správnu cievku
  handle('jobs:moveSpool', (e, fromId, toId, jobIds) => {
    let r = { grams: 0, jobs: 0 };
    store.mutate(d => { r = calc.moveSpoolUsage(d, fromId, toId || null, Array.isArray(jobIds) ? jobIds : []); }, 'jobs');
    store._emit('spools');
    tracker.checkLowStock();
    return Object.assign({ ok: true }, r);
  });

  handle('job:remove', (e, id, opts) => {
    const old = store.get('jobs', id);
    if (old && opts && opts.restore && Array.isArray(old.deducted)) {
      store.mutate(d => old.deducted.forEach(x => { const sp = d.spools.find(s => s.id === x.spoolId); if (sp) calc.returnGrams(sp, x.grams, old.deductedAt || old.created); }), 'spools');
    }
    if (old && opts && opts.restore && (old.deductedSupplies || []).length) store.mutate(d => calc.restoreSupplies(d, old.deductedSupplies), 'supplies');
    return store.remove('jobs', id);
  });

  handle('data:replace', (e, data) => {
    data = sanitize.backup(data, models.DEFAULT_SETTINGS);
    [...connections.keys()].forEach(stopConnection);
    store.replaceAll(data);
    store.secureCodes(secret); // staršie zálohy majú prístupové kódy nešifrované
    store.data.printers.forEach(p => p.connect && startConnection(p));
    return true;
  });

  handle('printer:connect', (e, id) => { const p = store.get('printers', id); if (p) { p.connect = true; store.save(); startConnection(p); } return true; });
  handle('printer:disconnect', (e, id) => { const p = store.get('printers', id); if (p) { p.connect = false; store.save(); } stopConnection(id); return true; });
  handle('printers:amsResolve', (e, id, key, action) => tracker.resolveConflict(id, key, action));
  handle('printer:command', (e, id, name, arg) => {
    const c = connections.get(id);
    if (!c || c.status !== 'connected') return { ok: false, message: 'Tlačiareň nie je pripojená.' };
    const p = store.get('printers', id);
    if (name === 'refresh') {
      // Obnoviť: vypýtať celý stav a povedať, či tlačiareň odpovedala
      log(p || id, 'Žiadosť o celý stav tlačiarne.');
      return c.refresh(10000).then(r => {
        if (r.ok && !r.full) log(p || id, c.isCloud ? 'Tlačiareň do 10 s neposlala celý stav cez Bambu cloud.' : 'Tlačiareň do 10 s neposlala celý stav.');
        if (r.ok && r.full) log(p || id, 'Tlačiareň poslala celý stav.');
        return r;
      });
    }
    log(p || id, `Odoslaný príkaz: ${name}${arg !== undefined ? ' ' + arg : ''}`);
    return { ok: c.command(name, arg) };
  });
  handle('printer:test', (e, cfg) => {
    cfg = sanitize.clean(cfg) || {};
    // kód z formulára, inak uložený kód tej istej tlačiarne
    const p = cfg.id ? store.get('printers', cfg.id) : null;
    const same = p && p.serial === cfg.serial;
    const code = cfg.accessCode || (same && p.accessCode ? secret.decrypt(p.accessCode) : '') || cloudCodes.get(cfg.serial) || '';
    return testConnection(Object.assign({}, cfg, { accessCode: code, readOnly: true, tlsPins: same && p.tlsPins && p.ip === cfg.ip ? Object.assign({}, p.tlsPins) : {} }), cfg.connection === 'cloud' ? 15000 : 12000, { getCloudCredentials: () => cloud.mqttCredentials() });
  });
  handle('printer:trust', (e, id) => {
    const p = store.get('printers', id);
    if (!p) return false;
    delete p.tlsPins; store.save(true);
    log(p, 'Uložený certifikát zmazaný, pri ďalšom spojení si zapamätám nový.');
    if (p.connect) startConnection(p);
    return true;
  });
  handle('ffmpeg:choose', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: 'Vyber program ffmpeg', properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'ffmpeg', extensions: ['exe'] }] : [] });
    if (canceled || !filePaths.length) return null;
    if (!isFfmpeg(filePaths[0])) throw new Error('Toto nie je program ffmpeg z tohto počítača.');
    store.setSettings({ ffmpegPath: filePaths[0] });
    return filePaths[0];
  });
  handle('ffmpeg:clear', () => { store.setSettings({ ffmpegPath: '' }); return true; });

  // ---------- Bambu účet ----------
  const cloudCall = fn => async (...args) => {
    try { return await fn(...args); }
    catch (err) { return { status: 'error', message: String(err && err.message || err) }; }
  };
  const afterLogin = r => {
    if (r && r.status === 'ok') {
      clearBambuSession(); // prihlasovacie cookies už netreba
      store.data.printers.filter(p => p.connection === 'cloud' && p.connect).forEach(startConnection);
    }
    return r;
  };
  handle('cloud:status', () => cloud.status());
  handle('cloud:login', cloudCall(async (e, email, password, region) => afterLogin(await cloud.login(String(email).trim(), String(password), region))));
  handle('cloud:code', cloudCall(async (e, code) => afterLogin(await cloud.loginWithCode(code))));
  handle('cloud:tfa', cloudCall(async (e, code) => afterLogin(await cloud.loginWithTfa(code))));
  handle('cloud:token', cloudCall(async (e, token, region) => afterLogin(await cloud.loginWithToken(token, '', region))));
  handle('cloud:web', cloudCall(async (e, region) => afterLogin(await webLogin(region))));
  handle('cloud:logout', async () => {
    store.data.printers.filter(p => p.connection === 'cloud').forEach(p => stopConnection(p.id));
    cloud.logout();
    cloudCodes.clear();
    await clearBambuSession();
    return { status: 'ok' };
  });
  handle('cloud:devices', cloudCall(async () => {
    const devices = await cloud.devices();
    // prístupové kódy ostanú v hlavnom procese; k tlačiarni sa uložia zašifrované pri jej pridaní
    devices.forEach(d => { if (d.serial && d.accessCode) cloudCodes.set(d.serial, d.accessCode); });
    return { status: 'ok', devices: devices.map(({ accessCode, ...d }) => d) };
  }));
  handle('printer:snapshots', () => {
    const out = {};
    store.data.printers.forEach(p => {
      const c = connections.get(p.id);
      out[p.id] = { snap: c ? c.snapshot() : { id: p.id, status: 'disconnected', error: '' }, logs: logs.get(p.id) || [], active: activeSummary(store.data.runtime.active[p.id], c ? c.snapshot().state : null) };
    });
    return out;
  });
  handle('printer:thumb', (e, id) => { const a = store.data.runtime.active[id]; return a && a.slice ? a.slice.thumbnail || null : null; });
  handle('printer:retrySlice', async (e, id) => {
    const p = store.get('printers', id);
    if (!p) return { ok: false, message: 'Tlačiareň neexistuje.' };
    const r = await tracker.retrySlice(p);
    const snap = (connections.get(id) || { snapshot: () => ({ id, status: 'disconnected', state: { ams: [] } }) }).snapshot();
    send('printer:update', id, snap, activeSummary(store.data.runtime.active[id], snap.state));
    return r;
  });
  handle('watch:choose', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: 'Priečinok, kam ukladáš narezané súbory', properties: ['openDirectory', 'createDirectory'] });
    if (canceled || !filePaths.length) return null;
    store.setSettings({ watchFolder: filePaths[0] });
    startWatch();
    return filePaths[0];
  });
  handle('watch:clear', () => { store.setSettings({ watchFolder: '' }); startWatch(); return true; });
  handle('printer:refreshHours', (e, id) => refreshPrinterHours(id, true));
  handle('printers:reorder', (e, ids) => {
    if (!Array.isArray(ids)) return false;
    store.mutate(d => { ids.forEach((id, i) => { const p = d.printers.find(x => x.id === id); if (p) p.order = i; }); }, 'printers');
    return true;
  });
  handle('printer:finishNow', async (e, id, status) => {
    const p = store.get('printers', id);
    const c = connections.get(id);
    if (!p || !store.data.runtime.active[id]) return null;
    return tracker.finish(p, c ? c.snapshot().state : { ams: [] }, status || 'cancelled');
  });

  handle('camera:start', (e, id) => {
    stopCamera(id);
    const p = store.get('printers', id);
    if (!p) return { ok: false, message: 'Tlačiareň neexistuje.' };
    if (p.readOnly && p.connection !== 'cloud') return { ok: false, message: 'Pri pripojení „len sledovanie“ sa kamera nepoužíva.' };
    if (p.connection === 'cloud' && (!p.ip || !p.accessCode)) return { ok: false, message: 'Pri pripojení cez Bambu účet Bambu Lab kameru iným aplikáciám nesprístupňuje. Kamera ide cez LAN + Developer Mode.' };
    const cam = createCameraStream(withCode(p), models, store.data.settings);
    if (!cam) return { ok: false, message: 'Pre tento model nie je kamera dostupná.' };
    cameras.set(id, cam);
    cam.on('pin', (service, fp) => rememberPin(id, service, fp));
    cam.on('frame', buf => send('camera:frame', id, buf));
    cam.on('error', err => send('camera:error', id, String(err && err.message || err)));
    cam.on('status', s => send('camera:status', id, s));
    cam.start();
    return { ok: true };
  });
  handle('camera:stop', (e, id) => { stopCamera(id); return true; });

  handle('plug:read', async (e, plug) => {
    try { const r = await readPlug(plug); return { ok: !!r, ...r }; }
    catch (err) { return { ok: false, message: String(err.message || err) }; }
  });

  handle('file:save', async (e, { defaultName, content, filters, encoding }) => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: path.basename(String(defaultName || 'subor')), filters });
    if (canceled || !filePath) return { ok: false };
    fs.writeFileSync(filePath, encoding === 'base64' ? Buffer.from(content, 'base64') : content);
    return { ok: true, path: filePath };
  });
  handle('file:open', async (e, { filters, title, multi }) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { title, filters, properties: multi ? ['openFile', 'multiSelections'] : ['openFile'] });
    if (canceled || !filePaths.length) return null;
    const read = p => {
      const stat = fs.statSync(p);
      if (stat.size > 300 * 1024 * 1024) throw new Error('Súbor je príliš veľký.');
      return { name: path.basename(p), data: new Uint8Array(fs.readFileSync(p)) };
    };
    // viac súborov naraz (kalkulačka: každý súbor = samostatná vec), najviac 20
    return multi ? filePaths.slice(0, 20).map(read) : read(filePaths[0]);
  });
  handle('backup:export', () => exportBackup());
  handle('shell:open', (e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return true; });
  handle('shell:dataFolder', () => shell.openPath(app.getPath('userData')));
  handle('qr:svg', (e, text) => QRCode.toString(String(text), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }));
  handle('notify', (e, title, body) => { notify(title, body); return true; });
  // offline súbor (sklad a kalkulačka v jednom HTML): vytvorenie, náhľad a zápis zmien
  handle('mobile:preview', (e, changes) => mobileSync.planChanges(store.data, sanitize.clean(changes)));
  handle('mobile:apply', (e, changes) => {
    changes = sanitize.clean(changes);
    let result;
    store.mutate(d => {
      result = mobileSync.applyChanges(d, changes, {
        newSpool: fields => { const s = Object.assign({ id: uid('s'), code: store._nextSpoolCode(), created: new Date().toISOString() }, fields); d.spools.push(s); return s; },
        newId: prefix => uid(prefix || 'l')
      });
    }, 'spools');
    if (changes && changes.jobs) store._emit('jobs');
    if (changes && changes.supplies) { store._emit('supplies'); if (changes.supplies.categories) store._emit('settings'); }
    store.save(true);
    tracker.checkLowStock();
    return { applied: result.applied, counts: result.plan.counts };
  });
  handle('offline:html', () => buildOfflineHtml({ version: app.getVersion(), snapshot: mobileSync.snapshotForOffline(store.data, app.getVersion()) }));

  handle('update:status', () => (updater ? updater.state() : { state: 'off' }));
  handle('update:check', () => updater.check());
  handle('update:install', () => { updater.install(); return true; });
}

/** Overí, že sa zostavená aplikácia naozaj spustí: okno, skripty, preload aj čítanie dát. */
function runSelfTest() {
  const end = (code, text) => {
    console.log(text);
    try { fs.writeFileSync(path.join(app.getPath('temp'), 'filamentar-self-test.txt'), text); fs.rmSync(app.getPath('userData'), { recursive: true, force: true }); } catch (e) { /* */ }
    app.exit(code);
  };
  const fail = why => end(1, 'SELF-TEST ZLYHAL: ' + why);
  setTimeout(() => fail('čas vypršal'), 60000);
  win.webContents.on('render-process-gone', (e, d) => fail('okno spadlo: ' + d.reason));
  win.webContents.on('did-fail-load', (e, code, text) => fail('stránka sa nenačítala: ' + text));
  const errors = [];
  win.webContents.on('console-message', e => { if (e.level === 'error') errors.push(`${e.message} (${path.basename(e.sourceId || '')}:${e.lineNumber})`); });
  win.webContents.on('did-finish-load', () => setTimeout(async () => {
    try {
      const r = await win.webContents.executeJavaScript(`(async () => {
        const d = await window.api.getData();
        // každá obrazovka sa musí otvoriť a niečo ukázať
        const names = [...new Set([...document.querySelectorAll('#sidebar [data-go]')].map(b => b.dataset.go))], empty = [];
        for (const n of names) {
          FM.go(n, undefined, { nav: true });
          await new Promise(r => setTimeout(r, 250));
          if (document.getElementById('view').textContent.trim().length < 20) empty.push(n);
        }
        return { screens: names.length, empty, nav: document.querySelectorAll('#sidebar button, #sidebar a').length, view: document.getElementById('view').textContent.trim().length, data: Array.isArray(d.data.spools), version: d.app.version, font: document.fonts.size };
      })()`);
      if (errors.length) return fail(errors.slice(0, 3).join(' | '));
      if (!(r.nav > 5 && r.screens > 6 && !r.empty.length && r.view > 20 && r.data && r.version === app.getVersion())) return fail(JSON.stringify(r));
      end(0, 'SELF-TEST OK ' + JSON.stringify(Object.assign(r, { sifrovanie: safeStorage.isEncryptionAvailable() })));
    } catch (e) { fail(e.message); }
  }, 2500));
}

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  store.load();
  store.secureCodes(secret);
  setupCloud();
  tracker = new JobTracker({
    store, readPlug, parse3mf: (buf, o) => parsers.parse3mf(buf, o), notify, makeThumb, log,
    fetchPrintFile: (printer, name) => fetchPrintFile(withCode(printer), name, { onPin: fp => rememberPin(printer.id, 'ftp', fp) }),
    fetchCloudInfo: (printer, act) => cloud.printInfo(printer, act), fetchImage,
    onJob: job => { send('job:auto', job); addJobHours(job); checkLifetime(job.printerId); }
  });
  store.onChange(kind => send('data:changed', kind));
  setInterval(() => pollCloudOnline().catch(() => {}), 3 * 60 * 1000);
  pageProtocol.serve(protocol, session.defaultSession);
  registerIpc();
  buildMenu();
  createWindow();
  if (selfTest) { runSelfTest(); return; }
  createTray();
  startWatch();
  updater = setupUpdater({
    send, notify,
    beforeInstall: () => {
      quitting = true;
      [...cameras.keys()].forEach(stopCamera);
      [...connections.values()].forEach(c => c.disconnect());
      store.save(true);
    }
  });
  store.data.printers.forEach(p => { if (p.connect) startConnection(p); });
  tracker.checkLowStock();
  // hodiny z Bambu cloudu – chvíľu po štarte, potom raz za deň
  const hoursAll = () => store.data.printers.forEach(p => { refreshPrinterHours(p.id, false).then(() => checkLifetime(p.id)).catch(() => {}); });
  setTimeout(hoursAll, 20000);
  setInterval(hoursAll, 6 * 3600 * 1000);
  app.on('activate', () => showWindow());
});

app.on('window-all-closed', () => {
  if (!isMac && store && store.data.settings.runInBackground === false) app.quit();
});

app.on('before-quit', () => {
  quitting = true;
  [...cameras.keys()].forEach(stopCamera);
  [...connections.values()].forEach(c => c.disconnect());
  if (store) store.save(true);
});
