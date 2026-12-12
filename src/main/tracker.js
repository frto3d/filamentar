/*
 * Automatický záznam tlačí z pripojených tlačiarní:
 *  - pri štarte si zapamätá čas, stav počítadla smart zásuvky a zostatky v AMS,
 *  - stiahne z tlačiarne .3mf a prečíta presnú spotrebu filamentu,
 *  - počas tlače sleduje, z ktorých slotov AMS sa tlačí,
 *  - po skončení vytvorí záznam v histórii, spočíta náklady a odpočíta filament zo skladu.
 * Synchronizuje tiež zostatky originálnych Bambu cievok (RFID) podľa AMS.
 */
const models = require('../shared/models');
const calc = require('../shared/calc');
const library = require('../shared/library');

// nový stav slotu (vybratá alebo vymenená cievka) sa berie vážne až po chvíli, nech krátke výpadky nič nerušia
const SLOT_STABLE_MS = 20000;
const norm = v => String(v || '').trim().toLowerCase();

const ACTIVE_STATES = ['RUNNING', 'PREPARE', 'PAUSE', 'SLICING'];
const END_STATES = ['FINISH', 'FAILED', 'IDLE'];

function hexToRgb(h) { const n = parseInt(String(h || '#999999').slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function colorDist(a, b) { const x = hexToRgb(a), y = hexToRgb(b); return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2); }

function trayIndex(state) {
  const map = {};
  (state.ams || []).forEach(u => u.trays.forEach(t => {
    const unit = Number(u.id); const tray = Number(t.id);
    const global = unit >= 128 ? String(unit) : String(unit * 4 + tray);
    map[global] = Object.assign({ unit: u.id, tray: t.id, global }, t);
  }));
  if (state.vt) map['254'] = Object.assign({ unit: 'ext', tray: '254', global: '254' }, state.vt);
  return map;
}

class JobTracker {
  constructor(deps) {
    this.store = deps.store;
    this.readPlug = deps.readPlug;
    this.fetchPrintFile = deps.fetchPrintFile;
    this.parse3mf = deps.parse3mf;
    this.notify = deps.notify || (() => {});
    this.makeThumb = deps.makeThumb || (() => null);
    this.log = deps.log || (() => {});
    this.onJob = deps.onJob || (() => {});
    this.fetchCloudInfo = deps.fetchCloudInfo || null;
    this.fetchImage = deps.fetchImage || (async () => null);
    this.last = {};
    Object.values(this.store.data.runtime.active || {}).forEach(a => { delete a.finishing; });
  }

  active(printerId) { return this.store.data.runtime.active[printerId] || null; }

  async handleUpdate(printer, state) {
    const prev = this.last[printer.id];
    this.last[printer.id] = state.gcodeState;
    let act = this.active(printer.id);
    const key = `${state.subtaskName}|${state.startTime || ''}`;

    if (ACTIVE_STATES.includes(state.gcodeState)) {
      if (act && act.finishing) act = null;
      if (act && act.key !== key && state.subtaskName && act.name !== state.subtaskName) {
        this.finish(printer, state, 'cancelled');
        act = null;
      }
      if (!act) act = await this.start(printer, state, key, prev);
      this.tick(act, state);
      return;
    }
    if (act && END_STATES.includes(state.gcodeState)) {
      let status = 'done';
      if (state.gcodeState === 'FAILED') status = 'failed';
      else if (state.gcodeState === 'IDLE' && (act.maxPercent || 0) < 99) status = 'cancelled';
      await this.finish(printer, state, status);
    }
  }

  async start(printer, state, key, prevState) {
    const now = Date.now();
    const startedFromPrinter = state.startTime && state.startTime > 1e9 ? state.startTime * 1000 : null;
    // Ak sme sa pripojili až počas tlače, berieme čas štartu z tlačiarne
    const midPrint = prevState === undefined;
    const startedAt = midPrint && startedFromPrinter && startedFromPrinter < now ? startedFromPrinter : now;
    const trays = trayIndex(state);
    const act = {
      key, name: state.subtaskName || 'Tlač', gcodeFile: state.gcodeFile, startedAt,
      partial: midPrint && !startedFromPrinter, joinedMidPrint: midPrint,
      trayTime: {}, lastTick: now, maxPercent: state.percent || 0,
      remainStart: {}, trayInfo: {}, slice: null, sliceTried: false, plugStartKWh: null
    };
    Object.values(trays).forEach(t => {
      if (!t.empty) {
        act.remainStart[t.global] = t.remain;
        act.trayInfo[t.global] = { type: t.type, sub: t.sub, color: t.color, weight: t.weight, uid: t.uid, unit: t.unit, tray: t.tray };
      }
    });
    this.store.data.runtime.active[printer.id] = act;
    this.store.save();
    this.log(printer, `Začala tlač „${act.name}“.`);

    if (!midPrint && printer.plug && printer.plug.type !== 'none') {
      try { const r = await this.readPlug(printer.plug); if (r) { act.plugStartKWh = r.totalKWh; this.store.save(); } } catch (e) { /* */ }
    }
    // spotreba: z cloudu jeden dopyt ~1 min po štarte (úloha sa tam medzitým zapíše), v LAN zo súboru v tlačiarni
    setTimeout(() => { const cur = this.active(printer.id); if (cur && cur.key === act.key) this.loadSlice(printer, cur); }, printer.connection === 'cloud' ? 60000 : 15000);
    return act;
  }

  async loadSlice(printer, act) {
    if (act.sliceTried) return;
    act.sliceTriedAt = Date.now();
    act.sliceState = 'loading';
    if (printer.connection === 'cloud') {
      if (!this.fetchCloudInfo) return;
      act.sliceTried = true;
      try {
        const info = await this.fetchCloudInfo(printer, act);
        if (info && info.filaments.length) {
          act.slice = { timeS: info.timeS, weightG: info.weightG, filaments: info.filaments, thumbnail: info.cover ? await this.fetchImage(info.cover) : null, source: 'cloud' };
          act.sliceState = 'ok';
          this.log(printer, `Spotreba z Bambu cloudu: ${Math.round(info.weightG)} g.`);
        } else { act.sliceState = 'missing'; this.log(printer, 'Táto tlač sa v Bambu cloude nenašla – spotrebu doplním z AMS alebo ju zadáš ručne.'); }
      } catch (e) { act.sliceState = 'error'; this.log(printer, 'Spotrebu z Bambu cloudu sa nepodarilo načítať: ' + e.message); }
      this.store.save();
      return;
    }
    if (!this.fetchPrintFile || !this.parse3mf) return;
    act.sliceTried = true;
    const res = await this.fetchPrintFile(printer, act.name);
    if (!res.ok) { act.sliceState = 'missing'; this.log(printer, 'Spotrebu filamentu z tlačiarne sa nepodarilo načítať: ' + res.message); this.store.save(); return; }
    try {
      const parsed = await this.parse3mf(res.buffer, { layers: true });
      const plateNo = Number((act.gcodeFile.match(/plate_(\d+)/) || [])[1]) || 1;
      const plate = parsed.plates.find(p => p.index === plateNo) || parsed.plates[0];
      if (plate) {
        act.slice = {
          timeS: plate.timeS, weightG: plate.weightG,
          filaments: plate.filaments.map(f => ({ id: f.id, type: f.type, color: f.color, usedG: f.usedG })),
          thumbnail: plate.thumbnail ? this.makeThumb(plate.thumbnail) : null,
          layers: plate.layers || null
        };
        act.sliceState = 'ok';
        this.log(printer, `Načítaná spotreba z tlačiarne: ${Math.round(plate.weightG)} g.`);
      } else act.sliceState = 'missing';
    } catch (e) { act.sliceState = 'error'; this.log(printer, 'Súbor z tlačiarne sa nepodarilo prečítať.'); }
    this.store.save();
  }

  /** Ručné opätovné načítanie spotreby (tlačidlo „Skúsiť znova“) – najviac raz za minútu. */
  async retrySlice(printer) {
    const act = this.active(printer.id);
    if (!act) return { ok: false, message: 'Tlačiareň práve netlačí.' };
    if (act.slice) return { ok: true };
    if (act.sliceTriedAt && Date.now() - act.sliceTriedAt < 60000) return { ok: false, message: 'Skús to znova o minútu.' };
    act.sliceTried = false;
    await this.loadSlice(printer, act);
    return act.slice ? { ok: true } : { ok: false, message: 'Spotrebu sa stále nepodarilo zistiť.' };
  }

  tick(act, state) {
    const now = Date.now();
    const dt = Math.min(120, Math.max(0, (now - (act.lastTick || now)) / 1000));
    act.lastTick = now;
    if (state.gcodeState === 'RUNNING' && state.trayNow && state.trayNow !== '255') {
      act.trayTime[state.trayNow] = (act.trayTime[state.trayNow] || 0) + dt;
    }
    act.maxPercent = Math.max(act.maxPercent || 0, state.percent || 0);
    act.maxLayer = Math.max(act.maxLayer || 0, Number(state.layer) || 0);
    if (act.lastSaved === undefined || now - act.lastSaved > 30000) { act.lastSaved = now; this.store.save(); }
  }

  matchSpoolForTray(printerId, info) {
    const spools = this.store.data.spools.filter(s => s.status !== 'archived');
    if (info && info.uid) {
      const byUid = spools.find(s => s.rfid && s.rfid === info.uid);
      if (byUid) return byUid;
    }
    if (info) {
      const byLoc = spools.find(s => s.ams && s.ams.printerId === printerId && String(s.ams.unit) === String(info.unit) && String(s.ams.tray) === String(info.tray));
      if (byLoc) return byLoc;
    }
    return null;
  }

  async finish(printer, state, status) {
    const act = this.active(printer.id);
    if (!act) return null;
    if (act.finishing) return null;
    act.finishing = true;
    if (!act.sliceTried && !act.slice) await this.loadSlice(printer, act);
    if (this.store.data.runtime.active[printer.id] === act) delete this.store.data.runtime.active[printer.id];
    const settings = this.store.data.settings;
    const endedAt = Date.now();
    const durationS = Math.max(60, (endedAt - act.startedAt) / 1000);
    const ratio = status === 'done' ? 1 : Math.min(1, Math.max(0.02, (act.maxPercent || 0) / 100));

    // Filament
    const usedTrays = Object.keys(act.trayTime).filter(k => act.trayTime[k] > 5);
    const trays = trayIndex(state);
    let filaments = [];
    let filamentSource = 'none';
    if (act.slice && act.slice.filaments.length) {
      filamentSource = act.slice.source === 'cloud' ? 'cloud' : 'file';
      // nedokončená tlač: koľko sa minulo do poslednej vrstvy (podľa súboru), inak podľa percent
      const prog = status === 'done' ? null : calc.sliceProgress(act.slice, { percent: act.maxPercent || 0, layer: act.maxLayer || 0 }, act.slice.layers);
      const fracOf = f => { if (!prog) return 1; const x = prog.filaments.find(y => String(y.id) === String(f.id)); return prog.method === 'layers' && x ? x.frac : ratio; };
      const candidates = (usedTrays.length ? usedTrays : Object.keys(act.trayInfo)).map(k => ({ key: k, info: act.trayInfo[k] || trays[k] })).filter(c => c.info);
      const taken = new Set();
      filaments = act.slice.filaments.map(f => {
        // cloud uvádza presný slot AMS
        if (f.unit !== undefined && f.unit !== null && f.tray !== undefined && f.tray !== null) {
          const key = String(Number(f.unit) * 4 + Number(f.tray));
          const info = act.trayInfo[key] || trays[key];
          if (info) {
            taken.add(key);
            const spool = this.matchSpoolForTray(printer.id, Object.assign({ unit: String(f.unit), tray: String(f.tray) }, info));
            return { spoolId: spool ? spool.id : null, material: f.type, colorHex: f.color, grams: Math.round(f.usedG * fracOf(f) * 10) / 10 };
          }
        }
        let best = null;
        candidates.forEach(c => {
          const typeOk = models.materialBase(c.info.type) === models.materialBase(f.type) ? 0 : 120;
          const d = colorDist(c.info.color, f.color) + typeOk + (taken.has(c.key) ? 60 : 0);
          if (!best || d < best.d) best = { c, d };
        });
        let spool = null;
        if (best && best.d < 200) { taken.add(best.c.key); spool = this.matchSpoolForTray(printer.id, best.c.info); }
        return { spoolId: spool ? spool.id : null, material: f.type, colorHex: f.color, grams: Math.round(f.usedG * fracOf(f) * 10) / 10 };
      });
    } else {
      // Odhad podľa poklesu % v AMS (len originálne Bambu cievky s RFID)
      Object.keys(act.remainStart).forEach(k => {
        const s = act.remainStart[k]; const now = trays[k];
        const info = act.trayInfo[k];
        if (now && s >= 0 && now.remain >= 0 && s > now.remain && info) {
          const weight = info.weight || 1000;
          const spool = this.matchSpoolForTray(printer.id, info);
          filaments.push({ spoolId: spool ? spool.id : null, material: info.type, colorHex: info.color, grams: Math.round((s - now.remain) / 100 * weight) });
          filamentSource = 'ams';
        }
      });
    }

    // Energia
    let energyKWh = null; let energyMode = 'estimate';
    if (act.plugStartKWh !== null && printer.plug && printer.plug.type !== 'none') {
      try {
        const r = await this.readPlug(printer.plug);
        if (r && r.totalKWh >= act.plugStartKWh) { energyKWh = Math.round((r.totalKWh - act.plugStartKWh) * 1000) / 1000; energyMode = 'measured'; }
      } catch (e) { /* */ }
    }

    const job = {
      name: act.name, date: new Date(act.startedAt).toISOString(), finishedAt: new Date(endedAt).toISOString(),
      startAt: new Date(act.startedAt).toISOString(),
      printerId: printer.id, status, source: 'printer', filamentSource,
      timeMin: Math.round(durationS / 60), slicedTimeMin: act.slice ? Math.round(act.slice.timeS / 60) : null,
      progress: Math.round(act.maxPercent || 0),
      filaments, purgeG: 0, quantity: 1, runs: 1,
      prepMin: Number(settings.autoJobPrepMin) || 0, postMin: Number(settings.autoJobPostMin) || 0,
      extras: [], energyMode, energyKWh,
      thumbnail: act.slice ? act.slice.thumbnail : null,
      needsReview: filamentSource === 'none' || filaments.some(f => !f.spoolId) || act.partial,
      notes: act.joinedMidPrint ? 'Aplikácia sa pripojila až počas tlače.' : ''
    };
    const spools = this.store.data.spools;
    job.cost = calc.computeJob(job, { settings, printer, spools });

    // Odpočet zo skladu
    if (settings.autoDeduct) {
      job.deducted = [];
      job.deductedAt = new Date(endedAt).toISOString(); // pre zlúčenie s vážením v mobile
      filaments.forEach(f => {
        const sp = spools.find(s => s.id === f.spoolId);
        if (!sp || f.grams <= 0) return;
        if (sp.rfid && sp.syncRemain !== false) return; // zostatok berieme z AMS
        sp.remaining = Math.max(0, Math.round((Number(sp.remaining) - f.grams) * 10) / 10);
        sp.updated = new Date().toISOString();
        job.deducted.push({ spoolId: sp.id, grams: f.grams });
      });
    }

    const saved = this.store.upsert('jobs', job);
    this.checkLowStock();
    this.onJob(saved);

    const cur = settings.currency || 'EUR';
    const money = v => new Intl.NumberFormat('sk-SK', { style: 'currency', currency: cur }).format(v);
    if (settings.notifyFinish) {
      const title = status === 'done' ? `Hotovo: ${job.name}` : status === 'failed' ? `Tlač zlyhala: ${job.name}` : `Tlač zrušená: ${job.name}`;
      this.notify(title, `${printer.name || printer.model} · ${Math.round(job.cost.grams)} g · ${money(job.cost.cost)}${job.needsReview ? ' · skontroluj záznam' : ''}`);
    }
    return saved;
  }

  /** Cievky zo skladu, ktoré zodpovedajú tomu, čo slot hlási (najbližšia farba prvá). */
  amsCandidates(printer, t) {
    const spools = this.store.data.spools;
    const base = models.materialBase(t.type);
    const inSlot = s => s.ams && s.ams.printerId === printer.id && String(s.ams.unit) === String(t.unit) && String(s.ams.tray) === String(t.tray);
    const free = s => s.status !== 'archived' && s.status !== 'empty' && !s.rfid && (!s.ams || inSlot(s)) && models.materialBase(s.material) === base;
    let list;
    if (t.uid) {
      const m = library.matchTray(t, this.store.data.library || []);
      list = spools.filter(s => free(s) && models.isBambu(s.brand));
      if (m) list = list.filter(s => norm(s.subtype) === norm(m.line.subtype) && (m.color && m.color.code && s.colorCode ? s.colorCode === m.color.code : colorDist(s.colorHex, t.color) < 30));
      else list = list.filter(s => colorDist(s.colorHex, t.color) < 30);
    } else {
      list = spools.filter(s => free(s) && colorDist(s.colorHex, t.color) < 40);
      const sub = norm(String(t.sub || '').replace(new RegExp('^' + String(t.type || '').replace(/[^\w]/g, ''), 'i'), ''));
      if (sub) { const exact = list.filter(s => norm(s.subtype) === sub); if (exact.length) list = exact; }
    }
    return list.sort((a, b) => colorDist(a.colorHex, t.color) - colorDist(b.colorHex, t.color));
  }

  /**
   * Synchronizácia AMS → sklad:
   *  - RFID cievka Bambu Lab sa sleduje podľa svojho kódu (aj pri presune) a preberá zostatok z AMS,
   *  - novú RFID cievku alebo vymenenú cievku bez RFID priradí sama, keď v sklade sedí jediná;
   *    keď sedí viac, uloží návrh do slotu (printer.amsPending) a dá vedieť,
   *  - keď sa obsah slotu zmení alebo je slot prázdny, staré priradenie zruší (nech sa z nej neodpočítava).
   */
  syncAms(printer, state) {
    const spools = this.store.data.spools;
    const trays = Object.values(trayIndex(state));
    if (!trays.length) return;
    const now = Date.now();
    this.slotSeen = this.slotSeen || new Map();
    this.slotTimers = this.slotTimers || new Map();
    let recheck = false;
    const pr = this.store.data.printers.find(x => x.id === printer.id) || printer;
    const pending = Object.assign({}, pr.amsPending || {});
    let changed = false, pendingChanged = false;
    const notes = [];
    const pname = printer.name || printer.model;
    const inSlot = (s, t) => s.ams && s.ams.printerId === printer.id && String(s.ams.unit) === String(t.unit) && String(s.ams.tray) === String(t.tray);
    const keyOf = t => `${t.unit}|${t.tray}`;
    const label = t => models.slotLabel(t.unit, t.tray);
    const dropPending = key => { if (pending[key]) { delete pending[key]; pendingChanged = true; } };
    const link = (sp, t) => {
      spools.forEach(o => { if (o !== sp && inSlot(o, t)) o.ams = null; });
      sp.ams = { printerId: printer.id, unit: t.unit, tray: t.tray, since: new Date(now).toISOString(), sig: models.slotSig(t) };
      sp.location = label(t);
      if (t.uid) sp.rfid = t.uid;
      sp.updated = new Date(now).toISOString();
      dropPending(keyOf(t));
      changed = true;
    };
    const suggest = (t, sig, list) => {
      const key = keyOf(t);
      if (pending[key] && pending[key].sig === sig) return;
      pending[key] = { sig, candidates: list.map(s => s.id), reason: list.length ? 'choose' : 'new', at: new Date(now).toISOString() };
      pendingChanged = true;
      const what = models.productName(models.materialBase(t.type), String(t.sub || '').replace(t.type, '').trim()) || t.type;
      notes.push(list.length ? `${label(t)}: ${t.uid ? 'Bambu ' : ''}${what} – v sklade sedí ${list.length} ${list.length < 5 ? 'cievky' : 'cievok'}, vyber v Tlačiarňach.` : `${label(t)}: nová cievka Bambu ${what}, ktorú v sklade nemáš – pridaj ju v Tlačiarňach.`);
    };

    trays.forEach(t => {
      const key = keyOf(t);
      const sig = t.empty ? 'empty' : models.slotSig(t);
      const seenKey = printer.id + '|' + key;
      const seen = this.slotSeen.get(seenKey);
      if (!seen || seen.sig !== sig) {
        this.slotSeen.set(seenKey, { sig, since: now });
        // v denníku je vidno, čo tlačiareň o slote hlási (pomôže pri hľadaní chýb)
        if (seen) this.log(printer, `${label(t)}: tlačiareň hlási ${models.slotText(t)}.`);
      }
      const stable = !!seen && seen.sig === sig && now - seen.since >= SLOT_STABLE_MS;
      if (!stable) recheck = true;
      const linked = spools.find(s => s.status !== 'archived' && inSlot(s, t));

      if (t.empty) {
        if (stable) {
          dropPending(key);
          if (linked) { linked.ams = null; changed = true; this.log(printer, `${label(t)}: cievka ${linked.code || ''} vybratá, priradenie zrušené.`); }
        }
        return;
      }

      if (t.uid) {
        let sp = spools.find(s => s.rfid && s.rfid === t.uid && s.status !== 'archived');
        if (sp) {
          if (!inSlot(sp, t)) link(sp, t);
          else if (!sp.ams.sig) { sp.ams.sig = sig; changed = true; }
          dropPending(key);
        } else if (stable) {
          if (linked && linked.rfid !== t.uid) { linked.ams = null; changed = true; }
          const list = this.amsCandidates(printer, t);
          if (list.length === 1) { link(list[0], t); notes.push(`${label(t)}: priradená ${list[0].code || ''} ${models.spoolTitle(list[0])} – ak nesedí, zmeníš ju v Tlačiarňach.`); }
          else suggest(t, sig, list);
        }
        sp = spools.find(s => s.rfid && s.rfid === t.uid && s.status !== 'archived');
        if (sp && sp.syncRemain !== false && t.remain >= 0 && t.remain <= 100) {
          const g = Math.round(t.remain / 100 * (Number(sp.netWeight) || t.weight || 1000));
          if (Math.abs(g - Number(sp.remaining)) >= 2) { sp.remaining = g; changed = true; }
        }
        return;
      }

      // cievka, o ktorej tlačiareň nič nevie (bez RFID a nenastavená): nič nepriraďovať, staré priradenie zrušiť
      if (t.unknown) {
        dropPending(key);
        if (linked && linked.ams.sig !== 'unknown' && stable) {
          linked.ams = null; changed = true;
          this.log(printer, `${label(t)}: v slote je iná cievka, priradenie ${linked.code || ''} zrušené.`);
        }
        return;
      }

      // cievka bez RFID: tlačiareň hlási len to, čo je pre slot nastavené (materiál, farba, profil)
      if (linked) {
        // staršie priradenie alebo priradenie k neznámej cievke – prevezme súčasný stav
        if (!linked.ams.sig || linked.ams.sig === 'unknown') { linked.ams.sig = sig; changed = true; dropPending(key); return; }
        if (linked.ams.sig === sig) { dropPending(key); return; }
        if (!stable) return;
        linked.ams = null; changed = true;
        this.log(printer, `${label(t)}: v slote je iná cievka, priradenie ${linked.code || ''} zrušené.`);
      }
      if (!stable) return;
      if (pending[key] && pending[key].sig === sig) return;
      const list = this.amsCandidates(printer, t);
      if (list.length === 1) { link(list[0], t); notes.push(`${label(t)}: priradená ${list[0].code || ''} ${models.spoolTitle(list[0])} – ak nesedí, zmeníš ju v Tlačiarňach.`); }
      else if (list.length > 1) suggest(t, sig, list);
      else dropPending(key);
    });

    if (pendingChanged) { pr.amsPending = pending; this.store._emit('printers'); changed = true; }
    if (changed) { this.store.save(); this.store._emit('spools'); this.checkLowStock(); }
    // keď tlačiareň po zmene slotu nič ďalšie nepošle (cez cloud pri nečinnosti bežné), dokončiť to aj tak
    clearTimeout(this.slotTimers.get(printer.id));
    if (recheck) this.slotTimers.set(printer.id, setTimeout(() => {
      this.slotTimers.delete(printer.id);
      const cfg = this.store.data.printers.find(x => x.id === printer.id);
      if (cfg) this.syncAms(cfg, state);
    }, SLOT_STABLE_MS + 1000));
    const tm = this.slotTimers.get(printer.id);
    if (tm && tm.unref) tm.unref();
    if (notes.length) {
      notes.forEach(n => this.log(printer, n));
      if (this.store.data.settings.notifyAms !== false) this.notify(`AMS – ${pname}`, notes.join('\n'));
    }
  }

  checkLowStock() {
    const settings = this.store.data.settings;
    let changed = false;
    this.store.data.spools.forEach(s => {
      if (s.status === 'archived') return;
      const limit = Number(s.lowThreshold || settings.lowStockDefault || 0);
      const low = Number(s.remaining) <= limit;
      if (low && !s.lowNotified) {
        s.lowNotified = true; changed = true;
        if (settings.notifyLowStock && !s.noRebuy) this.notify('Dochádza filament', `${s.code} ${models.spoolTitle(s)} – zostáva ${Math.round(s.remaining)} g`);
      } else if (!low && s.lowNotified) { s.lowNotified = false; changed = true; }
    });
    if (changed) this.store.save();
  }
}

module.exports = { JobTracker, trayIndex, colorDist };
