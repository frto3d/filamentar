/* Sklad doplnkov – magnety, lepidlá, svetlá, kabeláž a všetko, čo sa pridáva k výtlačkom.
   Nákup → cena za jednotku; v kalkulácii sa doplnky vyberajú zo skladu a pri uložení ako vytlačené sa odpočítajú. */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models, ui = FM.ui;

  const CAT_ICON = { 'Magnety': 'magnet', 'Lepidlá': 'glue', 'Svetlá': 'bulb', 'Kabeláž': 'plug', 'Skrutky a vložky': 'screw', 'Balenie': 'box', 'Iné': 'ring' };
  const qfmt = new Intl.NumberFormat('sk-SK', { maximumFractionDigits: 3 });
  /** Množstvo s jednotkou: „8 ks“, „0,5 g“, „3,2 m“. */
  const qty = (v, unit) => `${qfmt.format(U.n(v))} ${M.unitShort(unit)}`;
  /** Cena za jednotku: drobné sumy na 3 desatinné miesta (0,089 €). */
  const unitMoney = v => {
    const d = U.n(v) > 0 && U.n(v) < 1 ? 3 : 2;
    try { return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: U.currency(), minimumFractionDigits: 2, maximumFractionDigits: d }).format(U.n(v)); }
    catch (e) { return U.n(v).toFixed(d) + ' ' + U.currency(); }
  };
  const unitName = u => ({ ks: 'kus', g: 'gram', ml: 'ml', m: 'meter', bal: 'balenie' }[u] || 'kus');
  const icon = (cat, cls) => `<span class="sup-ic ${cls || ''}" aria-hidden="true">${FM.icons[CAT_ICON[cat] || 'ring'] || FM.icons.box}</span>`;
  const categories = () => {
    const set = FM.store.settings().supplyCategories;
    const base = Array.isArray(set) && set.length ? set.slice() : M.DEFAULT_SETTINGS.supplyCategories.slice();
    FM.store.supplies().forEach(s => { if (s.category && !base.includes(s.category)) base.push(s.category); });
    return base;
  };
  const value = s => U.n(s.remaining) * U.n(s.unitPrice);
  const lastBuy = s => (s.purchases || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
  /** Kde sa doplnok naposledy minul (vytlačené záznamy s odpočtom). */
  const usedIn = id => FM.store.jobs().filter(j => (j.deductedSupplies || []).some(x => x.supplyId === id))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map(j => ({ job: j, qty: (j.deductedSupplies.find(x => x.supplyId === id) || {}).qty || 0 }));

  // spoločné pre kalkulačku a nákupný zoznam
  FM.supplies = { icon, qty, unitMoney, unitName, categories, CAT_ICON };

  const V = FM.views.supplies = {
    title: 'Sklad doplnkov',
    q: '', cat: '', sort: 'category', sel: null,

    subtitle() {
      const list = FM.store.supplies();
      const total = list.reduce((a, s) => a + value(s), 0);
      return list.length ? `${list.length} ${U.plural(list.length, 'doplnok', 'doplnky', 'doplnkov')} · hodnota zásob ${U.money(total)}` : 'Magnety, lepidlá, svetlá, kabeláž a všetko, čo pridávaš k výtlačkom';
    },
    actions() {
      return `${FM.OFFLINE ? `<button class="btn" data-act="offline-export">${FM.icons.download}Exportovať zmeny</button>` : `<button class="btn" data-act="mobile">${FM.icons.file}Offline súbor</button>`}<button class="btn" data-act="purchase">${FM.icons.cart}Pridať nákup</button><button class="btn primary" data-act="new">${FM.icons.plus}Nový doplnok</button>`;
    },
    onAction(act) {
      if (act === 'new') this.edit(null);
      if (act === 'mobile') FM.views.inventory.mobile();
      if (act === 'offline-export') FM.offlineExport();
      if (act === 'purchase') this.purchase(FM.store.supply(this.sel) || FM.store.supplies()[0] || null);
    },
    open(params) {
      if (params && params.id) this.sel = params.id;
      if (params && params.buy) setTimeout(() => this.purchase(FM.store.supply(params.buy)), 60);
      if (params && params.new) setTimeout(() => this.edit(null, params.new === true ? null : params.new), 60);
    },

    list() {
      const cats = categories();
      const q = this.q.trim().toLowerCase();
      const all = FM.store.supplies();
      const norm = t => t.replace(/\s*[×x]\s*/g, '×'); // „6x3“ nájde aj „6 × 3“
      const hay = s => [s.name, s.variant, s.category, s.note, s.shop].join(' ').toLowerCase();
      const words = q.split(/\s+/).filter(Boolean);
      const list = all.filter(s => (!this.cat || s.category === this.cat) && words.every(w => hay(s).includes(w) || norm(hay(s)).includes(norm(w))));
      const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'sk') || String(a.variant || '').localeCompare(String(b.variant || ''), 'sk', { numeric: true });
      const sorters = {
        category: (a, b) => (cats.indexOf(a.category) - cats.indexOf(b.category)) || byName(a, b),
        name: byName,
        low: (a, b) => (M.supplyLow(b) - M.supplyLow(a)) || (U.n(a.remaining) / Math.max(1, U.n(a.minQty)) - U.n(b.remaining) / Math.max(1, U.n(b.minQty))) || byName(a, b),
        recent: (a, b) => String((lastBuy(b) || {}).date || b.created || '').localeCompare(String((lastBuy(a) || {}).date || a.created || ''))
      };
      return list.sort(sorters[this.sort] || sorters.category);
    },

    render(root) {
      this.root = root;
      const all = FM.store.supplies();
      if (!all.length) {
        root.innerHTML = ui.empty('Sklad doplnkov je prázdny', 'Zapíš magnety, lepidlá, svetlá, kabeláž a čokoľvek ďalšie – čo si kúpil a za koľko. V kalkulačke ich potom vyberieš a cena sa započíta sama.', `<button class="btn primary" data-new>${FM.icons.plus}Pridať prvý doplnok</button>`);
        root.querySelector('[data-new]').addEventListener('click', () => this.edit(null));
        return;
      }
      const cats = categories();
      const low = FM.store.lowSupplies();
      const list = this.list();
      if (!list.some(s => s.id === this.sel)) this.sel = list[0] ? list[0].id : null;
      const count = c => all.filter(s => s.category === c).length;
      root.innerHTML = `<div class="sup-view">
        ${low.length ? `<div class="note warn sup-low" role="status">${FM.icons.warn}<span class="grow"><b>${low.length === 1 ? 'Dochádza 1 doplnok' : `Dochádzajú ${low.length} ${U.plural(low.length, 'doplnok', 'doplnky', 'doplnkov')}`}:</b> ${low.map(s => `${U.esc(M.supplyTitle(s))} (${qty(s.remaining, s.unit)})`).join(' · ')}</span><button class="btn sm" data-shop>${FM.icons.cart}Do nákupného zoznamu</button></div>` : ''}
        <div class="toolbar">
          <div class="search">${FM.icons.search}<input class="input" data-q placeholder="Hľadať doplnok alebo veľkosť, napr. 6 × 3" value="${U.esc(this.q)}" aria-label="Hľadať doplnok"></div>
          <div class="grow"></div>
          <select class="input" data-sort style="width:190px" aria-label="Zoradiť">${[['category', 'Podľa kategórie'], ['name', 'Podľa názvu'], ['low', 'Najmenej na sklade'], ['recent', 'Posledný nákup']].map(([k, l]) => `<option value="${k}" ${this.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="chips sup-cats" role="group" aria-label="Kategória">
          <button class="chip ${!this.cat ? 'on' : ''}" data-cat="" aria-pressed="${!this.cat}">Všetko <span class="n">${all.length}</span></button>
          ${cats.map(c => `<button class="chip ${this.cat === c ? 'on' : ''}" data-cat="${U.esc(c)}" aria-pressed="${this.cat === c}">${U.esc(c)} <span class="n">${count(c)}</span></button>`).join('')}
          <button class="btn ghost sm" data-cats>Upraviť kategórie</button>
        </div>
        <div class="sup-layout">
          <section class="panel sup-list" aria-label="Doplnky">${list.length ? `<div class="table-scroll"><table class="list sup-table">
            <thead><tr><th style="width:37%">Doplnok</th><th style="width:17%">Kategória</th><th style="width:15%">Na sklade</th><th class="num" style="width:14%">Cena</th><th style="width:17%">Posledný nákup</th></tr></thead>
            <tbody>${list.map(s => {
              const lb = lastBuy(s), isLow = M.supplyLow(s);
              return `<tr class="click ${s.id === this.sel ? 'sel' : ''}" data-id="${s.id}" tabindex="0" aria-selected="${s.id === this.sel}">
                <td><span class="sup-name">${icon(s.category)}<span><b>${U.esc(s.name || 'Doplnok')}</b>${s.variant ? `<small>${U.esc(s.variant)}</small>` : ''}</span></span></td>
                <td class="muted">${U.esc(s.category || '')}</td>
                <td><span class="sup-stock ${isLow ? 'low' : ''}"><b>${qty(s.remaining, s.unit)}</b>${U.n(s.remaining) <= 0 && !s.archived ? '<span class="badge warn">minulo sa</span>' : isLow ? '<span class="badge warn">dochádza</span>' : ''}</span></td>
                <td class="num">${U.n(s.unitPrice) > 0 ? `${unitMoney(s.unitPrice)}/${M.unitShort(s.unit)}` : '<span class="muted">–</span>'}</td>
                <td>${lb ? `<span class="sup-buy"><span>${U.date(lb.date)}</span><small>${qty(lb.qty, s.unit)}</small></span>` : '<span class="muted">–</span>'}</td>
              </tr>`;
            }).join('')}</tbody></table></div>` : '<p class="muted" style="margin:16px">Tomuto hľadaniu nezodpovedá žiadny doplnok.</p>'}</section>
          <aside class="panel sup-detail" aria-label="Vybraný doplnok">${this.detail(FM.store.supply(this.sel))}</aside>
        </div>
      </div>`;
      this.bind(root);
    },

    detail(s) {
      if (!s) return '<p class="muted">Vyber doplnok v zozname.</p>';
      const buys = (s.purchases || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const used = usedIn(s.id).slice(0, 5);
      const shop = String(s.shop || '').trim();
      const isUrl = /^https?:\/\//i.test(shop);
      return `<div class="sup-head">${icon(s.category, 'lg')}<div><h2>${U.esc(s.name || 'Doplnok')}</h2><span class="muted">${U.esc([s.category, s.variant].filter(Boolean).join(' · '))}</span></div></div>
        <div class="sup-tiles">
          <div class="${M.supplyLow(s) ? 'low' : ''}"><span>Na sklade</span><b>${qty(s.remaining, s.unit)}</b></div>
          <div><span>Cena za ${unitName(s.unit)}</span><b>${U.n(s.unitPrice) > 0 ? unitMoney(s.unitPrice) : '–'}</b></div>
        </div>
        <dl class="kv">
          <dt class="k">Upozorniť pri</dt><dd class="v">${U.n(s.minQty) > 0 ? `menej ako ${qty(s.minQty, s.unit)}` : '<span class="muted">nenastavené</span>'}</dd>
          ${shop ? `<dt class="k">Obchod</dt><dd class="v">${isUrl ? `<button class="link" data-url="${U.esc(shop)}">otvoriť odkaz${FM.icons.external}</button>` : U.esc(shop)}</dd>` : ''}
          <dt class="k">Hodnota</dt><dd class="v">${U.money(value(s))}</dd>
          ${s.note ? `<dt class="k">Poznámka</dt><dd class="v">${U.esc(s.note)}</dd>` : ''}
        </dl>
        <div class="sup-sec">
          <h3>Nákupy</h3>
          ${buys.length ? `<table class="sup-buys">
            <thead><tr><th style="width:34%">Dátum</th><th class="num" style="width:20%">Množstvo</th><th class="num" style="width:22%">Spolu</th><th class="num" style="width:24%">Za ${M.unitShort(s.unit)}</th></tr></thead>
            <tbody>${buys.map((b, i) => `<tr><td>${U.date(b.date)}</td><td class="num">${qty(b.qty, s.unit)}</td><td class="num">${U.money(b.total)}</td><td class="num ${i ? 'muted' : ''}">${U.n(b.qty) > 0 ? unitMoney(U.n(b.total) / U.n(b.qty)) : '–'}</td></tr>`).join('')}</tbody>
          </table><span class="muted small">Do kalkulácie sa berie cena ${s.priceFromBuy === false ? 'zadaná ručne' : 'z posledného nákupu'}.</span>` : '<p class="muted small">Zatiaľ žiadny nákup. Pridaj ho tlačidlom nižšie – cena za jednotku sa vypočíta sama.</p>'}
        </div>
        ${FM.OFFLINE ? '' : `<div class="sup-sec">
          <h3>Naposledy použité v</h3>
          ${used.length ? `<ul class="sup-used">${used.map(u => `<li><button class="link" data-job="${u.job.id}">${U.esc(u.job.name)}</button><span class="muted">${qty(u.qty, s.unit)} · ${U.dateShort(u.job.date)}</span></li>`).join('')}</ul>` : '<p class="muted small">Zatiaľ nikde. V kalkulačke ho pridáš cez „Vybrať zo skladu doplnkov“ – odpočíta sa pri uložení ako Vytlačené.</p>'}
        </div>`}
        <button class="btn primary" data-d="buy">${FM.icons.cart}Pridať nákup</button>
        <div class="row" style="gap:10px"><button class="btn grow" data-d="edit">${FM.icons.edit}Upraviť</button><button class="btn grow" data-d="adjust">Opraviť stav</button></div>
        <button class="btn ghost danger" data-d="del">${FM.icons.trash}Zmazať doplnok</button>`;
    },

    bind(root) {
      const q = root.querySelector('[data-q]');
      if (q) q.addEventListener('input', U.debounce(e => { this.q = e.target.value; this.render(root); const i = root.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200));
      const so = root.querySelector('[data-sort]'); if (so) so.addEventListener('change', e => { this.sort = e.target.value; this.render(root); });
      root.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { this.cat = b.dataset.cat; this.render(root); }));
      const ce = root.querySelector('[data-cats]'); if (ce) ce.addEventListener('click', () => this.editCategories());
      const sh = root.querySelector('[data-shop]'); if (sh) sh.addEventListener('click', () => this.toShopping());
      root.querySelectorAll('tr[data-id]').forEach(tr => {
        const pick = () => { this.sel = tr.dataset.id; this.render(root); const t = root.querySelector(`tr[data-id="${this.sel}"]`); if (t) t.focus(); };
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      });
      const det = root.querySelector('.sup-detail');
      if (det) det.addEventListener('click', e => {
        const b = e.target.closest('[data-d],[data-url],[data-job]');
        if (!b) return;
        const s = FM.store.supply(this.sel);
        if (b.dataset.url) window.api.openExternal(b.dataset.url);
        else if (b.dataset.job) FM.go('calculator', { jobId: b.dataset.job });
        else if (b.dataset.d === 'buy') this.purchase(s);
        else if (b.dataset.d === 'edit') this.edit(s);
        else if (b.dataset.d === 'adjust') this.adjust(s);
        else if (b.dataset.d === 'del') this.remove(s);
      });
    },

    onData(kind) {
      if (['supplies', 'jobs', 'settings', 'all', 'spools'].includes(kind) && this.root && document.body.contains(this.root) && !document.querySelector('.modal-backdrop')) FM.rerender();
    },

    // ---------- Okná ----------
    unitSeg(cur) {
      return `<fieldset class="seg"><legend>Počítam v</legend>${M.SUPPLY_UNITS.map(([k, l]) => `<label class="${k === cur ? 'on' : ''}"><input type="radio" name="unit" value="${k}" ${k === cur ? 'checked' : ''}>${l}</label>`).join('')}</fieldset>`;
    },

    /** Nový doplnok alebo úprava. preset = { name, category } (napr. z kalkulačky). */
    edit(s, preset) {
      const isNew = !s;
      s = s || Object.assign({ name: '', variant: '', category: this.cat || categories()[0] || 'Iné', unit: 'ks', minQty: '', shop: '', note: '' }, preset || {});
      const cats = categories();
      const body = `
        <label class="field">Názov<input class="input input-lg" name="name" value="${U.esc(s.name)}" placeholder="napr. Neodymový magnet" required></label>
        <div class="grid2">
          <label class="field">Kategória<select class="input" name="category">${cats.map(c => `<option ${c === s.category ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}<option value="__new">+ Nová kategória…</option></select></label>
          <label class="field">Veľkosť alebo variant<input class="input" name="variant" value="${U.esc(s.variant || '')}" placeholder="napr. 6 × 3 mm, M3, teplá biela"></label>
        </div>
        <label class="field hidden" data-newcat>Názov novej kategórie<input class="input" name="newCategory" placeholder="napr. Farby a laky"></label>
        <div>${this.unitSeg(M.supplyUnit(s))}<span class="muted small">Lepidlo napr. v gramoch alebo ml, kábel a LED pásik v metroch. Každú veľkosť si ulož zvlášť – v kalkulácii ju vyberieš presne.</span></div>
        ${isNew ? `<fieldset class="sup-buy-box">
          <legend>Nákup</legend>
          <div class="grid3">
            <label class="field">Kúpené množstvo<div class="input-unit"><input class="input" name="qty" data-num inputmode="decimal" placeholder="napr. 100"><span data-u>${M.unitShort(M.supplyUnit(s))}</span></div></label>
            <label class="field">Cena spolu<div class="input-unit"><input class="input" name="total" data-num inputmode="decimal" placeholder="napr. 8,90"><span>${U.currency()}</span></div></label>
            <label class="field">Dátum<input class="input" type="date" name="date" value="${U.today()}"></label>
          </div>
          <p class="info-line" data-calc>Zadaj množstvo a cenu – cena za jednotku sa vypočíta sama.</p>
        </fieldset>`
        : `<label class="field">Cena za jednotku pre kalkuláciu<div class="input-unit" style="max-width:220px"><input class="input" name="unitPrice" data-num inputmode="decimal" value="${U.n(s.unitPrice) ? String(Math.round(U.n(s.unitPrice) * 10000) / 10000).replace('.', ',') : ''}"><span data-u2>${U.currency()}/${M.unitShort(M.supplyUnit(s))}</span></div><span class="muted small">Pri novom nákupe sa nastaví sama. Zostatok opravíš tlačidlom „Opraviť stav“.</span></label>`}
        <div class="grid2">
          <label class="field">Upozorniť, keď zostane menej ako<div class="input-unit"><input class="input" name="minQty" data-num inputmode="decimal" value="${U.n(s.minQty) ? String(s.minQty).replace('.', ',') : ''}" placeholder="nepovinné"><span data-u>${M.unitShort(M.supplyUnit(s))}</span></div></label>
          <label class="field">Obchod alebo odkaz<input class="input" name="shop" value="${U.esc(s.shop || '')}" placeholder="napr. odkaz na e-shop"></label>
        </div>
        <label class="field">Poznámka<input class="input" name="note" value="${U.esc(s.note || '')}" placeholder="nepovinné"></label>`;
      U.modal({
        title: isNew ? 'Nový doplnok' : 'Upraviť doplnok', body, wide: true,
        onClose: () => { this.onSaved = null; }, // zrušené okno z kalkulačky nesmie ovplyvniť ďalšie uloženie
        onOpen: el => {
          const sel = el.querySelector('[name=category]'), nc = el.querySelector('[data-newcat]');
          sel.addEventListener('change', () => { nc.classList.toggle('hidden', sel.value !== '__new'); if (sel.value === '__new') nc.querySelector('input').focus(); });
          const upd = () => {
            const unit = (el.querySelector('[name=unit]:checked') || {}).value || 'ks';
            el.querySelectorAll('.seg label').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
            el.querySelectorAll('[data-u]').forEach(x => { x.textContent = M.unitShort(unit); });
            const u2 = el.querySelector('[data-u2]'); if (u2) u2.textContent = `${U.currency()}/${M.unitShort(unit)}`;
            const c = el.querySelector('[data-calc]');
            if (c) {
              const q = U.n(el.querySelector('[name=qty]').value), t = U.n(el.querySelector('[name=total]').value);
              c.innerHTML = q > 0 && t > 0 ? `Vychádza <b>${unitMoney(t / q)} za ${M.unitShort(unit)}</b> · na sklade bude ${qty(q, unit)}` : 'Zadaj množstvo a cenu – cena za jednotku sa vypočíta sama.';
            }
          };
          el.addEventListener('input', upd); el.addEventListener('change', upd);
        },
        actions: [{ label: 'Zrušiť' }, {
          label: isNew ? 'Uložiť doplnok' : 'Uložiť zmeny', kind: 'primary', onClick: async el => {
            const fd = U.formData(el);
            const name = String(fd.name || '').trim();
            if (!name) { U.toast('Zadaj názov doplnku', 'napr. Neodymový magnet', 'bad'); el.querySelector('[name=name]').focus(); return false; }
            let category = fd.category;
            if (category === '__new') {
              category = String(fd.newCategory || '').trim();
              if (!category) { U.toast('Zadaj názov novej kategórie', '', 'bad'); return false; }
              if (!categories().includes(category)) await FM.store.setSettings({ supplyCategories: categories().concat([category]) });
            }
            const unit = fd.unit || 'ks';
            const now = new Date().toISOString(); // časy zmien – pri importe z offline súboru platí novšia
            const item = { editedAt: now, name, variant: String(fd.variant || '').trim(), category, unit, minQty: U.n(fd.minQty) || 0, shop: String(fd.shop || '').trim(), note: String(fd.note || '').trim() };
            if (isNew) {
              const q = U.n(fd.qty), t = U.n(fd.total);
              item.remaining = q > 0 ? q : 0;
              item.unitPrice = q > 0 && t > 0 ? t / q : 0;
              item.priceAt = now;
              item.purchases = q > 0 ? [{ id: U.uid(), at: now, date: new Date((fd.date || U.today()) + 'T12:00:00').toISOString(), qty: q, total: t, shop: item.shop }] : [];
            } else {
              item.id = s.id;
              const up = U.n(fd.unitPrice);
              if (Math.abs(up - U.n(s.unitPrice)) > 1e-6) { item.unitPrice = up; item.priceFromBuy = false; item.priceAt = now; }
            }
            const saved = await FM.store.save('supplies', item);
            this.sel = saved.id; this.cat = this.cat && this.cat !== category ? '' : this.cat;
            U.toast(isNew ? 'Doplnok uložený' : 'Zmeny uložené', `${M.supplyTitle(saved)}${saved.unitPrice ? ' · ' + unitMoney(saved.unitPrice) + '/' + M.unitShort(saved.unit) : ''}`, 'good');
            if (this.onSaved) { const f = this.onSaved; this.onSaved = null; f(saved); }
            else if (FM.views.supplies === this && this.root && document.body.contains(this.root)) this.render(this.root);
          }
        }]
      });
    },

    purchase(s) {
      if (!s) { this.edit(null); return; }
      const hasPrice = U.n(s.unitPrice) > 0;
      U.modal({
        title: 'Pridať nákup',
        body: `<div class="sup-head">${icon(s.category, 'lg')}<div><b>${U.esc(M.supplyTitle(s))}</b><div class="muted">na sklade ${qty(s.remaining, s.unit)}${hasPrice ? ` · doteraz ${unitMoney(s.unitPrice)}/${M.unitShort(s.unit)}` : ''}</div></div></div>
          <div class="grid2">
            <label class="field">Kúpené množstvo<div class="input-unit"><input class="input" name="qty" data-num inputmode="decimal" placeholder="napr. 50"><span>${M.unitShort(s.unit)}</span></div></label>
            <label class="field">Cena spolu<div class="input-unit"><input class="input" name="total" data-num inputmode="decimal" placeholder="napr. 4,90"><span>${U.currency()}</span></div></label>
          </div>
          <label class="field">Dátum<input class="input" type="date" name="date" value="${U.today()}"></label>
          <p class="info-line" data-calc>Zadaj množstvo a cenu.</p>
          ${hasPrice ? '<label class="check"><input type="checkbox" name="usePrice" checked> Novú cenu použiť v kalkulácii</label>' : ''}
          <label class="field">Obchod alebo odkaz<input class="input" name="shop" value="${U.esc(s.shop || '')}" placeholder="nepovinné"></label>`,
        onOpen: el => {
          const upd = () => {
            const q = U.n(el.querySelector('[name=qty]').value), t = U.n(el.querySelector('[name=total]').value);
            el.querySelector('[data-calc]').innerHTML = q > 0 ? `${t > 0 ? `Vychádza <b>${unitMoney(t / q)} za ${M.unitShort(s.unit)}</b>${hasPrice ? ` (doteraz ${unitMoney(s.unitPrice)})` : ''} · ` : ''}na sklade bude ${qty(U.n(s.remaining) + q, s.unit)}` : 'Zadaj množstvo a cenu.';
          };
          el.addEventListener('input', upd);
        },
        actions: [{ label: 'Zrušiť' }, {
          label: 'Pridať nákup', kind: 'primary', icon: 'cart', onClick: async el => {
            const fd = U.formData(el);
            const q = U.n(fd.qty), t = U.n(fd.total);
            if (!(q > 0)) { U.toast('Zadaj kúpené množstvo', '', 'bad'); el.querySelector('[name=qty]').focus(); return false; }
            const cur = FM.store.supply(s.id) || s;
            const usePrice = t > 0 && (!hasPrice || !!fd.usePrice);
            const now = new Date().toISOString();
            const item = {
              id: s.id, remaining: Math.round((U.n(cur.remaining) + q) * 1000) / 1000,
              purchases: [{ id: U.uid(), at: now, date: new Date((fd.date || U.today()) + 'T12:00:00').toISOString(), qty: q, total: t, shop: String(fd.shop || '').trim() }].concat(cur.purchases || []),
              shop: String(fd.shop || '').trim() || cur.shop || ''
            };
            if (usePrice) { item.unitPrice = t / q; item.priceFromBuy = true; item.priceAt = now; }
            const saved = await FM.store.save('supplies', item);
            this.sel = saved.id;
            U.toast('Nákup pridaný', `${M.supplyTitle(saved)} · na sklade ${qty(saved.remaining, saved.unit)}`, 'good');
            if (FM.views.supplies === this && this.root && document.body.contains(this.root)) this.render(this.root);
          }
        }]
      });
    },

    adjust(s) {
      if (!s) return;
      U.modal({
        title: 'Opraviť stav',
        body: `<p class="muted" style="margin-top:0">${U.esc(M.supplyTitle(s))} – zadaj, koľko máš naozaj (napr. po spočítaní).</p>
          <label class="field">Na sklade<div class="input-unit" style="max-width:220px"><input class="input" name="remaining" data-num inputmode="decimal" value="${String(U.n(s.remaining)).replace('.', ',')}"><span>${M.unitShort(s.unit)}</span></div></label>`,
        actions: [{ label: 'Zrušiť' }, {
          label: 'Uložiť', kind: 'primary', onClick: async el => {
            const raw = el.querySelector('[name=remaining]').value.trim(), v = U.n(raw);
            if (!/\d/.test(raw) || !(v >= 0)) { U.toast('Zadaj, koľko máš na sklade', 'napr. 0, 25 alebo 3,5', 'bad'); el.querySelector('[name=remaining]').focus(); return false; }
            const saved = await FM.store.save('supplies', { id: s.id, remaining: v, remainingAt: new Date().toISOString() });
            U.toast('Stav opravený', `${M.supplyTitle(saved)} · ${qty(saved.remaining, saved.unit)}`, 'good');
            if (this.root && document.body.contains(this.root)) this.render(this.root);
          }
        }]
      });
    },

    remove(s) {
      if (!s) return;
      const inQuotes = FM.store.jobs().filter(j => j.status === 'quote' || j.status === 'planned').some(j => JSON.stringify([j.extras, j.items, j.sharedExtras]).includes(s.id));
      U.modal({
        title: 'Zmazať doplnok?',
        body: `<p><b>${U.esc(M.supplyTitle(s))}</b> sa zo skladu doplnkov odstráni aj s nákupmi.</p>${inQuotes ? '<p class="muted small">V uložených odhadoch a plánovaných tlačiach ostane s pôvodnou cenou, zo skladu sa už odpočítavať nebude.</p>' : ''}`,
        actions: [{ label: 'Nechať' }, {
          label: 'Zmazať', kind: 'danger solid', onClick: async () => {
            await FM.store.remove('supplies', s.id);
            this.sel = null;
            U.toast('Doplnok zmazaný', M.supplyTitle(s));
            if (this.root && document.body.contains(this.root)) FM.rerender();
          }
        }]
      });
    },

    editCategories() {
      const cats = categories();
      const used = c => FM.store.supplies().filter(s => s.category === c).length;
      const row = (c, i) => `<div class="row cat-row" data-i="${i}"><input class="input grow" value="${U.esc(c)}" data-orig="${U.esc(c)}" aria-label="Kategória ${i + 1}"><span class="muted small" style="width:80px">${used(c)} ${U.plural(used(c), 'doplnok', 'doplnky', 'doplnkov')}</span><button class="btn ghost icon" data-del aria-label="Odstrániť kategóriu ${U.esc(c)}">${FM.icons.trash}</button></div>`;
      U.modal({
        title: 'Kategórie doplnkov',
        body: `<p class="muted" style="margin-top:0">Premenovanie sa prenesie na všetky doplnky. Doplnky z odstránenej kategórie sa presunú do „Iné“.</p>
          <div class="stack tight" data-rows>${cats.map(row).join('')}</div>
          <button class="btn dashed" data-add style="margin-top:10px">${FM.icons.plus}Pridať kategóriu</button>`,
        onOpen: el => {
          el.querySelector('[data-add]').addEventListener('click', () => {
            const box = el.querySelector('[data-rows]');
            box.insertAdjacentHTML('beforeend', row('', box.children.length));
            box.lastElementChild.querySelector('input').focus();
          });
          el.querySelector('[data-rows]').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (b) b.closest('.cat-row').remove(); });
        },
        actions: [{ label: 'Zrušiť' }, {
          label: 'Uložiť', kind: 'primary', onClick: async el => {
            const rows = [...el.querySelectorAll('.cat-row input')].map(i => ({ orig: i.dataset.orig, name: i.value.trim() })).filter(r => r.name);
            const next = [...new Set(rows.map(r => r.name))];
            if (!next.includes('Iné')) next.push('Iné');
            const rename = Object.fromEntries(rows.filter(r => r.orig && r.orig !== r.name).map(r => [r.orig, r.name]));
            for (const s of FM.store.supplies()) {
              const to = rename[s.category] || (next.includes(s.category) ? null : 'Iné');
              if (to && to !== s.category) await FM.store.save('supplies', { id: s.id, category: to, editedAt: new Date().toISOString() });
            }
            await FM.store.setSettings({ supplyCategories: next });
            if (this.cat && !next.includes(this.cat)) this.cat = rename[this.cat] || '';
            U.toast('Kategórie uložené');
            if (this.root && document.body.contains(this.root)) this.render(this.root);
          }
        }]
      });
    },

    /** Doplnky, ktoré dochádzajú, do „Môj zoznam“ v nákupnom zozname. */
    async toShopping(ids) {
      const low = ids ? ids.map(id => FM.store.supply(id)).filter(Boolean) : FM.store.lowSupplies();
      const have = new Set((FM.state.data.shopping || []).filter(x => !x.done && x.supplyId).map(x => x.supplyId));
      let n = 0;
      for (const s of low) {
        if (have.has(s.id)) continue;
        await FM.store.save('shopping', { text: `${M.supplyTitle(s)} (doplnok${s.shop ? ', ' + s.shop : ''})`, done: false, supplyId: s.id });
        n++;
      }
      U.toast(n ? 'Pridané do nákupného zoznamu' : 'Už je v nákupnom zozname', low.map(s => M.supplyTitle(s)).join(', '), n ? 'good' : '', { label: 'Otvoriť zoznam', onClick: () => FM.go('inventory', 'shopping') });
      if (this.root && document.body.contains(this.root) && FM.views.supplies === this) this.render(this.root);
    }
  };
})();
