/* Filamentár – ukážkové dáta a náhradné rozhranie pre spustenie mimo desktopovej aplikácie */
(function () {
  const FM = window.FM;
  const M = FM.models;

  FM.demo = {};
  FM.demo.build = () => {
    const now = Date.now();
    const day = 86400000;
    const id = p => p + Math.random().toString(16).slice(2, 10);
    const printers = [
      Object.assign(M.defaultPrinter('P1S'), { id: 'p_demo1', name: 'Dielňa P1S', ip: '', serial: '01P00C000000000', accessCode: '', connection: 'cloud', amsType: 'AMS', purchasePrice: 649, demo: true }),
      Object.assign(M.defaultPrinter('A1 mini'), { id: 'p_demo2', name: 'Malá A1 mini', ip: '192.168.1.51', serial: '0300AA000000000', accessCode: '', connection: 'lan', amsType: 'AMS lite', purchasePrice: 249, demo: true })
    ];
    const sp = (o) => Object.assign({ id: id('s'), status: 'active', diameter: 1.75, netWeight: 1000, tareWeight: 250, lowThreshold: 200, purchaseDate: new Date(now - 40 * day).toISOString().slice(0, 10), demo: true }, o);
    const spools = [
      sp({ code: 'F-001', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Čierna', colorHex: '#1B1B1D', price: 19.99, remaining: 612, rfid: 'DEMO0001', ams: { printerId: 'p_demo1', unit: '0', tray: '0' }, location: 'AMS A1' }),
      sp({ code: 'F-002', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Biela', colorHex: '#F4F4F1', price: 19.99, remaining: 845, rfid: 'DEMO0002', ams: { printerId: 'p_demo1', unit: '0', tray: '1' }, location: 'AMS A2' }),
      sp({ code: 'F-003', brand: 'Bambu Lab', material: 'PLA', subtype: 'Matte', colorName: 'Tehlová', colorHex: '#B4532A', price: 21.99, remaining: 148, rfid: 'DEMO0003', ams: { printerId: 'p_demo1', unit: '0', tray: '2' }, location: 'AMS A3' }),
      sp({ code: 'F-004', brand: 'Bambu Lab', material: 'PETG', subtype: 'HF', colorName: 'Modrá', colorHex: '#1F5FC4', price: 21.99, remaining: 930, rfid: 'DEMO0004', ams: { printerId: 'p_demo1', unit: '0', tray: '3' }, location: 'AMS A4' }),
      sp({ code: 'F-005', brand: 'Prusament', material: 'PETG', subtype: '', colorName: 'Galaxy Black', colorHex: '#2B2B33', price: 29.99, remaining: 410, tareWeight: 201, location: 'Regál 1' }),
      sp({ code: 'F-006', brand: 'Polymaker', material: 'PLA', subtype: 'Matte', colorName: 'Fossil Grey', colorHex: '#8E9196', price: 22.9, remaining: 702, tareWeight: 140, location: 'Regál 1' }),
      sp({ code: 'F-007', brand: 'eSun', material: 'PLA', subtype: 'Silk', colorName: 'Zlatá', colorHex: '#C9A34A', price: 18.5, remaining: 96, tareWeight: 230, ams: { printerId: 'p_demo2', unit: '0', tray: '0' }, location: 'AMS lite 1' }),
      sp({ code: 'F-008', brand: 'Sunlu', material: 'TPU', subtype: '95A', colorName: 'Priehľadná', colorHex: '#E8EEF2', price: 24.9, remaining: 520, netWeight: 500, tareWeight: 160, location: 'Sušička' }),
      sp({ code: 'F-009', brand: 'Bambu Lab', material: 'ASA', subtype: '', colorName: 'Sivá', colorHex: '#5E6166', price: 26.99, remaining: 1000, location: 'Regál 2', dryLog: [] }),
      sp({ code: 'F-010', brand: 'Devil Design', material: 'PLA', subtype: '', colorName: 'Oranžová', colorHex: '#F27A1A', price: 17.9, remaining: 330, tareWeight: 225, ams: { printerId: 'p_demo2', unit: '0', tray: '1' }, location: 'AMS lite 2' }),
      sp({ code: 'F-011', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Mätová', colorHex: '#7FD6B4', price: 19.99, remaining: 0, status: 'empty', location: '' }),
      sp({ code: 'F-012', brand: 'Fiberlogy', material: 'PETG', subtype: '', colorName: 'Červená', colorHex: '#D3242F', price: 23.4, remaining: 760, netWeight: 850, tareWeight: 210, location: 'Regál 2', dryLast: new Date(now - 12 * day).toISOString().slice(0, 10) })
    ];
    const names = ['Držiak na slúchadlá', 'Organizér na skrutky', 'Kryt na Raspberry Pi', 'Vianočná hviezda', 'Stojan na mobil', 'Háčiky do kúpeľne', 'Krabička s vekom', 'Kvetináč samozavlažovací', 'Klip na kábel (10 ks)', 'Model lode', 'Náhradný gombík', 'Prípravok na vŕtanie', 'Tabuľka s menom', 'Podložky pod pohár (6 ks)', 'Držiak na náradie'];
    const jobs = [];
    for (let i = 0; i < 34; i++) {
      const t = now - Math.round((i * 3.3 + Math.random() * 2) * day);
      const p = i % 3 === 0 ? printers[1] : printers[0];
      const s1 = spools[(i * 5) % 10];
      const g = Math.round(15 + Math.random() * 140);
      const min = Math.round(g * (2.2 + Math.random() * 1.2));
      const status = i % 11 === 4 ? 'failed' : (i % 17 === 9 ? 'cancelled' : 'done');
      const fil = [{ spoolId: s1.id, material: s1.material, colorHex: s1.colorHex, grams: status === 'done' ? g : Math.round(g * 0.4) }];
      if (i % 4 === 1) fil.push({ spoolId: spools[1].id, material: 'PLA', colorHex: spools[1].colorHex, grams: Math.round(g * 0.3) });
      const job = {
        id: id('j'), name: names[i % names.length], date: new Date(t).toISOString(), startAt: new Date(t).toISOString(),
        printerId: p.id, status, source: i % 2 ? 'printer' : '3mf', timeMin: status === 'done' ? min : Math.round(min * 0.4),
        filaments: fil, purgeG: fil.length > 1 ? 18 : 0, quantity: i % 5 === 2 ? 6 : 1, runs: 1,
        prepMin: i % 2 ? 0 : 10, postMin: i % 3 ? 2 : 0, extras: i % 6 === 0 ? [{ name: 'Magnety 6×2 mm', cost: 0.08, per: 'piece' }] : [],
        energyMode: i % 4 === 0 ? 'measured' : 'estimate', energyKWh: i % 4 === 0 ? Math.round(min / 60 * 0.11 * 1000) / 1000 : null,
        demo: true
      };
      job.cost = FM.calc.computeJob(job, { settings: M.DEFAULT_SETTINGS, printer: p, spools });
      jobs.push(job);
    }
    jobs.push({ id: id('j'), name: 'Logo na stôl, 20 ks', date: new Date(now - day).toISOString(), printerId: printers[0].id, status: 'quote', source: 'manual', timeMin: 260, filaments: [{ spoolId: spools[0].id, grams: 180 }, { spoolId: spools[1].id, grams: 64 }], purgeG: 40, quantity: 20, runs: 1, prepMin: 30, postMin: 3, extras: [{ name: 'Obálka a balenie', cost: 2.5, per: 'job' }], demo: true });
    const q = jobs[jobs.length - 1]; q.cost = FM.calc.computeJob(q, { settings: M.DEFAULT_SETTINGS, printer: printers[0], spools });
    // nacenenie viacerých vecí pre jedného človeka (spoločná prirážka, jedna vec s vlastnou cenou za gram, balenie raz)
    const it = (name, sp, grams, timeMin, pieces, quantity, extra) => Object.assign({ key: id('i'), name, printerId: printers[0].id, source: 'manual', timeMin, filaments: [{ spoolId: spools[sp].id, grams }], purgeG: 0, pieces, quantity, runs: Math.ceil(pieces / quantity), prepMin: 10, postMin: 2, extras: [], overrides: {}, images: [] }, extra || {});
    jobs.push({ id: id('j'), name: 'Držiak na slúchadlá a 3 ďalšie', date: new Date(now - 2 * day).toISOString(), printerId: printers[0].id, status: 'quote', source: 'manual', forWhom: 'Zuzana', title: '', filaments: [], timeMin: 0,
      pricing: { mode: 'markup' }, overrides: { markupPct: 40 }, sharedExtras: [{ name: 'Obálka a balenie', cost: 2.5 }], estimate: { showImage: true, showMaterials: true, showTime: true, showExtras: false }, notes: '',
      items: [it('Držiak na slúchadlá', 0, 54.3, 154, 2, 1), it('Háčik na kľúče', 1, 32.8, 48, 4, 4, { extras: [{ name: 'Krúžok na kľúče', cost: 0.14, per: 'piece' }] }),
        it('Logo na stôl', 2, 38, 110, 1, 1, { ownPricing: true, pricing: { mode: 'perGram', perGram: 0.25 } }), it('Stojan na mobil', 3, 41, 72, 1, 1)], demo: true });
    const mq = jobs[jobs.length - 1]; mq.cost = FM.calc.quoteSummary(FM.calc.computeQuote(mq, () => ({ settings: M.DEFAULT_SETTINGS, printer: printers[0], spools })));
    const shopping = [{ id: id('b'), text: 'Bambu Lab PLA Basic – Čierna (2 ks)', done: false, demo: true }];
    // sklad doplnkov: nákupy → cena za jednotku z posledného nákupu
    const sup = (category, name, variant, unit, remaining, minQty, buys) => {
      const purchases = buys.map(([daysAgo, qty, total]) => ({ id: id('n'), date: new Date(now - daysAgo * day).toISOString(), qty, total }));
      const last = purchases[0];
      return { id: id('d'), category, name, variant, unit, remaining, minQty, unitPrice: Math.round(last.total / last.qty * 10000) / 10000, shop: '', note: '', purchases, demo: true };
    };
    const supplies = [
      sup('Magnety', 'Neodymový magnet', '6 × 3 mm', 'ks', 64, 20, [[18, 100, 8.9], [97, 50, 5.2]]),
      sup('Magnety', 'Neodymový magnet', '10 × 2 mm', 'ks', 8, 10, [[97, 50, 7.5]]),
      sup('Magnety', 'Neodymový magnet', '20 × 3 mm', 'ks', 20, 0, [[97, 20, 9.8]]),
      sup('Lepidlá', 'Sekundové lepidlo (CA)', 'tuba 20 g', 'g', 42, 10, [[30, 60, 8.7]]),
      sup('Lepidlá', 'Dvojzložkový epoxid', 'balenie 25 ml', 'ml', 18, 0, [[78, 25, 6.9]]),
      sup('Svetlá', 'LED pásik 5 V', 'teplá biela', 'm', 3.2, 1, [[22, 5, 12.9]]),
      sup('Svetlá', 'LED modul na batériu', 'CR2032', 'ks', 6, 2, [[22, 10, 11.5]]),
      sup('Kabeláž', 'Kábel dvojžilový', '0,5 mm²', 'm', 7.5, 2, [[22, 10, 4.2]]),
      sup('Kabeláž', 'USB-C konektor s káblom', '15 cm', 'ks', 3, 2, [[22, 5, 6.4]]),
      sup('Skrutky a vložky', 'Závitová vložka', 'M3', 'ks', 72, 20, [[18, 100, 6.99]]),
      sup('Skrutky a vložky', 'Skrutka', 'M3 × 10', 'ks', 140, 20, [[18, 100, 3.5], [120, 100, 3.5]]),
      sup('Balenie', 'Darčeková krabička', '10 × 10 cm', 'ks', 11, 5, [[19, 20, 9]]),
      sup('Balenie', 'Bublinková obálka', 'C5', 'ks', 4, 10, [[80, 50, 6.5]]),
      sup('Iné', 'Krúžok na kľúče', '25 mm', 'ks', 34, 10, [[19, 50, 7]])
    ];
    // háčiky v nacenení majú krúžok zo skladu doplnkov
    const ring = supplies[supplies.length - 1];
    mq.items[1].extras = [{ name: 'Krúžok na kľúče 25 mm', supplyId: ring.id, qty: 1, unit: 'ks', unitPrice: ring.unitPrice, cost: ring.unitPrice, per: 'piece' }];
    mq.cost = FM.calc.quoteSummary(FM.calc.computeQuote(mq, () => ({ settings: M.DEFAULT_SETTINGS, printer: printers[0], spools })));
    return { printers, spools, jobs, shopping, supplies };
  };

  /* ---------- Náhradné rozhranie (prehliadač) ----------
     Keď okno nebeží v desktopovej aplikácii, nahradí window.api simuláciou s ukážkovými
     dátami a „tlačiacou“ tlačiarňou. Slúži na náhľad a testy rozhrania. */
  if (window.api) return;
  const listeners = {};
  const emit = (ch, ...a) => (listeners[ch] || []).forEach(fn => fn(...a));
  const on = ch => fn => { (listeners[ch] = listeners[ch] || []).push(fn); return () => { listeners[ch] = listeners[ch].filter(f => f !== fn); }; };
  const KEY = 'filamentar-demo-v1';
  let data;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { data = null; }
  if (!data) {
    const b = FM.demo.build();
    data = Object.assign({ version: 1, settings: Object.assign({}, M.DEFAULT_SETTINGS), meta: { spoolCounter: 12 }, active: {}, cloud: { loggedIn: true, email: 'ukazka@example.com', region: 'global', expiresAt: new Date(Date.now() + 80 * 86400000).toISOString() } }, b);
  }
  if (!Array.isArray(data.library)) data.library = [];
  if (!Array.isArray(data.supplies)) data.supplies = [];
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* */ } };
  const clone = o => JSON.parse(JSON.stringify(o));
  const changed = kind => { persist(); setTimeout(() => emit('data:changed', kind), 0); };

  // simulovaný stav tlačiarní
  const sim = {
    p_demo1: { status: 'connected', percent: 37, layer: 74, total: 200, remaining: 96, light: 'on', name: 'Stojan na mobil', state: 'RUNNING' },
    p_demo2: { status: 'connected', percent: 100, layer: 120, total: 120, remaining: 0, light: null, name: 'Klip na kábel (10 ks)', state: 'FINISH' }
  };
  const simState = pid => {
    const s = sim[pid]; if (!s) return { id: pid, status: 'disconnected', error: '', state: { gcodeState: 'UNKNOWN', ams: [] } };
    const pr = data.printers.find(p => p.id === pid);
    const trays = [0, 1, 2, 3].map(t => {
      const spl = data.spools.find(x => x.ams && x.ams.printerId === pid && String(x.ams.tray) === String(t) && x.status !== 'archived');
      return spl ? { id: String(t), empty: false, type: spl.material, sub: spl.subtype, color: spl.colorHex, remain: spl.rfid ? Math.round(spl.remaining / spl.netWeight * 100) : -1, uid: spl.rfid || '', weight: spl.netWeight } : { id: String(t), empty: true };
    });
    if (pid === 'p_demo1') trays[3] = Object.assign({}, trays[3]);
    return {
      id: pid, status: s.status, error: '', firmware: '01.08.02.00', lastMessageAt: Date.now(),
      state: {
        gcodeState: s.state, percent: s.percent, remainingMin: s.remaining, layer: s.layer, totalLayers: s.total,
        nozzle: { cur: s.state === 'RUNNING' ? 219 + Math.random() : 31, target: s.state === 'RUNNING' ? 220 : 0 },
        bed: { cur: s.state === 'RUNNING' ? 55 : 27, target: s.state === 'RUNNING' ? 55 : 0 }, chamber: pr && pr.model === 'P1S' ? 34 : null,
        fanPart: 80, speedLevel: 2, subtaskName: s.name, gcodeFile: '/data/Metadata/plate_1.gcode', printError: 0, hms: [],
        wifi: '-52dBm', light: s.light, trayNow: s.state === 'RUNNING' ? '1' : '255',
        ams: [{ id: '0', humidity: 3, humidityIsLevel: true, temp: 25, trays }], vt: { id: '254', empty: true }
      }
    };
  };
  setInterval(() => {
    const s = sim.p_demo1;
    if (s.state === 'RUNNING') { s.percent = Math.min(99, s.percent + 1); s.layer = Math.round(s.total * s.percent / 100); s.remaining = Math.max(1, s.remaining - 2); }
    Object.keys(sim).forEach(pid => { if (data.printers.find(p => p.id === pid)) emit('printer:update', pid, simState(pid), simActive(pid)); });
  }, 2500);

  const simStart = Date.now() - 95 * 60000;
  const simFil = [{ id: 1, type: 'PLA', color: '#F4F4F1', usedG: 41.2, unit: '0', tray: '1' }, { id: 2, type: 'PLA', color: '#1B1B1D', usedG: 17.2, unit: '0', tray: '0' }];
  const simActive = pid => (pid === 'p_demo1' && sim[pid] && ['RUNNING', 'PAUSE'].includes(sim[pid].state) ? {
    key: 'demo-1', name: sim[pid].name, startedAt: simStart, sliceState: 'ok', hasThumb: false,
    slice: { timeS: 4 * 3600 + 1200, weightG: 58.4, source: 'cloud', filaments: simFil },
    // živý odpočet ako v aplikácii: cievka v slote, gramy podľa priebehu
    use: simFil.map(f => {
      const sp = data.spools.find(s => s.status !== 'archived' && s.ams && s.ams.printerId === pid && String(s.ams.unit) === f.unit && String(s.ams.tray) === f.tray);
      return { spoolId: sp ? sp.id : null, grams: Math.round(f.usedG * sim[pid].percent / 100 * 10) / 10, deduct: !!(sp && data.settings.autoDeduct && !(sp.rfid && sp.syncRemain !== false)) };
    })
  } : null);

  const upsert = (col, item) => {
    const list = data[col];
    const nowIso = new Date().toISOString();
    if (!item.id) {
      item.id = col[0] + Math.random().toString(16).slice(2, 10); item.created = nowIso;
      if (col === 'spools' && !item.code) { data.meta.spoolCounter++; item.code = 'F-' + String(data.meta.spoolCounter).padStart(3, '0'); }
      list.push(item);
    } else {
      const i = list.findIndex(x => x.id === item.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], item); else list.push(item);
    }
    const saved = list.find(x => x.id === item.id); saved.updated = nowIso;
    return saved;
  };

  window.api = {
    isDesktop: false,
    getData: async () => ({ data: clone(data), app: { version: '1.0.0 (náhľad)', platform: 'web', dataPath: 'localStorage prehliadača' } }),
    setSettings: async patch => { data.settings = Object.assign({}, data.settings, patch); changed('settings'); return data.settings; },
    upsert: async (col, item) => { const s = upsert(col, clone(item)); changed(col); return clone(s); },
    remove: async (col, rid) => { data[col] = data[col].filter(x => x.id !== rid); delete sim[rid]; changed(col); return true; },
    saveJob: async (job, opts) => {
      job = clone(job);
      const old = job.id ? data.jobs.find(j => j.id === job.id) : null;
      if (old && old.deducted) old.deducted.forEach(x => { const s = data.spools.find(y => y.id === x.spoolId); if (s) s.remaining += x.grams; });
      if (old) FM.calc.restoreSupplies(data, old.deductedSupplies);
      job.deducted = [];
      const canDeduct = !!(opts && opts.deduct) && job.status !== 'quote' && !FM.calc.isQuote(job);
      job.deductedSupplies = canDeduct ? FM.calc.deductSupplies(data, job) : [];
      if (canDeduct) (job.filaments || []).forEach((f, i) => { const s = data.spools.find(y => y.id === f.spoolId); const g = Math.round((f.grams * FM.calc.jobScale(job) + (i === 0 ? (job.purgeG || 0) * FM.calc.jobScale(job) : 0)) * 10) / 10; if (s && g > 0) { s.remaining = Math.max(0, Math.round((s.remaining - g) * 10) / 10); job.deducted.push({ spoolId: s.id, grams: g }); } });
      const ctxFor = jb => ({ settings: data.settings, printer: data.printers.find(p => p.id === jb.printerId), spools: data.spools });
      job.cost = FM.calc.isQuote(job) ? FM.calc.quoteSummary(FM.calc.computeQuote(job, ctxFor)) : FM.calc.computeJob(job, ctxFor(job));
      const s = upsert('jobs', job); changed('jobs'); return clone(s);
    },
    removeJob: async (jid, opts) => {
      const old = data.jobs.find(j => j.id === jid);
      if (old && opts && opts.restore && old.deducted) old.deducted.forEach(x => { const s = data.spools.find(y => y.id === x.spoolId); if (s) s.remaining += x.grams; });
      if (old && opts && opts.restore) FM.calc.restoreSupplies(data, old.deductedSupplies);
      data.jobs = data.jobs.filter(j => j.id !== jid); changed('jobs'); return true;
    },
    replaceData: async d => { data = Object.assign({ meta: { spoolCounter: 0 }, active: {} }, clone(d)); data.settings = Object.assign({}, M.DEFAULT_SETTINGS, data.settings || {}); if (!Array.isArray(data.library)) data.library = []; if (!Array.isArray(data.supplies)) data.supplies = []; changed('all'); return true; },
    printerConnect: async pid => { const p = data.printers.find(x => x.id === pid); if (p) p.connect = true; return true; },
    printerDisconnect: async pid => { const p = data.printers.find(x => x.id === pid); if (p) p.connect = false; emit('printer:status', pid, { status: 'disconnected' }); return true; },
    printerCommand: async (pid, name, arg) => {
      const s = sim[pid]; if (!s) return { ok: false, message: 'V náhľade nie je tlačiareň pripojená.' };
      if (name === 'pause') s.state = 'PAUSE'; if (name === 'resume') s.state = 'RUNNING'; if (name === 'stop') s.state = 'FAILED'; if (name === 'light') s.light = arg ? 'on' : 'off';
      emit('printer:update', pid, simState(pid), null); return name === 'refresh' ? { ok: true, full: true } : { ok: true };
    },
    printerTest: async () => ({ ok: false, message: 'V náhľade v prehliadači sa k tlačiarni pripojiť nedá – funguje to v desktopovej aplikácii.' }),
    printerSnapshots: async () => { const o = {}; data.printers.forEach(p => { o[p.id] = { snap: simState(p.id), logs: [{ t: Date.now() - 60000, text: 'Pripojené k tlačiarni (simulácia).' }], active: simActive(p.id) }; }); return o; },
    printerThumb: async () => null,
    printerRetrySlice: async () => ({ ok: true }),
    printerRefreshHours: async id => { const p = data.printers.find(x => x.id === id); if (p) p.hoursStats = { cloudHours: id === 'p_demo1' ? 812.4 : 214.6, cloudCount: id === 'p_demo1' ? 431 : 129, cloudSince: '2025-02-03T10:00:00Z', fetchedAt: new Date().toISOString() }; if (p && p.hoursManual) Object.assign(p.hoursStats, { afterAt: p.hoursManual.at, afterHours: 0, afterCount: 0 }); changed('printers'); return { ok: true }; },
    amsResolve: async (pid, key, action) => {
      const p = data.printers.find(x => x.id === pid); if (!p) return { ok: false };
      const [u, t] = key.split('|');
      const c = (p.amsConflict || {})[key];
      const sp = data.spools.find(s => s.ams && s.ams.manual && s.ams.printerId === pid && String(s.ams.unit) === u && String(s.ams.tray) === t);
      if (p.amsConflict) delete p.amsConflict[key];
      if (sp && action === 'keep') sp.ams = Object.assign({}, sp.ams, { printerSig: c ? c.printerSig : sp.ams.printerSig, ackAt: new Date().toISOString() });
      if (sp && action === 'printer') sp.ams = null;
      changed('all'); return { ok: true };
    },
    moveSpoolUsage: async (fromId, toId, jobIds) => { const r = FM.calc.moveSpoolUsage(data, fromId, toId, jobIds); changed('all'); return Object.assign({ ok: true }, r); },
    reorderPrinters: async ids => { ids.forEach((id, i) => { const p = data.printers.find(x => x.id === id); if (p) p.order = i; }); changed('printers'); return true; },
    chooseWatchFolder: async () => { data.settings.watchFolder = 'C:\\Users\\ty\\Documents\\Narezane'; changed('settings'); return data.settings.watchFolder; },
    clearWatchFolder: async () => { data.settings.watchFolder = ''; changed('settings'); return true; },
    onSliceFile: on('slice:file'), onSliceOpen: on('slice:open'),
    mobilePreview: async ch => FM.mobileSync.planChanges(data, ch),
    mobileApply: async ch => {
      const r = FM.mobileSync.applyChanges(data, ch, { newSpool: f => { data.meta.spoolCounter++; const s = Object.assign({ id: 's' + Math.random().toString(16).slice(2, 10), code: 'F-' + String(data.meta.spoolCounter).padStart(3, '0'), created: new Date().toISOString() }, f); data.spools.push(s); return s; } });
      changed('spools'); return { applied: r.applied, counts: r.plan.counts };
    },
    offlineHtml: async () => '<!doctype html><meta charset="utf-8"><p>Offline súbor sa dá vytvoriť vo Filamentári v počítači.</p>',
    printerFinishNow: async () => null,
    cameraStart: async () => ({ ok: false, message: 'Kamera funguje len v desktopovej aplikácii.' }),
    cameraStop: async () => true,
    plugRead: async () => ({ ok: false, message: 'Zásuvku vie aplikácia čítať len v desktopovej verzii.' }),
    updateStatus: async () => ({ state: 'dev', current: '1.2.0 (náhľad)' }),
    updateCheck: async () => ({ state: 'dev' }),
    updateInstall: async () => true,
    updateSetToken: async t => ({ state: 'dev', current: '1.3.0 (náhľad)', hasToken: !!t }),
    onUpdateStatus: () => () => {},
    cloudStatus: async () => data.cloud || { loggedIn: false },
    cloudLogin: async (email) => { data.pendingEmail = email; return { status: 'code', message: `Bambu Lab poslal overovací kód na ${email}. (V náhľade funguje ľubovoľný kód.)` }; },
    cloudCode: async () => { data.cloud = { loggedIn: true, email: data.pendingEmail || 'ja@example.com', region: 'global', expiresAt: new Date(Date.now() + 90 * 86400000).toISOString() }; changed('cloud'); return { status: 'ok' }; },
    cloudTfa: async () => ({ status: 'ok' }),
    cloudToken: async () => ({ status: 'error', message: 'V náhľade sa token použiť nedá.' }),
    cloudWeb: async () => ({ status: 'error', message: 'Prihlásenie cez web funguje len v desktopovej aplikácii.' }),
    cloudLogout: async () => { data.cloud = { loggedIn: false, region: 'global' }; changed('cloud'); return { status: 'ok' }; },
    cloudDevices: async () => ({ status: 'ok', devices: [
      { serial: '01P00C000000000', name: 'Dielňa P1S', online: true, product: 'P1S', model: 'P1S', accessCode: '' },
      { serial: '0300AA000000000', name: 'Malá A1 mini', online: true, product: 'A1 mini', model: 'A1 mini', accessCode: '' },
      { serial: '0948AC000000000', name: 'H2D v kancelárii', online: false, product: 'H2D', model: 'H2D', accessCode: '' }] }),
    saveFile: async ({ defaultName, content, encoding }) => {
      const blob = encoding === 'base64' ? new Blob([Uint8Array.from(atob(content), c => c.charCodeAt(0))]) : new Blob([content], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = defaultName; a.click(); return { ok: true };
    },
    openFile: ({ filters, multi }) => new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = !!multi;
      inp.accept = (filters || []).flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      const read = async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      inp.onchange = async () => { const fs = [...inp.files].slice(0, 20); if (!fs.length) return resolve(null); resolve(multi ? await Promise.all(fs.map(read)) : await read(fs[0])); };
      inp.click();
    }),
    exportBackup: async () => { await window.api.saveFile({ defaultName: 'filamentar-zaloha.json', content: JSON.stringify(data, null, 1) }); return { ok: true }; },
    openExternal: async url => { window.open(url, '_blank', 'noopener'); return true; },
    openDataFolder: async () => true,
    qrSvg: async text => `<svg viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg"><rect width="21" height="21" fill="#fff"/><path d="M0 0h7v7H0zM14 0h7v7h-7zM0 14h7v7H0z" fill="#000"/><text x="10.5" y="12" font-size="3" text-anchor="middle">${String(text).slice(0, 6)}</text></svg>`,
    notify: async (t, b) => { emit('app:toast', { title: t, body: b }); return true; },
    onPrinterUpdate: on('printer:update'), onPrinterStatus: on('printer:status'), onPrinterInfo: on('printer:info'),
    onPrinterLog: on('printer:log'), onCommandResult: on('printer:cmdResult'), onCameraFrame: on('camera:frame'),
    onCameraError: on('camera:error'), onDataChanged: on('data:changed'), onAutoJob: on('job:auto'), onToast: on('app:toast'), onMenu: on('app:menu')
  };
})();
