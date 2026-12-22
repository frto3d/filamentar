/* Filamentár – stav aplikácie v okne a komunikácia s hlavným procesom */
(function () {
  const FM = window.FM;
  const api = window.api;
  const S = FM.state = { data: null, app: null, live: {}, logs: {}, active: {}, firmware: {}, update: null, thumbs: {} };
  const loadThumb = async (id) => {
    const a = S.active[id];
    if (!a || !a.hasThumb || !api.printerThumb) return;
    if (S.thumbs[id] && S.thumbs[id].key === a.key) return;
    S.thumbs[id] = { key: a.key, url: null };
    try { S.thumbs[id].url = await api.printerThumb(id); FM.store.emit('printer', id); } catch (e) { /* */ }
  };
  // ručné poradie tlačiarní (pole „order“), inak poradie pridania
  const sortPrinters = d => {
    if (!d || !Array.isArray(d.printers)) return d;
    d.printers = d.printers.map((p, i) => ({ p, i })).sort((a, b) => {
      const oa = Number.isFinite(Number(a.p.order)) && a.p.order !== null && a.p.order !== undefined ? Number(a.p.order) : 1e6 + a.i;
      const ob = Number.isFinite(Number(b.p.order)) && b.p.order !== null && b.p.order !== undefined ? Number(b.p.order) : 1e6 + b.i;
      return oa - ob || a.i - b.i;
    }).map(x => x.p);
    return d;
  };
  FM.sortPrinters = sortPrinters;
  const subs = { data: new Set(), printer: new Set(), camera: new Set(), update: new Set(), slice: new Set() };

  FM.store = {
    on(kind, fn) { subs[kind].add(fn); return () => subs[kind].delete(fn); },
    emit(kind, ...a) { subs[kind].forEach(fn => { try { fn(...a); } catch (e) { console.error(e); } }); },

    async init() {
      const r = await api.getData();
      S.data = sortPrinters(r.data); S.app = r.app;
      S.active = r.data.active || {};
      try {
        const snaps = await api.printerSnapshots();
        Object.keys(snaps).forEach(id => { S.live[id] = snaps[id].snap; S.logs[id] = snaps[id].logs || []; S.active[id] = snaps[id].active; loadThumb(id); });
      } catch (e) { /* */ }
      const reload = FM.util.debounce(async (kind) => { const r2 = await api.getData(); S.data = sortPrinters(r2.data); S.active = Object.assign(S.active, r2.data.active || {}); FM.store.emit('data', kind); }, 80);
      api.onDataChanged(kind => reload(kind));
      api.onPrinterUpdate((id, snap, active) => { S.live[id] = snap; S.active[id] = active; loadThumb(id); FM.store.emit('printer', id); });
      api.onPrinterStatus((id, st) => { S.live[id] = Object.assign({ state: { gcodeState: 'UNKNOWN', ams: [] } }, S.live[id] || {}, { status: st.status, error: st.error }); FM.store.emit('printer', id); });
      api.onPrinterInfo((id, info) => { S.firmware[id] = info.firmware; });
      api.onPrinterLog((id, entry) => { (S.logs[id] = S.logs[id] || []).push(entry); if (S.logs[id].length > 80) S.logs[id].shift(); FM.store.emit('printer', id, 'log'); });
      api.onCommandResult((id, r) => { if (!r.ok) FM.util.toast('Tlačiareň príkaz odmietla', 'Na ovládanie z aplikácie treba na tlačiarni zapnúť režim LAN Only + Developer Mode. Ak chceš len sledovať, zvoľ v úprave tlačiarne „len sledovanie“.', 'bad'); });
      api.onCameraFrame((id, buf) => FM.store.emit('camera', id, buf));
      api.onCameraError((id, msg) => FM.store.emit('camera', id, null, msg));
      api.onToast(t => FM.util.toast(t.title, t.body));
      api.onAutoJob(job => FM.util.toast(job.status === 'done' ? 'Tlač zaznamenaná' : 'Tlač skončila predčasne', `${job.name} · ${FM.util.money(job.cost.cost)}${job.needsReview ? ' · skontroluj záznam v histórii' : ''}`, job.status === 'done' ? 'good' : 'bad'));
      api.onMenu(cmd => FM.store.emit('data', 'menu:' + cmd));
      if (api.onSliceFile) {
        api.onSliceFile(f => { S.pendingSlice = f; FM.store.emit('slice', f); });
        api.onSliceOpen(() => FM.store.emit('slice', null, true));
      }
      if (api.updateStatus) {
        try { S.update = await api.updateStatus(); } catch (e) { /* */ }
        api.onUpdateStatus(st => { S.update = st; FM.store.emit('update'); });
      }
    },

    settings: () => S.data.settings,
    printers: () => S.data.printers,
    spools: () => S.data.spools,
    library: () => S.data.library || [],
    jobs: () => S.data.jobs,
    printer: id => S.data.printers.find(p => p.id === id) || null,
    spool: id => S.data.spools.find(s => s.id === id) || null,
    activeSpools: () => S.data.spools.filter(s => s.status !== 'archived' && s.status !== 'empty'),
    supplies: () => S.data.supplies || [],
    supply: id => (S.data.supplies || []).find(s => s.id === id) || null,
    /** Doplnky pod hranicou upozornenia. */
    lowSupplies: () => (S.data.supplies || []).filter(s => FM.models.supplyLow(s)),

    async setSettings(patch) { S.data.settings = await api.setSettings(patch); return S.data.settings; },
    async save(collection, item) {
      const saved = await api.upsert(collection, item);
      const list = S.data[collection] || (S.data[collection] = []);
      const i = list.findIndex(x => x.id === saved.id);
      if (i >= 0) list[i] = saved; else list.push(saved);
      return saved;
    },
    async remove(collection, id) {
      await api.remove(collection, id);
      S.data[collection] = S.data[collection].filter(x => x.id !== id);
    },
    async saveJob(job, opts) {
      const saved = await api.saveJob(job, opts);
      const r = await api.getData(); S.data = r.data;
      return saved;
    },
    async removeJob(id, opts) { await api.removeJob(id, opts); const r = await api.getData(); S.data = r.data; },

    spoolLabel(s) { return FM.models.spoolTitle(s); },
    printerName(id) { const p = FM.store.printer(id); return p ? (p.name || p.model) : '—'; },

    /** Výpočet zákazky s aktuálnymi nastaveniami. */
    compute(job) {
      if (FM.calc.isQuote(job)) return FM.store.computeQuote(job);
      return FM.calc.computeJob(job, { settings: S.data.settings, printer: FM.store.printer(job.printerId), spools: S.data.spools });
    },
    /** Nacenenie viacerých vecí (každá vec so svojou tlačiarňou). */
    computeQuote(q) {
      return FM.calc.computeQuote(q, jb => ({ settings: S.data.settings, printer: FM.store.printer(jb.printerId), spools: S.data.spools }));
    },

    /** Zhrnutie histórie za obdobie. */
    summary(from, to) {
      const jobs = S.data.jobs.filter(j => j.status !== 'quote' && j.status !== 'planned' && new Date(j.date) >= from && new Date(j.date) < to);
      const out = { count: jobs.length, cost: 0, grams: 0, kWh: 0, minutes: 0, ok: 0, failed: 0 };
      jobs.forEach(j => {
        const c = j.cost || FM.store.compute(j);
        out.cost += c.cost; out.grams += c.grams; out.kWh += c.energyKWh; out.minutes += c.hours * 60;
        if (j.status === 'done') out.ok++; else if (j.status === 'failed' || j.status === 'cancelled') out.failed++;
      });
      return out;
    }
  };
})();
