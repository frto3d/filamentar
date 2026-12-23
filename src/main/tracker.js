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

/** Čísla úlohy, ktoré hlási tlačiareň (cez cloud zodpovedajú úlohe v Bambu cloude). */
const taskIdsOf = state => [state.taskId, state.subtaskId].map(v => String(v || '')).filter(v => v && v !== '0');

/** Globálny kľúč slotu ako v trayIndex: AMS 1–4 → 0–15, AMS 3H / 3P → 28–43, AMS HT (128+) → svoje id, externá → 254. */
function slotKey(unit, tray) {
  return Number.isFinite(Number(unit)) ? models.slotGlobal(unit, tray) : null;
}

const AMS_TOLERANCE_G = 10;

/**
 * Zostatok originálnej cievky podľa AMS. Gramy odpočítava Filamentár z tlačí, percentá z AMS (presnosť 1 % = 10 g pri 1 kg)
 * sú kontrola: zostatok sa podľa nich opraví, len keď sa rozchádzajú o viac ako 10 g – napr. keď sa tlačilo bez Filamentára.
 *  - spracuje sa len nový údaj; keď AMS percentá nemení (nepočíta), gramy z tlačí platia ďalej,
 *  - porovnáva sa pokles od bodu, v ktorom sa údaje naposledy zosúladili, takže odvážená hodnota sa neprepíše.
 * @param tolerance bez automatického odpočtu 2 g – vtedy zostatok sleduje len AMS
 * @returns true, keď sa zostatok zmenil
 */
function applyAmsRemain(sp, pct, tolerance, now) {
  if (!models.amsTracked(sp) || !(pct >= 0 && pct <= 100) || sp.amsPct === pct) return false;
  const net = Number(sp.netWeight) || 1000;
  const tol = Math.max(tolerance, tolerance < AMS_TOLERANCE_G ? tolerance : net / 100);
  const cur = Number(sp.remaining) || 0;
  sp.amsPct = pct;
  let est = models.amsEstimate(sp, pct);
  if (est === null) {
    // prvý údaj: hodnota z tlačí alebo váženia má prednosť, inak platí AMS (nová cievka, prvé vloženie)
    const raw = Math.round(pct / 100 * net), agree = Math.abs(raw - cur) <= tol;
    est = agree || sp.ownRemaining || sp.lastWeighed ? cur : raw;
    sp.amsRef = { pct, g: est };
    if (agree) sp.amsAt = new Date(now || Date.now()).toISOString(); // doteraz ho správne viedlo AMS
  }
  if (Math.abs(est - cur) <= tol) return false;
  sp.remaining = est;
  sp.amsAt = new Date(now || Date.now()).toISOString();
  if (est > 0 && sp.status === 'empty') sp.status = 'active';
  return true;
}

