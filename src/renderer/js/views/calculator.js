/* Kalkulačka – v troch krokoch: Model → Materiál a čas → Cena, a náhľad odhadu ceny */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui, M = FM.models;

  const ESTIMATE_NOTE = 'Ide o približný odhad nákladov na tlač. Skutočná suma sa môže mierne líšiť podľa spotreby materiálu.';
  const STEPS = [[1, 'Model', 'súbor, obrázky, názov'], [2, 'Materiál a čas', 'filamenty, tlač, práca, doplnky'], [3, 'Cena', 'prirážka a odhad']];
  const EST_DEFAULT = { showImage: true, showMaterials: true, showTime: true, showExtras: false };
  const MAX_IMAGES = 8;
  const SERIES = { material: 1, energy: 2, machine: 3, labor: 4, extras: 5, failure: 6 };

  const blank = () => {
    const printers = FM.store.printers();
    return {
      name: '', forWhom: '', printerId: printers[0] ? printers[0].id : '', status: 'quote', source: 'manual',
      startAt: null, timeMin: 0, filaments: [{ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }],
      purgeG: 0, pieces: 1, quantity: 1, runs: 1, prepMin: 0, postMin: 0, extras: [], overrides: {},
      pricing: { mode: 'markup' }, energyMode: 'estimate', energyKWh: null,
      thumbnail: null, images: [], mainImage: null, estimate: Object.assign({}, EST_DEFAULT), notes: ''
    };
  };

  /** Starší záznam → tvar kalkulačky v krokoch (kusy spolu, obrázky, spôsob ceny, voľby odhadu). */
  function normalize(j) {
    j.overrides = j.overrides || {};
    j.extras = Array.isArray(j.extras) ? j.extras : [];
    if (!Array.isArray(j.filaments) || !j.filaments.length) j.filaments = [{ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }];
    j.quantity = Math.max(1, Math.round(U.n(j.quantity) || 1));
    if (!(U.n(j.pieces) > 0)) j.pieces = j.quantity * Math.max(1, Math.round(U.n(j.runs) || 1));
    j.pieces = Math.max(1, Math.round(U.n(j.pieces)));
    j.runs = Math.max(1, Math.ceil(j.pieces / j.quantity));
    if (!j.pricing || !j.pricing.mode) j.pricing = { mode: 'markup' };
    j.images = Array.isArray(j.images) ? j.images.filter(i => i && i.src) : [];
    if (!j.images.length && j.thumbnail) j.images = [{ id: U.uid(), src: j.thumbnail, kind: 'file' }];
    if (!j.mainImage || !j.images.some(i => i.id === j.mainImage)) j.mainImage = j.images[0] ? j.images[0].id : null;
    j.estimate = Object.assign({}, EST_DEFAULT, j.estimate || {});
    j.forWhom = j.forWhom || '';
    j.notes = j.notes || '';
    return j;
  }

  const mainImg = j => (j.images || []).find(i => i.id === j.mainImage) || null;
  const settings = () => FM.store.settings();
  const markupPct = j => { const v = j.overrides && j.overrides.markupPct; return v === undefined || v === null || v === '' ? U.n(settings().markupPct) : U.n(v); };
  const perGramText = v => U.fmt(v, 3).replace(/0$/, '').replace(/,$/, '');
  /** Číslo do políčka s desatinnou čiarkou (0.25 → „0,25“), prázdne pri nule. */
  const nv = v => (v === undefined || v === null || v === '' || Number(v) === 0 ? '' : String(v).replace('.', ','));
  const kusy = n => `${U.fmt(n)} ${U.plural(n, 'kus', 'kusy', 'kusov')}`;
  const dosky = n => `${n} ${U.plural(n, 'doska', 'dosky', 'dosiek')}`;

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
  function estimateHtml(j, r) {
    const e = Object.assign({}, EST_DEFAULT, j.estimate || {});
    const author = e.author !== undefined && e.author !== null ? e.author : (settings().estimateAuthor || '');
    const main = mainImg(j);
    const extras = (j.extras || []).filter(x => x.name && U.n(x.cost) > 0).map(x => x.name).join(', ');
    const sub = [e.showMaterials && materialsText(j), e.showExtras && extras && 's doplnkami: ' + extras].filter(Boolean).join(' · ');
    const n = r.totalPieces;
    return `<article class="estimate" aria-label="Odhad ceny 3D tlače">
      <header class="est-head"><h1>Odhad ceny 3D tlače</h1><span>${U.date(j.date || new Date().toISOString())}</span></header>
      ${j.forWhom || author ? `<div class="est-meta">${j.forWhom ? `<div><small>Pre</small><span>${U.esc(j.forWhom)}</span></div>` : ''}${author ? `<div><small>Pripravil</small><span>${U.esc(author)}</span></div>` : ''}</div>` : '<div class="est-meta empty"></div>'}
      ${e.showImage && main ? `<div class="est-img"><img src="${main.src}" alt=""></div>` : ''}
      <table class="est-table">
        <thead><tr><th style="width:52%">Model</th><th class="r" style="width:14%">Kusov</th><th class="r" style="width:17%">Za kus</th><th class="r" style="width:17%">Spolu</th></tr></thead>
        <tbody><tr><td><b>${U.esc(j.name || '3D tlač')}</b>${sub ? `<div class="sub">${U.esc(sub)}</div>` : ''}</td><td class="r">${U.fmt(n)}</td><td class="r">${U.money(r.piecePrice)}</td><td class="r">${U.money(r.priceGross)}</td></tr></tbody>
        <tfoot><tr><td>Spolu približne</td><td></td><td></td><td class="r total">${U.money(r.priceGross)}</td></tr></tfoot>
      </table>
      <div class="est-notes">${e.showTime && r.hours > 0 ? `<p>Čas tlače približne ${U.duration(r.hours * 60)}.</p>` : ''}${r.vatRate ? `<p>Suma obsahuje DPH ${Math.round(r.vatRate * 100)} %.</p>` : ''}${j.notes ? `<p>${U.esc(j.notes)}</p>` : ''}</div>
      <p class="est-foot">${ESTIMATE_NOTE}</p>
    </article>`;
  }

  function estimateText(j, r) {
    const e = Object.assign({}, EST_DEFAULT, j.estimate || {});
    const mats = materialsText(j);
    return [
      `Odhad ceny 3D tlače: ${j.name || '3D tlač'}`,
      r.totalPieces > 1 ? `${r.totalPieces} ks × ${U.money(r.piecePrice)} = približne ${U.money(r.priceGross)}` : `Približne ${U.money(r.priceGross)}`,
      e.showMaterials && mats ? `Materiál: ${mats}` : '',
      e.showTime && r.hours > 0 ? `Čas tlače: približne ${U.duration(r.hours * 60)}` : '',
      j.notes || '',
      ESTIMATE_NOTE
    ].filter(Boolean).join('\n');
  }

  function estimateMini(j, r) {
    const main = mainImg(j);
    return `<div class="est-mini">
      <div class="row between"><b class="cond">Odhad ceny 3D tlače</b><span class="muted small">${U.date(j.date || new Date().toISOString())}</span></div>
      ${main ? `<div class="est-mini-img"><img src="${main.src}" alt=""></div>` : ''}
      <div class="cond est-mini-name">${U.esc(j.name || 'Bez názvu')}</div>
      <div class="row between est-mini-line"><span>${U.fmt(r.totalPieces)} ks × ${U.money(r.piecePrice)}</span><span>${U.money(r.priceGross)}</span></div>
      <div class="row between est-mini-total"><span>Spolu približne</span><span>${U.money(r.priceGross)}</span></div>
      <span class="muted small">Približný odhad.${r.hours > 0 ? ` Čas tlače približne ${U.duration(r.hours * 60)}.` : ''}</span>
    </div>`;
  }

  function printEstimate(j, r) {
    const area = document.getElementById('print-area');
    area.innerHTML = `<div class="estimate-print">${estimateHtml(j, r)}</div>`;
    window.print();
  }

  FM.estimate = { html: estimateHtml, text: estimateText, mini: estimateMini, print: printEstimate, normalize, NOTE: ESTIMATE_NOTE };

  // ---------- Časti obrazovky ----------
  function stepperHtml(cur) {
    return `<ol class="wiz-steps" aria-label="Kroky kalkulačky">${STEPS.map(([n, t, d]) => {
      const done = cur === 'preview' || n < cur, now = n === cur;
      return `<li class="${done ? 'done' : ''} ${now ? 'now' : ''}"${now ? ' aria-current="step"' : ''}><button type="button" data-act="step" data-to="${n}"${now ? ' disabled' : ''}>
        <span class="n" aria-hidden="true">${done ? FM.icons.check : n}</span><span class="t"><b>${t}</b><small>${done ? 'hotovo' : d}</small></span></button></li>`;
    }).join('')}</ol>`;
  }

  const stepperInput = (k, v, label) => `<div class="stepper"><button type="button" data-act="bump" data-k="${k}" data-d="-1" aria-label="${label}: menej">−</button><input class="input" data-j="${k}" data-num inputmode="numeric" value="${v}" aria-label="${label}"><button type="button" data-act="bump" data-k="${k}" data-d="1" aria-label="${label}: viac">+</button></div>`;

  const V = FM.views.calculator = {
    title: 'Kalkulačka',
    job: null, plates: null, editing: null, step: 1, showPurge: false, showRate: false,

    subtitle() {
      if (this.editing) return `Upravuješ záznam z ${U.date(this.editing.date)}`;
      const nm = this.job && this.job.name ? U.esc(this.job.name) + ' · ' : '';
      return this.step === 'preview' ? `${nm}náhľad odhadu` : `${nm}krok ${this.step} z 3`;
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
          const j = normalize(JSON.parse(JSON.stringify(src)));
          if (params.copyOf) {
            ['id', 'deducted', 'deductedAt', 'cost', 'created', 'updated', 'finishedAt', 'needsReview', 'date'].forEach(k => delete j[k]);
            j.status = 'quote'; j.source = j.source === 'printer' ? 'manual' : j.source;
            this.editing = null;
          } else this.editing = src;
          this.job = j; this.plates = null;
          this.step = params.step || (params.copyOf ? 1 : src.status === 'quote' ? 3 : 2);
        }
      } else if (params.spoolId) {
        if (!this.job) this.job = blank();
        const s = FM.store.spool(params.spoolId);
        if (s) this.job.filaments = [{ spoolId: s.id, material: s.material, colorHex: s.colorHex, grams: 0 }];
        this.step = 2;
      } else if (!this.job) { this.job = blank(); this.step = 1; }
      this.showPurge = false; this.showRate = false;
    },

    destroy() {
      if (this._onPaste) { document.removeEventListener('paste', this._onPaste); this._onPaste = null; }
      if (ui.closeSpoolPicker) ui.closeSpoolPicker();
    },

    onAction(act) {
      if (act === 'reset' || act === 'cancel-edit') { this.editing = null; this.job = blank(); this.plates = null; this.step = 1; FM.rerender(); }
      if (act === 'duplicate') {
        this.editing = null;
        ['id', 'deducted', 'deductedAt', 'cost'].forEach(k => delete this.job[k]);
        this.job.date = new Date().toISOString();
        this.saveDialog('quote');
      }
    },

    go(step) {
      this.step = step;
      if (ui.closeSpoolPicker) ui.closeSpoolPicker();
      FM.rerender();
      const v = document.getElementById('view'); if (v) v.scrollTop = 0;
    },

    render(root) {
      this.root = root;
      if (!this.job) { this.job = blank(); this.step = 1; }
      normalize(this.job);
      const r = this.result = FM.store.compute(this.job);
      if (!this._onPaste) { this._onPaste = e => this.onPaste(e); document.addEventListener('paste', this._onPaste); }
      if (this.step === 'preview') {
        root.innerHTML = `<div class="wiz">${stepperHtml('preview')}${this.previewHtml(r)}</div>`;
      } else {
        const body = this.step === 1 ? this.step1(r) : this.step === 2 ? this.step2(r) : this.step3(r);
        const aside = this.step === 3
          ? `<aside class="wiz-aside" aria-label="Odhad ceny" data-live="estAside">${this.estAside(r)}</aside>`
          : `<aside class="panel wiz-aside" aria-label="Súhrn" data-live="sumAside">${this.sumAside(r)}</aside>`;
        root.innerHTML = `<div class="wiz">${stepperHtml(this.step)}<div class="wiz-body"><section class="panel wiz-card" data-card aria-label="${STEPS[this.step - 1][1]}">${body}</section>${aside}</div></div>`;
      }
      this.bind();
    },

    /** Prepočet bez prekreslenia (kurzor ostane v políčku). */
    refresh() {
      if (!this.root) return;
      normalize(this.job);
      const r = this.result = FM.store.compute(this.job);
      this.root.querySelectorAll('[data-live]').forEach(el => { const fn = this[el.dataset.live]; if (fn) el.innerHTML = fn.call(this, r, el.dataset.arg); });
      const sub = document.querySelector('#topbar .sub'); if (sub) sub.innerHTML = this.subtitle();
    },

    // ---------- Krok 1: Model ----------
    step1() {
      const j = this.job;
      const main = mainImg(j);
      const loaded = (j.source === '3mf' || j.source === 'gcode') && j.fileName;
      return `
        <div><h2 class="wiz-h">Čo naceňuješ?</h2><p class="muted">Pretiahni sem súbor zo slicera – načítam čas, spotrebu, farby aj náhľad modelu. Pridať môžeš aj vlastné fotky.</p></div>
        <div class="img-main ${main ? '' : 'empty'}" data-drop>
          ${main ? `<img src="${main.src}" alt="Hlavný obrázok"><span class="img-tag">Hlavný obrázok · ${main.kind === 'file' ? 'náhľad zo súboru' : 'fotka'}</span>`
            : `<button type="button" class="img-empty" data-act="pick-file">${FM.icons.upload}<b>Pretiahni sem súbor zo slicera alebo obrázok</b><span>.gcode.3mf, .3mf, .gcode – alebo fotka (JPG, PNG)</span></button>`}
        </div>
        <div class="thumbs">
          ${j.images.map((im, i) => `<div class="thumb ${im.id === j.mainImage ? 'on' : ''}"><button type="button" class="thumb-pick" data-act="img-main" data-id="${im.id}" aria-pressed="${im.id === j.mainImage}" aria-label="Obrázok ${i + 1}${im.id === j.mainImage ? ' – hlavný' : ' – nastaviť ako hlavný'}"><img src="${im.src}" alt=""></button><button type="button" class="thumb-x" data-act="img-del" data-id="${im.id}" aria-label="Odstrániť obrázok ${i + 1}">${FM.icons.x}</button></div>`).join('')}
          ${j.images.length < MAX_IMAGES ? `<button type="button" class="thumb add" data-act="add-photo">${FM.icons.camera}<span>Fotka</span></button>` : ''}
          <span class="muted small thumbs-hint">Obrázok pretiahni sem, vyber zo súborov alebo vlož cez Ctrl+V. Hlavný obrázok uvidíš v Histórii aj na odhade, ktorý pošleš.</span>
          <input type="file" accept="image/*" multiple hidden data-photo-input>
        </div>
        ${loaded ? `<div class="file-box ok">
            <span class="file-ok" aria-hidden="true">${FM.icons.check}</span>
            <div class="grow"><b class="break">${U.esc(j.fileName)}</b><div class="small">${this.plates && this.plates.length > 1 ? `V súbore sú ${dosky(this.plates.length)} – vyber, ktorú naceňuješ.` : `Zo slicera: ${U.duration(j.timeMin)} · ${U.grams(j.filaments.reduce((a, f) => a + U.n(f.grams), 0))}`}</div></div>
            <button type="button" class="btn" data-act="pick-file">Iný súbor</button>
            ${this.plates && this.plates.length > 1 ? `<div class="plates" role="group" aria-label="Doska">${this.plates.map((pl, i) => `<button type="button" class="btn plate ${pl.index === this.plateIndex ? 'on' : ''}" aria-pressed="${pl.index === this.plateIndex}" data-act="plate" data-i="${i}">Doska ${pl.index} · ${U.duration(pl.timeS / 60)} · ${U.grams(pl.weightG)}</button>`).join('')}</div>` : ''}
          </div>`
          : `<div class="file-box"><span class="muted grow">Máš súbor zo slicera? Vyplní čas, gramy, farby aj náhľad.</span><button type="button" class="btn" data-act="pick-file">${FM.icons.file}Načítať zo slicera</button></div>`}
        <label class="field">Názov zákazky<input class="input input-lg" data-j="name" value="${U.esc(j.name)}" placeholder="napr. Držiak na slúchadlá"></label>
        <div class="grid3">
          <label class="field">Pre koho<input class="input" data-j="forWhom" value="${U.esc(j.forWhom)}" placeholder="nepovinné"></label>
          <label class="field">Tlačiareň<select class="input" data-j="printerId">${ui.printerOptions(j.printerId, true)}</select></label>
          <div class="field"><span>Koľko kusov chceš</span>${stepperInput('pieces', j.pieces, 'Počet kusov')}</div>
        </div>
        <div class="wiz-foot">
          <span class="muted small grow">Nemáš súbor zo slicera? Čas a gramy zadáš ručne v ďalšom kroku.</span>
          <button type="button" class="btn primary lg" data-act="next">Ďalej: Materiál a čas</button>
        </div>`;
    },

    // ---------- Krok 2: Materiál a čas ----------
    filCard(f, i) {
      const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
      const ppk = U.n(f.pricePerKg) > 0 ? U.n(f.pricePerKg) : FM.calc.spoolPricePerKg(s || { material: f.material }, settings());
      const where = s ? (s.ams ? `${M.slotLabel(s.ams.unit, s.ams.tray)} na ${U.esc(FM.store.printerName(s.ams.printerId))}` : (s.location ? U.esc(s.location) : 'v sklade')) : '';
      const color = s ? s.colorHex : f.colorHex;
      return `<div class="fil-card" data-fil="${i}">
        <span class="fil-sw" style="background:${U.esc(color || '#8E9196')}" aria-hidden="true"></span>
        <div class="fil-main">
          ${ui.spoolPicker(f.spoolId, { f: 'spoolId', cls: 'grow' })}
          ${s ? `<span class="muted small">Na cievke ${U.grams(s.remaining)} · ${where} · ${U.money(ppk)}/kg</span>`
            : `<div class="row" style="gap:8px"><select class="input" data-f="material" style="width:120px" aria-label="Materiál">${ui.materialOptions(M.materialBase(f.material))}</select><input type="color" class="input color-in" data-f="colorHex" value="${U.esc((f.colorHex || '#8E9196').slice(0, 7))}" aria-label="Farba"><span class="muted small">${U.money(ppk)}/kg</span></div>`}
        </div>
        <div class="input-unit fil-g"><input class="input" data-f="grams" data-num value="${nv(f.grams)}" placeholder="0" aria-label="Spotreba filamentu ${i + 1} v gramoch"><span>g</span></div>
        <b class="fil-cost" data-live="filCost" data-arg="${i}">${this.filCost(null, i)}</b>
        <button type="button" class="btn ghost icon" data-act="del-fil" data-i="${i}" aria-label="Odstrániť filament ${i + 1}">${FM.icons.trash}</button>
      </div>`;
    },
    filCost(r, i) {
      const f = this.job.filaments[Number(i)];
      if (!f) return '';
      const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
      const ppk = U.n(f.pricePerKg) > 0 ? U.n(f.pricePerKg) : FM.calc.spoolPricePerKg(s || { material: f.material }, settings());
      return U.money(U.n(f.grams) / 1000 * ppk * FM.calc.jobScale(this.job));
    },
    filTotal(r) {
      const per = this.job.filaments.reduce((a, f) => a + U.n(f.grams), 0) + U.n(this.job.purgeG);
      return `Spolu <b>${U.grams(r.grams)} · ${U.money(r.material)}</b>${r.runs !== 1 && per > 0 ? `<span class="muted small"> (1 doska ${U.grams(per)})</span>` : ''}`;
    },
    platesInfo(r) {
      return `${kusy(r.totalPieces)} na ${r.plates === 1 ? '1 doske' : dosky(r.plates)} · tlač spolu ${U.duration(r.hours * 60)}`;
    },
    laborInfo(r) {
      const rate = U.n(this.job.overrides.laborRate !== undefined && this.job.overrides.laborRate !== '' ? this.job.overrides.laborRate : settings().laborRate);
      return `Spolu ${U.fmt(r.laborMin)} min · pri ${U.money(rate)}/h je to <b>${U.money(r.labor)}</b> <button type="button" class="link" data-act="rate-edit">zmeniť sadzbu</button>`;
    },
    energyInfo(r) {
      return r.energyMeasured ? `${U.fmt(r.energyKWh, 2)} kWh · ${U.money(r.energy)}` : `${Math.round(r.powerW)} W · ${U.fmt(r.energyKWh, 2)} kWh · ${U.money(r.energy)}`;
    },
    recentExtras() {
      const have = new Set(this.job.extras.map(e => (e.name || '').trim().toLowerCase()));
      const out = [];
      FM.store.jobs().slice().sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(jb => (jb.extras || []).forEach(e => {
        const k = (e.name || '').trim().toLowerCase();
        if (!k || have.has(k) || out.some(x => x.k === k) || out.length >= 4) return;
        out.push({ k, name: e.name.trim(), cost: U.n(e.cost), per: e.per === 'piece' ? 'piece' : 'job' });
      }));
      return out;
    },

    step2(r) {
      const j = this.job, s = settings();
      const h = Math.floor((j.timeMin || 0) / 60), m = Math.round((j.timeMin || 0) % 60);
      const measured = j.energyMode === 'measured';
      const recent = this.recentExtras();
      const purgeField = this.showPurge || U.n(j.purgeG) > 0 || (j.source !== '3mf' && j.filaments.length > 1);
      return `
        <div><h2 class="wiz-h">Z čoho a ako dlho?</h2><p class="muted">${j.source === '3mf' || j.source === 'gcode' ? 'Filamenty a čas tlače sú zo súboru – cievky som spároval so skladom podľa materiálu a farby. Skontroluj ich a doplň svoju prácu.' : 'Vyber cievky, zadaj gramy a čas tlače jednej dosky. Potom doplň svoju prácu.'}</p></div>
        <div class="wiz-sec">
          <h3>Filamenty</h3>
          <div class="stack tight" data-fils>${j.filaments.map((f, i) => this.filCard(f, i)).join('') || '<p class="muted">Pridaj aspoň jeden filament.</p>'}</div>
          <div class="row wrap" style="gap:12px">
            <button type="button" class="btn dashed" data-act="add-fil">${FM.icons.plus}Pridať filament</button>
            ${purgeField ? `<label class="field inline">Odpad pri výmene farieb<div class="input-unit" style="width:110px"><input class="input" data-j="purgeG" data-num value="${nv(j.purgeG)}" placeholder="0"><span>g</span></div></label>`
              : `<span class="muted small grow">Odpad pri výmene farieb je v súbore už započítaný. <button type="button" class="link" data-act="show-purge">Zadať ručne</button></span>`}
            <span class="grow"></span>
            <span data-live="filTotal">${this.filTotal(r)}</span>
          </div>
        </div>
        <div class="wiz-sec wiz-two">
          <div class="stack tight">
            <h3>Tlač</h3>
            <div class="field"><span>Čas tlače jednej dosky</span><div class="row" style="gap:8px"><div class="input-unit grow"><input class="input" data-j="th" data-num value="${h || ''}" placeholder="0" aria-label="Hodiny"><span>h</span></div><div class="input-unit grow"><input class="input" data-j="tm" data-num value="${m || ''}" placeholder="0" aria-label="Minúty"><span>min</span></div></div></div>
            <div class="field"><span>Zmestí sa na jednu dosku</span>${stepperInput('quantity', j.quantity, 'Kusov na jednu dosku')}</div>
            <p class="info-line" data-live="platesInfo">${this.platesInfo(r)}</p>
          </div>
          <div class="stack tight">
            <h3>Tvoja práca</h3>
            <label class="field">Príprava (raz za zákazku)<div class="input-unit"><input class="input" data-j="prepMin" data-num value="${nv(j.prepMin)}" placeholder="0"><span>min</span></div></label>
            <label class="field">Dokončovanie (na kus)<div class="input-unit"><input class="input" data-j="postMin" data-num value="${nv(j.postMin)}" placeholder="0"><span>min</span></div></label>
            <p class="info-line" data-live="laborInfo">${this.laborInfo(r)}</p>
            ${this.showRate || j.overrides.laborRate !== undefined ? `<label class="field">Hodinová sadzba pre túto zákazku<div class="input-unit"><input class="input" data-j="ov.laborRate" data-num value="${j.overrides.laborRate === undefined ? '' : String(j.overrides.laborRate).replace('.', ',')}" placeholder="${U.fmt(s.laborRate, 2)}"><span>€/h</span></div></label>` : ''}
          </div>
        </div>
        <fieldset class="wiz-energy">
          <legend>Elektrina</legend>
          <label class="check"><input type="radio" name="energy-mode" value="estimate" ${measured ? '' : 'checked'}><span>Odhad podľa tlačiarne <span class="muted" data-live="energyInfo">${this.energyInfo(r)}</span></span></label>
          <label class="check"><input type="radio" name="energy-mode" value="measured" ${measured ? 'checked' : ''}><span>Namerané zásuvkou</span></label>
          ${measured ? `<div class="input-unit" style="width:140px"><input class="input" data-j="energyKWh" data-num value="${nv(j.energyKWh)}" placeholder="0" aria-label="Namerané kWh"><span>kWh</span></div>` : ''}
          ${s.tariff && s.tariff.mode === 'dual' ? `<label class="field inline">Začiatok tlače (nízka tarifa)<input class="input" type="datetime-local" data-j="startAt" value="${U.toLocalInput(j.startAt)}"></label>` : ''}
        </fieldset>
        <div class="wiz-sec">
          <h3>Doplnky a balenie</h3>
          <div class="stack tight" data-extras>${j.extras.map((e, i) => `<div class="extra-row" data-extra="${i}">
            <input class="input" data-e="name" value="${U.esc(e.name)}" placeholder="napr. magnety, závitové vložky, krabica" aria-label="Názov doplnku">
            <div class="input-unit"><input class="input" data-e="cost" data-num value="${nv(e.cost)}" placeholder="0" aria-label="Cena doplnku"><span>${U.currency()}</span></div>
            <select class="input" data-e="per" aria-label="Ako sa účtuje"><option value="piece" ${e.per === 'piece' ? 'selected' : ''}>na kus</option><option value="job" ${e.per !== 'piece' ? 'selected' : ''}>za zákazku</option></select>
            <button type="button" class="btn ghost icon" data-act="del-extra" data-i="${i}" aria-label="Odstrániť doplnok">${FM.icons.trash}</button></div>`).join('')}</div>
          <div class="row wrap" style="gap:8px">
            <button type="button" class="btn dashed" data-act="add-extra">${FM.icons.plus}Pridať doplnok</button>
            ${recent.length ? `<span class="muted small" style="margin-left:6px">Naposledy použité:</span>${recent.map(x => `<button type="button" class="chip" data-act="recent-extra" data-name="${U.esc(x.name)}" data-cost="${x.cost}" data-per="${x.per}">+ ${U.esc(x.name)} · ${U.money(x.cost)}</button>`).join('')}` : ''}
          </div>
        </div>
        <div class="wiz-foot">
          <button type="button" class="btn lg" data-act="prev">Späť</button><span class="grow"></span>
          <button type="button" class="btn primary lg" data-act="next">Ďalej: Cena</button>
        </div>`;
    },

    sumAside(r) {
      const j = this.job, main = mainImg(j);
      const per = j.filaments.reduce((a, f) => a + U.n(f.grams), 0);
      return `<div class="aside-img">${main ? `<img src="${main.src}" alt="">` : FM.icons.box}</div>
        <div><div class="aside-name">${U.esc(j.name || 'Bez názvu')}</div><div class="muted">${kusy(r.totalPieces)} · ${U.esc(FM.store.printerName(j.printerId))}</div></div>
        <dl class="kv aside-kv">
          <dt class="k">Model</dt><dd class="v">${j.timeMin ? U.duration(j.timeMin) : '–'} · ${U.grams(per)}</dd>
          <dt class="k">Filamenty</dt><dd class="v">${U.grams(r.grams)} · ${U.money(r.material)}</dd>
          <dt class="k">Tlač</dt><dd class="v">${dosky(r.plates)} · ${U.duration(r.hours * 60)}</dd>
          <dt class="k">Práca</dt><dd class="v">${U.fmt(r.laborMin)} min · ${U.money(r.labor)}</dd>
          <dt class="k">Doplnky</dt><dd class="v">${U.money(r.extras)}</dd>
        </dl>
        <div class="aside-price"><span class="muted small">Odhad ceny</span><div class="big">${U.money(r.piecePrice)} <span>za kus</span></div><span class="muted small">Spolu ${U.money(r.priceGross)} · náklady ${U.money(r.cost)}</span></div>`;
    },

    // ---------- Krok 3: Cena ----------
    hero(r) {
      const over = r.profit >= 0;
      const extra = [r.vatRate ? `vrátane DPH ${Math.round(r.vatRate * 100)} %` : '', r.platformFee ? `vrátane poplatku platformy ${U.money(r.platformFee)}` : ''].filter(Boolean).join(' · ');
      return `<div><span class="lbl">Výsledná cena</span><div class="big">${U.money(r.piecePrice)}<span>za kus</span></div></div>
        <div class="hero-side">
          <span>${r.totalPieces > 1 ? `Spolu za ${U.fmt(r.totalPieces)} ks <b>${U.money(r.priceGross)}</b> · ` : ''}vychádza ${U.fmt(r.pricePerGram, 2)} €/g</span>
          <span class="${over ? 'good' : 'bad'}">${over ? `Nad náklady ${U.money(r.profit)}` : `Pod nákladmi o ${U.money(-r.profit)}`} · náklady ${U.money(r.cost)} (${perGramText(r.costPerGram)} €/g)</span>
          ${extra ? `<span class="muted small">${extra} (podľa Nastavení)</span>` : ''}
        </div>`;
    },
    altResult(mode) {
      const j = JSON.parse(JSON.stringify(this.job));
      j.pricing = Object.assign({}, j.pricing, { mode });
      return FM.store.compute(j);
    },
    outMarkup() {
      const a = this.altResult('markup');
      return `Vyjde <b>${U.money(a.piecePrice)} za kus</b> · ${U.fmt(a.pricePerGram, 2)} €/g · navyše ${U.money(a.profit)}`;
    },
    outGram() {
      const a = this.altResult('perGram');
      if (!(U.n(this.job.pricing.perGram) > 0)) return '<span class="muted">Zadaj cenu za 1 g.</span>';
      const low = U.n(this.job.pricing.perGram) < a.costPerGram;
      return `Vyjde <b>${U.money(a.piecePrice)} za kus</b> · navyše ${U.money(a.profit)}${low ? `<span class="warn-text">Pod ${perGramText(a.costPerGram)} €/g by cena nepokryla ani náklady.</span>` : ''}`;
    },
    cpgInfo(r) {
      return `Cena sa počíta z hmotnosti výtlačku (${U.grams(r.grams)}). Tvoj náklad je <b>${perGramText(r.costPerGram)} €/g</b> – filament, elektrina, stroj, práca aj doplnky.`;
    },
    markupVal() { return `${U.fmt(markupPct(this.job))} %`; },
    costTable(r) {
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
    warnings(r) {
      const w = r.warnings.filter(x => x.type !== 'perGram');
      return w.length ? `<div class="warnings">${w.map(x => `<div class="w">${FM.icons.warn}<span>${U.esc(x.text)}</span></div>`).join('')}</div>` : '';
    },

    step3(r) {
      const j = this.job, s = settings();
      const mk = j.pricing.mode !== 'perGram', pct = markupPct(j);
      const ov = j.overrides.failurePct;
      return `
        <h2 class="wiz-h">Koľko to bude stáť?</h2>
        <div class="price-hero" data-live="hero">${this.hero(r)}</div>
        <fieldset class="mode-cards">
          <legend>Ako určiť cenu</legend>
          <div class="mode-card ${mk ? 'on' : ''}" data-mode-card="markup">
            <label class="mode-title"><input type="radio" name="pricing-mode" value="markup" ${mk ? 'checked' : ''}>Prirážka k nákladom</label>
            <span class="muted small">K nákladom pripočítaš percentá, napr. na opotrebenie a tvoj čas. 0 % znamená len náklady.</span>
            <label class="range-label" for="calc-markup"><span>Prirážka</span><b data-live="markupVal">${this.markupVal()}</b></label>
            <input id="calc-markup" type="range" min="0" max="150" step="5" value="${pct}" data-j="ov.markupPct" data-num>
            <div class="chips" role="group" aria-label="Rýchla voľba prirážky">${[0, 20, 40, 60, 100].map(v => `<button type="button" class="chip ${v === pct ? 'on' : ''}" data-act="markup" data-v="${v}" aria-pressed="${v === pct}">${v === 0 ? '0 % · len náklady' : v + ' %'}</button>`).join('')}</div>
            <p class="mode-out" data-live="outMarkup">${this.outMarkup()}</p>
          </div>
          <div class="mode-card ${mk ? '' : 'on'}" data-mode-card="perGram">
            <label class="mode-title"><input type="radio" name="pricing-mode" value="perGram" ${mk ? '' : 'checked'}>Cena za 1 gram</label>
            <span class="muted small" data-live="cpgInfo">${this.cpgInfo(r)}</span>
            <label class="field">Cena za 1 g<div class="input-unit"><input class="input" data-j="pricing.perGram" data-num value="${nv(j.pricing.perGram)}" placeholder="${perGramText(r.costPerGram * 1.4)}"><span>€/g</span></div></label>
            <p class="mode-out" data-live="outGram">${this.outGram()}</p>
          </div>
        </fieldset>
        <div class="row wrap" style="gap:14px;align-items:flex-end">
          <label class="field" style="width:200px">Rezerva na zlyhanie<div class="input-unit"><input class="input" data-j="ov.failurePct" data-num value="${ov === undefined ? '' : String(ov).replace('.', ',')}" placeholder="${U.fmt(s.failurePct)}"><span>%</span></div></label>
          <p class="muted small grow" style="margin:0 0 8px">Rezerva pokryje občasnú pokazenú tlač. Predvolená hodnota je z Nastavení, tu ju meníš len pre tento odhad.</p>
        </div>
        <div class="wiz-sec"><h3>Z čoho sú náklady</h3><div data-live="costTable">${this.costTable(r)}</div></div>
        <div data-live="warnings">${this.warnings(r)}</div>
        <div class="wiz-foot">
          <button type="button" class="btn lg" data-act="prev">Späť</button><span class="grow"></span>
          <button type="button" class="btn lg" data-act="preview">Náhľad odhadu</button>
          ${FM.OFFLINE ? '' : `<label class="field inline save-as">Uložiť ako<select class="input" data-save-as>
            <option value="quote" ${j.status === 'quote' || !this.editing ? 'selected' : ''}>Odhad</option>
            <option value="planned" ${this.editing && j.status === 'planned' ? 'selected' : ''}>Plánovaná tlač</option>
            <option value="done" ${this.editing && j.status === 'done' ? 'selected' : ''}>Vytlačené</option>
            <option value="failed" ${this.editing && j.status === 'failed' ? 'selected' : ''}>Zlyhalo</option></select></label>
          <button type="button" class="btn primary lg" data-act="save">${this.editing ? 'Uložiť zmeny' : 'Uložiť'}</button>`}
        </div>`;
    },

    estAside(r) {
      return `<div class="panel">${estimateMini(this.job, r)}</div>
        <div class="row" style="gap:10px"><button type="button" class="btn grow" data-act="preview">Zobraziť odhad</button><button type="button" class="btn grow" data-act="copy">${FM.icons.copy}Kopírovať text</button></div>
        <p class="muted small" style="margin:0">${FM.OFFLINE ? 'V offline súbore sa odhad neukladá – vytlač ho alebo skopíruj text.' : 'Uložený odhad nájdeš v Zozname 3D návrhov, kde ho kedykoľvek znova otvoríš.'}</p>`;
    },

    // ---------- Náhľad odhadu ----------
    paper(r) { return estimateHtml(this.job, r); },
    previewHtml(r) {
      const j = this.job, e = j.estimate;
      const author = e.author !== undefined && e.author !== null ? e.author : (settings().estimateAuthor || '');
      return `<div class="est-view">
        <div class="est-top">
          <div><button type="button" class="btn ghost" data-act="step" data-to="3">${FM.icons.back || ''}Späť na cenu</button><h2 class="wiz-h">Náhľad odhadu</h2><p class="muted">Takto ho uvidí ten, komu ho pošleš – na papieri, v PDF aj ako text do správy.</p></div>
          <div class="row" style="gap:10px"><button type="button" class="btn" data-act="copy">${FM.icons.copy}Kopírovať text</button><button type="button" class="btn primary" data-act="print">${FM.icons.print}Vytlačiť alebo uložiť PDF</button></div>
        </div>
        <div class="est-body">
          <div class="est-desk" data-live="paper">${this.paper(r)}</div>
          <aside class="panel est-opts" aria-label="Čo bude na odhade">
            <h3>Čo bude na odhade</h3>
            <fieldset><legend>Zobraziť</legend>
              ${[['showImage', 'Obrázok'], ['showMaterials', 'Materiál a farby'], ['showTime', 'Čas tlače'], ['showExtras', 'Doplnky (napr. magnety)']].map(([k, l]) => `<label class="check"><input type="checkbox" data-est="${k}" ${e[k] ? 'checked' : ''}>${l}</label>`).join('')}
            </fieldset>
            <label class="field">Pre koho<input class="input" data-j="forWhom" value="${U.esc(j.forWhom)}" placeholder="nepovinné"></label>
            <label class="field">Tvoje meno<input class="input" data-j="est.author" value="${U.esc(author)}" placeholder="nepovinné"></label>
            <label class="field">Poznámka<textarea class="input" rows="3" data-j="notes" placeholder="napr. kedy a kde si to prevezmeš">${U.esc(j.notes)}</textarea></label>
            <p class="note small" style="margin:0">Na konci je vždy veta, že ide o približný odhad.</p>
            ${FM.OFFLINE ? '' : `<button type="button" class="btn primary lg" data-act="save-estimate">${this.editing && this.editing.status === 'quote' ? 'Uložiť zmeny' : 'Uložiť odhad'}</button><span class="muted small">Nájdeš ho v Zozname 3D návrhov.</span>`}
          </aside>
        </div>
      </div>`;
    },

    // ---------- Udalosti ----------
    bind() {
      const root = this.root, j = this.job;
      // udalosti na obsahu, ktorý sa pri prekreslení vytvorí nanovo (root ostáva – inak by sa zdvojovali)
      const host = root.firstElementChild;
      const set = (t) => {
        const k = t.dataset.j;
        const v = t.dataset.num !== undefined ? U.n(t.value) : t.value;
        if (k === 'th' || k === 'tm') {
          const box = root.querySelector('[data-card]');
          const h = U.n(box.querySelector('[data-j="th"]').value), m = U.n(box.querySelector('[data-j="tm"]').value);
          j.timeMin = Math.max(0, h * 60 + m);
        } else if (k.startsWith('ov.')) {
          const key = k.slice(3);
          if (t.value === '') delete j.overrides[key]; else j.overrides[key] = v;
          if (key === 'markupPct') j.pricing.mode = 'markup';
        } else if (k === 'pricing.perGram') { j.pricing.perGram = v; j.pricing.mode = 'perGram'; }
        else if (k === 'est.author') { j.estimate.author = t.value; this.saveAuthor(t.value); }
        else if (k === 'pieces' || k === 'quantity') j[k] = Math.max(1, Math.round(v || 1));
        else if (k === 'startAt') j.startAt = t.value ? new Date(t.value).toISOString() : null;
        else if (k === 'energyKWh') j.energyKWh = v || null;
        else j[k] = v;
      };

      host.addEventListener('input', e => {
        const t = e.target;
        if (t.dataset.j) {
          set(t);
          if (t.dataset.j === 'ov.markupPct' || t.dataset.j === 'pricing.perGram') this.syncModeCards();
          if (t.dataset.j === 'ov.markupPct') root.querySelectorAll('[data-act="markup"]').forEach(b => { const on = U.n(b.dataset.v) === markupPct(j); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
          this.refresh(); return;
        }
        const row = t.closest('[data-fil]'), ex = t.closest('[data-extra]');
        if (row && t.dataset.f && t.dataset.f !== 'spoolId') {
          const f = j.filaments[Number(row.dataset.fil)];
          f[t.dataset.f] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
          if (t.dataset.f === 'colorHex') { const sw = row.querySelector('.fil-sw'); if (sw) sw.style.background = t.value; }
          this.refresh();
        } else if (ex && t.dataset.e) {
          const x = j.extras[Number(ex.dataset.extra)];
          x[t.dataset.e] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
          this.refresh();
        }
      });

      host.addEventListener('change', e => {
        const t = e.target;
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
          j.pricing.mode = t.value;
          if (t.value === 'perGram' && !(U.n(j.pricing.perGram) > 0)) j.pricing.perGram = Math.ceil(this.result.costPerGram * 1.4 * 100) / 100 || 0.15;
          this.render(root); return;
        }
        if (t.dataset.est) { j.estimate[t.dataset.est] = t.checked; this.refresh(); return; }
        if (t.matches('[data-photo-input]')) { const files = [...t.files]; t.value = ''; this.addPhotos(files); }
      });

      host.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (!b || !host.contains(b)) return;
        const act = b.dataset.act;
        if (act === 'next') this.go(this.step + 1);
        else if (act === 'prev') this.go(this.step - 1);
        else if (act === 'step') this.go(Number(b.dataset.to));
        else if (act === 'preview') this.go('preview');
        else if (act === 'bump') {
          const k = b.dataset.k;
          j[k] = Math.max(1, Math.round(U.n(j[k]) || 1) + Number(b.dataset.d));
          const inp = root.querySelector(`[data-j="${k}"]`); if (inp) inp.value = j[k];
          this.refresh();
        } else if (act === 'add-fil') { j.filaments.push({ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }); this.render(root); }
        else if (act === 'del-fil') { j.filaments.splice(Number(b.dataset.i), 1); this.render(root); }
        else if (act === 'add-extra') { j.extras.push({ name: '', cost: 0, per: 'piece' }); this.render(root); const last = root.querySelector('[data-extras] .extra-row:last-child input'); if (last) last.focus(); }
        else if (act === 'del-extra') { j.extras.splice(Number(b.dataset.i), 1); this.render(root); }
        else if (act === 'recent-extra') { j.extras.push({ name: b.dataset.name, cost: U.n(b.dataset.cost), per: b.dataset.per }); this.render(root); }
        else if (act === 'show-purge') { this.showPurge = true; this.render(root); const p = root.querySelector('[data-j="purgeG"]'); if (p) p.focus(); }
        else if (act === 'rate-edit') { this.showRate = true; this.render(root); const p = root.querySelector('[data-j="ov.laborRate"]'); if (p) p.focus(); }
        else if (act === 'markup') {
          j.overrides.markupPct = Number(b.dataset.v); j.pricing.mode = 'markup';
          this.render(root);
        } else if (act === 'pick-file') this.pickSlicerFile();
        else if (act === 'add-photo') { const inp = root.querySelector('[data-photo-input]'); if (inp) inp.click(); }
        else if (act === 'img-main') { j.mainImage = b.dataset.id; updateThumb(j).then(() => this.render(root)); }
        else if (act === 'img-del') {
          j.images = j.images.filter(i => i.id !== b.dataset.id);
          if (j.mainImage === b.dataset.id) j.mainImage = j.images[0] ? j.images[0].id : null;
          updateThumb(j).then(() => this.render(root));
        } else if (act === 'plate') this.applyPlate(this.plates[Number(b.dataset.i)]);
        else if (act === 'copy') this.copyText();
        else if (act === 'print') printEstimate(j, this.result);
        else if (act === 'save') { const sel = root.querySelector('[data-save-as]'); this.save(sel ? sel.value : 'quote'); }
        else if (act === 'save-estimate') this.save('quote');
      });

      // pretiahnutie súboru zo slicera alebo obrázka (krok 1)
      const dz = root.querySelector('[data-card]');
      if (dz && this.step === 1) {
        dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
        dz.addEventListener('dragleave', e => { if (!dz.contains(e.relatedTarget)) dz.classList.remove('over'); });
        dz.addEventListener('drop', async e => {
          e.preventDefault(); e.stopPropagation(); dz.classList.remove('over');
          const files = [...(e.dataTransfer && e.dataTransfer.files || [])];
          const imgs = files.filter(f => /^image\//.test(f.type));
          const slice = files.find(f => /\.(3mf|gcode|gco|g)$/i.test(f.name));
          if (slice) {
            if (/\.3mf$/i.test(slice.name)) await this.importBytes(slice.name, new Uint8Array(await slice.arrayBuffer()));
            else this.importGcode(slice.name, await slice.slice(0, 600000).text(), slice.size > 600000 ? await slice.slice(-300000).text() : '');
          }
          if (imgs.length) this.addPhotos(imgs);
          if (!slice && !imgs.length && files.length) U.toast('Tento súbor nepoznám', 'Pretiahni sem .gcode.3mf, .3mf, .gcode alebo obrázok.', 'bad');
        });
      }
    },

    syncModeCards() {
      const mode = this.job.pricing.mode === 'perGram' ? 'perGram' : 'markup';
      this.root.querySelectorAll('[data-mode-card]').forEach(c => c.classList.toggle('on', c.dataset.modeCard === mode));
      this.root.querySelectorAll('input[name="pricing-mode"]').forEach(r => { r.checked = r.value === mode; });
    },

    saveAuthor: U.debounce(v => { if (!FM.OFFLINE) FM.store.setSettings({ estimateAuthor: v }).catch(() => {}); }, 600),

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
      U.toast(added > 1 ? `Pridané obrázky: ${added}` : 'Obrázok pridaný', 'Ktorý bude hlavný, vyberieš kliknutím na náhľad v kroku Model.', 'good');
    },

    async pickSlicerFile() {
      const f = await window.api.openFile({ title: 'Vyber súbor zo slicera alebo obrázok', filters: [{ name: 'Súbory zo slicera a obrázky', extensions: ['3mf', 'gcode', 'gco', 'g', 'png', 'jpg', 'jpeg', 'webp'] }] });
      if (!f) return;
      if (/\.(png|jpe?g|webp)$/i.test(f.name)) {
        const mime = /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : 'image/jpeg';
        this.addPhotos([new File([f.data], f.name, { type: mime })]);
      } else await this.importBytes(f.name, f.data);
    },

    async importBytes(name, bytes) {
      if (!this.job) { this.job = blank(); this.step = 1; }
      try {
        if (/\.3mf$/i.test(name)) {
          const r = await FM.parsers.parse3mf(bytes);
          if (!r.sliced) { U.toast('Súbor nie je narezaný', r.message, 'bad'); return; }
          this.plates = r.plates;
          this.job.name = this.job.name || r.projectName || cleanName(name);
          this.job.source = '3mf'; this.job.fileName = name;
          for (const p of r.plates) if (p.thumbnail) { const full = U.bytesToDataUrl(p.thumbnail); p.thumbUrl = await U.shrinkImage(full, 512); }
          this.applyPlate(r.plates[0]);
          U.toast('Súbor načítaný', `${r.plates.length > 1 ? dosky(r.plates.length) + ' · ' : ''}${U.duration(r.plates[0].timeS / 60)} · ${U.grams(r.plates[0].weightG)}`, 'good');
        } else {
          const dec = new TextDecoder();
          this.importGcode(name, dec.decode(bytes.subarray(0, 600000)), bytes.length > 600000 ? dec.decode(bytes.subarray(bytes.length - 300000)) : '');
        }
      } catch (e) { U.toast('Súbor sa nepodarilo prečítať', e.message, 'bad'); }
    },

    importGcode(name, head, tail) {
      const r = FM.parsers.parseGcodeText(head, tail);
      if (!r.timeS && !r.weightG) { U.toast('V G-kóde chýbajú údaje', 'Nenašiel som odhad času ani spotreby filamentu.', 'bad'); return; }
      this.plates = null;
      this.job.name = this.job.name || cleanName(name);
      this.job.source = 'gcode'; this.job.fileName = name;
      this.applyPlate({ index: 1, timeS: r.timeS, weightG: r.weightG, filaments: r.filaments });
      U.toast('G-kód načítaný', `${r.slicer ? r.slicer + ' · ' : ''}${U.duration(r.timeS / 60)} · ${U.grams(r.weightG)}`, 'good');
    },

    async applyPlate(pl) {
      const j = this.job;
      this.plateIndex = pl.index;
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
      if (FM.views.calculator === this && this.root && document.body.contains(this.root)) FM.rerender();
    },

    async copyText() {
      await U.copy(estimateText(this.job, this.result));
      U.toast('Odhad skopírovaný', 'Vlož ho do správy alebo e-mailu.');
    },

    /** Uloženie: odhad hneď, vytlačené/plánované cez okno (dátum, odpočet zo skladu). */
    async save(status) {
      if (FM.OFFLINE) return;
      if (status !== 'quote') { this.saveDialog(status); return; }
      const j = this.job;
      if (!j.name) j.name = 'Tlač ' + U.date(new Date());
      j.status = 'quote';
      if (!this.editing || !j.date) j.date = new Date().toISOString();
      j.needsReview = false;
      normalize(j);
      const keepDeduct = !!(this.editing && (this.editing.deducted || []).length);
      const saved = await FM.store.saveJob(j, { deduct: keepDeduct });
      U.toast(this.editing ? 'Zmeny uložené' : 'Odhad uložený', `${saved.name} · ${U.money(saved.cost.priceGross)} – nájdeš ho v Zozname 3D návrhov`, 'good');
      this.editing = null; this.job = blank(); this.plates = null; this.step = 1;
      if (FM.views.estimates) FM.views.estimates.sel = saved.id;
      FM.go('estimates');
    },

    saveDialog(status) {
      const j = this.job;
      if (!j.name) j.name = 'Tlač ' + U.date(new Date());
      const wasDeducted = this.editing && (this.editing.deducted || []).length > 0;
      const hasSpools = j.filaments.some(f => f.spoolId);
      const st = status || j.status || 'quote';
      U.modal({
        title: this.editing ? 'Uložiť zmeny' : 'Uložiť',
        body: `<label class="field">Stav<select class="input" name="status">
            <option value="done" ${st === 'done' ? 'selected' : ''}>Vytlačené</option>
            <option value="failed" ${st === 'failed' ? 'selected' : ''}>Zlyhalo</option>
            <option value="planned" ${st === 'planned' ? 'selected' : ''}>Plánovaná tlač</option>
            <option value="quote" ${st === 'quote' ? 'selected' : ''}>Odhad</option></select></label>
          <label class="field">Dátum<input class="input" type="date" name="date" value="${(j.date || new Date().toISOString()).slice(0, 10)}"></label>
          <label class="check ${hasSpools ? '' : 'hidden'}"><input type="checkbox" name="deduct" ${wasDeducted || (!this.editing && (st === 'done' || st === 'failed')) ? 'checked' : ''}> Odpočítať spotrebovaný filament zo skladu</label>
          <p class="muted small">Plánované tlače a odhady sa do štatistík nákladov nezapočítavajú.</p>`,
        onOpen: el => {
          const s = el.querySelector('[name=status]'), d = el.querySelector('[name=deduct]');
          s.addEventListener('change', () => { if (!wasDeducted) d.checked = s.value === 'done' || s.value === 'failed'; });
        },
        actions: [{ label: 'Zrušiť' }, {
          label: 'Uložiť', kind: 'primary', onClick: async el => {
            const fd = U.formData(el);
            j.status = fd.status;
            const keepTime = j.date ? new Date(j.date) : new Date();
            const d = new Date(fd.date + 'T00:00:00');
            d.setHours(keepTime.getHours(), keepTime.getMinutes());
            j.date = d.toISOString();
            if (!j.startAt) j.startAt = j.date;
            j.needsReview = false;
            normalize(j);
            const saved = await FM.store.saveJob(j, { deduct: !!fd.deduct && hasSpools });
            U.toast(this.editing ? 'Zmeny uložené' : 'Uložené', `${saved.name} · ${U.money(saved.cost.cost)}`, 'good');
            this.editing = null; this.job = blank(); this.plates = null; this.step = 1;
            if (saved.status === 'quote') { if (FM.views.estimates) FM.views.estimates.sel = saved.id; FM.go('estimates'); } else FM.go('history');
          }
        }]
      });
    },

    onData(kind) {
      if (!(kind === 'spools' || kind === 'printers' || kind === 'settings' || kind === 'all')) return;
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
