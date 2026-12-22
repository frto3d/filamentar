/* Zoznam 3D návrhov – uložené odhady ceny tlače (aj nacenenia s viacerými vecami v jednom riadku) */
(function () {
  const FM = window.FM;
  const U = FM.util;
  const isQ = j => FM.calc.isQuote(j);
  const words = j => [j.name, j.title, j.forWhom, j.notes].concat(isQ(j) ? j.items.map(it => it.name) : []);
  const itemImg = it => { const m = (it.images || []).find(i => i.id === it.mainImage); return it.thumbnail || (m && m.src) || null; };
  /** Náhľad v riadku: pri nacenení mriežka zo 4 vecí. */
  const thumbCell = j => {
    if (!isQ(j) || j.items.length < 2) return `<span class="est-th">${j.thumbnail ? `<img src="${j.thumbnail}" alt="">` : FM.icons.box}</span>`;
    return `<span class="est-th grid">${j.items.slice(0, 4).map(it => { const src = itemImg(it); return `<span>${src ? `<img src="${src}" alt="">` : FM.icons.box}</span>`; }).join('')}</span>`;
  };

  const V = FM.views.estimates = {
    title: 'Zoznam 3D návrhov',
    q: '', period: 'year', sort: 'new', sel: null,

    list() {
      const now = new Date();
      const from = this.period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : this.period === 'year' ? new Date(now.getFullYear(), 0, 1) : null;
      const q = this.q.trim().toLowerCase();
      const out = FM.store.jobs().filter(j => j.status === 'quote')
        .filter(j => !from || new Date(j.date) >= from)
        .filter(j => !q || words(j).some(x => (x || '').toLowerCase().includes(q)))
        .map(j => ({ j, r: j.cost || FM.store.compute(j) }));
      if (this.sort === 'price') out.sort((a, b) => (b.r.priceGross || 0) - (a.r.priceGross || 0));
      else if (this.sort === 'who') out.sort((a, b) => (a.j.forWhom || '~').localeCompare(b.j.forWhom || '~', 'sk') || new Date(b.j.date) - new Date(a.j.date));
      else out.sort((a, b) => new Date(b.j.date) - new Date(a.j.date));
      return out;
    },

    subtitle() {
      const n = FM.store.jobs().filter(j => j.status === 'quote').length;
      return n ? `${n} ${U.plural(n, 'uložený odhad', 'uložené odhady', 'uložených odhadov')}` : 'Uložené odhady ceny tlače';
    },
    actions() { return `<button class="btn primary" data-act="new">${FM.icons.plus}Nová kalkulácia</button>`; },
    onAction(act) {
      if (act === 'new') { const c = FM.views.calculator; c.editing = null; c.job = null; c.step = 1; FM.go('calculator'); }
    },

    render(root) {
      this.root = root;
      const all = FM.store.jobs().filter(j => j.status === 'quote');
      if (!all.length) {
        root.innerHTML = `<div class="panel">${FM.ui.empty('Zatiaľ žiadne uložené odhady', 'V Kalkulačke vyrátaj, koľko vyjde tlač, a v poslednom kroku ju ulož ako odhad. Nájdeš ju potom tu.', `<button class="btn primary" data-new>${FM.icons.plus}Nová kalkulácia</button>`)}</div>`;
        root.querySelector('[data-new]').addEventListener('click', () => this.onAction('new'));
        return;
      }
      const rows = this.list();
      if (!rows.some(x => x.j.id === this.sel)) this.sel = rows[0] ? rows[0].j.id : null;
      const year = new Date().getFullYear();
      const sum = rows.reduce((a, x) => a + (x.r.priceGross || 0), 0);
      root.innerHTML = `<div class="est-list">
        <div class="toolbar">
          <div class="search grow" style="max-width:460px">${FM.icons.search}<input class="input" data-q placeholder="Hľadať model, meno alebo poznámku" value="${U.esc(this.q)}" aria-label="Hľadať v odhadoch"></div>
          <select class="input" data-period style="width:170px" aria-label="Obdobie"><option value="year" ${this.period === 'year' ? 'selected' : ''}>Celý rok ${year}</option><option value="month" ${this.period === 'month' ? 'selected' : ''}>Tento mesiac</option><option value="all" ${this.period === 'all' ? 'selected' : ''}>Všetky roky</option></select>
          <select class="input" data-sort style="width:160px" aria-label="Zoradiť"><option value="new" ${this.sort === 'new' ? 'selected' : ''}>Najnovšie</option><option value="price" ${this.sort === 'price' ? 'selected' : ''}>Najdrahšie</option><option value="who" ${this.sort === 'who' ? 'selected' : ''}>Podľa mena</option></select>
        </div>
        <div class="est-cols">
          <div class="panel flush">${rows.length ? `<table class="list est-table-list">
            <thead><tr><th style="width:52%">Model a pre koho</th><th style="width:18%">Dátum</th><th class="num" style="width:12%">Kusov</th><th class="num" style="width:18%">Spolu</th></tr></thead>
            <tbody>${rows.map(({ j, r }) => `<tr class="click ${j.id === this.sel ? 'sel' : ''}" data-id="${j.id}" tabindex="0" aria-selected="${j.id === this.sel}">
              <td><span class="est-row">${thumbCell(j)}<span><b>${U.esc(j.name || 'Bez názvu')}</b><span class="muted small">${j.forWhom ? U.esc(j.forWhom) : 'bez mena'}${isQ(j) && j.items.length > 1 ? ` · ${j.items.length} ${U.plural(j.items.length, 'vec', 'veci', 'vecí')}` : ''}</span></span></span></td>
              <td>${U.date(j.date)}</td><td class="num">${U.fmt(r.totalPieces || 1)}</td><td class="num"><b>${U.money(r.priceGross)}</b></td></tr>`).join('')}</tbody>
            <tfoot><tr><td class="muted">${rows.length} ${U.plural(rows.length, 'odhad', 'odhady', 'odhadov')}${this.period === 'year' ? ` v roku ${year}` : this.period === 'month' ? ' tento mesiac' : ''}</td><td></td><td></td><td class="num"><b>${U.money(sum)}</b></td></tr></tfoot>
          </table>` : `<p class="muted" style="padding:20px">Tomuto hľadaniu nezodpovedá žiadny odhad.</p>`}</div>
          <aside class="panel est-detail" aria-label="Vybraný odhad">${this.detail()}</aside>
        </div>
      </div>`;
      this.bind();
    },

    detail() {
      const j = FM.store.jobs().find(x => x.id === this.sel);
      if (!j) return '<p class="muted">Vyber odhad zo zoznamu.</p>';
      const job = FM.estimate.normalize(JSON.parse(JSON.stringify(j)));
      const r = isQ(job) ? FM.store.compute(job) : (j.cost || FM.store.compute(job));
      const g = v => `${U.fmt(v, 3).replace(/0$/, '').replace(/,$/, '')} €/g`;
      let mode;
      if (isQ(job)) {
        const set = FM.store.settings();
        const ov = job.overrides || {};
        const pct = ov.markupPct !== undefined && ov.markupPct !== null && ov.markupPct !== '' ? Number(ov.markupPct) : Number(set.markupPct);
        const common = job.pricing && job.pricing.mode === 'perGram' ? g(job.pricing.perGram) : `prirážka ${U.fmt(pct)} %`;
        const how = x => (x.job.pricing.mode === 'manual' ? 'zadaná ručne' : x.job.pricing.mode === 'perGram' ? g(x.job.pricing.perGram) : `prirážka ${U.fmt(Math.round((x.r.markup || 0) * 100))} %`);
        const own = r.items.filter(x => x.item.ownPricing);
        if (r.items.length === 1 && own.length) mode = how(own[0]);
        else mode = (own.length === r.items.length ? [] : [common]).concat(own.map(x => `${U.esc(x.item.name || 'vec')} – ${how(x)}`)).join('<br>');
      } else mode = job.pricing && job.pricing.mode === 'manual' ? 'zadaná ručne' : job.pricing && job.pricing.mode === 'perGram' ? g(job.pricing.perGram) : `prirážka ${Math.round((r.markup || 0) * 100)} %`;
      const printers = [...new Set((isQ(job) ? job.items.map(it => it.printerId) : [j.printerId]))].map(id => FM.store.printerName(id));
      return `${FM.estimate.mini(job, r)}
        <dl class="kv">
          <dt class="k">Spôsob ceny</dt><dd class="v">${mode}</dd>
          <dt class="k">Náklady</dt><dd class="v">${U.money(r.cost)} · navyše ${U.money(r.profit)}</dd>
          <dt class="k">${printers.length > 1 ? 'Tlačiarne' : 'Tlačiareň'}</dt><dd class="v">${U.esc(printers.join(', '))}</dd>
          ${j.notes ? `<dt class="k">Poznámka</dt><dd class="v">${U.esc(j.notes)}</dd>` : ''}
        </dl>
        <button type="button" class="btn primary lg" data-d="view">Zobraziť odhad</button>
        <div class="row" style="gap:10px"><button type="button" class="btn grow" data-d="edit">${FM.icons.edit}Upraviť</button><button type="button" class="btn grow" data-d="copy">${FM.icons.copy}Použiť ako nový</button></div>
        <div class="row" style="gap:10px"><button type="button" class="btn grow" data-d="print">${FM.icons.print}Vytlačiť</button><button type="button" class="btn grow ghost danger" data-d="delete">${FM.icons.trash}Zmazať</button></div>`;
    },

    bind() {
      const root = this.root;
      const q = root.querySelector('[data-q]');
      q.addEventListener('input', U.debounce(e => {
        this.q = e.target.value; this.render(root);
        const i = root.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length);
      }, 200));
      root.querySelector('[data-period]').addEventListener('change', e => { this.period = e.target.value; this.render(root); });
      root.querySelector('[data-sort]').addEventListener('change', e => { this.sort = e.target.value; this.render(root); });
      root.querySelectorAll('tr[data-id]').forEach(tr => {
        const pick = () => { this.sel = tr.dataset.id; this.render(root); const t = root.querySelector(`tr[data-id="${this.sel}"]`); if (t) t.focus(); };
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      });
      root.querySelector('.est-detail').addEventListener('click', async e => {
        const b = e.target.closest('[data-d]');
        if (!b) return;
        const j = FM.store.jobs().find(x => x.id === this.sel);
        if (!j) return;
        const c = FM.views.calculator;
        if (b.dataset.d === 'view') FM.go('calculator', { jobId: j.id, step: 'preview' });
        else if (b.dataset.d === 'edit') FM.go('calculator', { jobId: j.id, step: 3 });
        else if (b.dataset.d === 'copy') { c.editing = null; FM.go('calculator', { copyOf: j.id }); U.toast('Nový odhad podľa starého', 'Uprav, čo treba, a ulož ho ako nový.'); }
        else if (b.dataset.d === 'print') { const job = FM.estimate.normalize(JSON.parse(JSON.stringify(j))); FM.estimate.print(job, FM.store.compute(job)); }
        else if (b.dataset.d === 'delete') {
          U.modal({
            title: 'Zmazať odhad?',
            body: `<p>${isQ(j) && j.items.length > 1 ? `Nacenenie <b>${U.esc(j.name || 'Bez názvu')}</b> (${j.items.length} ${U.plural(j.items.length, 'vec', 'veci', 'vecí')})` : `Odhad <b>${U.esc(j.name || 'Bez názvu')}</b>`} z ${U.date(j.date)} sa natrvalo odstráni.</p>`,
            actions: [{ label: 'Nechať' }, { label: 'Zmazať', kind: 'danger solid', onClick: async () => {
              await FM.store.removeJob(j.id, { restore: true });
              this.sel = null;
              U.toast('Odhad zmazaný', j.name || '');
              FM.rerender();
            } }]
          });
        }
      });
    },

    onData(kind) { if (kind === 'jobs' || kind === 'all' || kind === 'printers' || kind === 'settings') FM.rerender(); }
  };
})();
