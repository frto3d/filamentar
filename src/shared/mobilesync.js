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
 *
 * Sklad doplnkov má tri samostatné časy: „editedAt“ (názov, kategória, hranica…), „priceAt“ (cena za jednotku)
 * a „remainingAt“ (Opraviť stav). Pri zlúčení platí novšia hodnota. Nákupy sa spoznajú podľa id a k stavu sa
 * pripočítajú, takže sa nestratí ani nákup z iného počítača, ani odpočet z tlačí vo Filamentári. Opravený nákup
 * má čas „editedAt“, zmazaný ostane v zozname „removedPurchases“, aby ho nevrátil starší súbor zmien.
 *
 * Odhady uložené v offline sklade sa vo Filamentári objavia v Zozname 3D návrhov. Neskoršia úprava v offline sklade
 * prepíše odhad, len keď sa medzitým nezmenil vo Filamentári.
 */
(function (root, factory) {
  const mod = factory(typeof module === 'object' && module.exports ? require('./models') : root.FM.models);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else { root.FM = root.FM || {}; root.FM.mobileSync = mod; }
})(typeof self !== 'undefined' ? self : this, function (models) {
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
  const SETTINGS_FIELDS = ['currency', 'theme', 'tariff', 'laborRate', 'markupPct', 'failurePct', 'vatEnabled', 'vatPct', 'platformFeePct', 'roundPriceTo', 'lowStockDefault', 'materials', 'supplyCategories', 'supplyIcons', 'supplySets', 'estimateAuthor'];

  // polia doplnku: opis (editedAt), cena (priceAt), stav (remainingAt) a nákupy
  const SUP_INFO = ['name', 'variant', 'code', 'category', 'unit', 'packQty', 'minQty', 'shop', 'note'];
  const SUP_PRICE = ['unitPrice', 'priceFromBuy'];
  const SUPPLY_FIELDS = ['id', 'remaining', 'purchases', 'removedPurchases', 'created', 'updated', 'editedAt', 'priceAt', 'remainingAt'].concat(SUP_INFO, SUP_PRICE);

  /** Dáta pre samostatný offline súbor: sklad filamentov aj doplnkov, knižnica, tlačiarne pre kalkulačku a ceny. */
  function snapshotForOffline(data, appVersion) {
    return Object.assign(snapshotForMobile(data, appVersion), {
      printers: (data.printers || []).map(p => pick(p, PRINTER_FIELDS)),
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
    if (state.supplies) out.supplies = diffSupplies(base, state, now);
    const sup = out.supplies;
    // odhady vznikajú len v offline sklade (zo zoznamu vo Filamentári sa doň nič nekopíruje)
    const jobs = (state.jobs || []).filter(j => j && j.id && j.status === 'quote').map(j => Object.assign({}, j, { id: undefined, tmpId: j.id, editedAt: j.updated || j.created || now }));
    if (jobs.length) out.jobs = jobs;
    out.count = out.added.length + out.changed.length + out.deleted.length + out.library.length + jobs.length
      + (sup ? sup.added.length + sup.changed.length + sup.deleted.length + (sup.categories ? 1 : 0) : 0);
    return out;
  }

  // ---------- Sklad doplnkov ----------
  const round3 = v => Math.round((Number(v) || 0) * 1000) / 1000;
  const sumQty = list => round3((list || []).reduce((a, b) => a + (Number(b.qty) || 0), 0));

  /** Spočítaný stav z „Opraviť stav“ bez nákupov, ktoré prišli až po ňom. */
  function countedStock(s) {
    if (!s.remainingAt) return null;
    const later = (s.purchases || []).filter(b => time(b.at) > time(s.remainingAt));
    return { remaining: Math.max(0, round3(Number(s.remaining) - sumQty(later))), at: s.remainingAt };
  }

  /** Zmeny v sklade doplnkov oproti základu: nové, zmenené (opis, cena, nákupy, spočítaný stav), zmazané a kategórie. */
  function diffSupplies(base, state, now) {
    const was = new Map((base && base.supplies || []).map(s => [s.id, s]));
    const out = { added: [], changed: [], deleted: [] };
    const cur = new Set();
    (state.supplies || []).forEach(s => {
      cur.add(s.id);
      const b = was.get(s.id);
      if (!b) {
        out.added.push(Object.assign(pick(s, SUP_INFO.concat(SUP_PRICE)), { tmpId: s.id, remaining: round3(s.remaining), purchases: s.purchases || [], removedPurchases: s.removedPurchases || [], stock: countedStock(s),
          editedAt: s.editedAt || s.created || now, priceAt: s.priceAt || s.created || now }));
        return;
      }
      const ch = { id: s.id, title: supplyTitle(s) };
      const diff = keys => { const f = {}; keys.forEach(k => { if (!same(s[k], b[k])) f[k] = s[k] === undefined ? null : s[k]; }); return Object.keys(f).length ? f : null; };
      const info = diff(SUP_INFO), price = diff(['unitPrice']);
      if (info) { ch.fields = info; ch.editedAt = s.editedAt || now; }
      if (price) { ch.price = pick(s, SUP_PRICE); ch.priceAt = s.priceAt || now; }
      const known = new Map((b.purchases || []).map(x => [x.id, x]));
      const buys = (s.purchases || []).filter(x => !known.has(x.id) || (x.editedAt && x.editedAt !== known.get(x.id).editedAt));
      if (buys.length) ch.purchases = buys;
      const gone = (s.removedPurchases || []).filter(id => known.has(id));
      if (gone.length) ch.removedPurchases = gone;
      if (s.remainingAt && s.remainingAt !== b.remainingAt) ch.stock = countedStock(s);
      if (ch.fields || ch.price || ch.purchases || ch.removedPurchases || ch.stock) out.changed.push(ch);
    });
    was.forEach((b, id) => { if (!cur.has(id)) out.deleted.push({ id, title: supplyTitle(b) }); });
    const oldCats = (base && base.settings && base.settings.supplyCategories) || [];
    const c = { added: [], removed: [] };
    if (state.supplyCategories && !same(state.supplyCategories, oldCats)) {
      c.added = state.supplyCategories.filter(x => !oldCats.includes(x)); c.removed = oldCats.filter(x => !state.supplyCategories.includes(x));
    }
    if (state.supplyIcons) {
      const was = (base && base.settings && base.settings.supplyIcons) || {}, icons = {};
      Object.keys(state.supplyIcons).forEach(k => { if (state.supplyIcons[k] !== was[k]) icons[k] = state.supplyIcons[k]; });
      if (Object.keys(icons).length) c.icons = icons;
    }
    if (c.added.length || c.removed.length || c.icons) out.categories = c;
    return out;
  }

  /** Koľko z doplnku odpočítali tlače zapísané vo Filamentári po čase „at“. */
  function suppliesUsedAfter(data, id, at) {
    const t = time(at);
    let q = 0;
    (data.jobs || []).forEach(j => {
      if (!Array.isArray(j.deductedSupplies) || deductedTime(j) <= t) return;
      j.deductedSupplies.forEach(x => { if (x.supplyId === id) q += Number(x.qty) || 0; });
    });
    return round3(q);
  }

  /**
   * Čo sa s doplnkom stane po zlúčení. Nič nemení – náhľad aj zápis vychádzajú z toho istého výpočtu.
   * @returns { set, purchases, edited, removed, next, from, to, stock, used, stale } set = polia na zápis, next = nákupy po zlúčení, stale = čo je vo Filamentári novšie
   */
  function mergeSupply(data, s, ch) {
    const m = { set: {}, purchases: [], edited: [], removed: [], next: [], from: round3(s.remaining), to: round3(s.remaining), stock: null, used: 0, stale: [] };
    if (ch.fields) {
      const src = Object.assign({}, ch.fields);
      models.liftSupplyCode(src); // staršie súbory majú kód v poznámke
      const f = Object.keys(src).filter(k => SUP_INFO.includes(k) && !same(src[k], s[k]));
      if (f.length && time(s.editedAt) >= time(ch.editedAt)) m.stale.push('údaje');
      else if (f.length) { f.forEach(k => { m.set[k] = src[k]; }); m.set.editedAt = ch.editedAt; }
    }
    if (ch.price && !same(ch.price.unitPrice, s.unitPrice)) {
      if (time(s.priceAt) >= time(ch.priceAt)) m.stale.push('cena');
      else Object.assign(m.set, pick(ch.price, SUP_PRICE), { priceAt: ch.priceAt });
    }
    const have = new Map((s.purchases || []).map(x => [x.id, x])), gone = new Set(s.removedPurchases || []);
    (ch.purchases || []).forEach(x => {
      if (!x || !x.id || gone.has(x.id)) return; // vo Filamentári zmazaný nákup starší súbor nevráti
      const o = have.get(x.id);
      if (!o) m.purchases.push(x);
      else if (time(x.editedAt) > time(o.editedAt)) m.edited.push({ from: o, to: x });
    });
    m.removed = (ch.removedPurchases || []).filter(id => have.has(id)).map(id => have.get(id));
    const out = new Set(m.removed.map(x => x.id)), changed = new Map(m.edited.map(x => [x.to.id, x.to]));
    m.next = m.purchases.concat((s.purchases || []).filter(x => !out.has(x.id)).map(x => changed.get(x.id) || x));
    if (ch.stock && time(s.remainingAt) < time(ch.stock.at)) {
      // spočítaný stav platí v čase „at“: potom sa odpočítajú tlače a pripočítajú neskoršie nákupy
      const later = m.next.filter(x => time(x.at) > time(ch.stock.at));
      m.used = suppliesUsedAfter(data, s.id, ch.stock.at);
      m.stock = ch.stock;
      m.set.remainingAt = ch.stock.at;
      m.to = Math.max(0, round3(ch.stock.remaining - m.used + sumQty(later)));
    } else {
      if (ch.stock && !(time(s.remainingAt) === time(ch.stock.at))) m.stale.push('stav');
      const counts = x => models.purchaseCounts(s, x);
      const fix = m.edited.filter(x => counts(x.from)).reduce((a, x) => a + (Number(x.to.qty) || 0) - (Number(x.from.qty) || 0), 0) - sumQty(m.removed.filter(counts));
      m.to = Math.max(0, round3(m.from + sumQty(m.purchases) + fix));
    }
    m.active = Object.keys(m.set).length > 0 || m.purchases.length > 0 || m.edited.length > 0 || m.removed.length > 0;
    return m;
  }
  /** Nový doplnok, ktorý už bol raz načítaný, sa ďalej zlučuje ako zmena. */
  const addedAsChange = a => ({ fields: pick(a, SUP_INFO), editedAt: a.editedAt, price: pick(a, SUP_PRICE), priceAt: a.priceAt, purchases: a.purchases, removedPurchases: a.removedPurchases, stock: a.stock });

  const UNIT = { bal: 'bal.' };
  const curSign = data => { const c = (data.settings || {}).currency || 'EUR'; return { EUR: '€', CZK: 'Kč' }[c] || c; };
  const num3 = v => String(round3(v)).replace('.', ',');
  const qtyText = (v, unit) => `${num3(v)} ${UNIT[unit] || unit || 'ks'}`;
  const supplyTitle = s => [s.name, s.variant].filter(Boolean).join(' ') || 'Doplnok';

  function planSupplies(data, changes, items) {
    const sup = changes.supplies;
    if (!sup) return;
    const map = (data.meta || {}).mobileMap || {};
    const byId = id => (data.supplies || []).find(s => s.id === id);
    const push = o => items.push(Object.assign({ group: 'supplies', code: '' }, o));
    const change = (s, ch) => {
      const m = mergeSupply(data, s, ch), label = supplyTitle(s), unit = m.set.unit || s.unit;
      const names = Object.keys(m.set).filter(k => SUP_LABELS[k]).map(k => SUP_LABELS[k]);
      if (names.length) push({ kind: 'edit', label, detail: 'zmení ' + names.join(', ') });
      if (m.purchases.length) {
        const total = m.purchases.reduce((a, b) => a + (Number(b.total) || 0), 0);
        push({ kind: 'purchase', label, detail: `${m.purchases.length > 1 ? m.purchases.length + ' nákupy spolu ' : ''}${qtyText(sumQty(m.purchases), unit)}${total > 0 ? ` za ${total.toFixed(2).replace('.', ',')} ${curSign(data)}` : ''}${m.stock ? '' : `, na sklade ${qtyText(m.from, unit)} → ${qtyText(m.to, unit)}`}` });
      }
      const moved = !m.stock && m.from !== m.to && !m.purchases.length ? `, na sklade ${qtyText(m.from, unit)} → ${qtyText(m.to, unit)}` : '';
      const buyText = b => `${qtyText(b.qty, unit)}${Number(b.total) > 0 ? ` za ${Number(b.total).toFixed(2).replace('.', ',')} ${curSign(data)}` : ''}`;
      m.edited.forEach((x, i) => push({ kind: 'purchase', label, detail: `opraví nákup: ${buyText(x.from)} → ${buyText(x.to)}${i === 0 ? moved : ''}` }));
      m.removed.forEach((x, i) => push({ kind: 'purchase', label, detail: `zmaže nákup: ${buyText(x)}${i === 0 && !m.edited.length ? moved : ''}` }));
      if (m.stock) {
        const more = round3(m.to - Math.max(0, m.stock.remaining - m.used));
        const why = [m.used ? `mínus ${qtyText(m.used, unit)} z tlačí potom` : '', more > 0 ? `plus ${qtyText(more, unit)} z nákupov potom` : ''].filter(Boolean).join(', ');
        push({ kind: 'remaining', label, detail: `na sklade ${qtyText(m.from, unit)} → ${qtyText(m.to, unit)}${why ? ` (spočítané ${qtyText(m.stock.remaining, unit)}, ${why})` : ''}`, from: m.from, to: m.to, used: m.used });
      }
      if (m.stale.length) push({ kind: 'skip', label, detail: `${m.stale.join(', ')}: vo Filamentári je novšia zmena` });
      else if (!m.active) push({ kind: 'skip', label, detail: 'už načítané' });
    };
    (sup.added || []).forEach(a => {
      const known = map[a.tmpId] && byId(map[a.tmpId]);
      if (known) { change(known, addedAsChange(a)); return; }
      if (map[a.tmpId]) { push({ kind: 'skip', label: supplyTitle(a), detail: 'načítaný už skôr, vo Filamentári je zmazaný' }); return; }
      push({ kind: 'add', label: supplyTitle(a), detail: `${a.category || 'Iné'}, na sklade ${qtyText(a.remaining, a.unit)}${Number(a.unitPrice) > 0 ? `, ${String(Math.round(a.unitPrice * 1000) / 1000).replace('.', ',')} ${curSign(data)}/${UNIT[a.unit] || a.unit || 'ks'}` : ''}` });
    });
    (sup.changed || []).forEach(ch => {
      const s = byId(ch.id);
      if (!s) { push({ kind: 'missing', label: ch.title || 'Doplnok', detail: 'doplnok už vo Filamentári nie je', conflict: true }); return; }
      change(s, ch);
    });
    (sup.deleted || []).forEach(d => {
      const s = byId(d.id);
      push(s ? { kind: 'delete', label: supplyTitle(s), detail: 'zmaže sa zo skladu doplnkov aj s nákupmi' } : { kind: 'skip', label: d.title || 'Doplnok', detail: 'už zmazaný' });
    });
    if (sup.categories) {
      const c = nextCategories(data, sup.categories);
      if (c.active) push({ kind: 'category', label: 'Kategórie doplnkov', detail: [c.added.length ? 'pridá ' + c.added.join(', ') : '', c.removed.length ? 'odstráni ' + c.removed.join(', ') : '', c.icons ? 'zmení ikonu: ' + Object.keys(c.icons).join(', ') : ''].filter(Boolean).join('; ') });
    }
  }

  function nextCategories(data, c) {
    const now = ((data.settings || {}).supplyCategories || []).slice();
    const added = (c.added || []).filter(x => !now.includes(x));
    const removed = (c.removed || []).filter(x => now.includes(x) && x !== 'Iné');
    const had = (data.settings || {}).supplyIcons || {}, icons = {};
    Object.keys(c.icons || {}).forEach(k => { if (had[k] !== c.icons[k]) icons[k] = c.icons[k]; });
    const n = Object.keys(icons).length;
    return { added, removed, icons: n ? icons : null, active: added.length + removed.length + n > 0, list: now.filter(x => !removed.includes(x)).concat(added) };
  }

  function applySupplies(data, changes, hooks) {
    const sup = changes.supplies;
    if (!sup) return 0;
    data.supplies = data.supplies || [];
    const map = data.meta.mobileMap, now = new Date().toISOString();
    const byId = id => data.supplies.find(s => s.id === id);
    let n = 0;
    const change = (s, ch) => {
      const m = mergeSupply(data, s, ch);
      if (!m.active) return;
      Object.assign(s, m.set);
      if (m.purchases.length || m.edited.length || m.removed.length) s.purchases = m.next;
      if (m.removed.length) s.removedPurchases = (s.removedPurchases || []).concat(m.removed.map(x => x.id)).slice(-200);
      s.remaining = m.to;
      s.updated = now; n++;
    };
    (sup.added || []).forEach(a => {
      if (map[a.tmpId]) { const known = byId(map[a.tmpId]); if (known) change(known, addedAsChange(a)); return; }
      const s = Object.assign(pick(a, SUP_INFO.concat(SUP_PRICE)), { id: hooks.newId ? hooks.newId('d') : 'd' + rid(), created: now, updated: now, remaining: round3(a.remaining),
        purchases: (a.purchases || []).slice(), editedAt: a.editedAt, priceAt: a.priceAt });
      if ((a.removedPurchases || []).length) s.removedPurchases = a.removedPurchases.slice(-200);
      models.liftSupplyCode(s);
      if (a.stock) s.remainingAt = a.stock.at;
      data.supplies.push(s); map[a.tmpId] = s.id; n++;
    });
    (sup.changed || []).forEach(ch => { const s = byId(ch.id); if (s) change(s, ch); });
    (sup.deleted || []).forEach(d => { const i = data.supplies.findIndex(s => s.id === d.id); if (i >= 0) { data.supplies.splice(i, 1); n++; } });
    if (sup.categories) {
      const c = nextCategories(data, sup.categories);
      if (c.active) {
        data.settings = Object.assign({}, data.settings, { supplyCategories: c.list }, c.icons ? { supplyIcons: Object.assign({}, data.settings.supplyIcons, c.icons) } : {});
        n++;
      }
    }
    return n;
  }

  // ---------- Odhady z offline skladu ----------
  /** Odhad so skutočnými id cievok a doplnkov namiesto dočasných z offline skladu. Cena ostáva, ako bola v offline súbore. */
  function realIds(job, map) {
    const fix = (o, k) => { if (o && o[k] && map[o[k]]) o[k] = map[o[k]]; };
    const one = j => { (j.filaments || []).forEach(f => fix(f, 'spoolId')); (j.extras || []).forEach(e => fix(e, 'supplyId')); };
    one(job); (job.items || []).forEach(one); (job.sharedExtras || []).forEach(e => fix(e, 'supplyId'));
    return job;
  }
  /** Čo s odhadom: 'add' (nový), 'edit' (novšia úprava z offline skladu), alebo dôvod, prečo ostáva bez zmeny. */
  function quoteState(data, j) {
    const id = ((data.meta || {}).mobileMap || {})[j.tmpId];
    if (!id) return { kind: 'add' };
    const cur = (data.jobs || []).find(x => x.id === id);
    if (!cur) return { kind: 'skip', why: 'načítaný už skôr, vo Filamentári je zmazaný' };
    if (!(time(j.editedAt) > time(cur.offlineAt))) return { kind: 'skip', why: 'už načítaný', cur };
    if (cur.status !== 'quote' || time(cur.updated) > time(cur.importedAt) + 1000) return { kind: 'skip', why: 'vo Filamentári si ho medzitým zmenil', cur };
    return { kind: 'edit', cur };
  }
  function planJobs(data, changes, items) {
    (changes.jobs || []).forEach(j => {
      const q = quoteState(data, j), price = j.cost && Number(j.cost.priceGross);
      const about = ['odhad', price > 0 ? `${price.toFixed(2).replace('.', ',')} ${curSign(data)}` : '', j.forWhom || '', (j.items || []).length > 1 ? `${j.items.length} ${j.items.length < 5 ? 'veci' : 'vecí'}` : ''].filter(Boolean).join(', ');
      items.push({ group: 'jobs', kind: q.kind, code: '', label: j.name || 'Bez názvu', detail: q.kind === 'add' ? about : q.kind === 'edit' ? 'novšia úprava: ' + about : q.why });
    });
  }
  function applyJobs(data, changes, hooks) {
    data.jobs = data.jobs || [];
    const map = data.meta.mobileMap, now = new Date().toISOString();
    let n = 0;
    (changes.jobs || []).forEach(src => {
      const q = quoteState(data, src);
      if (q.kind === 'skip') return;
      const j = realIds(JSON.parse(JSON.stringify(src)), map);
      delete j.tmpId; delete j.editedAt; delete j.id;
      const id = q.cur ? q.cur.id : (hooks.newId ? hooks.newId('j') : 'j' + rid());
      Object.assign(j, { id, status: 'quote', deducted: [], deductedSupplies: [], needsReview: false, created: (q.cur && q.cur.created) || src.created || now, updated: now, importedAt: now, offlineAt: src.editedAt });
      if (q.cur) data.jobs[data.jobs.indexOf(q.cur)] = j; else data.jobs.push(j);
      map[src.tmpId] = id; n++;
    });
    return n;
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
    planSupplies(data, changes, items);
    planJobs(data, changes, items);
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
      models.amsRebase(s);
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
    applied += applySupplies(data, changes, hooks);
    applied += applyJobs(data, changes, hooks);
    meta.mobileImports = (meta.mobileImports || []).filter(id => id !== changes.id).concat([changes.id]).slice(-50);
    return { applied, plan };
  }

  const LABELS = { brand: 'výrobcu', material: 'materiál', subtype: 'variant', colorName: 'názov farby', colorHex: 'odtieň', colorCode: 'kód farby', colors: 'farby',
    netWeight: 'hmotnosť', tareWeight: 'prázdnu cievku', price: 'cenu', purchaseDate: 'dátum nákupu', shop: 'obchod', shopUrl: 'odkaz', location: 'umiestnenie',
    lowThreshold: 'hranicu upozornenia', diameter: 'priemer', status: 'stav', notes: 'poznámku', noRebuy: 'nekupovať znova' };
  const SUP_LABELS = { name: 'názov', variant: 'veľkosť', code: 'kód', packQty: 'kusy v balení', category: 'kategóriu', unit: 'jednotku', minQty: 'hranicu upozornenia', shop: 'obchod', note: 'poznámku', unitPrice: 'cenu za jednotku' };
  function fieldLabel(k) { return LABELS[k] || k; }

  return { SNAPSHOT_KIND, CHANGES_KIND, FIELDS, PRINTER_FIELDS, snapshotForMobile, snapshotForOffline, normalizeSnapshot, diffMobile, planChanges, applyChanges, consumedAfter, fieldLabel };
});
