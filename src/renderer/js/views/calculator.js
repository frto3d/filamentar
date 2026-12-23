/* Kalkulačka – v troch krokoch: Model → Materiál a čas → Cena, a náhľad odhadu ceny.
   Jedno nacenenie môže mať viac vecí (napr. 4 rôzne modely pre jedného človeka): každá vec má vlastné súbory,
   kusy, materiál a čas, cena je spoločná (pri veci sa dá zmeniť), doplnky za celé nacenenie sa pripočítajú raz. */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui, M = FM.models;

  const ESTIMATE_NOTE = 'Ide o približný odhad nákladov na tlač. Skutočná suma sa môže mierne líšiť podľa spotreby materiálu.';
  const STEPS = [[1, 'Model', 'súbory, obrázky, názov'], [2, 'Materiál a čas', 'filamenty, tlač, práca, doplnky'], [3, 'Cena', 'prirážka a odhad']];
  const EST_DEFAULT = { showImage: true, showMaterials: true, showTime: true, showExtras: false };
  const MAX_IMAGES = 8;
  const MAX_ITEMS = 20;
  const SERIES = { material: 1, energy: 2, machine: 3, labor: 4, extras: 5, failure: 6 };
  const RECORD_KEYS = ['id', 'status', 'date', 'deducted', 'deductedAt', 'cost', 'created', 'updated', 'finishedAt', 'needsReview'];
  const has = v => v !== undefined && v !== null && v !== '';

  const blankItem = printerId => ({
    key: U.uid(), name: '', printerId: printerId || '', source: 'manual',
    startAt: null, timeMin: 0, filaments: [{ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }],
    purgeG: 0, pieces: 1, quantity: 1, runs: 1, prepMin: 0, postMin: 0, extras: [], overrides: {},
    pricing: { mode: 'markup' }, ownPricing: false, energyMode: 'estimate', energyKWh: null,
    thumbnail: null, images: [], mainImage: null
  });
  const blankQuote = () => {
    const printers = FM.store.printers();
    return {
      items: [blankItem(printers[0] ? printers[0].id : '')], cur: 0,
      forWhom: '', title: '', pricing: { mode: 'markup' }, overrides: {}, sharedExtras: [],
      estimate: Object.assign({}, EST_DEFAULT), notes: '', status: 'quote', date: null
    };
  };

  /** Vec → tvar kalkulačky (kusy spolu, obrázky, spôsob ceny). */
  function normalizeItem(j) {
    j.key = j.key || U.uid();
    j.overrides = j.overrides || {};
    j.extras = Array.isArray(j.extras) ? j.extras : [];
    if (!Array.isArray(j.filaments) || !j.filaments.length) j.filaments = [{ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }];
    j.quantity = Math.max(1, Math.round(U.n(j.quantity) || 1));
    if (!(U.n(j.pieces) > 0)) j.pieces = j.quantity * Math.max(1, Math.round(U.n(j.runs) || 1));
    j.pieces = Math.max(1, Math.round(U.n(j.pieces)));
    j.runs = Math.max(1, Math.ceil(j.pieces / j.quantity));
    if (!j.pricing || !j.pricing.mode) j.pricing = { mode: 'markup' };
    j.ownPricing = !!j.ownPricing;
    if (j.pricing.mode === 'manual' && !j.ownPricing) j.pricing = { mode: 'markup' }; // ručná cena platí len pri konkrétnej veci
    j.images = Array.isArray(j.images) ? j.images.filter(i => i && i.src) : [];
    if (!j.images.length && j.thumbnail) j.images = [{ id: U.uid(), src: j.thumbnail, kind: 'file' }];
    if (!j.mainImage || !j.images.some(i => i.id === j.mainImage)) j.mainImage = j.images[0] ? j.images[0].id : null;
    return j;
  }

  function normalizeQuote(q) {
    q.items = Array.isArray(q.items) && q.items.length ? q.items : [blankItem('')];
    q.items.forEach(normalizeItem);
    q.cur = Math.min(Math.max(0, Math.round(U.n(q.cur))), q.items.length - 1);
    if (!q.pricing || !q.pricing.mode) q.pricing = { mode: 'markup' };
    q.overrides = q.overrides || {};
    q.sharedExtras = Array.isArray(q.sharedExtras) ? q.sharedExtras : [];
    q.estimate = Object.assign({}, EST_DEFAULT, q.estimate || {});
    q.forWhom = q.forWhom || '';
    q.title = q.title || '';
    q.notes = q.notes || '';
    return q;
  }

  /** Uložený záznam → nacenenie v kalkulačke (starý záznam s jednou vecou aj nacenenie s viacerými). */
  function fromRecord(src) {
    const j = JSON.parse(JSON.stringify(src));
    const pick = ov => { const o = {}; if (ov && has(ov.markupPct)) o.markupPct = ov.markupPct; if (ov && has(ov.failurePct)) o.failurePct = ov.failurePct; return o; };
    if (FM.calc.isQuote(j)) {
      return normalizeQuote({
        id: j.id, status: j.status, date: j.date, items: j.items, cur: 0,
        forWhom: j.forWhom, title: j.title, pricing: j.pricing, overrides: pick(j.overrides),
        sharedExtras: j.sharedExtras, estimate: j.estimate, notes: j.notes
      });
    }
    const q = { id: j.id, status: j.status, date: j.date, cur: 0, forWhom: j.forWhom, title: '', pricing: j.pricing, overrides: pick(j.overrides), sharedExtras: [], estimate: j.estimate, notes: j.notes };
    const ov = j.overrides || {};
    delete ov.markupPct; delete ov.failurePct;
    ['forWhom', 'estimate', 'notes'].forEach(k => delete j[k]);
    // cena zadaná ručne patrí k veci, spoločná ostáva prirážka
    j.ownPricing = !!(j.pricing && j.pricing.mode === 'manual');
    if (j.ownPricing) q.pricing = { mode: 'markup' };
    q.items = [j];
    return normalizeQuote(q);
  }

  const quoteName = q => {
    if (q.title && q.title.trim()) return q.title.trim();
    const n = q.items.length, first = q.items[0].name || 'Bez názvu';
    return n > 1 ? `${first} a ${n - 1} ${U.plural(n - 1, 'ďalšia', 'ďalšie', 'ďalších')}` : first;
  };

  /** Vec ako samostatný záznam (s cenou nacenenia, ak nemá vlastnú). */
  function itemRecord(q, item) {
    const out = JSON.parse(JSON.stringify(FM.calc.quoteItemJob(q, item)));
    delete out.ownPricing; delete out.key;
    out.forWhom = q.forWhom; out.notes = q.notes; out.estimate = Object.assign({}, q.estimate);
    return out;
  }

  /** Nacenenie s viacerými vecami ako jeden záznam (stav Odhad). */
  function quoteRecord(q) {
    const items = q.items.map(it => {
      const c = JSON.parse(JSON.stringify(it));
      RECORD_KEYS.concat(['forWhom', 'notes', 'estimate']).forEach(k => delete c[k]);
      return c;
    });
    const firstThumb = (items.find(x => x.thumbnail) || {}).thumbnail || null;
    return {
      id: q.id, status: 'quote', date: q.date, name: quoteName(q), title: q.title.trim(), forWhom: q.forWhom, notes: q.notes,
      estimate: Object.assign({}, q.estimate), pricing: Object.assign({}, q.pricing), overrides: Object.assign({}, q.overrides),
      sharedExtras: q.sharedExtras.filter(e => (e.name || '').trim() || FM.calc.extraCost(e) > 0).map(e => Object.assign({}, e, { name: (e.name || '').trim(), cost: round4(FM.calc.extraCost(e)) })),
      items, printerId: items[0].printerId, thumbnail: firstThumb, source: 'manual',
      filaments: [], timeMin: 0, quantity: 1, pieces: 1, runs: 1, extras: []
    };
  }

  const mainImg = j => (j && (j.images || []).find(i => i.id === j.mainImage)) || null;
  const imgSrc = j => { const m = mainImg(j); return m ? m.src : (j && j.thumbnail) || null; };
  const settings = () => FM.store.settings();
  const perGramText = v => U.fmt(v, 3).replace(/0$/, '').replace(/,$/, '');
  /** Číslo do políčka s desatinnou čiarkou (0.25 → „0,25“), prázdne pri nule. */
  const nv = v => (v === undefined || v === null || v === '' || Number(v) === 0 ? '' : String(v).replace('.', ','));
  /** Suma do políčka: vždy dve desatinné miesta („3,00“). */
  const cents = v => U.fmt(v, 2);
  const priceIn = t => Math.max(0, U.n(String(t).replace(/\s/g, '')));
  const curSign = () => (U.currency() === 'EUR' ? '€' : U.currency());
  const kusy = n => `${U.fmt(n)} ${U.plural(n, 'kus', 'kusy', 'kusov')}`;
  const dosky = n => `${n} ${U.plural(n, 'doska', 'dosky', 'dosiek')}`;
  const veci = n => `${n} ${U.plural(n, 'vec', 'veci', 'vecí')}`;
  const pctOf = ov => (ov && has(ov.markupPct) ? U.n(ov.markupPct) : U.n(settings().markupPct));
  /** Ako je určená cena veci: „40 %“ alebo „0,25 €/g“. */
  const isManual = it => !!(it && it.ownPricing && it.pricing && it.pricing.mode === 'manual');
  const modeText = job => (job.pricing && job.pricing.mode === 'manual' ? 'zadaná ručne' : job.pricing && job.pricing.mode === 'perGram' ? `${perGramText(U.n(job.pricing.perGram))} €/g` : `${U.fmt(pctOf(job.overrides))} %`);

  /** Materiál a farby pre odhad (bez výrobcu): „PLA Basic čierna, PETG HF modrá“. */
  function materialsText(j) {
    const seen = new Set();
    return (j.filaments || []).filter(f => U.n(f.grams) > 0 || f.spoolId).map(f => {
      const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
      const t = s ? [s.material, s.subtype, (s.colorName || '').toLowerCase()].filter(Boolean).join(' ') : `${M.materialBase(f.material || 'PLA')} ${(U.colorName(f.colorHex) || '').toLowerCase()}`.trim();
      if (seen.has(t)) return null;
      seen.add(t);
      return t;
    }).filter(Boolean).join(', ');
  }
  const extrasText = j => (j.extras || []).filter(x => x.name && U.n(x.cost) > 0).map(x => x.name).join(', ');

  /** Doplnok zo skladu ako riadok kalkulácie: množstvo × cena za jednotku (z posledného nákupu). */
  const supplyExtra = (s, per) => ({ name: M.supplyTitle(s), supplyId: s.id, qty: 1, unit: M.supplyUnit(s), unitPrice: U.n(s.unitPrice), cost: U.n(s.unitPrice), per: per || 'piece' });
  const SETS = '__zostavy'; // záložka zostáv vo výbere doplnkov
  const round4 = v => Math.round(U.n(v) * 10000) / 10000;
  const thumbHtml = (j, cls) => { const src = imgSrc(j); return `<span class="item-th ${cls || ''}" aria-hidden="true">${src ? `<img src="${src}" alt="">` : FM.icons.box}</span>`; };

  // ---------- Obrázky ----------
  const readFile = file => new Promise(resolve => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => resolve(null);
    fr.readAsDataURL(file);
  });
  /** Zmenšenie fotky na JPEG (biele pozadie – priehľadné PNG by inak sčernelo). */
  const shrinkJpeg = (src, max, q) => new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', q || 0.85));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
  /** Malý náhľad hlavného obrázka pre Históriu a zoznam. */
  async function updateThumb(j) {
    const m = mainImg(j);
    j.thumbnail = m ? (await U.shrinkImage(m.src, 220)) || m.src : null;
  }

  // ---------- Odhad ceny (papier, text, tlač) ----------
  /** Záznam alebo nacenenie → [nacenenie, výsledok s vecami]. Starý záznam s jednou vecou sa zabalí. */
  function asQuote(j, r) {
    if (FM.calc.isQuote(j)) return [j, r && r.items && r.items[0] && r.items[0].item ? r : FM.store.compute(j)];
    const q = { items: [j], forWhom: j.forWhom, notes: j.notes, estimate: j.estimate, date: j.date, sharedExtras: [], title: '' };
    const res = r || FM.store.compute(j);
    return [q, Object.assign({}, res, { items: [{ i: 0, item: j, job: j, r: res }], shared: [], sharedCost: 0, count: 1 })];
  }

  function estimateHtml(j0, r0) {
    const [q, R] = asQuote(j0, r0);
    const e = Object.assign({}, EST_DEFAULT, q.estimate || {});
    const author = e.author !== undefined && e.author !== null ? e.author : (settings().estimateAuthor || '');
    const multi = R.items.length > 1 || R.shared.length > 0;
    const head = `<header class="est-head"><h1>Odhad ceny 3D tlače</h1><span>${U.date(q.date || new Date().toISOString())}</span></header>
      ${q.forWhom || author ? `<div class="est-meta">${q.forWhom ? `<div><small>Pre</small><span>${U.esc(q.forWhom)}</span></div>` : ''}${author ? `<div><small>Pripravil</small><span>${U.esc(author)}</span></div>` : ''}</div>` : '<div class="est-meta empty"></div>'}`;
    const sub = it => [e.showMaterials && materialsText(it), e.showExtras && extrasText(it) && 's doplnkami: ' + extrasText(it)].filter(Boolean).join(' · ');
    const notes = `<div class="est-notes">${e.showTime && R.hours > 0 ? `<p>Čas tlače ${multi ? 'spolu ' : ''}približne ${U.duration(R.hours * 60)}.</p>` : ''}${R.vatRate ? `<p>Suma obsahuje DPH ${Math.round(R.vatRate * 100)} %.</p>` : ''}${q.notes ? `<p>${U.esc(q.notes)}</p>` : ''}</div>`;
    if (!multi) {
      const x = R.items[0], it = x.item, r = x.r, src = imgSrc(it), s = sub(it);
      return `<article class="estimate" aria-label="Odhad ceny 3D tlače">${head}
        ${e.showImage && src ? `<div class="est-img"><img src="${src}" alt=""></div>` : ''}
        <table class="est-table">
          <thead><tr><th style="width:52%">Model</th><th class="r" style="width:14%">Kusov</th><th class="r" style="width:17%">Za kus</th><th class="r" style="width:17%">Spolu</th></tr></thead>
          <tbody><tr><td><b>${U.nm(it.name || '3D tlač')}</b>${s ? `<div class="sub">${U.esc(s)}</div>` : ''}</td><td class="r">${U.fmt(r.totalPieces)}</td><td class="r">${U.money(r.piecePrice)}</td><td class="r">${U.money(r.priceGross)}</td></tr></tbody>
          <tfoot><tr><td>Spolu približne</td><td></td><td></td><td class="r total">${U.money(R.priceGross)}</td></tr></tfoot>
        </table>${notes}
        <p class="est-foot">${ESTIMATE_NOTE}</p>
      </article>`;
    }
    const rows = R.items.map(x => {
      const src = imgSrc(x.item), s = sub(x.item);
      return `<tr><td><div class="est-item">${e.showImage ? `<span class="est-item-img">${src ? `<img src="${src}" alt="">` : ''}</span>` : ''}<div><b>${U.nm(x.item.name || 'Vec ' + (x.i + 1))}</b>${s ? `<div class="sub">${U.esc(s)}</div>` : ''}</div></div></td><td class="r">${U.fmt(x.r.totalPieces)}</td><td class="r">${U.money(x.r.piecePrice)}</td><td class="r">${U.money(x.r.priceGross)}</td></tr>`;
    }).join('') + R.shared.map(x => `<tr><td><div class="est-item">${e.showImage ? '<span class="est-item-img empty"></span>' : ''}<div><b>${U.esc(x.name)}</b><div class="sub">za celé nacenenie</div></div></div></td><td></td><td></td><td class="r">${U.money(x.cost)}</td></tr>`).join('');
    return `<article class="estimate" aria-label="Odhad ceny 3D tlače">${head}
      <table class="est-table multi">
        <thead><tr><th style="width:52%">Model</th><th class="r" style="width:12%">Kusov</th><th class="r" style="width:16%">Za kus</th><th class="r" style="width:20%">Spolu</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td>Spolu približne</td><td class="r">${U.fmt(R.totalPieces)}</td><td></td><td class="r total">${U.money(R.priceGross)}</td></tr></tfoot>
      </table>${notes}
      <p class="est-foot">${ESTIMATE_NOTE}</p>
    </article>`;
  }

  function estimateText(j0, r0) {
    const [q, R] = asQuote(j0, r0);
    const e = Object.assign({}, EST_DEFAULT, q.estimate || {});
    const multi = R.items.length > 1 || R.shared.length > 0;
    if (!multi) {
      const it = R.items[0].item, r = R.items[0].r, mats = materialsText(it);
      return [
        `Odhad ceny 3D tlače: ${it.name || '3D tlač'}`,
        r.totalPieces > 1 ? `${r.totalPieces} ks × ${U.money(r.piecePrice)} = približne ${U.money(r.priceGross)}` : `Približne ${U.money(r.priceGross)}`,
        e.showMaterials && mats ? `Materiál: ${mats}` : '',
        e.showTime && r.hours > 0 ? `Čas tlače: približne ${U.duration(r.hours * 60)}` : '',
        q.notes || '',
        ESTIMATE_NOTE
      ].filter(Boolean).join('\n');
    }
    return [
      `Odhad ceny 3D tlače${q.forWhom ? ' – ' + q.forWhom : ''}`,
      '',
      ...R.items.map(x => { const mats = e.showMaterials ? materialsText(x.item) : ''; return `${x.r.totalPieces} ks ${x.item.name || 'Vec ' + (x.i + 1)}${mats ? ' (' + mats + ')' : ''} – ${U.money(x.r.priceGross)}`; }),
      ...R.shared.map(x => `${x.name} – ${U.money(x.cost)}`),
      '',
      `Spolu približne ${U.money(R.priceGross)}`,
      e.showTime && R.hours > 0 ? `Čas tlače spolu: približne ${U.duration(R.hours * 60)}` : null,
      q.notes || null,
      ESTIMATE_NOTE
    ].filter(x => x !== null).join('\n');
  }

  function estimateMini(j0, r0) {
    const [q, R] = asQuote(j0, r0);
    const multi = R.items.length > 1 || R.shared.length > 0;
    const date = `<div class="row between"><b class="cond">Odhad ceny 3D tlače</b><span class="muted small">${U.date(q.date || new Date().toISOString())}</span></div>`;
    if (!multi) {
      const it = R.items[0].item, r = R.items[0].r, src = imgSrc(it);
      return `<div class="est-mini">${date}
        ${src ? `<div class="est-mini-img"><img src="${src}" alt=""></div>` : ''}
        <div class="cond est-mini-name">${U.nm(it.name || 'Bez názvu')}</div>
        <div class="row between est-mini-line"><span>${U.fmt(r.totalPieces)} ks × ${U.money(r.piecePrice)}</span><span>${U.money(r.priceGross)}</span></div>
        <div class="row between est-mini-total"><span>Spolu približne</span><span>${U.money(R.priceGross)}</span></div>
        <span class="muted small">Približný odhad.${r.hours > 0 ? ` Čas tlače približne ${U.duration(r.hours * 60)}.` : ''}</span>
      </div>`;
    }
    return `<div class="est-mini">${date}
      <div class="cond est-mini-name">${q.title ? U.esc(q.title) : q.forWhom ? 'Pre: ' + U.esc(q.forWhom) : 'Nacenenie'}</div>
      <div class="est-mini-lines">
        ${R.items.map(x => `<div class="row">${thumbHtml(x.item, 'sm')}<span class="grow">${U.fmt(x.r.totalPieces)} × ${U.nm(x.item.name || 'Vec ' + (x.i + 1))}</span><b>${U.money(x.r.priceGross)}</b></div>`).join('')}
        ${R.shared.map(x => `<div class="row muted"><span class="grow">${U.esc(x.name)}</span><b>${U.money(x.cost)}</b></div>`).join('')}
      </div>
      <div class="row between est-mini-total"><span>Spolu približne</span><span>${U.money(R.priceGross)}</span></div>
      <span class="muted small">Približný odhad.${R.hours > 0 ? ` Čas tlače spolu približne ${U.duration(R.hours * 60)}.` : ''}</span>
    </div>`;
  }

  function printEstimate(j, r) {
    const area = document.getElementById('print-area');
    area.innerHTML = `<div class="estimate-print">${estimateHtml(j, r)}</div>`;
    window.print();
  }

  /** Uložený záznam (aj nacenenie) do tvaru, s ktorým vedia pracovať odhady. */
  function normalizeRecord(j) {
    if (FM.calc.isQuote(j)) { j.items.forEach(normalizeItem); j.sharedExtras = Array.isArray(j.sharedExtras) ? j.sharedExtras : []; }
    else normalizeItem(j);
    j.estimate = Object.assign({}, EST_DEFAULT, j.estimate || {});
    j.forWhom = j.forWhom || ''; j.notes = j.notes || '';
    return j;
  }

  FM.estimate = { html: estimateHtml, text: estimateText, mini: estimateMini, print: printEstimate, normalize: normalizeRecord, name: quoteName, NOTE: ESTIMATE_NOTE };

  // ---------- Časti obrazovky ----------
  function stepperHtml(cur) {
    return `<ol class="wiz-steps" aria-label="Kroky kalkulačky">${STEPS.map(([n, t, d]) => {
      const done = cur === 'preview' || n < cur, now = n === cur;
      return `<li class="${done ? 'done' : ''} ${now ? 'now' : ''}"${now ? ' aria-current="step"' : ''}><button type="button" data-act="step" data-to="${n}"${now ? ' disabled' : ''}>
        <span class="n" aria-hidden="true">${done ? FM.icons.check : n}</span><span class="t"><b>${t}</b><small>${d}</small></span><b class="v" data-live="stepVal" data-arg="${n}">${V.stepVal(null, n)}</b></button></li>`;
    }).join('')}</ol>`;
  }

  const stepperInput = (k, v, label) => `<div class="stepper"><button type="button" data-act="bump" data-k="${k}" data-d="-1" aria-label="${label}: menej">−</button><input class="input" data-j="${k}" data-num inputmode="numeric" value="${v}" aria-label="${label}"><button type="button" data-act="bump" data-k="${k}" data-d="1" aria-label="${label}: viac">+</button></div>`;

  const V = FM.views.calculator = {
    title: 'Kalkulačka',
    q: null, editing: null, step: 1, showPurge: false, showRate: false, ownOpen: null, plateMap: {}, pick: null,

    /** Vec, ktorú práve upravuješ. */
    get job() { return this.q ? this.q.items[this.q.cur] || null : null; },
    set job(v) { if (!v) { this.q = null; this.plateMap = {}; this.ownOpen = null; } },
    get multi() { return !!this.q && this.q.items.length > 1; },
    /** Viac vecí sa dá pridať do nového nacenenia alebo pri úprave odhadu – nie pri úprave záznamu z Histórie. */
    canMulti() { return !this.editing || this.editing.status === 'quote'; },

    subtitle() {
      if (this.editing && this.editing.status !== 'quote') return `Upravuješ záznam z ${U.date(this.editing.date)}`;
      const q = this.q;
      const lead = !q ? '' : q.items.length > 1 ? `Nacenenie${q.forWhom ? ' pre: ' + U.esc(q.forWhom) : ''}, ${veci(q.items.length)}, ` : (this.job && this.job.name ? U.esc(this.job.name) + ', ' : '');
      const what = this.step === 'preview' ? 'náhľad odhadu' : `krok ${this.step} z 3`;
      return `${this.editing ? 'Upravuješ odhad z ' + U.date(this.editing.date) + ', ' : ''}${lead}${what}`;
    },
    actions() {
      return this.editing
        ? `<button class="btn" data-act="duplicate">${FM.icons.copy}Uložiť ako novú</button><button class="btn" data-act="cancel-edit">Zahodiť úpravy</button>`
        : `<button class="btn" data-act="reset">${FM.icons.refresh}Začať odznova</button>`;
    },

    open(params) {
      params = params || {};
      const id = params.jobId || params.copyOf;
      if (id) {
        const src = FM.store.jobs().find(x => x.id === id);
        if (src) {
          const q = fromRecord(src);
          if (params.copyOf) {
            delete q.id; q.date = null; q.status = 'quote';
            q.items.forEach(it => { RECORD_KEYS.forEach(k => delete it[k]); if (it.source === 'printer') it.source = 'manual'; it.key = U.uid(); });
            this.editing = null;
          } else this.editing = src;
          this.q = q; this.plateMap = {};
          this.step = params.step || (params.copyOf ? 1 : src.status === 'quote' ? 3 : 2);
        }
      } else if (params.spoolId) {
        if (!this.q) this.q = blankQuote();
        const s = FM.store.spool(params.spoolId);
        if (s) this.job.filaments = [{ spoolId: s.id, material: s.material, colorHex: s.colorHex, grams: 0 }];
        this.step = 2;
      } else if (!this.q) { this.q = blankQuote(); this.step = 1; }
      this.showPurge = false; this.showRate = false; this.ownOpen = null; this.pick = null;
    },

    destroy() {
      if (this._onPaste) { document.removeEventListener('paste', this._onPaste); this._onPaste = null; }
      if (ui.closeSpoolPicker) ui.closeSpoolPicker();
    },

    reset() { this.editing = null; this.q = blankQuote(); this.plateMap = {}; this.ownOpen = null; this.pick = null; this.step = 1; },

    onAction(act) {
      if (act === 'reset' || act === 'cancel-edit') { this.reset(); FM.rerender(); }
      if (act === 'duplicate') {
        this.editing = null;
        delete this.q.id;
        this.q.items.forEach(it => ['id', 'deducted', 'deductedAt', 'cost'].forEach(k => delete it[k]));
        this.q.date = new Date().toISOString();
        this.saveDialog('quote');
      }
    },

    go(step) {
      this.step = step;
      this.pick = null;
      if (ui.closeSpoolPicker) ui.closeSpoolPicker();
      FM.rerender();
      const v = document.getElementById('view'); if (v) v.scrollTop = 0;
    },

    compute() {
      normalizeQuote(this.q);
      const R = this.qres = FM.store.computeQuote(this.q);
      this.result = R.items[this.q.cur].r;
      return R;
    },

    render(root) {
      this.root = root;
      if (!this.q) { this.q = blankQuote(); this.step = 1; }
      this.compute();
      const r = this.result;
      if (this.ownOpen !== null && !(this.multi && this.q.items[this.ownOpen] && this.q.items[this.ownOpen].ownPricing)) this.ownOpen = null;
      if (!this._onPaste) { this._onPaste = e => this.onPaste(e); document.addEventListener('paste', this._onPaste); }
      if (this.step === 'preview') {
        root.innerHTML = `<div class="wiz">${stepperHtml('preview')}${this.previewHtml()}</div>`;
      } else {
        const body = this.step === 1 ? this.step1(r) : this.step === 2 ? this.step2(r) : this.step3();
        const aside = this.step === 3
          ? `<aside class="wiz-aside" aria-label="Odhad ceny" data-live="estAside">${this.estAside()}</aside>`
          : `<aside class="panel wiz-aside sum" aria-label="Súhrn" data-live="sumAside">${this.sumAside(r)}</aside>`;
        root.innerHTML = `<div class="wiz">${stepperHtml(this.step)}<div class="wiz-body"><section class="${this.step === 2 ? 'wiz-stack' : 'panel wiz-card'}" data-card aria-label="${STEPS[this.step - 1][1]}">${body}</section>${aside}</div></div>`;
      }
      this.bind();
    },

    /** Čo je v kroku vyplnené (vpravo v pruhu krokov). */
    stepVal(r, n) {
      const R = this.qres;
      if (!R) return '';
      if (Number(n) === 1) return this.q.items.length > 1 ? veci(this.q.items.length) : this.job.name || U.n(this.job.timeMin) > 0 ? kusy(R.totalPieces) : '';
      if (Number(n) === 2) return R.hours > 0 ? U.duration(R.hours * 60) : '';
      return R.priceGross > 0 ? U.money(R.priceGross) : '';
    },

    /** Prepočet bez prekreslenia (kurzor ostane v políčku). */
    refresh() {
      if (!this.root) return;
      this.compute();
      const ae = document.activeElement;
      this.root.querySelectorAll('[data-live]').forEach(el => {
        const fn = this[el.dataset.live];
        if (!fn) return;
        // políčko, do ktorého sa práve píše, si nechá text aj kurzor
        const typing = ae && ae.dataset && ae.dataset.px && el.contains(ae) ? { px: ae.dataset.px, v: ae.value, a: ae.selectionStart, b: ae.selectionEnd } : null;
        // tlačidlo alebo odkaz, na ktorom je kurzor z klávesnice (Tab), ho má aj po prekreslení
        const at = !typing && ae && ae.dataset && ae.dataset.act && el.contains(ae) ? `[data-act="${ae.dataset.act}"]${ae.dataset.i !== undefined ? `[data-i="${ae.dataset.i}"]` : ''}` : '';
        this._swap = !!typing;
        el.innerHTML = fn.call(this, this.result, el.dataset.arg);
        this._swap = false;
        if (at) { const n = el.querySelector(at); if (n) n.focus({ preventScroll: true }); }
        if (typing) { const n = el.querySelector(`[data-px="${typing.px}"]`); if (n) { n.value = typing.v; this._keepSel = true; n.focus(); this._keepSel = false; try { n.setSelectionRange(typing.a, typing.b); } catch (e) { /* */ } } }
      });
      const sub = document.querySelector('#topbar .sub'); if (sub) sub.innerHTML = this.subtitle();
    },

    // ---------- Veci v nacenení ----------
    isBlank(it) {
      return !it.name && !this.hasData(it) && !(it.images || []).length;
    },
    /** Vec už má súbor alebo zadaný čas či spotrebu – ďalší súbor pôjde do novej veci. */
    hasData(it) {
      return !!it.fileName || U.n(it.timeMin) > 0 || (it.filaments || []).some(f => U.n(f.grams) > 0);
    },
    addItem(silent) {
      const q = this.q;
      if (q.items.length >= MAX_ITEMS) { U.toast(`Najviac ${MAX_ITEMS} vecí`, 'Ďalšiu vec daj do nového nacenenia.', 'bad'); return false; }
      q.items.push(blankItem(this.job ? this.job.printerId : ''));
      q.cur = q.items.length - 1;
      this.showPurge = false; this.showRate = false;
      if (!silent) { this.step = 1; this.render(this.root); const n = this.root.querySelector('[data-j="name"]'); if (n) n.focus(); }
      return true;
    },
    selectItem(i) {
      if (!this.q.items[i]) return;
      this.q.cur = i; this.showPurge = false; this.showRate = false; this.pick = null;
      if (ui.closeSpoolPicker) ui.closeSpoolPicker();
      this.render(this.root);
    },
    removeItem(i) {
      const q = this.q, it = q.items[i];
      if (!it || q.items.length < 2) return;
      const doIt = () => {
        q.items.splice(i, 1);
        delete this.plateMap[it.key];
        if (q.cur > i) q.cur--;
        q.cur = Math.min(q.cur, q.items.length - 1);
        if (this.ownOpen === i) this.ownOpen = null; else if (this.ownOpen !== null && this.ownOpen > i) this.ownOpen--;
        this.render(this.root);
      };
      if (this.isBlank(it)) { doIt(); return; }
      U.modal({
        title: 'Odobrať vec z nacenenia?',
        body: `<p><b>${U.esc(it.name || 'Vec ' + (i + 1))}</b> sa z nacenenia odstráni aj s obrázkami a spotrebou.</p>`,
        actions: [{ label: 'Nechať' }, { label: 'Odobrať', kind: 'danger solid', onClick: doIt }]
      });
    },
    curName() { return U.nm(this.job.name || 'Bez názvu'); },
    tileName(r, i) { const it = this.q.items[Number(i)]; return it ? `${Number(i) + 1}. ${U.nm(it.name || 'Bez názvu')}` : ''; },
    itemReady: it => U.n(it.timeMin) > 0 && (it.filaments || []).some(f => U.n(f.grams) > 0),

    itemsSec() {
      const q = this.q, multi = this.multi;
      return `<div class="items-sec">
          <div class="row between wrap" style="gap:4px 12px;align-items:baseline"><h3>Veci v nacenení</h3><span class="muted small">${multi ? 'Kliknutím vyberieš vec, ktorú upravuješ.' : 'Naceňuješ viac vecí pre jedného človeka? Pridaj ďalšiu.'}</span></div>
          <ul class="item-tiles">
            ${q.items.map((it, i) => `<li class="item-tile ${i === q.cur ? 'on' : ''}">
              <button type="button" class="item-pick" data-act="item" data-i="${i}" aria-pressed="${i === q.cur}">${thumbHtml(it)}<span class="t"><b data-live="tileName" data-arg="${i}">${this.tileName(null, i)}</b><small>${kusy(it.pieces)}<br>${U.n(it.timeMin) > 0 ? U.duration(it.timeMin) + (it.runs > 1 ? ' na dosku' : '') : 'bez času'}</small></span></button>
              ${multi ? `<button type="button" class="btn ghost icon" data-act="del-item" data-i="${i}" aria-label="Odobrať vec ${U.esc(it.name || String(i + 1))}">${FM.icons.x}</button>` : ''}
            </li>`).join('')}
            ${q.items.length < MAX_ITEMS ? `<li><button type="button" class="item-add" data-act="add-item">${FM.icons.plus}<span><b>Pridať vec</b><small>súbor alebo ručne</small></span></button></li>` : ''}
          </ul>
        </div>`;
    },

    // ---------- Krok 1: Model ----------
    step1() {
      const q = this.q, j = this.job, multi = this.multi, canMulti = this.canMulti();
      const main = mainImg(j);
      const loaded = (j.source === '3mf' || j.source === 'gcode') && j.fileName;
      const pm = this.plateMap[j.key];
      const plates = pm && pm.plates && pm.plates.length > 1 ? pm.plates : null;
      return `
        <div><h2 class="wiz-h">Čo naceňuješ?</h2><p class="muted">${canMulti ? 'Pretiahni sem jeden alebo viac súborov zo slicera naraz – každý súbor bude samostatná vec s vlastným náhľadom, časom a spotrebou. Pridať môžeš aj vlastné fotky.' : 'Pretiahni sem súbor zo slicera – načítam čas, spotrebu, farby aj náhľad modelu. Pridať môžeš aj vlastné fotky.'}</p></div>
        ${multi ? `<div class="grid2">
          <label class="field">Pre koho<input class="input" data-j="forWhom" value="${U.esc(q.forWhom)}" placeholder="nepovinné"></label>
          <label class="field">Názov nacenenia<input class="input" data-j="title" value="${U.esc(q.title)}" placeholder="nepovinné, napr. Darčeky na Vianoce"></label>
        </div>` : ''}
        ${canMulti ? this.itemsSec() : ''}
        <div class="model-cols">
          <div class="model-pic">
            <div class="img-main wall ${main ? '' : 'empty'}" data-drop>
              ${main ? `<img src="${main.src}" alt="Hlavný obrázok"><span class="img-tag">Hlavný obrázok, ${main.kind === 'file' ? 'náhľad zo súboru' : 'fotka'}</span>`
                : `<button type="button" class="img-empty" data-act="pick-file">${FM.icons.upload}<b>Pretiahni sem ${canMulti ? 'súbory zo slicera' : 'súbor zo slicera'} alebo obrázok</b><span>.gcode.3mf, .3mf, .gcode – alebo fotka (JPG, PNG)</span></button>`}
            </div>
            <div class="thumbs">
              ${j.images.map((im, i) => `<div class="thumb ${im.id === j.mainImage ? 'on' : ''}"><button type="button" class="thumb-pick" data-act="img-main" data-id="${im.id}" aria-pressed="${im.id === j.mainImage}" aria-label="Obrázok ${i + 1}${im.id === j.mainImage ? ' – hlavný' : ' – nastaviť ako hlavný'}"><img src="${im.src}" alt=""></button><button type="button" class="thumb-x" data-act="img-del" data-id="${im.id}" aria-label="Odstrániť obrázok ${i + 1}">${FM.icons.x}</button></div>`).join('')}
              ${j.images.length < MAX_IMAGES ? `<button type="button" class="thumb add" data-act="add-photo">${FM.icons.camera}<span>Fotka</span></button>` : ''}
              <span class="muted small thumbs-hint">${multi ? 'Fotku pretiahni na obrázok alebo ju vlož cez ${/^mac/i.test(navigator.platform || '') ? '⌘V' : 'Ctrl+V'} – pridá sa k vybranej veci.' : 'Obrázok pretiahni sem, vyber zo súborov alebo vlož cez ${/^mac/i.test(navigator.platform || '') ? '⌘V' : 'Ctrl+V'}. Hlavný obrázok uvidíš v Histórii aj na odhade, ktorý pošleš.'}</span>
              <input type="file" accept="image/*" multiple hidden data-photo-input>
            </div>
          </div>
          <div class="model-form">
            ${multi ? `<div class="item-head"><span class="muted">Vec ${q.cur + 1} z ${q.items.length}</span><h3 class="cond" data-live="curName">${this.curName()}</h3></div>` : ''}
            ${loaded ? `<div class="file-box ok">
                <span class="file-ok" aria-hidden="true">${FM.icons.file}</span>
                <div class="grow"><b class="break">${U.esc(j.fileName)}</b><div class="small">${plates ? `V súbore sú ${dosky(plates.length)} – vyber, ktorú naceňuješ${canMulti ? ', alebo pridaj ďalšiu ako samostatnú vec' : ''}.` : `Zo slicera: ${U.duration(j.timeMin)}, ${U.grams(j.filaments.reduce((a, f) => a + U.n(f.grams), 0))}`}</div></div>
                <button type="button" class="btn ghost" data-act="replace-file">Iný súbor</button>
                ${plates ? `<div class="plates" role="group" aria-label="Doska">${plates.map((pl, i) => `<button type="button" class="btn plate ${pl.index === pm.index ? 'on' : ''}" aria-pressed="${pl.index === pm.index}" data-act="plate" data-i="${i}">Doska ${pl.index}, ${U.duration(pl.timeS / 60)}, ${U.grams(pl.weightG)}</button>`).join('')}
                  ${canMulti ? plates.filter(pl => pl.index !== pm.index).map(pl => `<button type="button" class="btn dashed plate-add" data-act="plate-item" data-i="${plates.indexOf(pl)}">${FM.icons.plus}Doska ${pl.index} ako ďalšia vec</button>`).join('') : ''}</div>` : ''}
              </div>`
              : `<div class="file-box"><span class="muted grow">Máš súbor zo slicera? Vyplní čas, gramy, farby aj náhľad.${canMulti ? ' Môžeš vybrať aj viac súborov naraz.' : ''}</span><button type="button" class="btn" data-act="pick-file">${FM.icons.file}Načítať zo slicera</button></div>`}
            <label class="field">${multi ? 'Názov veci' : 'Názov zákazky'}<input class="input input-lg" data-j="name" value="${U.esc(j.name)}" placeholder="napr. Držiak na slúchadlá"></label>
            ${multi ? '' : `<label class="field">Pre koho<input class="input" data-j="forWhom" value="${U.esc(q.forWhom)}" placeholder="nepovinné"></label>`}
            <label class="field">Tlačiareň<select class="input" data-j="printerId">${ui.printerOptions(j.printerId, true)}</select></label>
            <div class="field"><span>Koľko kusov chceš</span>${stepperInput('pieces', j.pieces, 'Počet kusov')}</div>
          </div>
        </div>
        <div class="wiz-foot">
          <span class="muted small grow">${multi ? 'Materiál a čas nastavíš v ďalšom kroku pre každú vec zvlášť – prepínaš ich hore.' : 'Nemáš súbor zo slicera? Čas a gramy zadáš ručne v ďalšom kroku.'}</span>
          <button type="button" class="btn primary lg" data-act="next">Ďalej: Materiál a čas</button>
        </div>`;
    },

    // ---------- Krok 2: Materiál a čas ----------
    filCard(f, i) {
      const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
      const ppk = U.n(f.pricePerKg) > 0 ? U.n(f.pricePerKg) : FM.calc.spoolPricePerKg(s || { material: f.material }, settings());
      const where = s ? (s.ams ? `${M.slotLabel(s.ams.unit, s.ams.tray).replace('·', ', slot ')} na ${U.esc(FM.store.printerName(s.ams.printerId))}` : (s.location ? U.esc(s.location) : 'v sklade')) : '';
      return `<div class="fil-card" data-fil="${i}">
        <span class="fil-spool">${this.filSpool(f)}</span>
        <div class="fil-main">
          ${ui.spoolPicker(f.spoolId, { f: 'spoolId', cls: 'grow' })}
          ${s ? `<span class="muted small">Na cievke ${U.grams(ui.remainingNow(s))}, ${where}, ${U.money(ppk)} za kg</span>`
            : `<div class="row" style="gap:8px"><select class="input" data-f="material" style="width:120px" aria-label="Materiál">${ui.materialOptions(M.materialBase(f.material))}</select><input type="color" class="input color-in" data-f="colorHex" value="${U.esc((f.colorHex || '#8E9196').slice(0, 7))}" aria-label="Farba"><span class="muted small">${U.money(ppk)} za kg</span></div>`}
        </div>
        <div class="input-unit fil-g"><input class="input" data-f="grams" data-num value="${nv(f.grams)}" placeholder="0" aria-label="Spotreba filamentu ${i + 1} v gramoch"><span>g</span></div>
        <div class="fil-left" data-live="filLeft" data-arg="${i}">${this.filLeft(null, i)}</div>
        <b class="fil-cost" data-live="filCost" data-arg="${i}">${this.filCost(null, i)}</b>
        <button type="button" class="btn ghost icon" data-act="del-fil" data-i="${i}" aria-label="Odstrániť filament ${i + 1}">${FM.icons.trash}</button>
      </div>`;
    },
    filSpool(f) {
      const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
      return FM.spoolEdge(s ? s.colorHex : f.colorHex || '#8E9196', s ? (s.netWeight ? ui.remainingNow(s) / s.netWeight : 0) : 0.8, { w: 40, h: 80, flange: FM.flangeOf(s), colors: s && s.colors });
    },
    /** Koľko na cievke ostane po tejto tlači. */
    filLeft(r, i) {
      const f = this.job.filaments[Number(i)], s = f && f.spoolId ? FM.store.spool(f.spoolId) : null;
      if (!s) return '';
      const net = U.n(s.netWeight) || 1000, have = ui.remainingNow(s), use = U.n(f.grams) * FM.calc.jobScale(this.job), left = have - use;
      const pc = v => Math.max(0, Math.min(100, v / net * 100)).toFixed(1);
      return `<span class="lvl" aria-hidden="true"><i style="width:${pc(Math.max(0, left))}%"></i><i class="use" style="width:${pc(Math.min(use, have))}%"></i></span><small class="${left < -0.5 ? 'bad-text' : ''}">${left < -0.5 ? `chýba <b>${U.grams(-left)}</b>` : `po tlači ostane <b>${U.grams(left)}</b>`}</small>`;
    },
    filCost(r, i) {
      const f = this.job.filaments[Number(i)];
      if (!f) return '';
      const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
      const ppk = U.n(f.pricePerKg) > 0 ? U.n(f.pricePerKg) : FM.calc.spoolPricePerKg(s || { material: f.material }, settings());
      return U.money(U.n(f.grams) / 1000 * ppk * FM.calc.jobScale(this.job));
    },
    filTotal(r) { return `${U.grams(r.grams)}, ${U.money(r.material)}`; },
    filPer(r) {
      const per = this.job.filaments.reduce((a, f) => a + U.n(f.grams), 0) + U.n(this.job.purgeG);
      return r.runs !== 1 && per > 0 ? `1 doska ${U.grams(per)}, spolu ${dosky(r.plates)}` : '';
    },
    printTotal(r) { return U.money(r.energy + r.machine); },
    laborTotal(r) { return U.money(r.labor); },
    extrasTotal(r) { return U.money(r.extras); },
    platesInfo(r) {
      return `${kusy(r.totalPieces)} na ${r.plates === 1 ? '1 doske' : dosky(r.plates)}, tlač spolu ${U.duration(r.hours * 60)}`;
    },
    laborInfo(r) {
      const rate = U.n(this.job.overrides.laborRate !== undefined && this.job.overrides.laborRate !== '' ? this.job.overrides.laborRate : settings().laborRate);
      return `Spolu ${U.fmt(r.laborMin)} min, pri ${U.money(rate)}/h je to <b>${U.money(r.labor)}</b> <button type="button" class="link" data-act="rate-edit">zmeniť sadzbu</button>`;
    },
    energyInfo(r) {
      return r.energyMeasured ? `${U.fmt(r.energyKWh, 2)} kWh, ${U.money(r.energy)}` : `${Math.round(r.powerW)} W, ${U.fmt(r.energyKWh, 2)} kWh, ${U.money(r.energy)}`;
    },
    recentExtras() {
      const have = new Set(this.job.extras.map(e => (e.name || '').trim().toLowerCase()));
      const out = [];
      const all = [];
      FM.store.jobs().slice().sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(jb => {
        (jb.extras || []).forEach(e => all.push(e));
        (jb.items || []).forEach(it => (it.extras || []).forEach(e => all.push(e)));
      });
      all.forEach(e => {
        const k = (e.name || '').trim().toLowerCase();
        if (!k || have.has(k) || out.some(x => x.k === k) || out.length >= 4) return;
        out.push({ k, name: e.name.trim(), cost: FM.calc.extraCost(e), per: e.per === 'piece' ? 'piece' : 'job', supplyId: e.supplyId && FM.store.supply(e.supplyId) ? e.supplyId : '', qty: U.n(e.qty) });
      });
      return out;
    },
    itemSwitch() {
      const q = this.q;
      return `<div class="item-switch">
          <span class="small">Vec, ktorú nastavuješ</span>
          <div class="row wrap" role="group" aria-label="Vec, ktorú nastavuješ" style="gap:8px">
            ${q.items.map((it, i) => `<button type="button" class="item-chip ${i === q.cur ? 'on' : ''}" data-act="item" data-i="${i}" aria-pressed="${i === q.cur}">${thumbHtml(it, 'sm')}<span>${i + 1}. ${U.esc(it.name || 'Bez názvu')}</span>${i !== q.cur && this.itemReady(it) ? `<span class="ok" title="vyplnené">${FM.icons.check}</span>` : ''}</button>`).join('')}
          </div>
        </div>`;
    },

    step2(r) {
      const j = this.job, s = settings(), multi = this.multi, q = this.q;
      const h = Math.floor((j.timeMin || 0) / 60), m = Math.round((j.timeMin || 0) % 60);
      const measured = j.energyMode === 'measured';
      const recent = this.recentExtras();
      const purgeField = this.showPurge || U.n(j.purgeG) > 0 || (j.source !== '3mf' && j.filaments.length > 1);
      const next = multi && q.cur < q.items.length - 1 ? q.items[q.cur + 1] : null;
      const head = (t, live) => `<div class="card-head"><h3>${t}</h3><b data-live="${live}">${this[live](r)}</b></div>`;
      return `
        <div class="panel wiz-head">
          ${multi ? this.itemSwitch() : ''}
          <div><h2 class="wiz-h">${multi ? `${U.nm(j.name || 'Vec ' + (q.cur + 1))} – z čoho a ako dlho?` : 'Z čoho a ako dlho?'}</h2><p class="muted">${j.source === '3mf' || j.source === 'gcode' ? `Filamenty a čas tlače sú zo súboru${j.fileName ? ' ' + U.nm(j.fileName) : ''} – cievky som spároval so skladom podľa materiálu a farby. Skontroluj ich a doplň svoju prácu${multi ? ' pri tejto veci' : ''}.` : 'Vyber cievky, zadaj gramy a čas tlače jednej dosky. Potom doplň svoju prácu.'}</p></div>
        </div>
        <div class="panel wiz-sec">
          ${head('Filamenty', 'filTotal')}
          <div class="stack tight" data-fils>${j.filaments.map((f, i) => this.filCard(f, i)).join('') || '<p class="muted">Pridaj aspoň jeden filament.</p>'}</div>
          <div class="row wrap" style="gap:12px">
            <button type="button" class="btn dashed" data-act="add-fil">${FM.icons.plus}Pridať filament</button>
            ${purgeField ? `<label class="field inline">Odpad pri výmene farieb<div class="input-unit" style="width:110px"><input class="input" data-j="purgeG" data-num value="${nv(j.purgeG)}" placeholder="0"><span>g</span></div></label>`
              : `<span class="muted small grow">Odpad pri výmene farieb je v súbore už započítaný. <button type="button" class="link" data-act="show-purge">Zadať ručne</button></span>`}
            <span class="grow"></span><span class="muted small" data-live="filPer">${this.filPer(r)}</span>
          </div>
        </div>
        <div class="wiz-two">
          <div class="panel stack">
            ${head('Tlač', 'printTotal')}
            <div class="field"><span>Čas tlače jednej dosky</span><div class="row" style="gap:12px"><div class="input-unit grow"><input class="input" data-j="th" data-num value="${h || ''}" placeholder="0" aria-label="Hodiny"><span>h</span></div><div class="input-unit grow"><input class="input" data-j="tm" data-num value="${m || ''}" placeholder="0" aria-label="Minúty"><span>min</span></div></div></div>
            <div class="field"><span>Zmestí sa na jednu dosku</span>${stepperInput('quantity', j.quantity, 'Kusov na jednu dosku')}</div>
            <p class="info-line" data-live="platesInfo">${this.platesInfo(r)}</p>
            <fieldset class="wiz-energy">
              <legend>Elektrina</legend>
              <label class="check"><input type="radio" name="energy-mode" value="estimate" ${measured ? '' : 'checked'}><span>Odhad podľa tlačiarne <span class="muted" data-live="energyInfo">${this.energyInfo(r)}</span></span></label>
              <label class="check"><input type="radio" name="energy-mode" value="measured" ${measured ? 'checked' : ''}><span>Namerané zásuvkou</span></label>
              ${measured ? `<div class="input-unit" style="width:140px"><input class="input" data-j="energyKWh" data-num value="${nv(j.energyKWh)}" placeholder="0" aria-label="Namerané kWh"><span>kWh</span></div>` : ''}
              ${s.tariff && s.tariff.mode === 'dual' ? `<label class="field">Začiatok tlače (nízka tarifa)<input class="input" type="datetime-local" data-j="startAt" value="${U.toLocalInput(j.startAt)}"></label>` : ''}
            </fieldset>
          </div>
          <div class="panel stack">
            ${head('Tvoja práca', 'laborTotal')}
            <label class="field">${multi ? 'Príprava (raz za túto vec)' : 'Príprava (raz za zákazku)'}<div class="input-unit"><input class="input" data-j="prepMin" data-num value="${nv(j.prepMin)}" placeholder="0"><span>min</span></div></label>
            <label class="field">Dokončovanie (na kus)<div class="input-unit"><input class="input" data-j="postMin" data-num value="${nv(j.postMin)}" placeholder="0"><span>min</span></div></label>
            <p class="info-line" data-live="laborInfo">${this.laborInfo(r)}</p>
            ${this.showRate || j.overrides.laborRate !== undefined ? `<label class="field">${multi ? 'Hodinová sadzba pre túto vec' : 'Hodinová sadzba pre túto zákazku'}<div class="input-unit"><input class="input" data-j="ov.laborRate" data-num value="${j.overrides.laborRate === undefined ? '' : String(j.overrides.laborRate).replace('.', ',')}" placeholder="${U.fmt(s.laborRate, 2)}"><span>€/h</span></div></label>` : ''}
          </div>
        </div>
        <div class="panel wiz-sec">
          ${head(multi ? 'Doplnky k tejto veci' : 'Doplnky a balenie', 'extrasTotal')}
          <div class="stack tight" data-extras>${j.extras.map((e, i) => this.extraRow(e, i, 'item')).join('')}</div>
          <div class="row wrap" style="gap:8px 10px">
            <button type="button" class="btn sup-pick-btn ${this.pick && this.pick.scope === 'item' ? 'on' : ''}" data-act="pick-open" data-scope="item" aria-expanded="${!!(this.pick && this.pick.scope === 'item')}">${FM.icons.magnet}Vybrať zo skladu doplnkov</button>
            <button type="button" class="btn dashed" data-act="add-extra">${FM.icons.plus}Pridať ručne</button>
            ${!FM.OFFLINE && j.extras.filter(e => e.supplyId && FM.store.supply(e.supplyId)).length > 1 ? '<button type="button" class="link" data-act="save-set">Uložiť ako zostavu</button>' : ''}
            ${multi ? '<span class="muted small">Balenie pre celé nacenenie pridáš v kroku Cena.</span>' : ''}
          </div>
          ${recent.length ? `<div class="row wrap" style="gap:8px"><span class="muted small">Naposledy použité:</span>${recent.map(x => `<button type="button" class="chip" data-act="recent-extra" data-name="${U.esc(x.name)}" data-cost="${x.cost}" data-per="${x.per}" data-supply="${x.supplyId}" data-qty="${x.qty}">+ ${U.esc(x.name)} ${U.money(x.cost)}</button>`).join('')}</div>` : ''}
          ${this.pickerHtml('item')}
        </div>
        <div class="wiz-foot plain">
          <button type="button" class="btn lg" data-act="prev">Späť</button><span class="grow"></span>
          ${next ? `<button type="button" class="btn lg next-item" data-act="next-item">${thumbHtml(next, 'xs')}Ďalšia vec: ${U.esc(next.name || 'Vec ' + (q.cur + 2))}</button>` : ''}
          <button type="button" class="btn primary lg" data-act="next">Ďalej: Cena</button>
        </div>`;
    },

    sumAside(r) {
      const j = this.job, q = this.q, R = this.qres;
      const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
      const kv = `<dl class="aside-kv">
          ${row('Filamenty', `${U.grams(r.grams)}, ${U.money(r.material)}`)}${row('Tlač', `${dosky(r.plates)}, ${U.duration(r.hours * 60)}`)}
          ${row('Práca', `${U.fmt(r.laborMin)} min, ${U.money(r.labor)}`)}${row('Doplnky', U.money(r.extras))}</dl>`;
      if (!this.multi) {
        const main = mainImg(j);
        return `<div class="aside-price"><span>Odhad ceny</span><b class="big">${U.money(r.piecePrice)}<small> za kus</small></b><span class="in">Spolu ${U.money(R.priceGross)}, náklady ${U.money(R.cost)}</span></div>
          <div class="aside-body"><div class="aside-img wall">${main ? `<img src="${main.src}" alt="">` : FM.icons.cube}</div>
          <div><h3>${U.nm(j.name || 'Bez názvu')}</h3><p class="muted">${kusy(r.totalPieces)}, ${U.esc(FM.store.printerName(j.printerId))}</p></div></div>
          <div class="aside-sel">${kv}</div>`;
      }
      return `<div class="aside-price"><span>Odhad ceny spolu</span><b class="big">${U.money(R.priceGross)}</b><span class="in">${kusy(R.totalPieces)}, náklady ${U.money(R.cost)}</span></div>
        <div class="aside-body"><h3>${q.forWhom ? 'Pre: ' + U.esc(q.forWhom) : U.esc(quoteName(q))}</h3>
        <ul class="aside-items" aria-label="Veci v nacenení">${R.items.map(x => `<li class="${x.i === q.cur ? 'on' : ''}"><button type="button" data-act="item" data-i="${x.i}" aria-pressed="${x.i === q.cur}">${thumbHtml(x.item, 'sm')}<span class="t"><b>${U.esc(x.item.name || 'Vec ' + (x.i + 1))}</b><small>${kusy(x.r.totalPieces)}, ${U.duration(x.r.hours * 60)}</small></span><b>${U.money(x.r.priceGross)}</b></button></li>`).join('')}</ul>
        ${R.shared.map(x => `<div class="row between small aside-shared"><span class="muted">${U.esc(x.name)}, raz</span><b>${U.money(x.cost)}</b></div>`).join('')}</div>
        <div class="aside-sel"><span class="muted small">Vybraná vec: ${U.nm(j.name || 'Vec ' + (q.cur + 1))}</span>${kv}</div>`;
    },

    // ---------- Krok 3: Cena ----------
    qMarkup() { return pctOf(this.q.overrides); },
    hero() {
      const R = this.qres, over = R.profit >= -0.004, multi = this.multi;
      const extra = [R.vatRate ? `vrátane DPH ${Math.round(R.vatRate * 100)} %` : '', R.platformFee ? `vrátane poplatku platformy ${U.money(R.platformFee)}` : ''].filter(Boolean).join(', ');
      const stat = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
      const pics = R.items.filter(x => imgSrc(x.item)).slice(0, 5);
      const r = R.items[0].r;
      const main = multi ? `<p>Spolu za ${veci(this.q.items.length)}</p><b class="big">${U.money(R.priceGross)}</b>`
        : `<p>Výsledná cena</p><b class="big">${U.money(r.piecePrice)}<small>za kus</small></b>${R.totalPieces > 1 || R.shared.length ? `<p class="sum">Spolu${R.totalPieces > 1 ? ` za ${U.fmt(R.totalPieces)} ks` : ''} <b>${U.money(R.priceGross)}</b></p>` : ''}`;
      return `<div class="ph-main">${main}${pics.length ? `<div class="ph-pics">${pics.map(x => `<span title="${U.esc(x.item.name || '')}"><img src="${imgSrc(x.item)}" alt=""></span>`).join('')}</div>` : ''}</div>
        <div class="ph-stats"><dl>${stat('Kusov', `${U.fmt(R.totalPieces)} ks, ${U.grams(R.grams)}`)}${stat('Náklad na 1 g', `${perGramText(R.costPerGram) || '0'} €/g`)}${stat('Náklady', U.money(R.cost))}</dl>
          <dl><div class="over ${over ? '' : 'bad'}"><dt>${over ? 'Nad náklady dostaneš' : 'Pod nákladmi si o'}</dt><dd>${U.money(Math.abs(R.profit))}</dd></div>${stat('Vychádza na', `${U.fmt(R.pricePerGram, 2)} €/g`)}</dl>
          ${extra ? `<div class="wide">${extra} (podľa Nastavení)</div>` : ''}</div>`;
    },
    altResult(mode) {
      const q = JSON.parse(JSON.stringify(this.q));
      q.pricing = Object.assign({}, q.pricing, { mode });
      if (q.items.length === 1) q.items[0].ownPricing = false;
      return FM.store.computeQuote(q);
    },
    /** Výsledok pre spoločnú cenu: v nacenení s viacerými vecami len veci bez vlastnej ceny. */
    commonOut(a) {
      const common = a.items.filter(x => !x.item.ownPricing);
      if (!this.multi) {
        const r = a.items[0].r, out = `<b>${U.money(r.piecePrice)} za kus</b>, ${U.fmt(r.pricePerGram, 2)} €/g, navyše ${U.money(r.profit)}`;
        return isManual(this.job) ? `Cenu si zadal ručne v tabuľke nižšie. S ${this.q.pricing.mode === 'perGram' ? 'cenou za gram' : 'prirážkou'} by vyšlo ${out}.` : `Vyjde ${out}`;
      }
      if (!common.length) return '<span class="muted">Všetky veci majú vlastnú cenu.</span>';
      const profit = common.reduce((s, x) => s + x.r.profit, 0);
      return `Platí pre ${common.length} z ${this.q.items.length} vecí, navyše <b>${U.money(profit)}</b>`;
    },
    outMarkup() { return this.commonOut(this.altResult('markup')); },
    outGram() {
      if (!(U.n(this.q.pricing.perGram) > 0)) return '<span class="muted">Zadaj cenu za 1 g.</span>';
      const a = this.altResult('perGram');
      const low = a.items.filter(x => !x.item.ownPricing && x.r.profit < 0);
      const warn = low.length ? `<span class="warn-text">${this.multi ? `Pri ${low.map(x => U.esc(x.item.name || 'Vec ' + (x.i + 1))).join(', ')} by cena nepokryla ani náklady.` : `Pod ${perGramText(low[0].r.costPerGram)} €/g by cena nepokryla ani náklady.`}</span>` : '';
      return this.commonOut(a) + warn;
    },
    cpgInfo() {
      const R = this.qres;
      return this.multi
        ? `Cena sa počíta z hmotnosti výtlačkov (${U.grams(R.grams)}). Tvoj priemerný náklad pri týchto veciach je <b>${perGramText(R.costPerGram)} €/g</b>.`
        : `Cena sa počíta z hmotnosti výtlačku (${U.grams(R.grams)}). Tvoj náklad je <b>${perGramText(R.costPerGram)} €/g</b> – filament, elektrina, stroj, práca aj doplnky.`;
    },
    markupVal() { return `${U.fmt(this.qMarkup())} %`; },
    /** Veci s nákladmi a cenou; cena za kus aj spolu sa dá prepísať priamo v tabuľke. */
    itemsTable() {
      const R = this.qres, items = R.items, n = items.length, multi = this.multi;
      const sumCost = items.reduce((a, x) => a + x.r.cost, 0), sumPrice = items.reduce((a, x) => a + x.r.priceGross, 0);
      const inp = (x, f, v, l) => `<span class="px ${isManual(x.item) && (x.item.pricing.basis === 'total' ? 't' : 'u') === f ? 'on' : ''}"><input data-px="${f}${x.i}" inputmode="decimal" value="${cents(v)}" aria-label="${l}: ${U.esc(x.item.name || 'Vec ' + (x.i + 1))}"><span>${curSign()}</span></span>`;
      const low = items.filter(x => x.r.profit < -0.004);
      return `<div class="table-scroll"><table class="items-table">
        <thead><tr><th style="width:31%">Vec</th><th class="r" style="width:8%">Kusov</th><th class="r" style="width:11%">Náklady</th><th style="width:18%">Cena</th><th class="r" style="width:16%">Za kus</th><th class="r" style="width:16%">Spolu</th></tr></thead>
        <tbody>${items.map(x => {
          const own = x.item.ownPricing, man = isManual(x.item);
          return `<tr class="${own ? 'own' : ''}">
            <th scope="row"><span class="est-row">${thumbHtml(x.item, 'sm')}<span><b>${U.nm(x.item.name || (multi ? 'Vec ' + (x.i + 1) : 'Bez názvu'))}</b><small class="muted">${dosky(x.r.plates)}, ${U.grams(x.r.grams)}</small></span></span></th>
            <td class="r">${U.fmt(x.r.totalPieces)}</td>
            <td class="r muted">${U.money(x.r.cost)}</td>
            <td><span class="price-mode">${man ? 'zadaná ručne' : `${modeText(x.job)}${multi ? (own ? ', vlastná' : ', spoločná') : ''}`}</span>${own
              ? `<button type="button" class="link" data-act="own-off" data-i="${x.i}" aria-label="${multi ? 'Vrátiť spoločnú cenu' : 'Vrátiť prirážku'}: ${U.esc(x.item.name || 'Vec ' + (x.i + 1))}">${multi ? 'Vrátiť spoločnú' : (this.q.pricing.mode === 'perGram' ? 'Vrátiť cenu za gram' : 'Vrátiť prirážku')}</button>`
              : multi ? `<button type="button" class="link" data-act="own" data-i="${x.i}" aria-label="Zmeniť cenu: ${U.esc(x.item.name || 'Vec ' + (x.i + 1))}">Zmeniť</button>` : ''}</td>
            <td>${inp(x, 'u', x.r.piecePrice, 'Cena za kus')}</td>
            <td>${inp(x, 't', x.r.priceGross, 'Cena spolu')}</td>
          </tr>`;
        }).join('')}</tbody>
        ${n > 1 ? `<tfoot><tr><th scope="row">${veci(n)}</th><td class="r">${U.fmt(R.totalPieces)}</td><td class="r">${U.money(sumCost)}</td><td></td><td></td><td class="r">${U.money(sumPrice)}</td></tr></tfoot>` : ''}
      </table></div>
      ${low.length ? `<p class="low-note">${low.map(x => `${U.nm(x.item.name || 'Vec ' + (x.i + 1))} je pod nákladmi o ${U.money(-x.r.profit)}`).join('. ')}.</p>` : ''}`;
    },
    ownPanel() {
      const i = this.ownOpen, it = this.q.items[i];
      if (i === null || !it || !it.ownPricing || isManual(it)) return '';
      const mk = it.pricing.mode !== 'perGram';
      const x = this.qres.items[i];
      return `<div class="own-panel" role="group" aria-label="Vlastná cena pre vec ${U.esc(it.name || String(i + 1))}">
        <div class="row wrap" style="gap:10px">${thumbHtml(it, 'sm')}<span class="grow" style="display:flex;flex-direction:column"><b>Vlastná cena pre: ${U.esc(it.name || 'Vec ' + (i + 1))}</b><span class="muted small">Ostatné veci ostávajú na spoločnej cene.</span></span><button type="button" class="btn" data-act="own-close">Hotovo</button></div>
        <div class="row wrap own-row">
          <fieldset class="seg"><legend>Spôsob</legend>
            <label class="${mk ? 'on' : ''}"><input type="radio" name="own-mode" value="markup" ${mk ? 'checked' : ''}>Prirážka %</label>
            <label class="${mk ? '' : 'on'}"><input type="radio" name="own-mode" value="perGram" ${mk ? '' : 'checked'}>Cena za 1 g</label>
          </fieldset>
          ${mk ? `<label class="field own-val">Prirážka<div class="input-unit"><input class="input" data-own="markupPct" data-num value="${String(pctOf(it.overrides)).replace('.', ',')}"><span>%</span></div></label>`
            : `<label class="field own-val">Cena za 1 g<div class="input-unit"><input class="input" data-own="perGram" data-num value="${nv(it.pricing.perGram)}" placeholder="${perGramText(x.r.costPerGram * 1.4)}"><span>€/g</span></div></label>`}
          <p class="grow own-info" data-live="ownInfo">${this.ownInfo()}</p>
        </div>
        <button type="button" class="link" data-act="own-off" data-i="${i}" style="align-self:flex-start">Použiť spoločnú cenu</button>
      </div>`;
    },
    ownInfo() {
      const x = this.qres.items[this.ownOpen];
      if (!x) return '';
      return `Tvoj náklad je ${perGramText(x.r.costPerGram)} €/g. Vyjde <b>${U.money(x.r.piecePrice)} za kus</b>, ${x.r.profit >= 0 ? 'navyše ' + U.money(x.r.profit) : `<span class="bad-text">pod nákladmi o ${U.money(-x.r.profit)}</span>`}.`;
    },
    costTable() {
      const r = this.qres;
      const total = r.breakdown.reduce((a, b) => a + Math.max(0, b.value), 0) || 1;
      return `<div class="segbar" aria-hidden="true">${r.breakdown.filter(b => b.value > 0.004).map(b => `<i style="width:${(b.value / total * 100).toFixed(2)}%;background:var(--series-${SERIES[b.key]})"></i>`).join('')}</div>
        <table class="cost-table">
          <thead><tr><th style="width:60%">Položka</th><th class="r" style="width:18%">Podiel</th><th class="r" style="width:22%">Suma</th></tr></thead>
          <tbody>${r.breakdown.map(b => {
            const label = b.key === 'material' ? `Filament ${U.grams(r.grams)}` : b.key === 'energy' ? `Elektrina ${U.fmt(r.energyKWh, 2)} kWh` : b.key === 'labor' ? `Práca ${U.fmt(r.laborMin)} min` : b.label;
            return `<tr><td><span class="sw" style="background:var(--series-${SERIES[b.key]})"></span>${U.esc(label)}</td><td class="r muted">${Math.round(Math.max(0, b.value) / total * 100)} %</td><td class="r"><b>${U.money(b.value)}</b></td></tr>`;
          }).join('')}</tbody>
          <tfoot>
            <tr><td><b>Náklady spolu</b></td><td class="r muted">100 %</td><td class="r"><b>${U.money(r.cost)}</b></td></tr>
            <tr><td>Náklad na 1 g výtlačku (${U.money(r.cost)} / ${U.grams(r.grams)})</td><td></td><td class="r"><b>${perGramText(r.costPerGram)} €</b></td></tr>
          </tfoot>
        </table>`;
    },
    warnings() {
      const w = this.qres.warnings.filter(x => x.type !== 'perGram');
      return w.length ? `<div class="warnings">${w.map(x => `<div class="w">${FM.icons.warn}<span>${U.esc(x.text)}</span></div>`).join('')}</div>` : '';
    },
    sharedSec() {
      const q = this.q;
      return `<div class="wiz-sec">
          <div><h3>Za celé nacenenie</h3><p class="muted small">Pripočíta sa raz k súčtu, bez prirážky – napr. balenie pre všetky veci spolu alebo doprava.</p></div>
          <div class="stack tight" data-shared-list>${q.sharedExtras.map((e, i) => this.extraRow(e, i, 'shared')).join('')}</div>
          <div class="row wrap" style="gap:12px">
            <button type="button" class="btn sup-pick-btn ${this.pick && this.pick.scope === 'shared' ? 'on' : ''}" data-act="pick-open" data-scope="shared" aria-expanded="${!!(this.pick && this.pick.scope === 'shared')}">${FM.icons.magnet}Vybrať zo skladu doplnkov</button>
            <button type="button" class="btn dashed" data-act="add-shared">${FM.icons.plus}Pridať položku s cenou ručne</button>
          </div>
          ${this.pickerHtml('shared')}
        </div>`;
    },

    // ---------- Doplnky: riadok a výber zo skladu ----------
    extraRow(e, i, scope) {
      const shared = scope === 'shared', multi = this.multi;
      const attr = shared ? `data-shared="${i}"` : `data-extra="${i}"`;
      const key = shared ? 'data-sx' : 'data-e';
      const del = `<button type="button" class="btn ghost icon" data-act="${shared ? 'del-shared' : 'del-extra'}" data-i="${i}" aria-label="Odstrániť doplnok ${U.esc(e.name || '')}">${FM.icons.trash}</button>`;
      const per = shared ? '' : `<select class="input" data-e="per" aria-label="Ako sa účtuje"><option value="piece" ${e.per === 'piece' ? 'selected' : ''}>na kus</option><option value="job" ${e.per !== 'piece' ? 'selected' : ''}>${multi ? 'raz za túto vec' : 'za zákazku'}</option></select>`;
      if (e.supplyId) {
        const s = FM.store.supply(e.supplyId), unit = e.unit || (s && s.unit) || 'ks', SP = FM.supplies;
        const stock = s ? `<span class="${M.supplyLow(s) ? 'warn-ink' : 'good-ink'}">zo skladu, ${SP.qty(s.remaining, s.unit)}${M.supplyLow(s) ? ', dochádza' : ''}</span>` : '<span class="muted">už nie je v sklade</span>';
        return `<div class="extra-row sup ${shared ? 'shared' : ''}" ${attr}>
          <span class="sup-cell">${SP.icon(s ? s.category : '')}<span><b>${U.esc(e.name)}</b><small>${SP.unitMoney(e.unitPrice)} za ${M.unitShort(unit)}, ${stock}</small></span></span>
          <div class="input-unit"><input class="input" ${key}="qty" data-num inputmode="decimal" value="${nv(e.qty)}" placeholder="0" aria-label="Množstvo: ${U.esc(e.name)}"><span>${M.unitShort(unit)}</span></div>
          ${per}
          <b class="extra-cost" data-live="extraCost" data-arg="${scope}:${i}">${this.extraCost(null, scope + ':' + i)}</b>
          ${del}</div>`;
      }
      if (shared) {
        return `<div class="extra-row man shared" ${attr}>
          <input class="input" data-sx="name" value="${U.esc(e.name)}" placeholder="napr. obálka a balenie" aria-label="Názov doplnku za celé nacenenie">
          <div class="input-unit"><input class="input" data-sx="cost" data-num value="${nv(e.cost)}" placeholder="0" aria-label="Cena doplnku za celé nacenenie"><span>${curSign()}</span></div>
          ${del}</div>`;
      }
      return `<div class="extra-row man" ${attr}>
        <input class="input" data-e="name" value="${U.esc(e.name)}" placeholder="napr. magnety, závitové vložky, krabica" aria-label="Názov doplnku">
        <div class="input-unit"><input class="input" data-e="cost" data-num value="${nv(e.cost)}" placeholder="0" aria-label="Cena doplnku"><span>${curSign()}</span></div>
        ${per}
        <b class="extra-cost" data-live="extraCost" data-arg="${scope}:${i}">${this.extraCost(null, scope + ':' + i)}</b>
        ${del}</div>`;
    },
    extraCost(r, arg) {
      const [scope, i] = String(arg).split(':');
      const e = scope === 'shared' ? this.q.sharedExtras[Number(i)] : this.job.extras[Number(i)];
      if (!e) return '';
      const n = scope !== 'shared' && e.per === 'piece' ? FM.calc.jobPieces(this.job) : 1;
      return U.money(FM.calc.extraCost(e) * n);
    },
    pickerHtml(scope) {
      if (!this.pick || this.pick.scope !== scope) return '';
      const SP = FM.supplies, cats = SP.categories().filter(c => FM.store.supplies().some(s => s.category === c));
      const nSets = SP.sets().length;
      const setsChip = nSets ? `<button type="button" class="chip ${this.pick.cat === SETS ? 'on' : ''}" data-act="pick-cat" data-cat="${SETS}" aria-pressed="${this.pick.cat === SETS}">Zostavy (${nSets})</button>` : '';
      return `<div class="sup-picker" role="dialog" aria-label="Vybrať zo skladu doplnkov">
          <div class="row" style="gap:8px"><div class="search grow">${FM.icons.search}<input class="input" data-pick-q value="${U.esc(this.pick.q)}" placeholder="Hľadať názov, kód alebo veľkosť, napr. magnet 6 × 3" aria-label="Hľadať v sklade doplnkov"></div><button type="button" class="btn" data-act="pick-close">Hotovo</button></div>
          ${cats.length > 1 ? `<div class="chips" role="group" aria-label="Kategória">${[''].concat(cats).map(c => `<button type="button" class="chip ${this.pick.cat === c ? 'on' : ''}" data-act="pick-cat" data-cat="${U.esc(c)}" aria-pressed="${this.pick.cat === c}">${c ? U.esc(c) : 'Všetko'}</button>`).join('')}${setsChip}</div>` : setsChip ? `<div class="chips">${setsChip}</div>` : ''}
          <ul class="sup-pick-list" data-live="pickList">${this.pickList()}</ul>
          <div class="row between wrap small muted" style="gap:8px"><span>${this.pick.cat === SETS ? 'Pridajú sa všetky doplnky zo zostavy' : scope === 'shared' ? 'Pridá sa 1 kus za celé nacenenie' : 'Pridá sa 1 kus na kus'} – množstvo zmeníš v riadku.</span><button type="button" class="link" data-act="pick-new">Nemáš ho v sklade? Nový doplnok</button></div>
        </div>`;
    },
    pickList() {
      if (!this.pick) return '';
      const SP = FM.supplies, all = FM.store.supplies(), cats = SP.categories();
      if (!all.length) return `<li class="sup-pick-empty">Sklad doplnkov je prázdny. Zapíš, čo si kúpil – magnety, lepidlo, svetlá… a vyberieš ich tu.</li>`;
      const q = this.pick.q.trim(), scope = this.pick.scope;
      // zostavy: vo vlastnej záložke všetky, pri hľadaní tie, ktorých názov sedí
      const groups = SP.sets().filter(x => (this.pick.cat === SETS ? M.matches([x.name, SP.setText(x)], q) : !!q && !this.pick.cat && M.matches([x.name], q)));
      const setRows = groups.map(x => `<li class="set">${`<span class="sup-ic" aria-hidden="true">${FM.icons.list}</span>`}<span class="t"><b>${U.esc(x.name || 'Zostava')}</b><small>${U.esc(SP.setText(x))}</small></span><span class="p">${U.money(SP.setPrice(x))}</span><button type="button" class="btn sm" data-act="pick-set" data-id="${U.esc(x.id)}">${FM.icons.plus}Pridať</button></li>`).join('');
      if (this.pick.cat === SETS) return setRows || '<li class="sup-pick-empty">Takú zostavu nemáš.</li>';
      const list = all.filter(x => (!this.pick.cat || x.category === this.pick.cat) && M.matches([x.name, x.variant, x.code, x.category], q))
        .sort((a, b) => (cats.indexOf(a.category) - cats.indexOf(b.category)) || String(a.name).localeCompare(String(b.name), 'sk') || String(a.variant || '').localeCompare(String(b.variant || ''), 'sk', { numeric: true }));
      if (!list.length) return setRows || '<li class="sup-pick-empty">Nič sa nenašlo.</li>';
      const have = new Set((scope === 'shared' ? this.q.sharedExtras : this.job.extras).filter(e => e.supplyId).map(e => e.supplyId));
      return setRows + list.map(s => `<li class="${have.has(s.id) ? 'added' : ''}">${SP.icon(s.category)}<span class="t"><b>${U.esc(M.supplyTitle(s))}</b><small>${s.code ? `<span class="sup-code">${U.esc(s.code)}</span> · ` : ''}na sklade ${SP.qty(s.remaining, s.unit)}${M.supplyLow(s) ? ' <span class="badge warn">dochádza</span>' : ''}</small></span><span class="p">${U.n(s.unitPrice) > 0 ? SP.unitMoney(s.unitPrice) + '/' + M.unitShort(s.unit) : '<span class="muted">bez ceny</span>'}</span>${have.has(s.id) ? `<span class="badge good">${FM.icons.check}Pridané</span>` : `<button type="button" class="btn sm" data-act="pick-add" data-id="${s.id}">Pridať</button>`}</li>`).join('');
    },
    /** Zostava: všetky jej doplnky naraz. Čo už v zozname je, tomu sa pripočíta množstvo. */
    addSet(id, scope) {
      const set = FM.supplies.sets().find(x => x.id === id);
      if (!set) return;
      const list = scope === 'shared' ? this.q.sharedExtras : this.job.extras;
      let n = 0, missing = 0;
      FM.supplies.setItems(set).forEach(({ i, s }) => {
        if (!s) { missing++; return; }
        const per = scope === 'shared' || i.per === 'job' ? 'job' : 'piece';
        const have = list.find(e => e.supplyId === s.id && (scope === 'shared' || (e.per === 'piece' ? 'piece' : 'job') === per));
        const e = have || supplyExtra(s, per);
        e.qty = Math.round(((have ? U.n(have.qty) : 0) + U.n(i.qty)) * 1000) / 1000;
        e.cost = round4(e.qty * U.n(e.unitPrice));
        if (!have) list.push(e);
        n++;
      });
      this.render(this.root);
      U.toast(n ? `Pridaná zostava ${set.name || ''}`.trim() : 'Zostava je prázdna', `${n} ${U.plural(n, 'doplnok', 'doplnky', 'doplnkov')}${missing ? ` · ${missing} už v sklade nie je` : ''}`, n ? 'good' : 'bad');
    },
    addSupply(s, scope) {
      if (!s) return;
      if (scope === 'shared') this.q.sharedExtras.push(supplyExtra(s, 'job'));
      else this.job.extras.push(supplyExtra(s, 'piece'));
      this.render(this.root);
      const sel = scope === 'shared' ? '[data-shared-list] .extra-row:last-child [data-sx="qty"]' : '[data-extras] .extra-row:last-child [data-e="qty"]';
      const inp = this.root.querySelector(sel); if (inp) { inp.focus(); inp.select(); }
    },

    step3() {
      const q = this.q, s = settings(), multi = this.multi;
      const mk = q.pricing.mode !== 'perGram', pct = this.qMarkup();
      const ov = q.overrides.failurePct;
      const st = this.editing ? this.editing.status : 'quote';
      return `
        <h2 class="wiz-h">Koľko to bude stáť?</h2>
        <div class="price-hero" data-live="hero">${this.hero()}</div>
        <div class="price-mode-sec">
          <div><h3>${multi ? 'Spoločná cena pre všetky veci' : 'Ako určiť cenu'}</h3>${multi ? '<p class="muted small">Platí pre každú vec, pri ktorej ju nezmeníš v tabuľke nižšie.</p>' : ''}</div>
          <div class="switch" role="radiogroup" aria-label="Ako určiť cenu">
            <label class="${mk ? 'on' : ''}"><input type="radio" name="pricing-mode" value="markup" ${mk ? 'checked' : ''}>Prirážka k nákladom</label>
            <label class="${mk ? '' : 'on'}"><input type="radio" name="pricing-mode" value="perGram" ${mk ? '' : 'checked'}>Cena za 1 gram</label></div>
          ${mk ? `<p class="muted small">K nákladom pripočítaš percentá, napr. na opotrebenie a tvoj čas. 0 % znamená len náklady.</p>
            <div class="markup"><label class="range-label" for="calc-markup"><span>Prirážka</span><b data-live="markupVal">${this.markupVal()}</b></label>
            <input id="calc-markup" type="range" min="0" max="150" step="5" value="${pct}" data-j="ov.markupPct" data-num>
            <div class="chips" role="group" aria-label="Rýchla voľba prirážky">${[0, 20, 40, 60, 100].map(v => `<button type="button" class="chip ${v === pct ? 'on' : ''}" data-act="markup" data-v="${v}" aria-pressed="${v === pct}">${v === 0 ? '0 %, len náklady' : v + ' %'}</button>`).join('')}</div></div>
            <p class="mode-out" data-live="outMarkup">${this.outMarkup()}</p>`
          : `<p class="muted small" data-live="cpgInfo">${this.cpgInfo()}</p>
            <label class="field" style="max-width:220px">Cena za 1 g<div class="input-unit"><input class="input" data-j="pricing.perGram" data-num value="${nv(q.pricing.perGram)}" placeholder="${perGramText(this.qres.costPerGram * 1.4)}"><span>€/g</span></div></label>
            <p class="mode-out" data-live="outGram">${this.outGram()}</p>`}
        </div>
        <div class="wiz-sec"><div><h3>Veci v nacenení</h3><p class="muted small">Cenu za kus alebo spolu môžeš prepísať ručne priamo v tabuľke. Zvyšok sa prepočíta.</p></div><div data-live="itemsTable">${this.itemsTable()}</div>${multi ? this.ownPanel() : ''}</div>
        ${this.canMulti() ? this.sharedSec() : ''}
        <div class="row wrap" style="gap:14px;align-items:flex-end">
          <label class="field" style="width:200px">Rezerva na zlyhanie<div class="input-unit"><input class="input" data-j="ov.failurePct" data-num value="${ov === undefined ? '' : String(ov).replace('.', ',')}" placeholder="${U.fmt(s.failurePct)}"><span>%</span></div></label>
          <p class="muted small grow" style="margin:0 0 8px">${multi ? 'Platí pre všetky veci v tomto nacenení. Predvolená hodnota je z Nastavení.' : 'Rezerva pokryje občasnú pokazenú tlač. Predvolená hodnota je z Nastavení, tu ju meníš len pre tento odhad.'}</p>
        </div>
        <div class="wiz-sec"><h3>${multi ? 'Z čoho sú náklady (všetky veci spolu)' : 'Z čoho sú náklady'}</h3><div data-live="costTable">${this.costTable()}</div></div>
        <div data-live="warnings">${this.warnings()}</div>
        <div class="wiz-foot">
          <button type="button" class="btn lg" data-act="prev">Späť</button><span class="grow"></span>
          <button type="button" class="btn lg" data-act="preview">Náhľad odhadu</button>
          ${FM.OFFLINE ? `<button type="button" class="btn primary lg" data-act="save-estimate">${this.editing ? 'Uložiť zmeny' : 'Uložiť odhad'}</button>` : `<label class="field inline save-as">Uložiť ako<select class="input" data-save-as>
            <option value="quote" ${st === 'quote' ? 'selected' : ''}>Odhad</option>
            <option value="planned" ${st === 'planned' ? 'selected' : ''}>Plánovaná tlač</option>
            <option value="done" ${st === 'done' ? 'selected' : ''}>Vytlačené</option>
            <option value="failed" ${st === 'failed' ? 'selected' : ''}>Zlyhalo</option></select></label>
          <button type="button" class="btn primary lg" data-act="save">${this.editing ? 'Uložiť zmeny' : 'Uložiť'}</button>`}
          ${multi && !FM.OFFLINE ? '<p class="muted small save-note">Odhad sa uloží ako jedno nacenenie. Pri Plánovanej tlači, Vytlačené a Zlyhalo sa každá vec zapíše do Histórie samostatne.</p>' : ''}
        </div>`;
    },

    estAside() {
      return `<div class="panel">${estimateMini(this.q, this.qres)}</div>
        <div class="row" style="gap:10px"><button type="button" class="btn grow" data-act="preview">Zobraziť odhad</button><button type="button" class="btn grow" data-act="copy">${FM.icons.copy}Kopírovať text</button></div>
        <p class="muted small" style="margin:0">${FM.OFFLINE ? 'Uložený odhad nájdeš v Zozname 3D návrhov. Do Filamentára v počítači ho preneseš cez „Exportovať zmeny“.' : this.multi ? 'Uložené nacenenie nájdeš v Zozname 3D návrhov ako jeden riadok so všetkými vecami.' : 'Uložený odhad nájdeš v Zozname 3D návrhov, kde ho kedykoľvek znova otvoríš.'}</p>`;
    },

    // ---------- Náhľad odhadu ----------
    paper() { return estimateHtml(this.q, this.qres); },
    previewHtml() {
      const q = this.q, e = q.estimate;
      const author = e.author !== undefined && e.author !== null ? e.author : (settings().estimateAuthor || '');
      return `<div class="est-view">
        <div class="est-top">
          <div><button type="button" class="btn ghost" data-act="step" data-to="3">${FM.icons.back || ''}Späť na cenu</button><h2 class="wiz-h">Náhľad odhadu</h2><p class="muted">${this.multi ? 'Všetky veci na jednom odhade' : 'Takto ho uvidí ten, komu ho pošleš'} – na papieri, v PDF aj ako text do správy.</p></div>
          <div class="row" style="gap:10px"><button type="button" class="btn" data-act="copy">${FM.icons.copy}Kopírovať text</button><button type="button" class="btn primary" data-act="print">${FM.icons.print}Vytlačiť alebo uložiť PDF</button></div>
        </div>
        <div class="est-body">
          <div class="est-desk" data-live="paper">${this.paper()}</div>
          <aside class="panel est-opts" aria-label="Čo bude na odhade">
            <h3>Čo bude na odhade</h3>
            <fieldset><legend>Zobraziť</legend>
              ${[['showImage', this.multi ? 'Obrázok pri každej veci' : 'Obrázok'], ['showMaterials', 'Materiál a farby'], ['showTime', 'Čas tlače'], ['showExtras', 'Doplnky (napr. magnety)']].map(([k, l]) => `<label class="check"><input type="checkbox" data-est="${k}" ${e[k] ? 'checked' : ''}>${l}</label>`).join('')}
            </fieldset>
            <label class="field">Pre koho<input class="input" data-j="forWhom" value="${U.esc(q.forWhom)}" placeholder="nepovinné"></label>
            <label class="field">Tvoje meno<input class="input" data-j="est.author" value="${U.esc(author)}" placeholder="nepovinné"></label>
            <label class="field">Poznámka<textarea class="input" rows="3" data-j="notes" placeholder="napr. kedy a kde si to prevezmeš">${U.esc(q.notes)}</textarea></label>
            <p class="note small" style="margin:0">Na konci je vždy veta, že ide o približný odhad.</p>
            <button type="button" class="btn primary lg" data-act="save-estimate">${this.editing && this.editing.status === 'quote' ? 'Uložiť zmeny' : 'Uložiť odhad'}</button><span class="muted small">Nájdeš ho v Zozname 3D návrhov.</span>
          </aside>
        </div>
      </div>`;
    },

    // ---------- Udalosti ----------
    bind() {
      const root = this.root, q = this.q;
      // udalosti na obsahu, ktorý sa pri prekreslení vytvorí nanovo (root ostáva – inak by sa zdvojovali)
      const host = root.firstElementChild;
      const set = (t) => {
        const j = this.job;
        const k = t.dataset.j;
        const v = t.dataset.num !== undefined ? U.n(t.value) : t.value;
        if (k === 'th' || k === 'tm') {
          const box = root.querySelector('[data-card]');
          const h = U.n(box.querySelector('[data-j="th"]').value), m = U.n(box.querySelector('[data-j="tm"]').value);
          j.timeMin = Math.max(0, h * 60 + m);
        } else if (k === 'ov.markupPct' || k === 'ov.failurePct') {
          const key = k.slice(3);
          if (t.value === '') delete q.overrides[key]; else q.overrides[key] = v;
          if (key === 'markupPct') { q.pricing.mode = 'markup'; this.dropManual(); }
        } else if (k.startsWith('ov.')) {
          const key = k.slice(3);
          if (t.value === '') delete j.overrides[key]; else j.overrides[key] = v;
        } else if (k === 'pricing.perGram') { q.pricing.perGram = v; q.pricing.mode = 'perGram'; this.dropManual(); }
        else if (k === 'est.author') { q.estimate.author = t.value; this.saveAuthor(t.value); }
        else if (k === 'forWhom' || k === 'title' || k === 'notes') q[k] = t.value;
        else if (k === 'pieces' || k === 'quantity') j[k] = Math.max(1, Math.round(v || 1));
        else if (k === 'startAt') j.startAt = t.value ? new Date(t.value).toISOString() : null;
        else if (k === 'energyKWh') j.energyKWh = v || null;
        else j[k] = v;
      };

      host.addEventListener('input', e => {
        const t = e.target, j = this.job;
        if (t.dataset.j) {
          set(t);
          if (t.dataset.j === 'ov.markupPct') root.querySelectorAll('[data-act="markup"]').forEach(b => { const on = U.n(b.dataset.v) === this.qMarkup(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
          this.refresh(); return;
        }
        if (t.dataset.px) {
          // cena prepísaná v tabuľke: platí tá, ktorú si zadal (za kus alebo spolu), druhá sa dopočíta
          const it = q.items[Number(t.dataset.px.slice(1))];
          if (!it) return;
          // prázdne políčko = späť na spoločnú cenu
          it.ownPricing = !!t.value.trim();
          it.pricing = it.ownPricing ? { mode: 'manual', manual: priceIn(t.value), basis: t.dataset.px[0] === 't' ? 'total' : 'piece' } : { mode: 'markup' };
          this.refresh(); return;
        }
        if (t.dataset.own) {
          const it = q.items[this.ownOpen];
          if (!it) return;
          if (t.dataset.own === 'markupPct') { if (t.value === '') delete it.overrides.markupPct; else it.overrides.markupPct = U.n(t.value); it.pricing.mode = 'markup'; }
          else { it.pricing.perGram = U.n(t.value); it.pricing.mode = 'perGram'; }
          this.refresh(); return;
        }
        const row = t.closest('[data-fil]'), ex = t.closest('[data-extra]'), sx = t.closest('[data-shared]');
        if (row && t.dataset.f && t.dataset.f !== 'spoolId') {
          const f = j.filaments[Number(row.dataset.fil)];
          f[t.dataset.f] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
          if (t.dataset.f === 'colorHex') { const sw = row.querySelector('.fil-spool'); if (sw) sw.innerHTML = this.filSpool(f); }
          this.refresh();
        } else if (ex && t.dataset.e) {
          const x = j.extras[Number(ex.dataset.extra)];
          x[t.dataset.e] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
          if (t.dataset.e === 'qty') x.cost = round4(U.n(x.qty) * U.n(x.unitPrice));
          this.refresh();
        } else if (sx && t.dataset.sx) {
          const x = q.sharedExtras[Number(sx.dataset.shared)];
          x[t.dataset.sx] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
          if (t.dataset.sx === 'qty') x.cost = round4(U.n(x.qty) * U.n(x.unitPrice));
          this.refresh();
        } else if (t.matches('[data-pick-q]') && this.pick) {
          this.pick.q = t.value;
          const l = root.querySelector('[data-live="pickList"]'); if (l) l.innerHTML = this.pickList();
        }
      });

      host.addEventListener('change', e => {
        const t = e.target, j = this.job;
        if (t.dataset.f === 'spoolId') {
          const f = j.filaments[Number(t.closest('[data-fil]').dataset.fil)];
          f.spoolId = t.value;
          const s = FM.store.spool(t.value);
          if (s) { f.material = s.material; f.colorHex = s.colorHex; }
          this.render(root); return;
        }
        if (t.dataset.f === 'material' || (t.closest('[data-extra]') && t.tagName === 'SELECT')) {
          if (t.dataset.f === 'material') j.filaments[Number(t.closest('[data-fil]').dataset.fil)].material = t.value;
          else j.extras[Number(t.closest('[data-extra]').dataset.extra)].per = t.value;
          this.refresh(); return;
        }
        if (t.dataset.j === 'printerId') { j.printerId = t.value; this.refresh(); return; }
        if (t.name === 'energy-mode') { j.energyMode = t.value; this.render(root); return; }
        if (t.name === 'pricing-mode') {
          q.pricing.mode = t.value; this.dropManual();
          if (t.value === 'perGram' && !(U.n(q.pricing.perGram) > 0)) q.pricing.perGram = Math.ceil(this.qres.costPerGram * 1.4 * 100) / 100 || 0.15;
          this.render(root); return;
        }
        if (t.name === 'own-mode') {
          const it = q.items[this.ownOpen];
          if (!it) return;
          it.pricing.mode = t.value;
          const x = this.qres.items[this.ownOpen];
          if (t.value === 'perGram' && !(U.n(it.pricing.perGram) > 0)) it.pricing.perGram = Math.ceil(x.r.costPerGram * 1.4 * 100) / 100 || 0.15;
          this.render(root);
          const inp = root.querySelector('[data-own]'); if (inp) inp.focus();
          return;
        }
        if (t.dataset.est) { q.estimate[t.dataset.est] = t.checked; this.refresh(); return; }
        if (t.matches('[data-photo-input]')) { const files = [...t.files]; t.value = ''; this.addPhotos(files); }
      });

      // klik do ceny označí celé číslo, Enter ju potvrdí
      let picked = null;
      host.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.px && !this._keepSel) { e.target.select(); picked = e.target; } });
      host.addEventListener('mouseup', e => { if (picked && e.target === picked) e.preventDefault(); picked = null; });
      // po opustení políčka sa suma ukáže na dve desatinné miesta – až keď sa kurzor presunie ďalej
      host.addEventListener('focusout', e => {
        if (this._swap || !e.target.dataset || !e.target.dataset.px) return;
        setTimeout(() => { if (this.root && this.root.contains(host)) this.refresh(); }, 0);
      });
      host.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.px) e.target.blur(); });
      host.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (!b || !host.contains(b)) return;
        const act = b.dataset.act, j = this.job, i = Number(b.dataset.i);
        if (act === 'next') this.go(this.step + 1);
        else if (act === 'prev') this.go(this.step - 1);
        else if (act === 'step') this.go(Number(b.dataset.to));
        else if (act === 'preview') this.go('preview');
        else if (act === 'item') this.selectItem(i);
        else if (act === 'next-item') { this.selectItem(q.cur + 1); const v = document.getElementById('view'); if (v) v.scrollTop = 0; }
        else if (act === 'add-item') this.addItem();
        else if (act === 'del-item') this.removeItem(i);
        else if (act === 'bump') {
          const k = b.dataset.k;
          j[k] = Math.max(1, Math.round(U.n(j[k]) || 1) + Number(b.dataset.d));
          const inp = root.querySelector(`[data-j="${k}"]`); if (inp) inp.value = j[k];
          this.refresh();
        } else if (act === 'add-fil') { j.filaments.push({ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }); this.render(root); }
        else if (act === 'del-fil') { j.filaments.splice(i, 1); this.render(root); }
        else if (act === 'add-extra') { j.extras.push({ name: '', cost: 0, per: 'piece' }); this.render(root); const last = root.querySelector('[data-extras] .extra-row:last-child input'); if (last) last.focus(); }
        else if (act === 'del-extra') { j.extras.splice(i, 1); this.render(root); }
        else if (act === 'recent-extra') {
          const sup = b.dataset.supply && FM.store.supply(b.dataset.supply);
          if (sup) j.extras.push(Object.assign(supplyExtra(sup, b.dataset.per), { qty: U.n(b.dataset.qty) || 1, cost: round4((U.n(b.dataset.qty) || 1) * U.n(sup.unitPrice)) }));
          else j.extras.push({ name: b.dataset.name, cost: U.n(b.dataset.cost), per: b.dataset.per });
          this.render(root);
        }
        else if (act === 'pick-open') {
          const sc = b.dataset.scope;
          this.pick = this.pick && this.pick.scope === sc ? null : { scope: sc, q: '', cat: '' };
          this.render(root);
          const qi = root.querySelector('[data-pick-q]'); if (qi) qi.focus();
        }
        else if (act === 'pick-close') { this.pick = null; this.render(root); }
        else if (act === 'pick-cat') { this.pick.cat = b.dataset.cat; this.render(root); const qi = root.querySelector('[data-pick-q]'); if (qi) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); } }
        else if (act === 'pick-set') this.addSet(b.dataset.id, this.pick ? this.pick.scope : 'item');
        else if (act === 'save-set') FM.views.supplies.editSet(null, j.extras.filter(e => e.supplyId && U.n(e.qty) > 0).map(e => ({ supplyId: e.supplyId, qty: e.qty, per: e.per === 'piece' ? 'piece' : 'job' })), () => this.render(this.root));
        else if (act === 'pick-add') this.addSupply(FM.store.supply(b.dataset.id), this.pick ? this.pick.scope : 'item');
        else if (act === 'pick-new') {
          const scope = this.pick ? this.pick.scope : 'item', name = this.pick ? this.pick.q.trim() : '';
          FM.views.supplies.onSaved = sup => this.addSupply(sup, scope);
          FM.views.supplies.edit(null, { name: name ? name.charAt(0).toUpperCase() + name.slice(1) : '', category: (this.pick && this.pick.cat !== SETS && this.pick.cat) || 'Iné' });
        }
        else if (act === 'add-shared') { q.sharedExtras.push({ name: '', cost: 0 }); this.render(root); const last = root.querySelector('[data-shared-list] .extra-row:last-child input'); if (last) last.focus(); }
        else if (act === 'del-shared') { q.sharedExtras.splice(i, 1); this.render(root); }
        else if (act === 'show-purge') { this.showPurge = true; this.render(root); const p = root.querySelector('[data-j="purgeG"]'); if (p) p.focus(); }
        else if (act === 'rate-edit') { this.showRate = true; this.render(root); const p = root.querySelector('[data-j="ov.laborRate"]'); if (p) p.focus(); }
        else if (act === 'markup') {
          q.overrides.markupPct = Number(b.dataset.v); q.pricing.mode = 'markup'; this.dropManual();
          this.render(root);
        } else if (act === 'own') {
          const it = q.items[i];
          if (!it) return;
          if (!it.ownPricing || isManual(it)) {
            it.ownPricing = true;
            it.pricing = Object.assign({}, q.pricing);
            if (has(q.overrides.markupPct)) it.overrides.markupPct = q.overrides.markupPct; else delete it.overrides.markupPct;
          }
          this.ownOpen = i; this.render(root);
          const inp = root.querySelector('[data-own]'); if (inp) inp.focus();
        } else if (act === 'own-off') {
          const it = q.items[i];
          if (it) { it.ownPricing = false; it.pricing = { mode: 'markup' }; delete it.overrides.markupPct; }
          if (this.ownOpen === i) this.ownOpen = null;
          this.render(root);
        } else if (act === 'own-close') { this.ownOpen = null; this.render(root); }
        else if (act === 'pick-file') this.pickSlicerFile(this.canMulti());
        else if (act === 'replace-file') this.pickSlicerFile(false);
        else if (act === 'add-photo') { const inp = root.querySelector('[data-photo-input]'); if (inp) inp.click(); }
        else if (act === 'img-main') { j.mainImage = b.dataset.id; updateThumb(j).then(() => this.render(root)); }
        else if (act === 'img-del') {
          j.images = j.images.filter(im => im.id !== b.dataset.id);
          if (j.mainImage === b.dataset.id) j.mainImage = j.images[0] ? j.images[0].id : null;
          updateThumb(j).then(() => this.render(root));
        } else if (act === 'plate') { const pm = this.plateMap[j.key]; if (pm) this.applyPlate(pm.plates[i]); }
        else if (act === 'plate-item') this.plateAsItem(i);
        else if (act === 'copy') this.copyText();
        else if (act === 'print') printEstimate(q, this.qres);
        else if (act === 'save') { const sel = root.querySelector('[data-save-as]'); this.save(sel ? sel.value : 'quote'); }
        else if (act === 'save-estimate') this.save('quote');
      });

      // pretiahnutie súborov zo slicera alebo obrázkov (krok 1)
      const dz = root.querySelector('[data-card]');
      if (dz && this.step === 1) {
        dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
        dz.addEventListener('dragleave', e => { if (!dz.contains(e.relatedTarget)) dz.classList.remove('over'); });
        dz.addEventListener('drop', async e => {
          e.preventDefault(); e.stopPropagation(); dz.classList.remove('over');
          const files = [...(e.dataTransfer && e.dataTransfer.files || [])];
          const imgs = files.filter(f => /^image\//.test(f.type));
          const slices = files.filter(f => /\.(3mf|gcode|gco|g)$/i.test(f.name));
          if (slices.length) await this.importFiles(slices);
          if (imgs.length) this.addPhotos(imgs);
          if (!slices.length && !imgs.length && files.length) U.toast('Tento súbor nepoznám', 'Pretiahni sem .gcode.3mf, .3mf, .gcode alebo obrázok.', 'bad');
        });
      }
    },

    /** Pri jednej veci nová prirážka alebo cena za gram nahradí ručne zadanú cenu. */
    dropManual() {
      if (this.multi || !isManual(this.job)) return;
      this.job.ownPricing = false; this.job.pricing = { mode: 'markup' };
    },

    saveAuthor: U.debounce(v => { FM.store.setSettings({ estimateAuthor: v }).catch(() => {}); }, 600),

    onPaste(e) {
      const items = [...((e.clipboardData && e.clipboardData.items) || [])].filter(it => it.kind === 'file' && /^image\//.test(it.type));
      if (!items.length) return;
      e.preventDefault();
      this.addPhotos(items.map(it => it.getAsFile()).filter(Boolean));
    },

    async addPhotos(files) {
      const j = this.job;
      let added = 0;
      for (const file of files) {
        if (j.images.length >= MAX_IMAGES) { U.toast('Najviac 8 obrázkov', 'Niektorý odstráň a pridaj nový.', 'bad'); break; }
        const src = await readFile(file);
        const small = src ? await shrinkJpeg(src, 1024, 0.85) : null;
        if (!small) { U.toast('Obrázok sa nepodarilo načítať', file.name || '', 'bad'); continue; }
        const img = { id: U.uid(), src: small, kind: 'photo' };
        j.images.push(img);
        if (!j.mainImage) j.mainImage = img.id;
        added++;
      }
      if (!added) return;
      await updateThumb(j);
      if (this.root && document.body.contains(this.root)) this.render(this.root);
      U.toast(added > 1 ? `Pridané obrázky: ${added}` : 'Obrázok pridaný', this.multi ? `K veci ${j.name || this.q.cur + 1}. Hlavný obrázok vyberieš kliknutím na náhľad.` : 'Ktorý bude hlavný, vyberieš kliknutím na náhľad v kroku Model.', 'good');
    },

    /** Výber súborov: viac naraz = každý súbor samostatná vec; „Iný súbor“ = len jeden, nahradí súbor vybranej veci. */
    async pickSlicerFile(multi) {
      const res = await window.api.openFile({ title: multi ? 'Vyber súbory zo slicera alebo obrázok' : 'Vyber súbor zo slicera alebo obrázok', multi: !!multi, filters: [{ name: 'Súbory zo slicera a obrázky', extensions: ['3mf', 'gcode', 'gco', 'g', 'png', 'jpg', 'jpeg', 'webp'] }] });
      if (!res) return;
      const list = Array.isArray(res) ? res : [res];
      const isImg = f => /\.(png|jpe?g|webp)$/i.test(f.name);
      const imgs = list.filter(isImg).map(f => new File([f.data], f.name, { type: /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg' }));
      const slices = list.filter(f => !isImg(f));
      if (slices.length) {
        if (multi) await this.importFiles(slices);
        else await this.importBytes(slices[0].name, slices[0].data);
      }
      if (imgs.length) this.addPhotos(imgs);
    },

    /** Viac súborov naraz: prvý do prázdnej vybranej veci, každý ďalší ako nová vec. */
    async importFiles(files) {
      if (!this.q) this.q = blankQuote();
      const multiOk = this.canMulti();
      let added = 0, done = 0;
      for (let k = 0; k < files.length; k++) {
        const f = files[k];
        let isNew = false;
        if (this.hasData(this.job)) {
          if (!multiOk) { if (k > 0) break; }
          else { if (!this.addItem(true)) break; isNew = true; }
        }
        const data = f.data || new Uint8Array(await f.arrayBuffer());
        const ok = await this.importBytes(f.name, data, { quiet: files.length > 1 || isNew, noRender: true });
        if (ok) { done++; if (isNew) added++; }
        else if (isNew) { this.q.items.splice(this.q.cur, 1); this.q.cur = this.q.items.length - 1; }
      }
      if (files.length > 1 && done) U.toast(`Načítané súbory: ${done}`, `V nacenení ${U.plural(this.q.items.length, 'je', 'sú', 'je')} ${veci(this.q.items.length)}. Každú skontroluj v kroku Materiál a čas.`, 'good');
      else if (added) U.toast('Pridaná ďalšia vec', `${this.job.name || files[0].name} · ${U.duration(this.job.timeMin)}`, 'good');
      this.redraw();
    },

    redraw() { if (FM.views.calculator === this && this.root && document.body.contains(this.root)) FM.rerender(); },

    async importBytes(name, bytes, opts) {
      if (!this.q) { this.q = blankQuote(); this.step = 1; }
      const quiet = opts && opts.quiet;
      const j = this.job;
      try {
        if (/\.3mf$/i.test(name)) {
          const r = await FM.parsers.parse3mf(bytes);
          if (!r.sliced) { U.toast('Súbor nie je narezaný', `${name}: ${r.message}`, 'bad'); return false; }
          j.name = j.name || r.projectName || cleanName(name);
          j.source = '3mf'; j.fileName = name;
          for (const p of r.plates) if (p.thumbnail) { const full = U.bytesToDataUrl(p.thumbnail); p.thumbUrl = await U.shrinkImage(full, 512); }
          this.plateMap[j.key] = { plates: r.plates, index: r.plates[0].index };
          await this.applyPlate(r.plates[0], j);
          if (!quiet) U.toast('Súbor načítaný', `${r.plates.length > 1 ? dosky(r.plates.length) + ' · ' : ''}${U.duration(r.plates[0].timeS / 60)} · ${U.grams(r.plates[0].weightG)}`, 'good');
        } else {
          const dec = new TextDecoder();
          if (!this.importGcode(name, dec.decode(bytes.subarray(0, 600000)), bytes.length > 600000 ? dec.decode(bytes.subarray(bytes.length - 300000)) : '', quiet)) return false;
        }
      } catch (e) { U.toast('Súbor sa nepodarilo prečítať', `${name}: ${e.message}`, 'bad'); return false; }
      if (!(opts && opts.noRender)) this.redraw();
      return true;
    },

    importGcode(name, head, tail, quiet) {
      const j = this.job;
      const r = FM.parsers.parseGcodeText(head, tail);
      if (!r.timeS && !r.weightG) { U.toast('V G-kóde chýbajú údaje', `${name}: nenašiel som odhad času ani spotreby filamentu.`, 'bad'); return false; }
      delete this.plateMap[j.key];
      j.name = j.name || cleanName(name);
      j.source = 'gcode'; j.fileName = name;
      this.applyPlate({ index: 1, timeS: r.timeS, weightG: r.weightG, filaments: r.filaments }, j);
      if (!quiet) U.toast('G-kód načítaný', `${r.slicer ? r.slicer + ' · ' : ''}${U.duration(r.timeS / 60)} · ${U.grams(r.weightG)}`, 'good');
      return true;
    },

    async applyPlate(pl, target) {
      const j = target || this.job;
      const pm = this.plateMap[j.key];
      if (pm) pm.index = pl.index;
      j.timeMin = Math.round(pl.timeS / 60);
      if (pl.thumbUrl) {
        const fileImg = j.images.find(i => i.kind === 'file');
        if (fileImg) fileImg.src = pl.thumbUrl;
        else { const im = { id: U.uid(), src: pl.thumbUrl, kind: 'file' }; j.images.unshift(im); if (!j.mainImage || !j.images.some(i => i.id === j.mainImage && i.kind === 'photo')) j.mainImage = im.id; }
        await updateThumb(j);
      }
      const used = new Set();
      j.filaments = (pl.filaments.length ? pl.filaments : [{ type: 'PLA', color: '#8E9196', usedG: pl.weightG }]).map(f => {
        const s = matchSpool(f.type, f.color, used);
        if (s) used.add(s.id);
        return { spoolId: s ? s.id : '', material: M.materialBase(f.type), colorHex: f.color, grams: Math.round(f.usedG * 100) / 100 };
      });
      j.purgeG = 0;
      if (!target) this.redraw();
    },

    /** Ďalšia doska zo súboru vybranej veci ako samostatná vec. */
    async plateAsItem(pi) {
      const src = this.job, pm = this.plateMap[src.key];
      const pl = pm && pm.plates[pi];
      if (!pl) return;
      const base = (src.name || cleanName(src.fileName || '')).replace(/ – doska \d+$/, '');
      if (!this.addItem(true)) return;
      const it = this.job;
      Object.assign(it, { name: `${base} – doska ${pl.index}`, source: src.source, fileName: src.fileName, printerId: src.printerId });
      this.plateMap[it.key] = { plates: pm.plates, index: pl.index };
      await this.applyPlate(pl, it);
      U.toast('Pridaná ďalšia vec', it.name, 'good');
      this.render(this.root);
    },

    async copyText() {
      await U.copy(estimateText(this.q, this.qres));
      U.toast('Odhad skopírovaný', 'Vlož ho do správy alebo e-mailu.');
    },

    // ---------- Ukladanie ----------
    fillNames() {
      const q = this.q;
      q.items.forEach((it, i) => { if (!it.name) it.name = q.items.length > 1 ? `Vec ${i + 1}` : 'Tlač ' + U.date(new Date()); });
    },
    /** Záznam odhadu: jedna vec bez spoločných doplnkov = obyčajný záznam (ako doteraz), inak nacenenie s vecami. */
    quoteRecordNow() {
      const q = this.q;
      if (q.items.length === 1 && !q.sharedExtras.some(e => FM.calc.extraCost(e) > 0)) {
        const rec = itemRecord(q, q.items[0]);
        rec.id = q.id; rec.status = q.status || 'quote'; rec.date = q.date;
        if (!rec.id) delete rec.id;
        return rec;
      }
      const rec = quoteRecord(q);
      if (!rec.id) delete rec.id;
      return rec;
    },
    afterSave(saved) {
      this.reset();
      if (saved && saved.status === 'quote') { if (FM.views.estimates) FM.views.estimates.sel = saved.id; FM.go('estimates'); } else FM.go('history');
    },

    /** Uloženie: odhad hneď, vytlačené/plánované cez okno (dátum, odpočet zo skladu). */
    async save(status) {
      if (FM.OFFLINE) status = 'quote'; // v offline súbore vznikajú len odhady
      if (status !== 'quote') { this.saveDialog(status); return; }
      const q = this.q;
      this.fillNames();
      q.status = 'quote';
      if (!this.editing || !q.date) q.date = new Date().toISOString();
      const rec = this.quoteRecordNow();
      rec.needsReview = false;
      const keepDeduct = !!(this.editing && (this.editing.deducted || []).length);
      const saved = await FM.store.saveJob(rec, { deduct: keepDeduct });
      U.toast(this.editing ? 'Zmeny uložené' : (this.multi ? 'Nacenenie uložené' : 'Odhad uložený'), `${saved.name} · ${U.money(saved.cost.priceGross)} – nájdeš ho v Zozname 3D návrhov`, 'good');
      this.afterSave(saved);
    },

    /** Záznamy na uloženie po veciach (doplnky za celé nacenenie k prvej veci, raz). */
    itemRecords() {
      const q = this.q;
      const shared = q.sharedExtras.filter(e => FM.calc.extraCost(e) > 0);
      return q.items.map((it, k) => {
        const rec = itemRecord(q, it);
        if (k === 0) shared.forEach(e => rec.extras.push(Object.assign({}, e, { name: (e.name || '').trim() || 'Doplnok', cost: round4(FM.calc.extraCost(e)), per: 'job' })));
        return rec;
      });
    },
    /** Čo sa pri uložení odpočíta zo skladu a koľko zostane. */
    deductPlan() {
      const fil = new Map(), sup = new Map();
      this.itemRecords().forEach(r => {
        const runs = FM.calc.jobScale(r);
        (r.filaments || []).forEach((f, i) => { if (!f.spoolId) return; const g = U.n(f.grams) * runs + (i === 0 ? U.n(r.purgeG) * runs : 0); if (g > 0) fil.set(f.spoolId, (fil.get(f.spoolId) || 0) + g); });
        FM.calc.supplyUsage(r).forEach(u => sup.set(u.supplyId, (sup.get(u.supplyId) || 0) + u.qty));
      });
      // pri úprave záznamu sa najprv vráti predchádzajúci odpočet
      const back = (list, key, id) => (this.editing && this.editing.status !== 'quote' ? (this.editing[list] || []).filter(x => x[key] === id).reduce((a, x) => a + U.n(x.grams !== undefined ? x.grams : x.qty), 0) : 0);
      return {
        fil: [...fil].map(([id, g]) => { const s = FM.store.spool(id); return s ? { s, g: Math.round(g * 10) / 10, left: Math.max(0, U.n(s.remaining) + back('deducted', 'spoolId', id) - g) } : null; }).filter(Boolean),
        sup: [...sup].map(([id, qn]) => { const s = FM.store.supply(id); return s ? { s, q: qn, left: Math.max(0, U.n(s.remaining) + back('deductedSupplies', 'supplyId', id) - qn) } : null; }).filter(Boolean)
      };
    },
    deductHtml(plan) {
      if (!plan.fil.length && !plan.sup.length) return '';
      const SP = FM.supplies;
      const row = (name, minus, left, low) => `<li><span>${name}</span><span class="${low ? 'warn-ink' : ''}"><b>−${minus}</b> · zostane ${left}${low ? ' <span class="badge warn">pod hranicou</span>' : ''}</span></li>`;
      return `<div class="deduct-box" data-deduct-box>
          ${plan.fil.length ? `<div><span class="lbl">Filament</span><ul>${plan.fil.map(x => row(`${U.esc(FM.store.spoolLabel(x.s))} · ${U.esc(x.s.code)}`, U.grams(x.g), U.grams(x.left), false)).join('')}</ul></div>` : ''}
          ${plan.sup.length ? `<div><span class="lbl">Doplnky</span><ul>${plan.sup.map(x => row(U.esc(M.supplyTitle(x.s)), SP.qty(x.q, x.s.unit), SP.qty(x.left, x.s.unit), U.n(x.s.minQty) > 0 && x.left < U.n(x.s.minQty))).join('')}</ul></div>` : ''}
          ${this.q.items.some(it => (it.extras || []).some(e => !e.supplyId && FM.calc.extraCost(e) > 0)) || this.q.sharedExtras.some(e => !e.supplyId && FM.calc.extraCost(e) > 0) ? '<span class="muted small">Ručne zadané doplnky sa zo skladu neodpočítavajú.</span>' : ''}
        </div>`;
    },
    lowAfterSave(before) {
      const now = FM.store.lowSupplies().filter(s => !before.has(s.id));
      if (now.length) U.toast(now.length === 1 ? 'Dochádza doplnok' : `Dochádzajú ${now.length} doplnky`, now.map(s => `${M.supplyTitle(s)} (${FM.supplies.qty(s.remaining, s.unit)})`).join(', '), 'bad', { label: 'Sklad doplnkov', onClick: () => FM.go('supplies', { id: now[0].id }) });
    },

    saveDialog(status) {
      const q = this.q, multi = this.multi;
      this.fillNames();
      const wasDeducted = this.editing && ((this.editing.deducted || []).length > 0 || (this.editing.deductedSupplies || []).length > 0);
      // ešte nevytlačené (nový výpočet, odhad, plán) → pri „Vytlačené“ sa odpočet ponúkne zaškrtnutý
      const fresh = !this.editing || this.editing.status === 'quote' || this.editing.status === 'planned';
      const plan = this.deductPlan();
      const hasSpools = q.items.some(it => it.filaments.some(f => f.spoolId));
      const hasSup = plan.sup.length > 0;
      const hasShared = q.sharedExtras.some(e => FM.calc.extraCost(e) > 0);
      const st = status || q.status || 'quote';
      U.modal({
        title: this.editing ? 'Uložiť zmeny' : 'Uložiť',
        body: `<label class="field">Stav<select class="input" name="status">
            <option value="done" ${st === 'done' ? 'selected' : ''}>Vytlačené</option>
            <option value="failed" ${st === 'failed' ? 'selected' : ''}>Zlyhalo</option>
            <option value="planned" ${st === 'planned' ? 'selected' : ''}>Plánovaná tlač</option>
            <option value="quote" ${st === 'quote' ? 'selected' : ''}>Odhad</option></select></label>
          <label class="field">Dátum<input class="input" type="date" name="date" value="${(q.date || new Date().toISOString()).slice(0, 10)}"></label>
          <label class="check ${hasSpools || hasSup ? '' : 'hidden'}"><input type="checkbox" name="deduct" ${wasDeducted || (fresh && (st === 'done' || st === 'failed')) ? 'checked' : ''}> ${hasSup ? 'Odpočítať zo skladu filament a doplnky' : 'Odpočítať spotrebovaný filament zo skladu'}</label>
          ${this.deductHtml(plan)}
          ${multi ? `<p class="note small" data-multi-note>Odhad sa uloží ako jedno nacenenie. Pri inom stave sa každá z ${q.items.length} vecí zapíše do Histórie samostatne${hasShared ? ' (doplnky za celé nacenenie k prvej veci)' : ''}${this.editing && this.editing.status === 'quote' ? ' a nacenenie sa zo Zoznamu 3D návrhov odstráni' : ''}.</p>` : ''}
          <p class="muted small">Plánované tlače a odhady sa do štatistík nákladov nezapočítavajú.</p>`,
        onOpen: el => {
          const s = el.querySelector('[name=status]'), d = el.querySelector('[name=deduct]'), box = el.querySelector('[data-deduct-box]');
          const sync = () => { if (box) box.classList.toggle('hidden', !d.checked || s.value === 'quote'); };
          s.addEventListener('change', () => { if (!wasDeducted) d.checked = s.value === 'done' || s.value === 'failed'; sync(); });
          d.addEventListener('change', sync); sync();
        },
        actions: [{ label: 'Zrušiť' }, {
          label: 'Uložiť', kind: 'primary', onClick: async el => {
            const fd = U.formData(el);
            const keepTime = q.date ? new Date(q.date) : new Date();
            const d = new Date(fd.date + 'T00:00:00');
            d.setHours(keepTime.getHours(), keepTime.getMinutes());
            const iso = d.toISOString();
            const deduct = !!fd.deduct;
            const lowBefore = new Set(FM.store.lowSupplies().map(x => x.id));
            if (fd.status === 'quote' || (!multi && !hasShared)) {
              q.status = fd.status; q.date = iso;
              const rec = this.quoteRecordNow();
              rec.status = fd.status; rec.date = iso; rec.needsReview = false;
              if (!FM.calc.isQuote(rec) && !rec.startAt) rec.startAt = iso;
              const saved = await FM.store.saveJob(rec, { deduct: deduct && (hasSpools || hasSup) && !FM.calc.isQuote(rec) && fd.status !== 'quote' });
              U.toast(this.editing ? 'Zmeny uložené' : 'Uložené', `${saved.name} · ${U.money(saved.status === 'quote' ? saved.cost.priceGross : saved.cost.cost)}`, 'good');
              this.lowAfterSave(lowBefore);
              this.afterSave(saved);
              return;
            }
            // viac vecí (alebo doplnky za celé nacenenie) s iným stavom ako odhad: každá vec samostatne do Histórie
            const quoteId = this.editing && this.editing.status === 'quote' ? this.editing.id : null;
            const editId = this.editing && this.editing.status !== 'quote' ? this.editing.id : null;
            let total = 0, last = null;
            const recs = this.itemRecords();
            for (let k = 0; k < recs.length; k++) {
              const rec = recs[k];
              RECORD_KEYS.forEach(x => delete rec[x]);
              if (k === 0 && editId) rec.id = editId; // úprava záznamu z Histórie ostane tým istým záznamom
              rec.status = fd.status; rec.date = iso; rec.startAt = rec.startAt || iso; rec.needsReview = false;
              last = await FM.store.saveJob(rec, { deduct });
              total += U.n(last.cost && last.cost.cost);
            }
            if (quoteId) await FM.store.removeJob(quoteId);
            U.toast(recs.length > 1 ? `Uložené: ${recs.length} ${U.plural(recs.length, 'záznam', 'záznamy', 'záznamov')}` : (this.editing ? 'Zmeny uložené' : 'Uložené'), recs.length > 1 ? `Každá vec je v Histórii samostatne · náklady spolu ${U.money(total)}` : `${last.name} · ${U.money(total)}`, 'good');
            this.lowAfterSave(lowBefore);
            this.afterSave(last);
          }
        }]
      });
    },

    onData(kind) {
      if (!(kind === 'spools' || kind === 'printers' || kind === 'settings' || kind === 'all' || kind === 'supplies')) return;
      const ae = document.activeElement;
      if (ae && this.root && this.root.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { this.refresh(); return; }
      FM.rerender();
    }
  };

  function cleanName(n) { return String(n).replace(/\.gcode\.3mf$|\.3mf$|\.gcode$|\.gco$|\.g$/i, '').replace(/[_]+/g, ' ').trim(); }

  function matchSpool(type, color, used) {
    const base = M.materialBase(type);
    let best = null;
    FM.store.activeSpools().forEach(s => {
      if (M.materialBase(s.material) !== base || s.remaining <= 0 || used.has(s.id)) return;
      const a = U.hexToRgb(color), b = U.hexToRgb(s.colorHex);
      const d = Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) - (s.ams ? 12 : 0);
      if (!best || d < best.d) best = { s, d };
    });
    return best && best.d < 80 ? best.s : null;
  }
})();