function trayIndex(state) {
  const map = {};
  (state.ams || []).forEach(u => u.trays.forEach(t => {
    const global = models.slotGlobal(u.id, t.id);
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
    this.closing = new Set(); // tlačiarne, pri ktorých sa práve zapisuje koniec tlače (čaká sa na súbor alebo zásuvku)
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
      this.tick(act, state, printer);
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
      trayTime: {}, lastTick: now, maxPercent: state.percent || 0, taskIds: taskIdsOf(state),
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
    // spotreba: z cloudu ~1 min po štarte (úloha sa tam medzitým zapíše; keď ešte nie je, skúsi to znova), v LAN zo súboru v tlačiarni
    this.scheduleSlice(printer, act, printer.connection === 'cloud' ? 60000 : 15000);
    return act;
  }

  scheduleSlice(printer, act, ms) {
    const t = setTimeout(() => { const cur = this.active(printer.id); if (cur && cur.key === act.key && !cur.slice) this.loadSlice(printer, cur); }, ms);
    if (t.unref) t.unref();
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
          act.slice = { v: 2, timeS: info.timeS, weightG: info.weightG, filaments: info.filaments, thumbnail: info.cover ? await this.fetchImage(info.cover) : null, source: 'cloud', taskId: info.taskId, layerHeight: info.layerHeight || null, firstLayerHeight: info.firstLayerHeight || null };
          act.sliceState = 'ok';
          // do denníka aj surové čísla slotov z cloudu – pri nesúlade sa podľa nich dá zistiť príčina
          const slots = info.filaments.map(f => `${f.unit !== null && f.tray !== null ? models.slotLabel(f.unit, f.tray) : 'externá cievka'}${f.raw ? ` [ams ${f.raw.ams}, amsId ${f.raw.amsId}, slotId ${f.raw.slotId}]` : ''}`).join(', ');
          const lh = info.layerHeight ? `výška vrstvy ${String(info.layerHeight).replace('.', ',')} mm` : 'výšku vrstvy cloud neposlal';
          this.log(printer, `Spotreba z Bambu cloudu: ${Math.round(info.weightG)} g (${slots}), ${lh}.`);
        } else {
          // úloha v cloude ešte nemusí byť – skúsiť znova o 2, 5 a 15 minút a na konci tlače
          act.sliceRetries = (act.sliceRetries || 0) + 1;
          const next = [120000, 300000, 900000][act.sliceRetries - 1];
          act.sliceState = next ? 'loading' : 'missing';
          if (next) { act.sliceTried = false; this.scheduleSlice(printer, act, next); }
          else this.log(printer, 'Táto tlač sa v Bambu cloude nenašla – spotrebu doplním z AMS alebo ju zadáš ručne.');
        }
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
          layers: plate.layers || null,
          layerHeight: parsed.layerHeight || null, firstLayerHeight: parsed.firstLayerHeight || null
        };
        act.sliceState = 'ok';
        this.log(printer, `Načítaná spotreba z tlačiarne: ${Math.round(plate.weightG)} g${parsed.layerHeight ? `, výška vrstvy ${String(parsed.layerHeight).replace('.', ',')} mm` : ''}.`);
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

  tick(act, state, printer) {
    const now = Date.now();
    // tabuľka filament projektu → slot od tlačiarne (novší firmvér)
    if (Array.isArray(state.mapping) && state.mapping.some(Boolean)) act.printerMapping = state.mapping;
    // spotreba z cloudu zo staršej verzie (mohla mať zlé sloty) – načítať znova
    if (act.slice && act.slice.source === 'cloud' && act.slice.v !== 2 && !act.sliceRefreshing && printer) {
      act.sliceRefreshing = true; const old = act.slice; act.slice = null; act.sliceTried = false;
      this.loadSlice(printer, act).then(() => { if (!act.slice) act.slice = old; act.sliceRefreshing = false; }).catch(() => { act.slice = old; act.sliceRefreshing = false; });
    }
    const dt = Math.min(120, Math.max(0, (now - (act.lastTick || now)) / 1000));
    act.lastTick = now;
    if (state.gcodeState === 'RUNNING' && state.trayNow && state.trayNow !== '255') {
      act.trayTime[state.trayNow] = (act.trayTime[state.trayNow] || 0) + dt;
      this.trackBands(act, state, printer, dt);
    }
    act.maxPercent = Math.max(act.maxPercent || 0, state.percent || 0);
    act.maxLayer = Math.max(act.maxLayer || 0, Number(state.layer) || 0);
    const ids = taskIdsOf(state);
    if (ids.length && ids.join() !== (act.taskIds || []).join()) act.taskIds = ids;
    // zapamätať, čo je v slotoch (aj keď sa cievka počas tlače vymení)
    if (state.trayNow && state.trayNow !== '255' && !act.trayInfo[state.trayNow]) {
      const t = trayIndex(state)[state.trayNow];
      if (t && !t.empty) act.trayInfo[t.global] = { type: t.type, sub: t.sub, color: t.color, weight: t.weight, uid: t.uid, unit: t.unit, tray: t.tray };
    }
    if (act.lastSaved === undefined || now - act.lastSaved > 30000) { act.lastSaved = now; this.store.save(); }
  }

  /**
   * Farby výtlačku po vrstvách (pre ilustráciu): pri každej vrstve sa ráta, z ktorého slotu sa tlačilo
   * najdlhšie. Keď sa farba zmení, začne nový pás od začiatku tej vrstvy; spodné vrstvy ostávajú.
   * Bez čísla vrstvy sa namiesto vrstiev berú percentá. Pásy kratšie než 1/150 výšky sa zlúčia.
   */
  trackBands(act, state, printer, dt) {
    const total = Number(state.totalLayers) || 0, layer = Number(state.layer) || 0;
    const byLayer = total > 0 && layer > 0;
    const step = byLayer ? layer : Math.floor(Number(state.percent) || 0);
    const start = byLayer ? Math.max(0, (layer - 1) / total) : (Number(state.percent) || 0) / 100;
    let cur = act.bandStep;
    if (!cur || cur.step !== step) {
      if (cur) this.commitBand(act, state, printer, cur);
      cur = act.bandStep = { step, start: Math.round(start * 10000) / 10000, t: {} };
    }
    cur.t[state.trayNow] = (cur.t[state.trayNow] || 0) + Math.max(dt, 0.01);
  }

  commitBand(act, state, printer, cur) {
    const keys = Object.keys(cur.t || {});
    if (!keys.length) return;
    const tray = keys.reduce((a, b) => (cur.t[b] > cur.t[a] ? b : a));
    const bands = act.bands || (act.bands = []);
    const last = bands[bands.length - 1];
    if (last && last.tray === tray) return;
    const info = trayIndex(state)[tray] || act.trayInfo[tray];
    let color = info && info.color ? info.color : null;
    if (info && printer) {
      const sp = this.matchSpoolForTray(printer.id, Object.assign({ unit: info.unit, tray: info.tray }, info));
      if (sp && sp.ams && sp.ams.manual) color = sp.colorHex; // ručne nastavený slot: farba cievky zo skladu
    }
    if (!color) return;
    // veľmi tenký predošlý pás (striedanie farieb vo vrstvách) – prepísať, nech pásov nie je stovky
    if (last && cur.start - last.from < 1 / 150) { last.tray = tray; last.color = color; const prev = bands[bands.length - 2]; if (prev && prev.tray === tray) bands.pop(); return; }
    bands.push({ from: bands.length ? cur.start : 0, tray, color });
  }

  /** Pásy farieb vrátane práve tlačenej vrstvy (pre okno a záznam). */
  colorBands(act, state, printer) {
    const bands = (act.bands || []).map(b => ({ from: b.from, color: b.color }));
    const cur = act.bandStep;
    if (cur && Object.keys(cur.t || {}).length) {
      const tmp = { bands: (act.bands || []).map(b => Object.assign({}, b)), trayInfo: act.trayInfo };
      this.commitBand(tmp, state || {}, printer, cur);
      return tmp.bands.map(b => ({ from: b.from, color: b.color }));
    }
    return bands;
  }

  matchSpoolForTray(printerId, info) {
    const spools = this.store.data.spools.filter(s => s.status !== 'archived');
    const at = s => s.ams && s.ams.printerId === printerId && String(s.ams.unit) === String(info.unit) && String(s.ams.tray) === String(info.tray);
    // ručne nastavený slot má prednosť pred RFID štítkom
    if (info) { const manual = spools.find(s => at(s) && s.ams.manual); if (manual) return manual; }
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

  /**
   * Filamenty tlače → cievky (rovnako počas tlače pre živý odpočet aj na konci pre záznam).
   * fracOf(f) = aká časť spotreby filamentu sa už minula. live: slot, ktorý udáva cloud alebo tlačiareň,
   * platí aj keď sa z neho ešte netlačilo (ďalšia farba príde na rad neskôr).
   */
  mapFilaments(printer, act, state, fracOf, live) {
    const trayTime = act.trayTime || {}, trayInfo = act.trayInfo || {};
    const usedTrays = Object.keys(trayTime).filter(k => trayTime[k] > 5);
    const trays = trayIndex(state || {});
    const seen = Object.keys(trayTime);
    const candidates = (usedTrays.length ? usedTrays : Object.keys(trayInfo)).map(k => ({ key: k, info: trayInfo[k] || trays[k] })).filter(c => c.info);
    const taken = new Set();
    // jeden filament a tlačilo sa z jedného slotu – alebo tlačiareň iný ani nemá (napr. len externá cievka bez AMS)
    const known = Object.keys(trayInfo);
    const onlyKey = usedTrays.length === 1 ? usedTrays[0] : (!usedTrays.length && known.length === 1 ? known[0] : null);
    const single = act.slice.filaments.length === 1 && !!onlyKey;
    const entry = (f, key, info) => {
      const spool = info ? this.matchSpoolForTray(printer.id, info) : null;
      // farba v Histórii: skutočná cievka (zo skladu, inak čo hlásil slot), nie farba z projektu
      return { id: f.id, key, spoolId: spool ? spool.id : null, material: spool ? spool.material : (info && info.type) || f.type, colorHex: spool ? spool.colorHex : (info && info.color) || f.color, grams: Math.round(f.usedG * fracOf(f) * 10) / 10 };
    };
    return calc.resolveSlots(act.slice.filaments, act.printerMapping).map(f => {
      // jeden filament a tlačiareň tlačila len z jedného slotu: ten platí
      if (single) { taken.add(onlyKey); return entry(f, onlyKey, trayInfo[onlyKey] || trays[onlyKey]); }
      // cloud uvádza slot AMS – platí, ak sa z neho naozaj tlačilo (alebo nevieme, z ktorých sa tlačilo)
      const key = f.unit !== undefined && f.unit !== null && f.tray !== undefined && f.tray !== null ? slotKey(f.unit, f.tray) : null;
      if (key && (!seen.length || seen.includes(key) || (live && (trayInfo[key] || trays[key])))) {
        const info = trayInfo[key] || trays[key];
        if (info) { taken.add(key); return entry(f, key, Object.assign({}, info, { unit: info.unit !== undefined ? info.unit : String(f.unit), tray: info.tray !== undefined ? info.tray : String(f.tray) })); }
      }
      let best = null;
      candidates.forEach(c => {
        const typeOk = models.materialBase(c.info.type) === models.materialBase(f.type) ? 0 : 120;
        const d = colorDist(c.info.color, f.color) + typeOk + (taken.has(c.key) ? 60 : 0);
        if (!best || d < best.d) best = { c, d };
      });
      if (best && best.d < 200) { taken.add(best.c.key); return entry(f, best.c.key, best.c.info); }
      return { id: f.id, key: null, spoolId: null, material: f.type, colorHex: f.color, grams: Math.round(f.usedG * fracOf(f) * 10) / 10 };
    });
  }

  /**
   * Živý odpočet: koľko sa doteraz minulo z ktorej cievky (v poradí filamentov tlače).
   * deduct = po skončení sa odpočíta zo skladu.
   * Do skladu sa nezapisuje nič – to až na konci tlače.
   */
  liveUse(printer, act, state, prog) {
    if (!printer || !act || !act.slice || !Array.isArray(act.slice.filaments) || !act.slice.filaments.length || !prog) return [];
    const settings = this.store.data.settings || {};
    const fracOf = f => { const x = prog.filaments.find(y => String(y.id) === String(f.id)); return x ? x.frac : 0; };
    return this.mapFilaments(printer, act, state, fracOf, true).map(f => {
      const sp = f.spoolId ? this.store.data.spools.find(s => s.id === f.spoolId) : null;
      return { spoolId: f.spoolId, grams: f.grams, deduct: !!(sp && settings.autoDeduct) };
    });
  }

  async finish(printer, state, status) {
    const act = this.active(printer.id);
    if (!act) return null;
    if (act.finishing) return null;
    act.finishing = true;
    // kým sa gramy neodpočítajú, údaj z AMS sa neporovnáva – inak by sa tá istá spotreba započítala dvakrát
    this.closing.add(printer.id);
    try { return await this.writeJob(printer, state, status, act); } finally { this.closing.delete(printer.id); }
  }

  async writeJob(printer, state, status, act) {
    if (!act.slice && (!act.sliceTried || printer.connection === 'cloud')) { act.sliceTried = false; await this.loadSlice(printer, act); }
    if (this.store.data.runtime.active[printer.id] === act) delete this.store.data.runtime.active[printer.id];
    const settings = this.store.data.settings;
    const endedAt = Date.now();
    const durationS = Math.max(60, (endedAt - act.startedAt) / 1000);
    const ratio = status === 'done' ? 1 : Math.min(1, Math.max(0.02, (act.maxPercent || 0) / 100));

    // Filament
    const trays = trayIndex(state);
    let filaments = [];
    let filamentSource = 'none';
    if (act.slice && act.slice.filaments.length) {
      filamentSource = act.slice.source === 'cloud' ? 'cloud' : 'file';
      // nedokončená tlač: koľko sa minulo do poslednej vrstvy (podľa súboru), inak podľa percent
      const prog = status === 'done' ? null : calc.sliceProgress(act.slice, { percent: act.maxPercent || 0, layer: act.maxLayer || 0 }, act.slice.layers);
      const fracOf = f => { if (!prog) return 1; const x = prog.filaments.find(y => String(y.id) === String(f.id)); return prog.method === 'layers' && x ? x.frac : ratio; };
      filaments = this.mapFilaments(printer, act, state, fracOf).map(f => ({ spoolId: f.spoolId, material: f.material, colorHex: f.colorHex, grams: f.grams }));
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
      colorBands: (() => { const b = this.colorBands(act, state, printer); return b.length > 1 ? b : undefined; })(),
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
        sp.remaining = Math.max(0, Math.round((Number(sp.remaining) - f.grams) * 10) / 10);
        sp.ownRemaining = true;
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
   *  - RFID cievka Bambu Lab sa sleduje podľa svojho kódu (aj pri presune) a zostatok sa kontroluje podľa AMS (applyAmsRemain),
   *  - novú RFID cievku alebo vymenenú cievku bez RFID priradí sama, keď v sklade sedí jediná;
   *    keď sedí viac, uloží návrh do slotu (printer.amsPending) a dá vedieť,
   *  - keď sa obsah slotu zmení alebo je slot prázdny, staré priradenie zruší (nech sa z nej neodpočítava).
   */
  syncAms(printer, state, opts) {
    const back = !!(opts && opts.back);
    this.lastStates = this.lastStates || new Map();
    this.lastStates.set(printer.id, state);
    const spools = this.store.data.spools;
    const trays = Object.values(trayIndex(state));
    if (!trays.length) return;
    const now = Date.now();
    this.slotSeen = this.slotSeen || new Map();
    this.slotTimers = this.slotTimers || new Map();
    let recheck = false;
    const pr = this.store.data.printers.find(x => x.id === printer.id) || printer;
    const pending = Object.assign({}, pr.amsPending || {});
    const conflicts = Object.assign({}, pr.amsConflict || {});
    let changed = false, touched = false, pendingChanged = false, conflictChanged = false;
    const dropConflict = key => { if (conflicts[key]) { delete conflicts[key]; conflictChanged = true; } };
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
      notes.push(list.length ? `${label(t)}: ${t.uid ? 'Bambu ' : ''}${what} – v sklade sedí ${list.length} ${list.length < 5 ? 'cievky' : 'cievok'}, vyber v Tlačiarňach.`
        : t.uid ? `${label(t)}: nová cievka Bambu ${what}, ktorú v sklade nemáš – pridaj ju v Tlačiarňach.`
        : `${label(t)}: tlačiareň hlási ${models.slotText(t)} – v sklade taká cievka nie je, priraď alebo pridaj ju v Tlačiarňach.`);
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
      const linked = spools.find(s => s.status !== 'archived' && inSlot(s, t) && s.ams.manual) || spools.find(s => s.status !== 'archived' && inSlot(s, t));

      // ručne nastavený slot má prednosť pred tým, čo hlási tlačiareň (napr. iný filament na cievke s RFID štítkom)
      if (linked && linked.ams.manual) {
        dropPending(key);
        if (t.empty) {
          if (stable) {
            linked.ams = null; changed = true; dropConflict(key);
            notes.push(`${label(t)}: cievka ${linked.code || ''} vybratá, ručné nastavenie zrušené.`);
          }
          return;
        }
        // tlačiareň už hlási to isté, čo je nastavené – ručné nastavenie už netreba
        if (models.slotMatchesSpool(t, linked)) {
          if (stable || back) {
            linked.ams = { printerId: printer.id, unit: t.unit, tray: t.tray, since: linked.ams.since, sig };
            if (t.uid && !linked.rfid) linked.rfid = t.uid;
            changed = true; dropConflict(key);
            this.log(printer, `${label(t)}: tlačiareň už hlási ${models.slotText(t)} – zhoduje sa s ${linked.code || ''}, ručné nastavenie netreba.`);
          }
          return;
        }
        const reason = sig !== linked.ams.printerSig ? 'change' : back ? 'restart' : null;
        if (!reason || (reason === 'change' && !stable && !back)) return;
        const c = conflicts[key];
        if (c && c.printerSig === sig && c.spoolId === linked.id) return; // už raz oznámené, čaká na odpoveď
        conflicts[key] = { spoolId: linked.id, printerSig: sig, text: models.slotText(t), reason, at: new Date(now).toISOString() };
        conflictChanged = true;
        notes.push(`${label(t)}: tlačiareň hlási ${models.slotText(t)}, ručne je nastavená ${linked.code || ''} ${models.spoolTitle(linked)}. Ponechať alebo prevziať z tlačiarne – v Tlačiarňach.`);
        return;
      }
      dropConflict(key);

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
        // počas tlače percentá klesajú kvôli nej – gramy sa zapíšu až na jej konci, údaj z AMS sa porovná potom
        const counting = this.store.data.settings.autoDeduct;
        if (sp && !(counting && (this.active(printer.id) || this.closing.has(printer.id)))) {
          const before = Number(sp.remaining) || 0, pct0 = sp.amsPct;
          if (applyAmsRemain(sp, t.remain, counting ? AMS_TOLERANCE_G : 2, now)) {
            changed = true;
            if (counting) this.log(printer, `${label(t)}: zostatok ${sp.code || ''} opravený podľa AMS, ${Math.round(before)} g → ${Math.round(sp.remaining)} g.`);
          } else if (sp.amsPct !== pct0) touched = true;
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
      else suggest(t, sig, list); // viac možností alebo žiadna – dá vedieť
    });
    // konflikty slotov, ktoré už nie sú ručne nastavené
    Object.keys(conflicts).forEach(k => {
      const c = conflicts[k]; const [u, tr] = k.split('|');
      const sp = spools.find(s => s.id === c.spoolId);
      if (!sp || !sp.ams || !sp.ams.manual || sp.ams.printerId !== printer.id || String(sp.ams.unit) !== u || String(sp.ams.tray) !== tr) dropConflict(k);
    });

    if (pendingChanged) { pr.amsPending = pending; this.store._emit('printers'); changed = true; }
    if (conflictChanged) { pr.amsConflict = conflicts; this.store._emit('printers'); changed = true; }
    if (changed) { this.store.save(); this.store._emit('spools'); this.checkLowStock(); }
    else if (touched) this.store.save();
    // keď tlačiareň po zmene slotu nič ďalšie nepošle (cez cloud pri nečinnosti bežné), dokončiť to aj tak
    clearTimeout(this.slotTimers.get(printer.id));
    if (recheck) this.slotTimers.set(printer.id, setTimeout(() => {
      this.slotTimers.delete(printer.id);
      const cfg = this.store.data.printers.find(x => x.id === printer.id);
      if (cfg) this.syncAms(cfg, this.lastStates.get(printer.id) || state);
    }, SLOT_STABLE_MS + 1000));
    const tm = this.slotTimers.get(printer.id);
    if (tm && tm.unref) tm.unref();
    if (notes.length) {
      notes.forEach(n => this.log(printer, n));
      if (this.store.data.settings.notifyAms !== false) this.notify(`AMS – ${pname}`, notes.join('\n'));
    }
  }

  /**
   * Odpoveď na nesúlad ručne nastaveného slotu: „keep“ = ponechať cievku (ďalšia pripomienka až pri zmene
   * alebo reštarte tlačiarne), „printer“ = prevziať z tlačiarne (ručné nastavenie zruší a slot spáruje podľa tlačiarne).
   */
  resolveConflict(printerId, key, action) {
    const pr = this.store.data.printers.find(x => x.id === printerId);
    if (!pr) return { ok: false, message: 'Tlačiareň sa nenašla.' };
    const conflicts = Object.assign({}, pr.amsConflict || {});
    const c = conflicts[key];
    const [unit, tray] = String(key).split('|');
    const sp = this.store.data.spools.find(s => s.ams && s.ams.manual && s.ams.printerId === printerId && String(s.ams.unit) === unit && String(s.ams.tray) === tray);
    delete conflicts[key];
    pr.amsConflict = conflicts;
    if (sp && action === 'keep') {
      sp.ams = Object.assign({}, sp.ams, { printerSig: c ? c.printerSig : sp.ams.printerSig, ackAt: new Date().toISOString() });
      this.log(pr, `${models.slotLabel(unit, tray)}: ponechaná ${sp.code || ''} ${models.spoolTitle(sp)}.`);
    } else if (sp && action === 'printer') {
      sp.ams = null;
      this.log(pr, `${models.slotLabel(unit, tray)}: ručné nastavenie ${sp.code || ''} zrušené, platí to, čo hlási tlačiareň.`);
    }
    this.store.save(); this.store._emit('printers'); this.store._emit('spools');
    const st = this.lastStates && this.lastStates.get(printerId);
    if (st && action === 'printer') {
      // nech sa slot hneď spáruje podľa tlačiarne (bez čakania na ustálenie)
      this.slotSeen && this.slotSeen.forEach((v, k) => { if (k.startsWith(printerId + '|')) v.since -= SLOT_STABLE_MS; });
      this.syncAms(pr, st);
    }
    return { ok: true };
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

module.exports = { JobTracker, trayIndex, colorDist, slotKey, applyAmsRemain };
