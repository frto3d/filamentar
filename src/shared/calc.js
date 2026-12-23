/*
 * Filamentár – výpočet nákladov na tlač.
 *
 * Náklady jednej tlače (jedného behu):
 *   filament      = Σ gramy × cena/kg cievky
 *   odpad/purge   = gramy odpadu × priemerná cena/g filamentov v zákazke
 *   elektrina     = kWh × cena (jednotarifa alebo rozdelenie VT/NT podľa času štartu)
 *   stroj         = (kúpna cena / životnosť v hodinách + údržba €/h) × hodiny
 *   riziko        = (filament + odpad + elektrina + stroj) × f / (1 − f)
 * Zákazka:
 *   práca         = (príprava + dokončovanie na kus × kusy) / 60 × hodinová sadzba
 *   doplnky       = položky na kus alebo na zákazku (magnety, krabica…)
 *   cena          = náklady × (1 + prirážka) / (1 − poplatok platformy) × (1 + DPH)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./models'));
  else { root.FM = root.FM || {}; root.FM.calc = factory(root.FM.models); }
})(typeof self !== 'undefined' ? self : this, function (models) {
  const num = (v, d = 0) => { const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : Number(v); return Number.isFinite(n) ? n : d; };
  const round2 = v => Math.round(v * 100) / 100;

  function spoolPricePerKg(spool, settings) {
    if (spool && num(spool.price) > 0 && num(spool.netWeight) > 0) return num(spool.price) / (num(spool.netWeight) / 1000);
    const mats = models.materialTable(settings);
    const base = models.materialBase(spool && spool.material);
    return (mats[base] || mats.PLA).price;
  }

  function parseWindows(str) {
    return String(str || '').split(/[,;]/).map(s => s.trim()).filter(Boolean).map(part => {
      const m = part.match(/^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/);
      if (!m) return null;
      return [num(m[1]) * 60 + num(m[2]), num(m[3]) * 60 + num(m[4])];
    }).filter(Boolean);
  }

  function inWindows(minuteOfDay, wins) {
    return wins.some(([a, b]) => (a <= b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b));
  }

  /** Podiel času (0–1), ktorý pripadne na nízku tarifu. */
  function lowTariffFraction(startAt, hours, windowsStr) {
    const wins = parseWindows(windowsStr);
    if (!wins.length || !(hours > 0)) return 0;
    const start = startAt ? new Date(startAt) : new Date();
    if (isNaN(start)) return 0;
    const totalMin = Math.max(1, Math.round(hours * 60));
    const step = totalMin > 3000 ? 5 : 1;
    let low = 0, n = 0;
    for (let t = 0; t < totalMin; t += step) {
      const d = new Date(start.getTime() + t * 60000);
      if (inWindows(d.getHours() * 60 + d.getMinutes(), wins)) low++;
      n++;
    }
    return low / n;
  }

  function electricityPrice(settings, startAt, hours, override) {
    if (num(override) > 0) return { price: num(override), lowShare: 0 };
    const t = (settings && settings.tariff) || models.DEFAULT_SETTINGS.tariff;
    if (t.mode !== 'dual') return { price: num(t.price, 0.2), lowShare: 0 };
    const share = lowTariffFraction(startAt, hours, t.lowWindows);
    return { price: num(t.low) * share + num(t.high) * (1 - share), lowShare: share };
  }

  function ceilTo(v, step) {
    if (!(v > 0)) return 0;
    if (!(step > 0)) return v;
    return Math.ceil(v / step - 1e-9) * step;
  }

  /**
   * @param job  údaje zákazky (pozri README)
   * @param ctx  { settings, printer, spools }  spools = pole alebo mapa id → cievka
   */
  /**
   * Koľko dosiek sa tlačí (aj necelých): „Koľko kusov chceš“ ÷ „Zmestí sa na jednu dosku“.
   * Staršie záznamy bez počtu kusov: počet tlačí (dosiek). Čas aj filament jednej dosky sa násobia týmto číslom.
   */
  function jobScale(job) {
    const perPlate = Math.max(1, Math.round(num(job && job.quantity, 1)));
    const pieces = Math.round(num(job && job.pieces, 0));
    if (pieces > 0) return pieces / perPlate;
    return Math.max(1, Math.round(num(job && job.runs, 1)));
  }

  /**
   * Cena doplnku za jednotku použitia (na kus alebo raz): doplnok zo skladu = množstvo × cena za jednotku
   * (napr. 0,5 g lepidla × 0,145 €/g), ručne zadaný = jeho cena.
   */
  function extraCost(e) {
    if (!e) return 0;
    if (e.supplyId && e.qty !== undefined && e.qty !== null && e.qty !== '') return Math.max(0, num(e.qty)) * num(e.unitPrice);
    return num(e.cost);
  }

  /** Počet kusov zákazky (ako v computeJob). */
  function jobPieces(job) {
    const per = Math.max(1, Math.round(num(job.quantity, 1)));
    return Math.round(num(job.pieces, 0)) > 0 ? Math.round(num(job.pieces)) : jobScale(job) * per;
  }

  /**
   * Doplnky zo skladu, ktoré zákazka spotrebuje: [{ supplyId, qty }] – na kus × počet kusov, inak raz.
   * Ručne zadané doplnky (bez väzby na sklad) sa neodpočítavajú.
   */
  function supplyUsage(job) {
    const pieces = jobPieces(job);
    const out = new Map();
    (job.extras || []).forEach(e => {
      if (!e || !e.supplyId) return;
      const q = num(e.qty) * (e.per === 'piece' ? pieces : 1);
      if (q > 0) out.set(e.supplyId, (out.get(e.supplyId) || 0) + q);
    });
    return [...out].map(([supplyId, qty]) => ({ supplyId, qty: Math.round(qty * 1000) / 1000 }));
  }

  /** Odpočet doplnkov zo skladu pri uložení zákazky (d = dáta, vráti zoznam odpočítaných). */
  function deductSupplies(d, job) {
    const done = [];
    supplyUsage(job).forEach(u => {
      const su = (d.supplies || []).find(s => s.id === u.supplyId);
      if (!su) return;
      su.remaining = Math.max(0, Math.round((num(su.remaining) - u.qty) * 1000) / 1000);
      done.push(u);
    });
    return done;
  }
  /** Vrátenie predchádzajúceho odpočtu doplnkov (úprava alebo zmazanie záznamu). */
  function restoreSupplies(d, list) {
    (list || []).forEach(x => {
      const su = (d.supplies || []).find(s => s.id === x.supplyId);
      if (su) su.remaining = Math.round((num(su.remaining) + num(x.qty)) * 1000) / 1000;
    });
  }

  function computeJob(job, ctx) {
    ctx = ctx || {};
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, ctx.settings || {});
    const ov = job.overrides || {};
    const pick = (k) => (ov[k] !== undefined && ov[k] !== null && ov[k] !== '' ? ov[k] : settings[k]);
    const printer = ctx.printer || null;
    const spoolMap = Array.isArray(ctx.spools) ? Object.fromEntries(ctx.spools.map(s => [s.id, s])) : (ctx.spools || {});

    // runs = násobok jednej dosky (pri počte kusov aj necelý, napr. 3 ks po 2 na dosku = 1,5), plates = koľko dosiek naozaj
    const pieces = Math.max(1, Math.round(num(job.quantity, 1)));
    const runs = jobScale(job);
    const plates = Math.ceil(runs - 1e-9);
    const totalPieces = Math.round(num(job.pieces, 0)) > 0 ? Math.round(num(job.pieces)) : runs * pieces;
    const hours = Math.max(0, num(job.timeMin) / 60);
    const warnings = [];

    // Filament
    const lines = (job.filaments || []).filter(f => num(f.grams) > 0 || f.spoolId).map(f => {
      const spool = f.spoolId ? spoolMap[f.spoolId] : null;
      const material = (spool && spool.material) || f.material || 'PLA';
      const ppk = num(f.pricePerKg) > 0 ? num(f.pricePerKg) : spoolPricePerKg(spool || { material }, settings);
      const grams = num(f.grams);
      if (spool && spool.status !== 'archived' && grams * runs > num(spool.remaining) + 0.5) {
        warnings.push({ type: 'stock', spoolId: spool.id, text: `Na cievke ${spool.code || ''} ${spool.colorName || ''} zostáva ${Math.round(num(spool.remaining))} g, zákazka potrebuje ${Math.round(grams * runs)} g.` });
      }
      return {
        spoolId: spool ? spool.id : null, material,
        colorHex: (spool && spool.colorHex) || f.colorHex || '#999999',
        label: spool ? [spool.brand, spool.material, spool.subtype, spool.colorName].filter(Boolean).join(' ') : `${material}${f.colorName ? ' ' + f.colorName : ''}`,
        grams, pricePerKg: ppk, cost: grams / 1000 * ppk
      };
    });
    const grams = lines.reduce((a, l) => a + l.grams, 0);
    const filamentCost = lines.reduce((a, l) => a + l.cost, 0);
    const avgPerGram = grams > 0 ? filamentCost / grams : (spoolPricePerKg(null, settings) / 1000);
    const purgeG = Math.max(0, num(job.purgeG));
    const purgeCost = purgeG * avgPerGram;

    // Elektrina
    const mainMaterial = lines.length ? lines.slice().sort((a, b) => b.grams - a.grams)[0].material : 'PLA';
    const powerW = printer ? models.printerPowerW(printer, mainMaterial, settings) : 110;
    const measured = job.energyMode === 'measured' && num(job.energyKWh) > 0;
    const kWhRun = measured ? num(job.energyKWh) / runs : powerW * hours / 1000;
    const ep = electricityPrice(settings, job.startAt, hours, ov.electricityPrice);
    const energyCost = kWhRun * ep.price;

    // Stroj
    const life = printer ? num(printer.lifetimeHours, 5000) : 5000;
    const purchase = printer ? num(printer.purchasePrice) + num(printer.upgradesPrice) : 0;
    const deprPerHour = life > 0 ? purchase / life : 0;
    const maintPerHour = printer ? num(printer.maintenancePerHour) : 0;
    const depreciation = deprPerHour * hours;
    const maintenance = maintPerHour * hours;

    const baseRun = filamentCost + purgeCost + energyCost + depreciation + maintenance;
    const f = Math.min(0.9, Math.max(0, num(pick('failurePct')) / 100));
    const failureRun = f > 0 ? baseRun * f / (1 - f) : 0;

    // Zákazka
    const laborRate = num(pick('laborRate'));
    const laborMin = num(job.prepMin) + num(job.postMin) * totalPieces;
    const labor = laborMin / 60 * laborRate;
    const extras = (job.extras || []).reduce((a, e) => a + extraCost(e) * (e.per === 'piece' ? totalPieces : 1), 0);

    const material = (filamentCost + purgeCost) * runs;
    const energy = energyCost * runs;
    const machine = (depreciation + maintenance) * runs;
    const failure = failureRun * runs;
    const cost = material + energy + machine + failure + labor + extras;

    // Cena: prirážka k nákladom v %, cena za 1 g filamentu (€/g × gramy), alebo cena zadaná ručne (za kus / spolu)
    const gramsAll = (grams + purgeG) * runs;
    const perGramMode = job.pricing && job.pricing.mode === 'perGram';
    const manualMode = !!job.pricing && job.pricing.mode === 'manual';
    const manualGross = manualMode ? Math.max(0, num(job.pricing.manual)) * (job.pricing.basis === 'total' ? 1 : totalPieces) : 0;
    const perGram = perGramMode ? Math.max(0, num(job.pricing.perGram)) : 0;
    let markup = perGramMode ? (cost > 0 ? perGram * gramsAll / cost - 1 : 0) : num(pick('markupPct')) / 100;
    const fee = Math.min(0.9, Math.max(0, num(pick('platformFeePct')) / 100));
    const vatOn = !!pick('vatEnabled');
    const vatRate = vatOn ? num(pick('vatPct')) / 100 : 0;
    const priceNetRaw = perGramMode ? perGram * gramsAll : cost * (1 + markup);
    const beforeVatRaw = priceNetRaw / (1 - fee);
    const grossRaw = beforeVatRaw * (1 + vatRate);
    // ručne zadaná cena je konečná suma (aj s DPH), nezaokrúhľuje sa
    const piecePrice = manualMode ? manualGross / totalPieces : ceilTo(grossRaw / totalPieces, num(settings.roundPriceTo));
    const priceGross = manualMode ? manualGross : piecePrice * totalPieces;
    const beforeVat = priceGross / (1 + vatRate);
    const vat = priceGross - beforeVat;
    const platformFee = beforeVat * fee;
    const profit = beforeVat - platformFee - cost;
    if (manualMode) markup = cost > 0 ? (beforeVat - platformFee) / cost - 1 : 0;

    if (perGramMode && gramsAll > 0 && perGram < cost / gramsAll) warnings.push({ type: 'perGram', text: `Cena ${String(perGram).replace('.', ',')} €/g nepokryje ani náklady (${(cost / gramsAll).toFixed(3).replace('.', ',')} €/g).` });
    if (!(hours > 0) && !measured) warnings.push({ type: 'time', text: 'Chýba čas tlače – elektrina a opotrebenie sa nezapočítajú.' });
    if (!(grams > 0)) warnings.push({ type: 'grams', text: 'Chýba množstvo filamentu.' });
    if (!printer) warnings.push({ type: 'printer', text: 'Nie je vybraná tlačiareň – použije sa príkon 110 W a bez opotrebenia.' });

    const breakdown = [
      { key: 'material', label: 'Filament', value: round2(material) },
      { key: 'energy', label: 'Elektrina', value: round2(energy) },
      { key: 'machine', label: 'Opotrebenie tlačiarne', value: round2(machine) },
      { key: 'labor', label: 'Práca', value: round2(labor) },
      { key: 'extras', label: 'Doplnky a balenie', value: round2(extras) },
      { key: 'failure', label: 'Rezerva na zlyhanie', value: round2(failure) }
    ];

    return {
      runs, plates, pieces, perPlate: pieces, totalPieces, hours: hours * runs, hoursPerRun: hours,
      pricingMode: manualMode ? 'manual' : perGramMode ? 'perGram' : 'markup', perGram,
      costPerGram: gramsAll > 0 ? cost / gramsAll : 0, pricePerGram: gramsAll > 0 ? priceGross / gramsAll : 0,
      grams: (grams + purgeG) * runs, gramsModel: grams * runs, purgeG: purgeG * runs,
      lines: lines.map(l => Object.assign({}, l, { grams: l.grams * runs, cost: round2(l.cost * runs) })),
      powerW, energyKWh: kWhRun * runs, energyMeasured: measured, energyPrice: ep.price, lowTariffShare: ep.lowShare,
      deprPerHour, maintPerHour,
      material: round2(material), energy: round2(energy), machine: round2(machine), failure: round2(failure),
      labor: round2(labor), laborMin, extras: round2(extras),
      cost: round2(cost), costPerPiece: round2(cost / totalPieces),
      costPerHour: hours > 0 ? round2(cost / (hours * runs)) : 0,
      priceNet: round2(beforeVat - 0), priceGross: round2(priceGross), piecePrice: round2(piecePrice),
      vat: round2(vat), vatRate, platformFee: round2(platformFee), profit: round2(profit), markup, failureRate: f,
      breakdown, warnings
    };
  }

  /**
   * Vec nacenenia, ako sa počíta: bez vlastnej ceny dostane cenu celého nacenenia (spoločná prirážka alebo €/g),
   * rezerva na zlyhanie je spoločná pre všetky veci.
   */
  function quoteItemJob(q, item) {
    const has = v => v !== undefined && v !== null && v !== '';
    const job = Object.assign({}, item);
    const ov = Object.assign({}, item.overrides || {});
    const qov = (q && q.overrides) || {};
    if (!item.ownPricing) {
      job.pricing = Object.assign({ mode: 'markup' }, (q && q.pricing) || {});
      if (has(qov.markupPct)) ov.markupPct = qov.markupPct; else delete ov.markupPct;
    }
    if (has(qov.failurePct)) ov.failurePct = qov.failurePct;
    job.overrides = ov;
    return job;
  }

  const BREAKDOWN_LABELS = { material: 'Filament', energy: 'Elektrina', machine: 'Opotrebenie tlačiarne', labor: 'Práca', extras: 'Doplnky a balenie', failure: 'Rezerva na zlyhanie' };

  /**
   * Nacenenie viacerých vecí pre jedného človeka. Každá vec sa počíta ako samostatná zákazka (vlastné kusy,
   * dosky, filament, čas a práca); doplnky za celé nacenenie (napr. balenie) sa pripočítajú raz, bez prirážky.
   * ctxFor(job) → { settings, printer, spools } pre danú vec.
   */
  function computeQuote(q, ctxFor) {
    const items = ((q && q.items) || []).map((item, i) => {
      const job = quoteItemJob(q, item);
      return { i, item, job, r: computeJob(job, ctxFor(job)) };
    });
    const shared = ((q && q.sharedExtras) || []).filter(e => extraCost(e) > 0).map(e => ({ name: String(e.name || '').trim() || 'Doplnok', cost: round2(extraCost(e)), supplyId: e.supplyId || null, qty: num(e.qty), unit: e.unit || '' }));
    const sharedCost = shared.reduce((a, e) => a + e.cost, 0);
    const sum = k => items.reduce((a, x) => a + num(x.r[k]), 0);
    const cost = sum('cost') + sharedCost;
    const priceGross = sum('priceGross') + sharedCost;
    const grams = sum('grams');
    const multi = items.length > 1;
    const breakdown = Object.keys(BREAKDOWN_LABELS).map(key => ({
      key, label: BREAKDOWN_LABELS[key],
      value: round2(items.reduce((a, x) => a + ((x.r.breakdown.find(b => b.key === key) || {}).value || 0), 0) + (key === 'extras' ? sharedCost : 0))
    }));
    const warnings = [];
    items.forEach(x => x.r.warnings.forEach(w => warnings.push(Object.assign({}, w, { item: x.i, text: multi ? `${x.item.name || 'Vec ' + (x.i + 1)}: ${w.text}` : w.text }))));
    const one = items.length === 1 ? items[0].r : null;
    return {
      quote: true, count: items.length, items, shared, sharedCost: round2(sharedCost),
      cost: round2(cost), priceGross: round2(priceGross), priceNet: round2(sum('priceNet') + sharedCost),
      vat: round2(sum('vat')), vatRate: items[0] ? items[0].r.vatRate : 0, platformFee: round2(sum('platformFee')),
      profit: round2(sum('profit')), markup: one ? one.markup : null, piecePrice: one ? one.piecePrice : 0,
      grams, hours: sum('hours'), totalPieces: sum('totalPieces'), plates: sum('plates'), runs: sum('runs'),
      energyKWh: sum('energyKWh'), energyMeasured: items.length > 0 && items.every(x => x.r.energyMeasured), laborMin: sum('laborMin'),
      material: round2(sum('material')), energy: round2(sum('energy')), machine: round2(sum('machine')),
      labor: round2(sum('labor')), extras: round2(sum('extras') + sharedCost), failure: round2(sum('failure')),
      costPerGram: grams > 0 ? cost / grams : 0, pricePerGram: grams > 0 ? priceGross / grams : 0,
      breakdown, warnings
    };
  }

  /** Súhrn nacenenia na uloženie do záznamu – výsledky vecí bez kópií vecí a obrázkov. */
  function quoteSummary(res) {
    const o = Object.assign({}, res);
    o.items = (res.items || []).map(x => x.r);
    return o;
  }

  /** Záznam je nacenenie s viacerými vecami. */
  const isQuote = job => !!(job && Array.isArray(job.items) && job.items.length);

  /** Spotreba energie a cena sušenia filamentu. */
  function dryingCost(watts, hours, settings, startAt) {
    const kWh = num(watts) * num(hours) / 1000;
    const ep = electricityPrice(settings, startAt, num(hours));
    return { kWh, cost: round2(kWh * ep.price) };
  }

  /** Denná spotreba podľa histórie (g/deň) pre kľúč materiál+farba. */
  function consumptionByKey(jobs, spools, days) {
    const since = Date.now() - days * 86400000;
    const spoolMap = Object.fromEntries((spools || []).map(s => [s.id, s]));
    const out = {};
    (jobs || []).forEach(j => {
      if (j.status === 'quote' || j.status === 'planned') return;
      const t = new Date(j.date).getTime();
      if (!(t >= since)) return;
      (j.filaments || []).forEach(fl => {
        const sp = fl.spoolId ? spoolMap[fl.spoolId] : null;
        const key = spoolKey(sp || fl);
        out[key] = (out[key] || 0) + num(fl.grams) * jobScale(j);
      });
    });
    Object.keys(out).forEach(k => { out[k] = out[k] / days; });
    return out;
  }

  function spoolKey(s) {
    if (!s) return '?';
    const mat = models.materialBase(s.material);
    const col = String(s.colorHex || '').toUpperCase();
    return `${mat}|${s.subtype || ''}|${col}`;
  }

  /**
   * Odpracované hodiny tlačiarne.
   * Zdroj: história Bambu cloudu (ak je načítaná), inak tlače zapísané v Histórii Filamentára.
   * K tomu ručne pripočítané hodiny (hoursOffset) a práve bežiaca tlač (liveMin).
   */
  function printerHours(printer, jobs, liveMin) {
    const p = printer || {};
    const life = num(p.lifetimeHours, 5000) || 5000;
    const own = (jobs || []).filter(j => j.printerId === p.id && j.status !== 'quote' && j.status !== 'planned');
    const jobH = j => (j.cost ? num(j.cost.hours) : num(j.timeMin) / 60);
    const history = own.reduce((a, j) => a + jobH(j), 0);
    const st = p.hoursStats || null;
    const cloud = st && st.fetchedAt && num(st.cloudHours, -1) >= 0 ? num(st.cloudHours) : null;
    const live = Math.max(0, num(liveMin) / 60);
    const base = {
      life, cloud, history, live, jobs: own.length,
      cloudCount: st ? st.cloudCount || 0 : 0, since: st ? st.cloudSince || null : null, fetchedAt: st ? st.fetchedAt || null : null
    };
    // Ručne zadaný stav (napr. z tlačiarne): k nemu len tlače po dátume zadania
    const man = p.hoursManual && p.hoursManual.at && num(p.hoursManual.hours, -1) >= 0 ? p.hoursManual : null;
    if (man) {
      const at = new Date(man.at).getTime();
      const after = own.filter(j => new Date(j.finishedAt || j.date).getTime() > at);
      const cloudAfter = st && st.afterAt === man.at && num(st.afterHours, -1) >= 0 ? num(st.afterHours) : null;
      const afterH = cloudAfter !== null ? cloudAfter : after.reduce((a, j) => a + jobH(j), 0);
      const total = num(man.hours) + afterH + live;
      return Object.assign(base, {
        total, pct: total / life, remaining: Math.max(0, life - total), source: 'manual', manual: 0,
        manualHours: num(man.hours), manualAt: man.at, after: afterH, afterSource: cloudAfter !== null ? 'cloud' : 'history',
        afterCount: cloudAfter !== null ? st.afterCount || 0 : after.length
      });
    }
    const manual = num(p.hoursOffset);
    const total = (cloud !== null ? cloud : history) + manual + live;
    return Object.assign(base, { total, pct: total / life, remaining: Math.max(0, life - total), source: cloud !== null ? 'cloud' : 'history', manual });
  }

  /**
   * Koľko sa z tlače minulo doteraz: podľa vrstiev zo súboru (prof = layerProfile), inak podľa percent.
   * state: { percent, layer }. Vráti { method, layer, totalLayers, percent, filaments: [{ id, frac, grams }] }.
   */
  function sliceProgress(slice, state, prof) {
    if (!slice || !Array.isArray(slice.filaments)) return null;
    const pct = Math.min(1, Math.max(0, num(state && state.percent) / 100));
    const layer = Math.round(num(state && state.layer));
    const useLayers = !!(prof && prof.f && prof.n && layer > 0);
    const frac = f => {
      const arr = useLayers ? prof.f[String(f.id)] : null;
      if (!useLayers) return pct;
      if (!arr) return 0; // tento filament sa v tlači podľa súboru nepoužíva
      const L = Math.max(0, Math.min(arr.length - 1, layer));
      return L >= arr.length - 1 && pct >= 0.999 ? 1 : ((L > 0 ? arr[L - 1] : 0) + arr[L]) / 2; // rozrobená vrstva ≈ polovica
    };
    return {
      method: useLayers ? 'layers' : 'percent', layer, totalLayers: useLayers ? prof.n : Math.round(num(state && state.totalLayers)), percent: Math.round(pct * 1000) / 10,
      filaments: slice.filaments.map(f => { const fr = frac(f); return { id: f.id, frac: fr, grams: Math.round(num(f.usedG) * fr * 10) / 10 }; })
    };
  }

  /** Vráti gramy cievke (zmazaný, upravený alebo presunutý záznam). when = kedy sa odpočítali. */
  function returnGrams(sp, g, when) {
    if (models.amsCovers(sp, when)) return; // zostatok medzitým opravilo AMS – omyl v ňom už nie je
    sp.remaining = Math.round((num(sp.remaining) + num(g)) * 10) / 10;
    if (sp.status === 'empty' && sp.remaining > 0) sp.status = 'active';
  }

  /**
   * Presun spotreby zo zle priradenej cievky na správnu (alebo na žiadnu, keď toId chýba).
   * V zvolených záznamoch zmení cievku, gramy vráti pôvodnej cievke a odpočíta správnej a prepočíta náklady.
   * Keď sa zostatok po tej tlači už opravil podľa AMS, je v ňom spotreba započítaná a nemení sa. Mení d na mieste.
   */
  function moveSpoolUsage(d, fromId, toId, jobIds) {
    const r1 = v => Math.round(v * 10) / 10;
    const from = d.spools.find(s => s.id === fromId) || null;
    const to = toId ? d.spools.find(s => s.id === toId) || null : null;
    let grams = 0, jobs = 0;
    d.jobs.filter(j => jobIds.includes(j.id)).forEach(j => {
      let hit = false;
      (j.filaments || []).forEach(f => { if (f.spoolId === fromId) { f.spoolId = to ? to.id : null; hit = true; } });
      const nd = [];
      (j.deducted || []).forEach(x => {
        if (x.spoolId !== fromId) { nd.push(x); return; }
        hit = true;
        const g = num(x.grams);
        if (from) returnGrams(from, g, j.deductedAt || j.finishedAt || j.date);
        grams += g;
        if (!to) return;
        if (!models.amsCovers(to, j.startAt || j.date)) to.remaining = Math.max(0, r1(num(to.remaining) - g));
        nd.push({ spoolId: to.id, grams: g });
      });
      if (!hit) return;
      j.deducted = nd;
      if (!to) j.needsReview = true;
      j.cost = computeJob(j, { settings: d.settings, printer: (d.printers || []).find(p => p.id === j.printerId) || null, spools: d.spools });
      jobs++;
    });
    return { grams: r1(grams), jobs };
  }

  /**
   * Plán údržby tlačiarne podľa odpracovaných hodín.
   * Pravidelná údržba: od poslednej vykonanej (printer.maintenance[key].hours), inak pri násobkoch intervalu.
   * Opotrebenie dielu: prvý raz pri hodinách z tabuľky (aj keď sú už prekročené), po výmene znova o interval.
   * status: 'due' (je čas), 'soon' (blíži sa: do 10 % intervalu, najviac 300 h), 'ok'.
   */
  function maintenancePlan(printer, totalHours) {
    const p = printer || {};
    const total = Math.max(0, num(totalHours));
    const done = p.maintenance || {};
    return models.maintTasks(p.model).map(t => {
      const last = done[t.key] && num(done[t.key].hours, -1) >= 0 ? done[t.key] : null;
      // pravidelná údržba bez záznamu: posledný prekročený násobok intervalu ešte štvrtinu intervalu „je čas“, potom ďalší
      const step = Math.floor(total / t.interval) * t.interval;
      const due = last ? num(last.hours) + t.interval
        : t.kind === 'wear' ? t.interval
        : step > 0 && total - step <= t.interval * 0.25 ? step : step + t.interval;
      const left = due - total;
      const soonAt = Math.max(15, Math.min(300, t.interval * 0.1));
      const status = left <= 0 ? 'due' : left <= soonAt ? 'soon' : 'ok';
      return Object.assign({}, t, { due: Math.round(due), left: Math.round(left), status, lastHours: last ? num(last.hours) : null, lastAt: last ? last.at || null : null });
    }).sort((a, b) => a.left - b.left);
  }

  /**
   * Sloty filamentov spresnené podľa tlačiarne. Tlačiareň (novší firmvér) hlási pre každý filament projektu,
   * z ktorého slotu ho tlačí (mapping). Keď má zoznam z cloudu rovnaký počet položiek, páruje sa podľa poradia;
   * inak sa slot z cloudu nechá, ak ho tlačiareň používa, a pri jedinom filamente platí jediný slot tlačiarne.
   */
  function resolveSlots(filaments, printerMapping) {
    const pm = Array.isArray(printerMapping) ? printerMapping : null;
    if (!pm || !pm.some(Boolean)) return filaments;
    const key = x => (x && x.unit !== null && x.unit !== undefined ? `${x.unit}|${x.tray}` : null);
    const used = pm.filter(Boolean);
    const usedKeys = new Set(used.map(key));
    return filaments.map(f => {
      const byIdx = f.id && f.of === pm.length ? pm[f.id - 1] : null;
      if (byIdx) return key(byIdx) === key(f) ? f : Object.assign({}, f, { unit: byIdx.unit === 'ext' ? null : byIdx.unit, tray: byIdx.unit === 'ext' ? null : byIdx.tray, fromPrinter: true });
      if (key(f) && usedKeys.has(key(f))) return f;
      if (filaments.length === 1 && used.length === 1) return Object.assign({}, f, { unit: used[0].unit === 'ext' ? null : used[0].unit, tray: used[0].unit === 'ext' ? null : used[0].tray, fromPrinter: true });
      return f;
    });
  }

  return { computeJob, computeQuote, quoteItemJob, quoteSummary, isQuote, jobScale, extraCost, jobPieces, supplyUsage, deductSupplies, restoreSupplies, printerHours, maintenancePlan, resolveSlots, moveSpoolUsage, returnGrams, sliceProgress, spoolPricePerKg, lowTariffFraction, electricityPrice, parseWindows, dryingCost, consumptionByKey, spoolKey, num, round2, ceilTo };
});
