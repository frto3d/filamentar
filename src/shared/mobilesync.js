/*
 * Offline sklad (samostatný súbor HTML) ↔ Filamentár, výmena cez súbory JSON.
 *
 * 1. Filamentár exportuje sklad (snapshotForMobile) a offline sklad si ho načíta ako základ.
 * 2. Offline sklad mení cievky. Pri exporte porovná stav so základom (diffMobile) a uloží zmeny.
 * 3. Filamentár zmeny ukáže (planChanges) a zapíše (applyChanges).
 *
 * Zostatok z offline skladu je pozorovanie v čase „at“ (odvážené alebo zapísané). Od neho sa odpočíta,
 * čo tlačiarne z cievky spotrebovali po tomto čase, takže sa nestratí ani váženie, ani tlač medzi tým.
 * Ten istý súbor zmien sa dá načítať opakovane: nová cievka sa nepridá dvakrát a staršie
 * pozorovanie neprepíše novšie.
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.FM = root.FM || {}; root.FM.mobileSync = mod; }
})(typeof self !== 'undefined' ? self : this, function () {
  const SNAPSHOT_KIND = 'filamentar-sklad';
  const CHANGES_KIND = 'filamentar-zmeny';
  // polia cievky, ktoré sa v mobile dajú meniť (zostatok sa rieši zvlášť)
  const FIELDS = ['brand', 'material', 'subtype', 'colorName', 'colorHex', 'colorCode', 'colors', 'netWeight', 'tareWeight', 'tareType', 'price',
    'purchaseDate', 'shop', 'shopUrl', 'location', 'lowThreshold', 'diameter', 'status', 'notes', 'noRebuy'];
  const SNAPSHOT_FIELDS = ['id', 'code', 'remaining', 'rfid', 'ams', 'created', 'updated'].concat(FIELDS);
  const round1 = v => Math.round(Number(v) * 10) / 10;
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  // prázdne hodnoty sú rovnaké (undefined, null, '', false) a čísla sa porovnávajú ako čísla
  const normv = v => {
    if (v === undefined || v === null || v === '' || v === false) return null;
    if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase(); // výber farby vracia malé písmená
    if (typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim())) return Number(v.replace(',', '.'));
    if (Array.isArray(v)) return v.map(normv);
    return v;
  };
  const same = (a, b) => JSON.stringify(normv(a)) === JSON.stringify(normv(b));
  const time = v => (v ? new Date(v).getTime() : 0) || 0;

  function pick(o, keys) { const r = {}; keys.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; }

  /** Export skladu: cievky, vlastná knižnica a pár nastavení (bez tlačiarní a kľúčov). */
  function snapshotForMobile(data, appVersion) {
    const meta = data.meta || {};
    return {
      kind: SNAPSHOT_KIND, v: 1, id: rid(), exportedAt: new Date().toISOString(), app: appVersion || '',
      spools: (data.spools || []).filter(s => s.status !== 'archived').map(s => pick(s, SNAPSHOT_FIELDS)),
      library: (data.library || []).map(x => pick(x, ['id', 'brand', 'material', 'subtype', 'diameter', 'netWeight', 'tareWeight', 'colors'])),
      settings: pick(data.settings || {}, ['currency', 'lowStockDefault', 'materials']),
      appliedChanges: (meta.mobileImports || []).slice(-50)
    };
  }

  // z tlačiarní len to, čo treba na výpočet ceny – bez IP adresy, prístupového kódu, sériového čísla a zásuvky
  const PRINTER_FIELDS = ['id', 'order', 'name', 'model', 'amsType', 'amsCount', 'purchasePrice', 'upgradesPrice', 'lifetimeHours', 'hoursOffset', 'maintenancePerHour', 'powerOverride'];
  // nastavenia pre kalkulačku a sklad – bez ciest k súborom v počítači
  const SETTINGS_FIELDS = ['currency', 'theme', 'tariff', 'laborRate', 'markupPct', 'failurePct', 'vatEnabled', 'vatPct', 'platformFeePct', 'roundPriceTo', 'lowStockDefault', 'materials'];

  /** Dáta pre samostatný offline súbor: sklad, knižnica, tlačiarne pre kalkulačku a ceny. */
  const SUPPLY_FIELDS = ['id', 'name', 'variant', 'category', 'unit', 'remaining', 'unitPrice', 'minQty'];
  function snapshotForOffline(data, appVersion) {
    return Object.assign(snapshotForMobile(data, appVersion), {
      printers: (data.printers || []).map(p => pick(p, PRINTER_FIELDS)),
      // doplnky len na čítanie – v offline kalkulačke sa dajú vybrať s cenou, sklad doplnkov sa mení len v počítači
      supplies: (data.supplies || []).filter(s => !s.archived).map(s => pick(s, SUPPLY_FIELDS)),
      settings: pick(data.settings || {}, SETTINGS_FIELDS)
    });
  }

  /** Zo zálohy alebo exportu skladu urobí základ pre offline sklad. */
  function normalizeSnapshot(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('Súbor nie je zo Filamentára.');
    if (obj.kind === CHANGES_KIND) throw new Error('Toto sú zmeny z offline skladu. Importuj ich vo Filamentári (Sklad → Offline sklad).');
    if (obj.kind === SNAPSHOT_KIND) return obj;
    if (Array.isArray(obj.spools) && Array.isArray(obj.jobs)) {
      // celá záloha z počítača
      return { kind: SNAPSHOT_KIND, v: 1, id: 'backup-' + rid(), exportedAt: (obj.meta && obj.meta.savedAt) || new Date().toISOString(),
        spools: obj.spools.filter(s => s.status !== 'archived').map(s => pick(s, SNAPSHOT_FIELDS)), library: obj.library || [],
        settings: pick(obj.settings || {}, ['currency', 'lowStockDefault', 'materials']), appliedChanges: (obj.meta && obj.meta.mobileImports) || [] };
    }
    throw new Error('Súbor nie je sklad zo Filamentára.');
  }

  /**
   * Zmeny v offline sklade oproti základu.
   * Pole „_rAt“ = kedy sa v offline sklade naposledy zmenil zostatok.
   */
  function diffMobile(base, state, device) {
    const baseSpools = new Map((base && base.spools || []).map(s => [s.id, s]));
    const now = new Date().toISOString();
    const out = { kind: CHANGES_KIND, v: 1, id: rid(), createdAt: now, device: device || '', baseId: base ? base.id : '', baseAt: base ? base.exportedAt : '',
      added: [], changed: [], deleted: [], library: [] };
    const curIds = new Set();
    // hodnoty, ktoré formulár v offline sklade doplní, keď vo Filamentári pole chýba – to nie je zmena
    const defaults = { diameter: 1.75, status: 'active', lowThreshold: base && base.settings && base.settings.lowStockDefault };
    (state.spools || []).forEach(s => {
      curIds.add(s.id);
      const b = baseSpools.get(s.id);
      if (!b) { out.added.push(Object.assign(pick(s, FIELDS), { tmpId: s.id, remaining: round1(s.remaining || 0), remainingAt: s._rAt || s._created || now })); return; }
      const fields = {};
      FIELDS.forEach(k => {
        const dv = v => ((v === undefined || v === null || v === '') && defaults[k] !== undefined ? defaults[k] : v);
        if (!same(dv(s[k]), dv(b[k]))) fields[k] = s[k] === undefined ? null : s[k];
      });
      const ch = { id: s.id, code: b.code || '' };
      if (Object.keys(fields).length) ch.fields = fields;
      if (!same(round1(s.remaining), round1(b.remaining))) { ch.remaining = round1(s.remaining); ch.remainingAt = s._rAt || now; ch.baseRemaining = round1(b.remaining); }
      if (ch.fields || ch.remaining !== undefined) out.changed.push(ch);
    });
    baseSpools.forEach((b, id) => { if (!curIds.has(id)) out.deleted.push({ id, code: b.code || '' }); });
    const baseLib = new Map((base && base.library || []).map(x => [x.id, JSON.stringify(x)]));
    (state.library || []).forEach(x => { if (baseLib.get(x.id) !== JSON.stringify(x)) out.library.push(x); });
    out.count = out.added.length + out.changed.length + out.deleted.length + out.library.length;
    return out;
  }

  /** Kedy sa spotreba z tlače odpočítala (staršie záznamy nemajú deductedAt). */
  function deductedTime(job) { return time(job.deductedAt) || time(job.finishedAt) || time(job.updated) || time(job.created) || time(job.date); }

  /** Koľko gramov sa z cievky odpočítalo z tlačí po čase „at“. */
  function consumedAfter(data, spoolId, at) {
    const t = time(at);
    let g = 0;
    (data.jobs || []).forEach(j => {
      if (!Array.isArray(j.deducted) || deductedTime(j) <= t) return;
      j.deducted.forEach(x => { if (x.spoolId === spoolId) g += Number(x.grams) || 0; });
    });
    return round1(g);
  }

  function title(s) {
    return [s.brand, s.material, s.subtype, s.colorName].filter(Boolean).join(' ');
  }

  /**
   * Čo sa stane po načítaní zmien. Nič nemení.
   * @returns { items: [{ kind, code, label, detail, conflict }], already, counts }
   */
  function planChanges(data, changes) {
    if (!changes || changes.kind !== CHANGES_KIND) throw new Error('Súbor nie sú zmeny z offline skladu.');
    const meta = data.meta || {};
    const map = meta.mobileMap || {};
    const items = [];
    const byId = id => (data.spools || []).find(s => s.id === id);
    (changes.added || []).forEach(a => {
      const existing = map[a.tmpId] && byId(map[a.tmpId]);
      if (existing) { items.push({ kind: 'skip', code: existing.code, label: title(existing), detail: 'už pridaná pri skoršom načítaní' }); return; }
      items.push({ kind: 'add', code: '', label: title(a), detail: `${round1(a.remaining)} g z ${round1(a.netWeight || 1000)} g` });
    });
    (changes.changed || []).forEach(c => {
      const s = byId(c.id);
      if (!s) { items.push({ kind: 'missing', code: c.code, label: c.code || c.id, detail: 'cievka už vo Filamentári nie je', conflict: true }); return; }
      if (c.fields) {
        const names = Object.keys(c.fields).filter(k => !same(c.fields[k], s[k]));
        if (names.length) items.push({ kind: 'edit', code: s.code, label: title(s), detail: 'zmení ' + names.map(fieldLabel).join(', ') });
      }
      if (c.remaining !== undefined) {
        if (s.remainingObservedAt && time(s.remainingObservedAt) >= time(c.remainingAt)) {
          items.push({ kind: 'skip', code: s.code, label: title(s), detail: 'zostatok už načítaný alebo je vo Filamentári novší' });
        } else {
          const used = consumedAfter(data, s.id, c.remainingAt);
          const result = Math.max(0, round1(c.remaining - used));
          items.push({ kind: 'remaining', code: s.code, label: title(s), detail: `zostatok ${round1(s.remaining)} g → ${result} g` + (used ? ` (odvážené ${round1(c.remaining)} g, mínus ${used} g z tlačí potom)` : ''), from: round1(s.remaining), to: result, used });
        }
      }
    });
    (changes.deleted || []).forEach(d => {
      const s = byId(d.id);
      if (!s) { items.push({ kind: 'skip', code: d.code, label: d.code, detail: 'už vymazaná' }); return; }
      items.push({ kind: 'delete', code: s.code, label: title(s), detail: s.ams ? 'je priradená v AMS – priradenie sa zruší' : 'vymaže sa zo skladu', conflict: !!s.ams });
    });
    (changes.library || []).forEach(x => items.push({ kind: 'library', code: '', label: [x.brand, x.material, x.subtype].filter(Boolean).join(' '), detail: `${(x.colors || []).length} ${(x.colors || []).length === 1 ? 'farba' : 'farieb'} do tvojej knižnice` }));
    const already = (meta.mobileImports || []).includes(changes.id);
    const counts = {};
    items.forEach(i => { counts[i.kind] = (counts[i.kind] || 0) + 1; });
    return { items, already, counts, active: items.filter(i => i.kind !== 'skip').length };
  }

  /**
   * Zapíše zmeny do dát Filamentára (mení „data“).
   * @param hooks.newSpool(fields) → nová cievka s id a kódom (vloží ju volajúci)
   */
  function applyChanges(data, changes, hooks) {
    const plan = planChanges(data, changes);
    data.meta = data.meta || {};
    const meta = data.meta;
    meta.mobileMap = meta.mobileMap || {};
    const byId = id => (data.spools || []).find(s => s.id === id);
    const now = new Date().toISOString();
    let applied = 0;
    const observe = (s, remaining, at) => {
      if (s.remainingObservedAt && time(s.remainingObservedAt) >= time(at)) return false;
      const used = consumedAfter(data, s.id, at);
      s.remaining = Math.max(0, round1(remaining - used));
      s.remainingObservedAt = at;
      s.lastWeighed = at;
      if (s.remaining > 0 && s.status === 'empty') s.status = 'active';
      return true;
    };
    (changes.added || []).forEach(a => {
      const known = meta.mobileMap[a.tmpId] && byId(meta.mobileMap[a.tmpId]);
      if (known) return;
      const s = hooks.newSpool(Object.assign(pick(a, FIELDS), { remaining: 0, status: a.status || 'active' }));
      meta.mobileMap[a.tmpId] = s.id;
      observe(s, a.remaining, a.remainingAt);
      s.updated = now; applied++;
    });
    (changes.changed || []).forEach(c => {
      const s = byId(c.id);
      if (!s) return;
      let touched = false;
      if (c.fields) Object.keys(c.fields).forEach(k => { if (FIELDS.includes(k) && !same(c.fields[k], s[k])) { s[k] = c.fields[k]; touched = true; } });
      if (c.remaining !== undefined && observe(s, c.remaining, c.remainingAt)) touched = true;
      if (touched) { s.updated = now; applied++; }
    });
    (changes.deleted || []).forEach(d => {
      const i = (data.spools || []).findIndex(s => s.id === d.id);
      if (i >= 0) { data.spools.splice(i, 1); applied++; }
    });
    data.library = data.library || [];
    (changes.library || []).forEach(x => {
      const key = y => [String(y.brand || '').toLowerCase(), y.material, String(y.subtype || '').toLowerCase(), Number(y.diameter) || 1.75].join('|');
      const ex = data.library.find(y => key(y) === key(x));
      if (ex) {
        const names = new Set((ex.colors || []).map(c => String(c.name).toLowerCase()));
        (x.colors || []).forEach(c => { if (!names.has(String(c.name).toLowerCase())) { ex.colors = (ex.colors || []).concat([c]); applied++; } });
      } else { data.library.push(Object.assign({}, x, { id: hooks.newId ? hooks.newId() : 'l' + rid(), created: now, updated: now })); applied++; }
    });
    meta.mobileImports = (meta.mobileImports || []).filter(id => id !== changes.id).concat([changes.id]).slice(-50);
    return { applied, plan };
  }

  const LABELS = { brand: 'výrobcu', material: 'materiál', subtype: 'variant', colorName: 'názov farby', colorHex: 'odtieň', colorCode: 'kód farby', colors: 'farby',
    netWeight: 'hmotnosť', tareWeight: 'prázdnu cievku', price: 'cenu', purchaseDate: 'dátum nákupu', shop: 'obchod', shopUrl: 'odkaz', location: 'umiestnenie',
    lowThreshold: 'hranicu upozornenia', diameter: 'priemer', status: 'stav', notes: 'poznámku', noRebuy: 'nekupovať znova' };
  function fieldLabel(k) { return LABELS[k] || k; }

  return { SNAPSHOT_KIND, CHANGES_KIND, FIELDS, PRINTER_FIELDS, snapshotForMobile, snapshotForOffline, normalizeSnapshot, diffMobile, planChanges, applyChanges, consumedAfter, fieldLabel };
});
