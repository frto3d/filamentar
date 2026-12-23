/*
 * Filamentár – samostatný offline súbor (sklad filamentov, sklad doplnkov, kalkulačka a uložené odhady).
 * Nahrádza spojenie s počítačovou aplikáciou: dáta skladu sú vložené v súbore (fm-offline-data)
 * a zmeny sa ukladajú v tomto prehliadači. Zmeny sa exportujú do JSON a importujú vo Filamentári.
 * Rovnaké mená funkcií ako src/main/preload.js – test test/offline.test.js kontroluje, že sedia.
 */
(function () {
  if (window.api) return;
  const FM = window.FM;
  const M = FM.models, MS = FM.mobileSync;
  const clone = o => JSON.parse(JSON.stringify(o));
  const nowIso = () => new Date().toISOString();
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  let snap = null;
  try { const el = document.getElementById('fm-offline-data'); snap = el ? JSON.parse(el.textContent) : null; } catch (e) { snap = null; }
  if (!snap) snap = { kind: MS.SNAPSHOT_KIND, v: 1, id: 'prazdny', exportedAt: nowIso(), spools: [], library: [], supplies: [], printers: [], settings: {}, appliedChanges: [] };

  // každý vytvorený offline súbor má vlastné úložisko, takže starší súbor neprepíše novší
  const KEY = 'filamentar-offline-' + snap.id;
  let storageOk = true;
  let st = null;
  try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { storageOk = false; }
  const fresh = () => ({ spools: clone(snap.spools || []), library: clone(snap.library || []), supplies: clone(snap.supplies || []), supplyCategories: null, supplyIcons: null, jobs: [], shopping: [], theme: null, lastExport: null, device: 'o' + rid() });
  if (!st) st = fresh();
  if (!Array.isArray(st.supplies)) st.supplies = clone(snap.supplies || []);
  if (!Array.isArray(st.jobs)) st.jobs = [];
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); storageOk = true; } catch (e) { storageOk = false; } return storageOk; };
  persist();

  const settings = () => Object.assign({}, M.DEFAULT_SETTINGS, snap.settings || {}, st.theme ? { theme: st.theme } : {}, st.supplyCategories ? { supplyCategories: st.supplyCategories } : {}, st.supplyIcons ? { supplyIcons: st.supplyIcons } : {}, st.estimateAuthor !== undefined ? { estimateAuthor: st.estimateAuthor } : {}, { autoDeduct: false, notifyFinish: false });
  const data = () => ({
    version: 1, settings: settings(), meta: { spoolCounter: 0 }, active: {}, cloud: { loggedIn: false },
    printers: clone(snap.printers || []), spools: clone(st.spools), jobs: clone(st.jobs), shopping: clone(st.shopping || []), library: clone(st.library),
    supplies: clone(st.supplies)
  });

  const listeners = {};
  const emit = (ch, ...a) => (listeners[ch] || []).slice().forEach(fn => fn(...a));
  const on = ch => fn => { (listeners[ch] = listeners[ch] || []).push(fn); return () => { listeners[ch] = listeners[ch].filter(f => f !== fn); }; };
  const changed = kind => { persist(); setTimeout(() => emit('data:changed', kind), 0); };
  const ONLY_PC = 'Toto sa dá urobiť len vo Filamentári v počítači.';
  const list = col => (col === 'library' ? st.library : col === 'shopping' ? (st.shopping = st.shopping || []) : col === 'spools' ? st.spools : col === 'supplies' ? st.supplies : null);

  function upsert(col, item) {
    const arr = list(col);
    if (!arr) throw new Error(ONLY_PC);
    const now = nowIso();
    let saved;
    if (!item.id) {
      saved = Object.assign({}, item, { id: (col === 'spools' ? 'm-' : 'o-') + rid(), created: now });
      if (col === 'spools') { saved._created = now; saved._rAt = now; }
      arr.push(saved);
    } else {
      const i = arr.findIndex(x => x.id === item.id);
      const old = i >= 0 ? arr[i] : null;
      saved = Object.assign({}, old || {}, item);
      // kedy sa zostatok zmenil – pri importe sa od neho odpočíta spotreba tlačiarne
      if (col === 'spools' && old && item.remaining !== undefined && Math.round(Number(item.remaining) * 10) !== Math.round(Number(old.remaining) * 10)) saved._rAt = now;
      if (i >= 0) arr[i] = saved; else arr.push(saved);
    }
    saved.updated = now;
    return saved;
  }

  // ---------- Odhady ----------
  const quoteItems = j => [j].concat(j.items || []);
  /** Fotka v odhade zmenšená tak, aby sa ich do prehliadača zmestilo viac (jeho úložisko máva asi 5 MB). */
  const shrink = (src, max, q) => new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/jpeg', q); resolve(out.length < src.length ? out : src);
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
  async function saveQuote(job) {
    const calc = FM.calc, now = nowIso(), set = settings();
    const ctx = jb => ({ settings: set, printer: (snap.printers || []).find(p => p.id === jb.printerId) || null, spools: st.spools });
    job.status = 'quote'; job.deducted = []; job.deductedSupplies = []; job.needsReview = false;
    job.cost = calc.isQuote(job) ? calc.quoteSummary(calc.computeQuote(job, ctx)) : calc.computeJob(job, ctx(job));
    for (const it of quoteItems(job)) for (const im of it.images || []) if (im && im.src && im.src.length > 160000) im.src = await shrink(im.src, 800, 0.78);
    const i = job.id ? st.jobs.findIndex(x => x.id === job.id) : -1, before = st.jobs.slice();
    if (i < 0) { job.id = 'o-' + rid(); job.created = now; }
    job.updated = now;
    const put = () => { if (i >= 0) st.jobs[i] = job; else st.jobs.push(job); };
    put();
    let note = '';
    if (!persist()) {
      // úložisko je plné: odhad sa uloží bez veľkých fotiek, malý náhľad ostane
      st.jobs = before.slice(); quoteItems(job).forEach(it => { it.images = []; it.mainImage = null; }); put();
      if (!persist()) {
        st.jobs = before; persist();
        throw new Error('Úložisko prehliadača je plné. Exportuj zmeny, staré odhady zmaž a skús to znova.');
      }
      note = 'Úložisko prehliadača je skoro plné, preto sa odhad uložil bez fotiek. Exportuj zmeny do Filamentára.';
    }
    changed('jobs');
    if (note) setTimeout(() => emit('app:toast', { title: 'Uložené bez fotiek', body: note }), 50);
    return job;
  }

  const changes = () => MS.diffMobile(snap, st, st.device);
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: type || 'text/plain;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  window.api = {
    isDesktop: false,
    isOffline: true,
    getData: async () => ({ data: data(), app: { version: snap.app || '', platform: 'offline', dataPath: 'tento prehliadač', offline: true } }),
    setSettings: async patch => { if (patch && patch.theme) st.theme = patch.theme; if (patch && Array.isArray(patch.supplyCategories)) st.supplyCategories = patch.supplyCategories.slice(); if (patch && patch.supplyIcons) st.supplyIcons = Object.assign({}, patch.supplyIcons); if (patch && typeof patch.estimateAuthor === 'string') st.estimateAuthor = patch.estimateAuthor; changed('settings'); return settings(); },
    upsert: async (col, item) => { const s = upsert(col, clone(item)); changed(col); return clone(s); },
    remove: async (col, id) => { const arr = list(col); if (!arr) throw new Error(ONLY_PC); const i = arr.findIndex(x => x.id === id); if (i >= 0) arr.splice(i, 1); changed(col); return true; },
    saveJob: async job => {
      if (!job || (job.status || 'quote') !== 'quote') throw new Error('V offline súbore sa dajú uložiť len odhady. Tlače zapíš vo Filamentári v počítači.');
      return clone(await saveQuote(clone(job)));
    },
    removeJob: async id => { st.jobs = st.jobs.filter(j => j.id !== id); changed('jobs'); return true; },
    replaceData: async () => { throw new Error(ONLY_PC); },

    printerConnect: async () => false,
    printerDisconnect: async () => true,
    printerCommand: async () => ({ ok: false, message: ONLY_PC }),
    printerTest: async () => ({ ok: false, message: ONLY_PC }),
    printerTrust: async () => false,
    printerSnapshots: async () => { const o = {}; (snap.printers || []).forEach(p => { o[p.id] = { snap: { id: p.id, status: 'disconnected', error: '', state: { ams: [] } }, logs: [], active: null }; }); return o; },
    printerFinishNow: async () => null,
    printerThumb: async () => null,
    printerRetrySlice: async () => ({ ok: false, message: ONLY_PC }),
    printerRefreshHours: async () => ({ ok: false, message: ONLY_PC }),
    reorderPrinters: async () => false,
    moveSpoolUsage: async () => ({ ok: false, message: ONLY_PC }),
    amsResolve: async () => ({ ok: false, message: ONLY_PC }),
    chooseWatchFolder: async () => null,
    clearWatchFolder: async () => false,
    chooseFfmpeg: async () => null,
    clearFfmpeg: async () => false,
    onSliceFile: on('slice:file'),
    onSliceOpen: on('slice:open'),
    cameraStart: async () => ({ ok: false, message: ONLY_PC }),
    cameraStop: async () => true,
    plugRead: async () => ({ ok: false, message: ONLY_PC }),
    cloudStatus: async () => ({ loggedIn: false }),
    cloudLogin: async () => ({ status: 'error', message: ONLY_PC }),
    cloudCode: async () => ({ status: 'error', message: ONLY_PC }),
    cloudTfa: async () => ({ status: 'error', message: ONLY_PC }),
    cloudToken: async () => ({ status: 'error', message: ONLY_PC }),
    cloudWeb: async () => ({ status: 'error', message: ONLY_PC }),
    cloudLogout: async () => true,
    cloudDevices: async () => ({ ok: false, devices: [], message: ONLY_PC }),

    saveFile: async ({ defaultName, content, encoding }) => {
      if (encoding === 'base64') download(defaultName, Uint8Array.from(atob(content), c => c.charCodeAt(0)), 'application/octet-stream');
      else download(defaultName, content);
      return { ok: true };
    },
    openFile: ({ filters, multi }) => new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = !!multi;
      inp.accept = (filters || []).flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      const read = async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      inp.onchange = async () => { const fs = [...inp.files].slice(0, 20); if (!fs.length) return resolve(null); resolve(multi ? await Promise.all(fs.map(read)) : await read(fs[0])); };
      inp.click();
    }),
    exportBackup: async () => ({ ok: false }),
    openExternal: async url => { if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); return true; },
    openDataFolder: async () => false,
    qrSvg: async () => '',
    notify: async (title, body) => { emit('app:toast', { title, body }); return true; },
    mobilePreview: async () => { throw new Error(ONLY_PC); },
    mobileApply: async () => { throw new Error(ONLY_PC); },
    offlineHtml: async () => { throw new Error(ONLY_PC); },
    updateStatus: async () => ({ state: 'offline' }),
    updateCheck: async () => ({ state: 'offline' }),
    updateInstall: async () => false,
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
    onMenu: on('app:menu'),

    // ---------- len v offline súbore ----------
    offlineInfo: () => ({ exportedAt: snap.exportedAt, version: snap.app || '', changes: changes(), lastExport: st.lastExport, storageOk, empty: snap.id === 'prazdny' }),
    offlineExport: () => {
      const ch = changes();
      if (!ch.count) return null;
      const d = new Date(); const pad = n => String(n).padStart(2, '0');
      const name = `filamentar-zmeny-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
      download(name, JSON.stringify(ch, null, 1), 'application/json');
      st.lastExport = { id: ch.id, at: nowIso(), count: ch.count };
      persist();
      return { name, count: ch.count };
    },
    offlineReset: () => { st = Object.assign(fresh(), { theme: st.theme, device: st.device }); changed('all'); }
  };
})();
