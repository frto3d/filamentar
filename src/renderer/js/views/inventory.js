/* Sklad filamentov */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui, M = FM.models;

  const VIEW_KEY = 'fm-sklad-zobrazenie', SLOT = 70; // šírka jednej cievky na regáli v px
  const shelfCap = box => Math.max(3, Math.floor((box.clientWidth || 800) / SLOT)); // koľko cievok sa zmestí na jednu policu
  const SHELF_ICON = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M3 11h18M3 21h18M6 3v8M10 5v6M14 3v8M18 5v6M7 14v7M12 13v8M17 14v7"/></svg>';

  const V = FM.views.inventory = {
    title: 'Sklad filamentov',
    // sort: '' = predvolené podľa zobrazenia (regál po materiáloch, karty podľa farby)
    tab: 'spools', q: '', mat: '', filter: 'active', sort: '', view: savedView(), sel: null,
    subtitle() {
      const act = FM.store.activeSpools();
      const g = act.reduce((a, s) => a + Number(s.remaining || 0), 0);
      const val = act.reduce((a, s) => a + Number(s.remaining || 0) / 1000 * FM.calc.spoolPricePerKg(s, FM.store.settings()), 0);
      return `${act.length} ${U.plural(act.length, 'cievka', 'cievky', 'cievok')}, ${kilos(g)}, hodnota zásob ${U.money(val)}`;
    },
    actions: () => FM.OFFLINE
      ? `<button class="btn" data-act="offline-export">${FM.icons.download}Exportovať zmeny</button><button class="btn primary" data-act="new">${FM.icons.plus}Pridať cievku</button>`
      : `<button class="btn" data-act="mobile">${FM.icons.file}Offline súbor</button><button class="btn" data-act="labels">${FM.icons.tag}Vytlačiť štítky</button><button class="btn primary" data-act="new">${FM.icons.plus}Pridať cievku</button>`,
    open(params) {
      if (params === 'new' || (params && params.new)) setTimeout(() => V.edit(null), 50);
      if (params === 'shopping') this.tab = 'shopping';
      if (params === 'library') this.tab = 'library';
      if (params && params.id) { this.tab = 'spools'; this.view = 'shelf'; this.sel = params.id; this.q = ''; const s = FM.store.spool(params.id); this.filter = s && (s.status === 'archived' || s.status === 'empty') ? 'all' : 'active'; }
    },
    onAction(act) { if (act === 'new') this.edit(null); if (act === 'labels') this.labels(); if (act === 'mobile') this.mobile(); if (act === 'offline-export') FM.offlineExport(); },

    // ---------- Offline súbor (sklad a kalkulačka v jednom HTML) ----------
    async mobile() {
      const m = U.modal({
        title: 'Offline súbor', wide: true,
        body: `<p class="muted">Jeden súbor, v ktorom je sklad filamentov, sklad doplnkov, knižnica filamentov a kalkulačka ceny tlače s ukladaním odhadov. Otvoríš ho dvojklikom v prehliadači na ľubovoľnom počítači. Funguje úplne offline: bez internetu, bez inštalácie, bez GitHubu aj bez Claude.</p>
          <div class="mob-steps">
            <div class="mob-step"><b>1. Vytvor offline súbor</b><p class="muted small">V súbore budú aktuálne cievky, doplnky aj s nákupmi, tvoja knižnica, tlačiarne (len údaje pre výpočet ceny, bez IP adresy a prístupového kódu) a ceny z Nastavení.</p>
              <button class="btn" data-mob="html">${FM.icons.download}Vytvoriť offline súbor</button></div>
            <div class="mob-step"><b>2. Importuj zmeny</b><p class="muted small">V offline súbore klikni na „Exportovať zmeny“ a súbor so zmenami načítaj tu. Pred zápisom uvidíš, čo sa zmení. Zostatok odvážený v offline súbore sa zníži o to, čo tlačiareň medzitým spotrebovala. Nákupy doplnkov sa pripočítajú k tomu, čo máš v sklade, a uložené odhady pribudnú do Zoznamu 3D návrhov.</p>
              <button class="btn primary" data-mob="changes">${FM.icons.upload}Importovať zmeny</button></div>
          </div>`,
        actions: [{ label: 'Zavrieť' }]
      });
      m.el.addEventListener('click', async e => {
        const b = e.target.closest('[data-mob]');
        if (!b) return;
        if (b.dataset.mob === 'html') await this.saveOffline();
        if (b.dataset.mob === 'changes') { m.close(); this.importMobile(); }
      });
    },

    async saveOffline() {
      const html = await window.api.offlineHtml();
      const r = await window.api.saveFile({ defaultName: `Filamentar-offline-${U.today()}.html`, content: html, filters: [{ name: 'Stránka', extensions: ['html'] }] });
      if (r && r.ok) U.toast('Offline súbor vytvorený', r.path ? r.path + ' – otvor ho dvojklikom.' : 'Otvor ho dvojklikom v prehliadači.', 'good');
    },

    async importMobile() {
      const f = await window.api.openFile({ title: 'Vyber zmeny z offline súboru', filters: [{ name: 'Zmeny z offline súboru', extensions: ['json'] }] });
      if (!f) return;
      let changes;
      try { changes = JSON.parse(new TextDecoder().decode(f.data)); } catch (e) { U.toast('Súbor sa nedá prečítať', '', 'bad'); return; }
      let plan;
      try { plan = await window.api.mobilePreview(changes); } catch (e) { U.toast('Toto nie sú zmeny z offline súboru', e.message, 'bad'); return; }
      const ICON = { purchase: 'cart', category: 'tag', add: 'plus', edit: 'edit', remaining: 'scale', delete: 'trash', library: 'book', skip: 'check', missing: 'warn' };
      const NAME = { purchase: 'Nákup', category: 'Kategórie', add: 'Pridať', edit: 'Upraviť', remaining: 'Zostatok', delete: 'Vymazať', library: 'Knižnica', skip: 'Bez zmeny', missing: 'Chýba' };
      const item = i => `<div class="mob-item ${i.kind} ${i.conflict ? 'conflict' : ''}"><span class="badge ${i.kind === 'delete' || i.kind === 'missing' ? 'warn' : i.kind === 'skip' ? '' : 'accent'}">${FM.icons[ICON[i.kind]] || ''}${NAME[i.kind] || i.kind}</span>
        <div><b>${U.esc(i.code ? i.code + ' · ' : '')}${U.esc(i.label)}</b><div class="muted small">${U.esc(i.detail)}</div></div></div>`;
      const parts = [['Filamenty', plan.items.filter(i => !i.group)], ['Doplnky', plan.items.filter(i => i.group === 'supplies')], ['Odhady', plan.items.filter(i => i.group === 'jobs')]].filter(x => x[1].length);
      const rows = parts.map(([h, list]) => (parts.length > 1 || h !== 'Filamenty' ? `<h3 class="mob-h">${h}</h3>` : '') + list.map(item).join('')).join('');
      U.modal({
        title: 'Zmeny z offline súboru', wide: true,
        body: `${plan.already ? '<div class="note small">Tento súbor si už načítal. Zapíše sa len to, čo sa medzitým nezapísalo.</div>' : ''}
          <p class="muted small">Súbor ${U.esc(f.name)}${changes.createdAt ? ' z ' + U.esc(new Date(changes.createdAt).toLocaleString('sk-SK')) : ''}. Zostatok odvážený v offline súbore sa zníži o to, čo tlačiarne spotrebovali po vážení.</p>
          <div class="mob-list">${rows || '<p class="muted">Súbor neobsahuje žiadne zmeny.</p>'}</div>`,
        actions: [{ label: 'Zrušiť' }, { label: plan.active ? `Zapísať zmeny (${plan.active})` : 'Nie je čo zapísať', kind: 'primary', onClick: async () => {
          if (!plan.active) return;
          const r = await window.api.mobileApply(changes);
          U.toast('Zmeny z offline súboru zapísané', `${r.applied} ${U.plural(r.applied, 'zmena', 'zmeny', 'zmien')}. Na ďalšiu prácu offline si vytvor nový súbor.`, 'good', { label: 'Vytvoriť nový offline súbor', onClick: () => this.saveOffline() });
        } }]
      });
    },
    onData() { FM.rerender(); },

    /** Živý odpočet: počas tlače prepíše len zostatky cievok, z ktorých sa tlačí (bez prekreslenia celého skladu). */
    onPrinter() {
      if (!this.root) return;
      const use = ui.liveUse();
      const sig = JSON.stringify(Object.keys(use).sort().map(k => [k, Math.round(use[k])]));
      if (sig === this.liveSig) return;
      const ids = new Set(Object.keys(use).concat(Object.keys(this.liveIds || {})));
      this.liveSig = sig; this.liveIds = use;
      ids.forEach(id => {
        const s = FM.store.spool(id);
        if (!s) return;
        this.root.querySelectorAll(`[data-live-w="${id}"]`).forEach(el => ui.setHtml(el, cardWeight(s, !!el.dataset.low, use)));
        this.root.querySelectorAll(`[data-live-t="${id}"]`).forEach(el => ui.setHtml(el, tableWeight(s, use)));
        this.root.querySelectorAll(`[data-live-s="${id}"]`).forEach(el => ui.setHtml(el, shelfSpool(s, use)));
        if (this.sel === id) { const d = this.root.querySelector('[data-spool-detail]'); if (d) ui.setHtml(d, spoolDetail(s, use)); }
      });
    },

    render(root) {
      this.root = root;
      const spools = FM.store.spools();
      const listed = new Set((FM.state.data.shopping || []).filter(x => !x.done && x.supplyId).map(x => x.supplyId));
      const shopCount = suggestions().length + (FM.state.data.shopping || []).filter(x => !x.done).length + FM.store.lowSupplies().filter(s => !listed.has(s.id)).length;
      root.innerHTML = `<div class="tabs">
          <button class="${this.tab === 'spools' ? 'on' : ''}" data-tab="spools">${FM.icons.spool}Cievky</button>
          <button class="${this.tab === 'shopping' ? 'on' : ''}" data-tab="shopping">${FM.icons.cart}Nákupný zoznam${shopCount ? `<span class="badge warn">${shopCount}</span>` : ''}</button>
          <button class="${this.tab === 'library' ? 'on' : ''}" data-tab="library">${FM.icons.book || FM.icons.list}Knižnica filamentov</button>
          ${FM.OFFLINE ? '' : `<button class="${this.tab === 'usage' ? 'on' : ''}" data-tab="usage">${FM.icons.history}Spotreba</button>`}
        </div><div data-body></div>`;
      root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.tab; this.render(root); }));
      const body = root.querySelector('[data-body]');
      if (this.tab === 'spools') this.renderSpools(body, spools);
      else if (this.tab === 'shopping') this.renderShopping(body);
      else if (this.tab === 'library') FM.libraryTab.render(body);
      else this.renderUsage(body);
    },

    renderSpools(body, spools) {
      const use = ui.liveUse();
      this.liveIds = use;
      this.liveSig = JSON.stringify(Object.keys(use).sort().map(k => [k, Math.round(use[k])]));
      if (!spools.length) {
        body.innerHTML = ui.empty('Sklad je prázdny', 'Zapíš cievky, ktoré máš doma – cenu, farbu a zostatok. Originálne Bambu cievky s RFID sa po pripojení tlačiarne doplnia samé z AMS.', `<button class="btn primary" data-new>${FM.icons.plus}Pridať prvú cievku</button>`);
        body.querySelector('[data-new]').addEventListener('click', () => this.edit(null));
        return;
      }
      const settings = FM.store.settings();
      const isLow = s => !s.noRebuy && s.status !== 'archived' && s.status !== 'empty' && Number(s.remaining) <= Number(s.lowThreshold || settings.lowStockDefault);
      const byMat = {};
      spools.filter(s => s.status !== 'archived' && s.status !== 'empty').forEach(s => { const k = M.materialBase(s.material); byMat[k] = byMat[k] || { g: 0, n: 0 }; byMat[k].g += Number(s.remaining) || 0; byMat[k].n++; });
      const q = this.q.toLowerCase();
      let list = spools.filter(s => {
        if (this.filter === 'active' && (s.status === 'archived' || s.status === 'empty')) return false;
        if (this.filter === 'low' && !isLow(s)) return false;
        if (this.filter === 'empty' && s.status !== 'empty') return false;
        if (this.filter === 'archived' && s.status !== 'archived') return false;
        if (this.mat && this.view !== 'shelf' && M.materialBase(s.material) !== this.mat) return false;
        if (!M.matches([s.code, s.brand, s.material, s.subtype, s.colorName, s.colorCode, s.location, s.notes], q)) return false;
        return true;
      });
      const sorters = {
        material: (a, b) => String(a.material).localeCompare(b.material) || String(a.colorName).localeCompare(b.colorName),
        brand: (a, b) => String(a.brand || '\uffff').localeCompare(String(b.brand || '\uffff'), 'sk') || M.productName(a.material, a.subtype).localeCompare(M.productName(b.material, b.subtype), 'sk') || String(a.colorName || '').localeCompare(String(b.colorName || ''), 'sk'),
        remaining: (a, b) => a.remaining - b.remaining,
        // farebný kruh (červená → oranžová → … → fialová), potom biela, sivé a čierna; rovnaká farba spolu podľa materiálu
        color: (a, b) => M.colorRank(a.colorHex) - M.colorRank(b.colorHex) || String(a.material).localeCompare(String(b.material), 'sk') || String(a.code).localeCompare(String(b.code)),
        recent: (a, b) => String(b.created || '').localeCompare(String(a.created || '')),
        code: (a, b) => String(a.code).localeCompare(b.code)
      };
      const shelf = this.view === 'shelf', sort = this.sort || (shelf ? 'material' : 'color');
      if (shelf && sort === 'material') list.sort((a, b) => String(M.materialBase(a.material)).localeCompare(M.materialBase(b.material)) || sorters.color(a, b));
      else if (shelf && sort === 'brand') list.sort((a, b) => String(a.brand || '\uffff').localeCompare(String(b.brand || '\uffff'), 'sk') || sorters.color(a, b));
      else list.sort(sorters[sort] || sorters.color);
      const rates = FM.calc.consumptionByKey(FM.store.jobs(), spools, Number(settings.forecastDays) || 60);

      const sorts = [['material', shelf ? 'Police podľa materiálu' : 'Podľa materiálu'], ['brand', shelf ? 'Police podľa výrobcu' : 'Podľa výrobcu'], ['color', 'Podľa farby'], ['remaining', 'Podľa zostatku'], ['recent', 'Najnovšie'], ['code', 'Podľa kódu']];
      const views = [['shelf', 'Regál', SHELF_ICON], ['grid', 'Karty', FM.icons.dashboard], ['list', 'Zoznam', FM.icons.list]];
      if (shelf && !list.some(s => s.id === this.sel)) this.sel = null; // vyberie sa prvá cievka na hornej polici
      body.innerHTML = `
        ${shelf ? '' : `<div class="mat-summary">${Object.keys(byMat).sort((a, b) => byMat[b].g - byMat[a].g).map(k => `<button class="mat-pill ${this.mat === k ? 'on' : ''}" data-mat="${k}"><div class="m">${k}</div><div class="w">${U.grams(byMat[k].g)}</div><div class="c">${byMat[k].n} ${U.plural(byMat[k].n, 'cievka', 'cievky', 'cievok')}</div></button>`).join('')}</div>`}
        <div class="toolbar">
          <div class="search">${FM.icons.search}<input class="input" data-q placeholder="Hľadať farbu, výrobcu, kód…" value="${U.esc(this.q)}"></div>
          <div class="chips">${[['active', 'Aktívne'], ['low', 'Dochádza'], ['empty', 'Prázdne'], ['archived', 'Archív'], ['all', 'Všetky']].map(([k, l]) => `<button class="chip ${this.filter === k ? 'on' : ''}" data-filter="${k}">${l}</button>`).join('')}</div>
          <div class="grow"></div>
          <select class="input" data-sort style="width:${shelf ? 212 : 170}px" aria-label="Zoradiť">${sorts.map(([k, l]) => `<option value="${k}" ${sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <div class="btn-group" role="group" aria-label="Zobrazenie">${views.map(([k, l, i]) => `<button class="btn icon ${this.view === k ? 'on' : ''}" data-view="${k}" aria-label="${l}" aria-pressed="${this.view === k}" title="${l}">${i}</button>`).join('')}</div>
        </div>
        ${!list.length ? '<p class="muted">Tomuto filtru nezodpovedá žiadna cievka.</p>'
          : shelf ? `<div class="shelf-wrap"><div class="shelves" data-shelves></div><aside class="panel shelf-detail" data-spool-detail></aside></div>`
          : this.view === 'grid' ? `<div class="spool-grid">${list.map(s => spoolCard(s, isLow(s), rates, use)).join('')}</div>` : spoolTable(list, isLow, rates, use)}`;
      this.shelfList = shelf && list.length ? { list, sort, isLow, rates, use } : null;
      this.drawShelves();
      // regál sa rozloží znova vždy, keď sa zmení jeho šírka (okno, posuvník, bočný panel)
      if (this.shelfWatch) this.shelfWatch.disconnect();
      const shelves = body.querySelector('[data-shelves]');
      if (shelves) { this.shelfWatch = new ResizeObserver(() => requestAnimationFrame(() => this.onResize())); this.shelfWatch.observe(shelves); }

      body.querySelector('[data-q]').addEventListener('input', U.debounce(e => { this.q = e.target.value; this.renderSpools(body, spools); const i = body.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200));
      body.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { this.filter = b.dataset.filter; this.renderSpools(body, spools); }));
      body.querySelectorAll('[data-mat]').forEach(b => b.addEventListener('click', () => { this.mat = this.mat === b.dataset.mat ? '' : b.dataset.mat; this.renderSpools(body, spools); }));
      body.querySelector('[data-sort]').addEventListener('change', e => { this.sort = e.target.value; this.renderSpools(body, spools); });
      body.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { this.view = b.dataset.view; try { localStorage.setItem(VIEW_KEY, this.view); } catch (e) { /* */ } this.renderSpools(body, spools); }));
      body.onclick = e => {
        if (e.target.closest('[data-shelf-new]')) { this.edit(null); return; }
        const pick = e.target.closest('[data-pick]');
        if (pick) { this.pick(pick.dataset.pick); return; }
        const jobRow = e.target.closest('[data-job]');
        if (jobRow) { FM.go('calculator', { jobId: jobRow.dataset.job }); return; }
        const b = e.target.closest('[data-spool-act]');
        if (!b) return;
        const s = FM.store.spool(b.dataset.id);
        if (b.dataset.spoolAct === 'weigh') this.weigh(s);
        if (b.dataset.spoolAct === 'edit') this.edit(s);
        if (b.dataset.spoolAct === 'copy') this.edit(null, copyPreset(s));
        if (b.dataset.spoolAct === 'dry') this.dry(s);
        if (b.dataset.spoolAct === 'calc') FM.go('calculator', { spoolId: s.id });
      };
    },

    // ---------- Regál ----------
    /** Rozloží cievky na police podľa šírky; malé skupiny stoja na spoločnej polici. */
    drawShelves() {
      const box = this.root && this.root.querySelector('[data-shelves]');
      const S = this.shelfList;
      if (!box || !S) return;
      const cap = this.shelfCap = shelfCap(box);
      const key = S.sort === 'material' ? x => M.materialBase(x.material) : S.sort === 'brand' ? x => x.brand || 'Bez výrobcu' : () => '';
      const groups = [];
      S.list.forEach(x => { const k = key(x); let g = groups[groups.length - 1]; if (!g || g.k !== k) groups.push(g = { k, items: [] }); g.items.push(x); });
      const grams = g => g.items.reduce((a, x) => a + ui.remainingNow(x, S.use), 0);
      const sub = g => `${g.items.length > 1 ? `${g.items.length} ${U.plural(g.items.length, 'cievka', 'cievky', 'cievok')}, ` : ''}${kilos(grams(g))}`;
      groups.sort((a, b) => b.items.length - a.items.length); // veľké skupiny hore, malé sa zmestia spolu na jednu policu
      if (!this.sel && groups.length) this.sel = (groups[0].items.find(x => !x.ams) || groups[0].items[0]).id;
      const rows = []; let row = null, used = 0;
      const next = () => { rows.push(row = []); used = 0; };
      groups.forEach(g => {
        const need = g.k ? Math.min(cap, Math.ceil((g.k.length * 12 + sub(g).length * 7 + 20) / SLOT)) : 1; // aby sa zmestil nadpis
        if (!row || used + Math.min(cap, Math.max(need, g.items.length)) > cap) next();
        for (let i = 0; i < g.items.length;) {
          if (used >= cap) next();
          const part = g.items.slice(i, i + Math.max(1, Math.floor(cap - used)));
          row.push({ g, first: i === 0, items: part, w: Math.max(part.length, i === 0 ? need : 0) });
          used += Math.max(part.length, i === 0 ? need : 0) + 0.4; i += part.length;
          if (i < g.items.length) next();
        }
      });
      const last = rows[rows.length - 1], room = cap - last.reduce((a, x) => a + x.w + 0.4, 0);
      box.innerHTML = rows.map((r, ri) => `<div class="shelf"><div class="shelf-row">${r.map(seg => `<div class="shelf-seg" style="min-width:${seg.w * SLOT}px">${seg.first && seg.g.k ? `<h3>${U.esc(seg.g.k)} <span>${sub(seg.g)}</span></h3>` : ''}<div class="shelf-items">${seg.items.map(x => `<button type="button" class="ss${x.id === this.sel ? ' sel' : ''}${S.isLow(x) ? ' low' : ''}${x.ams ? ' away' : ''}${x.status === 'empty' || x.status === 'archived' ? ' gone' : ''}" data-pick="${x.id}" data-live-s="${x.id}" aria-pressed="${x.id === this.sel}" title="${U.esc(`${x.code}, ${FM.store.spoolLabel(x)}${x.ams ? ', v tlačiarni ' + FM.store.printerName(x.ams.printerId) : ''}`)}">${shelfSpool(x, S.use)}</button>`).join('')}</div></div>`).join('')}${ri === rows.length - 1 && room >= 0.95 && this.filter === 'active' ? `<div class="shelf-seg"><div class="shelf-items"><button type="button" class="ss-add" data-shelf-new aria-label="Pridať cievku" title="Pridať cievku">${FM.icons.plus}</button></div></div>` : ''}</div></div>`).join('');
      const d = this.root.querySelector('[data-spool-detail]'), s = FM.store.spool(this.sel);
      if (d && s) ui.setHtml(d, spoolDetail(s, S.use));
    },
    pick(id) {
      this.sel = id;
      this.root.querySelectorAll('[data-pick]').forEach(b => { const on = b.dataset.pick === id; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
      const d = this.root.querySelector('[data-spool-detail]'), s = FM.store.spool(id);
      if (d && s) { d.innerHTML = d._html = spoolDetail(s, ui.liveUse()); const box = d.getBoundingClientRect(), v = document.getElementById('view').getBoundingClientRect(); if (box.top > v.bottom - 120) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    },
    onResize() {
      const box = this.root && this.root.querySelector('[data-shelves]');
      if (box && box.clientWidth && shelfCap(box) !== this.shelfCap) this.drawShelves();
    },

    // ---------- Formulár cievky ----------
    /**
     * Formulár cievky. opts.mode: 'plan' = naplánovať nákup (položka do nákupného zoznamu, opts.item pri úprave),
     * 'buy' = kúpené z plánu (opts.item) – pridá cievky do skladu a upraví plán.
     */
    edit(spool, preset, opts) {
      opts = opts || {};
      const isNew = !spool;
      const plan = opts.mode === 'plan', buy = opts.mode === 'buy';
      const hp = plan ? 'hidden' : '';
      let picker = null;
      const s = Object.assign({ brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: '', colorHex: '#1B1B1D', netWeight: 1000, remaining: 1000, tareWeight: 250, price: '', purchaseDate: isNew ? U.today() : '', shop: '', shopUrl: '', location: '', lowThreshold: FM.store.settings().lowStockDefault, diameter: 1.75, status: 'active', notes: '', rfid: '', syncRemain: true }, spool || {}, preset || {});
      if (isNew && !s.tareType && !(preset && preset.tareWeight !== undefined && !M.isBambu(s.brand))) {
        const def = M.tareByKey(M.defaultTareType(s.brand));
        if (def) { s.tareType = def.key; s.tareWeight = def.grams; }
      }
      const tareKey = M.tareTypeOf(s);
      const printers = FM.store.printers();
      const loc = s.ams ? `${FM.store.printerName(s.ams.printerId)} · ${String(s.ams.unit) === 'ext' ? 'Externá cievka' : M.slotLabel(s.ams.unit, s.ams.tray).replace('·', ', slot ')}` : '';
      U.modal({
        title: plan ? (opts.item ? 'Upraviť plán nákupu' : 'Naplánovať nákup') : buy ? 'Kúpené – pridať do skladu' : preset && preset.copyOf ? `Kópia cievky ${preset.copyOf.code || ''}` : isNew ? 'Nová cievka' : `Cievka ${s.code}`, wide: true,
        body: `<div class="grid3">
            ${FM.libPicker.html(s)}
            <label class="field">Filament na cievke (nová)<div class="input-unit"><input class="input" name="netWeight" data-num value="${s.netWeight}"><span>g</span></div></label>
            <label class="field ${hp}">Zostáva<div class="input-unit"><input class="input" name="remaining" data-num value="${Math.round(s.remaining * 10) / 10}"><span>g</span></div><span class="hint">Alebo neskôr použi „Odvážiť“.</span></label>
            <label class="field">Prázdna cievka váži<div class="input-unit"><input class="input" name="tareWeight" data-num value="${s.tareWeight}"><span>g</span></div><select class="input sm" data-tare name="tareType" aria-label="Typ cievky"><option value="">Vybrať typ cievky…</option>${M.SPOOL_TARES.map(t => `<option value="${t.key}" ${t.key === tareKey ? 'selected' : ''}>${t.label} (${t.grams} g)</option>`).join('')}</select></label>
            <label class="field">${plan ? 'Cena za kus (približne)' : 'Cena cievky'}<div class="input-unit"><input class="input" name="price" data-num value="${s.price}"><span>${U.currency()}</span></div><span class="hint" data-ppk></span></label>
            <label class="field ${hp}">Dátum nákupu<input class="input" type="date" name="purchaseDate" value="${U.esc(s.purchaseDate || '')}"></label>
            <label class="field">Obchod<input class="input" name="shop" value="${U.esc(s.shop)}" placeholder="napr. Bambu Lab EU Store"></label>
            <label class="field span2">Odkaz na produkt (na rýchle dokúpenie)<input class="input" name="shopUrl" value="${U.esc(s.shopUrl)}" placeholder="https://…"></label>
            <label class="field ${hp}">Upozorniť, keď zostane menej ako<div class="input-unit"><input class="input" name="lowThreshold" data-num value="${s.lowThreshold}"><span>g</span></div></label>
            <label class="check ${hp}" style="align-self:end;min-height:40px"><input type="checkbox" name="noRebuy" ${s.noRebuy ? 'checked' : ''}> Nekupovať znova (neupozorňovať na dokúpenie)</label>
            <label class="field ${hp}">Umiestnenie<input class="input" name="location" value="${U.esc(s.location)}" placeholder="Regál 2, sušička…"></label>
            <div class="field ${hp}"><span>V AMS${loc ? '' : ' (priradíš v detaile tlačiarne)'}</span><div class="row" style="gap:6px"><input class="input grow" value="${U.esc(loc || '—')}" disabled data-ams-loc aria-label="V AMS">${loc ? `<button type="button" class="btn sm" data-unlink-ams title="Zrušiť priradenie k slotu AMS">${FM.icons.x}Odpojiť</button>` : ''}</div></div>
            <label class="field ${hp}">Stav<select class="input" name="status"><option value="active" ${s.status === 'active' ? 'selected' : ''}>Aktívna</option><option value="empty" ${s.status === 'empty' ? 'selected' : ''}>Prázdna</option><option value="archived" ${s.status === 'archived' ? 'selected' : ''}>Archivovaná</option></select></label>
            <label class="field ${hp}">RFID značka<input class="input" name="rfid" value="${U.esc(s.rfid)}" placeholder="doplní sa z AMS"></label>
            <label class="field">Priemer<select class="input" name="diameter"><option ${Number(s.diameter) !== 2.85 ? 'selected' : ''}>1.75</option><option ${Number(s.diameter) === 2.85 ? 'selected' : ''}>2.85</option></select></label>
            <label class="check span3 ${s.rfid && !plan ? '' : 'hidden'}"><input type="checkbox" name="syncRemain" ${s.syncRemain !== false ? 'checked' : ''}> Zostatok kontrolovať podľa AMS (opraví sa, len keď sa líši o viac ako 10 g)</label>
            ${isNew ? `<label class="field">${plan ? 'Počet kusov' : buy ? 'Koľko kusov si kúpil' : 'Počet rovnakých cievok'}<div class="input-unit"><input class="input" name="count" data-num value="${opts.item ? Math.max(1, Number(opts.item.qty) || 1) : 1}"><span>ks</span></div></label>` : ''}
            <label class="field ${isNew ? 'span2' : 'span3'}">Poznámka<input class="input" name="notes" value="${U.esc(s.notes)}"></label>
          </div>`,
        onOpen: el => {
          const ppk = () => { const f = U.formData(el); el.querySelector('[data-ppk]').textContent = f.price && f.netWeight ? `${U.money(f.price / f.netWeight * 1000)} za kg` : ''; };
          ppk(); el.addEventListener('input', ppk);
          // vybraný rad z knižnice doplní hmotnosť, cievku, priemer a poslednú cenu
          picker = FM.libPicker.bind(el, s, { isNew, onLine: (line, v) => {
            const set = (n, val) => { const i = el.querySelector(`[name=${n}]`); if (i && val !== undefined && val !== null && val !== '') i.value = val; };
            if (isNew && line) {
              set('netWeight', line.netWeight); set('remaining', line.netWeight);
              if (line.tareWeight !== null) set('tareWeight', line.tareWeight);
              set('diameter', String(line.diameter || 1.75));
            }
            if (isNew) setTareFor(v.brand);
            const prev = FM.store.spools().filter(x => x.brand === v.brand && M.materialBase(x.material) === v.material && (x.subtype || '') === v.subtype && Number(x.price) > 0)
              .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))[0];
            if (isNew && prev) { set('price', prev.price); if (!el.querySelector('[name=shop]').value) set('shop', prev.shop); if (!el.querySelector('[name=shopUrl]').value) set('shopUrl', prev.shopUrl); }
            ppk();
          } });
          // typ cievky ↔ hmotnosť prázdnej cievky
          const tareSel = el.querySelector('[data-tare]'), tareIn = el.querySelector('[name=tareWeight]');
          tareSel.addEventListener('change', () => { const t = M.tareByKey(tareSel.value); if (t) tareIn.value = t.grams; });
          tareIn.addEventListener('input', () => { const t = M.tareByKey(tareSel.value); if (!t || t.grams !== U.n(tareIn.value)) tareSel.value = M.tareTypeOf({ tareWeight: U.n(tareIn.value) }); });
          function setTareFor(brand) {
            const cur = M.tareByKey(tareSel.value);
            if (M.isBambu(brand)) { const def = M.tareByKey(M.defaultTareType(brand)); if (!cur || !cur.bambu) { tareSel.value = def.key; tareIn.value = def.grams; } return; }
            if (cur && cur.bambu) { tareSel.value = M.tareTypeOf({ tareWeight: U.n(tareIn.value) }); if (M.tareByKey(tareSel.value) && M.tareByKey(tareSel.value).bambu) tareSel.value = ''; }
          }
          const net = el.querySelector('[name=netWeight]'), rem = el.querySelector('[name=remaining]');
          if (isNew) net.addEventListener('input', () => { rem.value = net.value; });
          const ul = el.querySelector('[data-unlink-ams]');
          if (ul) ul.addEventListener('click', async () => {
            await FM.store.save('spools', { id: s.id, ams: null });
            s.ams = null; if (spool) spool.ams = null;
            el.querySelector('[data-ams-loc]').value = '—'; ul.remove();
            U.toast('Odpojená z AMS', s.rfid ? 'Ak je táto originálna cievka stále v AMS, aplikácia ju podľa RFID znova priradí.' : `${s.code} už nie je priradená k slotu.`, 'good');
          });
          el.querySelector('[name=rfid]').addEventListener('input', e => el.querySelector('[name=syncRemain]').closest('label').classList.toggle('hidden', !e.target.value));
        },
        actions: plan ? [
          { label: 'Zrušiť' },
          { label: opts.item ? 'Uložiť plán' : 'Pridať do zoznamu', kind: 'primary', icon: 'cart', onClick: el => savePlan(el) }
        ] : [
          ...(isNew && !buy ? [{ label: 'Naplánovať nákup', icon: 'cart', title: 'Nekupuješ hneď? Ulož ho do nákupného zoznamu.', onClick: el => savePlan(el) }] : []),
          ...(isNew ? [] : [
            { label: 'Vymazať', kind: 'danger', left: true, onClick: async () => { if (!(await U.confirm(`Vymazať cievku ${s.code}? História tlačí zostane.`, { danger: true, okLabel: 'Vymazať' }))) return false; await FM.store.remove('spools', s.id); U.toast('Cievka vymazaná'); } },
            { label: 'Kúpiť znova', icon: 'copy', onClick: () => { setTimeout(() => V.edit(null, rebuyPreset(s)), 50); } }
          ]),
          { label: 'Zrušiť' },
          { label: isNew ? 'Pridať do skladu' : 'Uložiť', kind: 'primary', onClick: async el => {
            const f = U.formData(el);
            const lv = picker.values();
            Object.assign(f, { brand: lv.brand, material: lv.material, subtype: lv.subtype, colors: lv.colors || null });
            if (lv.brand === '' && !isNew) f.brand = '';
            if (lv.save) await FM.libPicker.remember(lv, { name: f.colorName, hex: f.colorHex, code: f.colorCode }, { diameter: f.diameter, netWeight: f.netWeight, tareWeight: f.tareWeight });
            const count = Math.max(1, Math.min(50, f.count || 1)); delete f.count;
            // typ cievky ukladať len vtedy, keď niečo pridáva (pri jednoznačnej hmotnosti ho netreba)
            if (!isNew && !spool.tareType && f.tareType === M.tareTypeOf({ tareWeight: f.tareWeight })) delete f.tareType;
            f.diameter = Number(f.diameter);
            if (f.remaining > 0 && f.status === 'empty') f.status = 'active';
            if (!(f.remaining > 0) && f.status === 'active' && !isNew) f.status = 'empty';
            const item = Object.assign({}, spool || {}, f);
            delete item.copyOf;
            // nová cievka zo slotu AMS: priradiť k slotu; keď sa farba či materiál líšia od toho, čo hlási tlačiareň, ručne
            let slotAms = null;
            if (isNew && preset && preset.ams) {
              const same = M.materialBase(f.material) === M.materialBase(preset.material) && M.colorDistance(f.colorHex, preset.colorHex) < 60;
              const now = new Date().toISOString();
              slotAms = Object.assign({}, preset.ams, same ? {} : { manual: true, printerSig: preset.ams.sig, ackAt: now });
              if (!same && preset.rfid && f.rfid === preset.rfid) item.rfid = '';
              for (const o of FM.store.spools().filter(x => x.ams && x.ams.printerId === slotAms.printerId && String(x.ams.unit) === String(slotAms.unit) && String(x.ams.tray) === String(slotAms.tray))) await FM.store.save('spools', { id: o.id, ams: null });
            }
            if (isNew) { for (let i = 0; i < count; i++) await FM.store.save('spools', Object.assign({}, item, { id: undefined }, i === 0 && slotAms ? { ams: slotAms } : {})); U.toast(count > 1 ? `Pridaných ${count} cievok` : 'Cievka pridaná', FM.store.spoolLabel(item), 'good'); }
            else { await FM.store.save('spools', item); U.toast('Cievka uložená', FM.store.spoolLabel(item), 'good'); }
            if (buy && opts.item) {
              const left = Math.max(0, (Number(opts.item.qty) || 1) - count);
              if (left > 0) await FM.store.save('shopping', { id: opts.item.id, qty: left });
              else await FM.store.remove('shopping', opts.item.id);
              FM.rerender();
            }
          } }
        ]
      });

      // filament z formulára → položka nákupného zoznamu
      async function savePlan(el) {
        const f = U.formData(el);
        const lv = picker.values();
        if (!f.colorName && !f.colorCode) { U.toast('Vyber farbu', 'Aby si v zozname vedel, ktorý filament kúpiť.', 'bad'); return false; }
        if (lv.save) await FM.libPicker.remember(lv, { name: f.colorName, hex: f.colorHex, code: f.colorCode }, { diameter: f.diameter, netWeight: f.netWeight, tareWeight: f.tareWeight });
        const it = {
          id: plan && opts.item ? opts.item.id : undefined, kind: 'filament', done: false,
          brand: lv.brand, material: lv.material, subtype: lv.subtype, colors: lv.colors || null,
          colorName: f.colorName || '', colorHex: f.colorHex || '#999999', colorCode: f.colorCode || '',
          netWeight: f.netWeight || 1000, tareWeight: f.tareWeight === '' ? null : f.tareWeight, tareType: f.tareType || '', diameter: Number(f.diameter) || 1.75,
          price: f.price === '' ? '' : f.price, shop: f.shop || '', shopUrl: f.shopUrl || '', notes: f.notes || '',
          qty: Math.max(1, Math.min(50, f.count || 1))
        };
        await FM.store.save('shopping', it);
        U.toast(plan && opts.item ? 'Plán uložený' : 'Pridané do nákupného zoznamu', `${it.qty} ks · ${M.spoolTitle(it)}`, 'good', { label: 'Otvoriť zoznam', onClick: () => FM.go('inventory', 'shopping') });
        FM.rerender();
      }
    },

    weigh(s) {
      const amsSync = !!s.rfid && s.syncRemain !== false;
      U.modal({
        title: `Odvážiť ${s.code}`,
        body: `<p class="muted">Polož cievku aj s filamentom na váhu. Od hmotnosti sa odpočíta prázdna cievka.</p>
          <div class="grid2"><label class="field">Hmotnosť na váhe<div class="input-unit"><input class="input" name="gross" data-num placeholder="${Math.round(Number(s.remaining) + Number(s.tareWeight || 0))}"><span>g</span></div></label>
          <label class="field">Prázdna cievka<div class="input-unit"><input class="input" name="tare" data-num value="${s.tareWeight || 0}"><span>g</span></div>${M.tareByKey(M.tareTypeOf(s)) ? `<span class="hint">${U.esc(M.tareByKey(M.tareTypeOf(s)).label)}</span>` : ''}</label></div>
          <div class="note" data-res>Teraz evidované: <b>${U.grams(s.remaining)}</b></div>
          ${amsSync ? '<p class="muted small" style="margin:0">Od tejto hodnoty sa budú odpočítavať gramy z tlačí. AMS hlási len celé percentá, preto slúži na kontrolu a odváženú hodnotu neprepíše.</p>' : ''}`,
        onOpen: el => el.addEventListener('input', () => {
          const f = U.formData(el);
          el.querySelector('[data-res]').innerHTML = f.gross ? `Filamentu zostáva: <b>${U.grams(Math.max(0, f.gross - f.tare))}</b> (doteraz ${U.grams(s.remaining)})` : `Teraz evidované: <b>${U.grams(s.remaining)}</b>`;
        }),
        actions: [{ label: 'Zrušiť' }, { label: 'Uložiť zostatok', kind: 'primary', onClick: async el => {
          const f = U.formData(el);
          if (!f.gross) return false;
          const rem = Math.max(0, Math.round((f.gross - f.tare) * 10) / 10);
          const patch = { id: s.id, remaining: rem, tareWeight: f.tare, status: rem > 0 ? (s.status === 'archived' ? 'archived' : 'active') : 'empty', lastWeighed: new Date().toISOString() };
          await FM.store.save('spools', patch);
          U.toast('Zostatok uložený', `${s.code}: ${U.grams(rem)}`, 'good');
        } }]
      });
    },

    dry(s) {
      const devices = [['AMS 2 Pro', 80], ['AMS HT', 170], ['Sušička filamentu', 50], ['Rúra', 900], ['Iné', 60]];
      U.modal({
        title: `Sušenie ${s.code}`,
        body: `<div class="grid2">
            <label class="field">Zariadenie<select class="input" name="device">${devices.map(([n, w]) => `<option value="${w}">${n} (${w} W)</option>`).join('')}</select></label>
            <label class="field">Príkon<div class="input-unit"><input class="input" name="watts" data-num value="80"><span>W</span></div></label>
            <label class="field">Teplota<div class="input-unit"><input class="input" name="temp" data-num value="${M.materialBase(s.material) === 'PLA' ? 50 : 65}"><span>°C</span></div></label>
            <label class="field">Dĺžka<div class="input-unit"><input class="input" name="hours" data-num value="8"><span>h</span></div></label>
          </div><div class="note" data-res></div>
          ${s.dryLast ? `<p class="muted small">Naposledy sušená ${U.date(s.dryLast)} (${U.daysAgo(s.dryLast)}).</p>` : ''}`,
        onOpen: el => {
          const upd = () => { const f = U.formData(el); const c = FM.calc.dryingCost(f.watts, f.hours, FM.store.settings()); el.querySelector('[data-res]').innerHTML = `Spotreba <b>${U.fmt(c.kWh, 2)} kWh</b>, náklad <b>${U.money(c.cost)}</b>`; };
          el.querySelector('[name=device]').addEventListener('change', e => { el.querySelector('[name=watts]').value = e.target.value; upd(); });
          el.addEventListener('input', upd); upd();
        },
        actions: [{ label: 'Zrušiť' }, { label: 'Zapísať sušenie', kind: 'primary', onClick: async el => {
          const f = U.formData(el);
          const c = FM.calc.dryingCost(f.watts, f.hours, FM.store.settings());
          const dev = el.querySelector('[name=device] option:checked').textContent;
          const log = (s.dryLog || []).concat([{ date: new Date().toISOString(), device: dev, watts: f.watts, hours: f.hours, temp: f.temp, kWh: c.kWh, cost: c.cost }]);
          await FM.store.save('spools', { id: s.id, dryLast: U.today(), dryLog: log });
          U.toast('Sušenie zapísané', `${s.code} · ${U.money(c.cost)}`, 'good');
        } }]
      });
    },

    // ---------- Nákupný zoznam ----------
    renderShopping(body) {
      // doplnok zo skladu: terajší názov a kód, odkaz na obchod je tlačidlo (staršie položky mali adresu v texte)
      const supOf = it => (it.supplyId ? FM.store.supply(it.supplyId) : null);
      const listText = it => { const s = supOf(it); return s ? `${U.esc(M.supplyTitle(s))} <span class="muted small">doplnok${s.code ? ' · ' + U.esc(s.code) : ''}</span>` : U.esc(it.supplyId ? String(it.text || '').replace(/\s*\(doplnok(, [^)]*)?\)\s*$/, '') : it.text); };
      const listUrl = it => { const s = supOf(it); return s && !it.done && /^https?:\/\//i.test(s.shop || '') ? s.shop : ''; };
      const sug = suggestions();
      const lowSup = !FM.supplies ? [] : FM.store.lowSupplies();
      const supListed = new Set((FM.state.data.shopping || []).filter(x => !x.done && x.supplyId).map(x => x.supplyId));
      const SP = FM.supplies;
      const noRebuy = FM.store.spools().filter(s => s.noRebuy && s.status !== 'archived' && s.status !== 'empty');
      const all = FM.state.data.shopping || [];
      const manual = all.filter(x => x.kind !== 'filament');
      const planned = all.filter(x => x.kind === 'filament');
      const planSum = planned.reduce((a, x) => a + (Number(x.price) > 0 ? Number(x.price) * (Number(x.qty) || 1) : 0), 0);
      const planQty = planned.reduce((a, x) => a + (Number(x.qty) || 1), 0);
      const planHtml = it => {
        const from = it.fromSpool ? FM.store.spool(it.fromSpool) : null;
        const have = ownedLike(it).filter(s => !from || s.id !== from.id);
        return `<div class="shop-item plan-item">
          ${FM.spoolEdge(it.colorHex, 1, { w: 26, h: 50, colors: it.colors })}
          <div><div style="font-weight:700">${U.esc(M.spoolTitle(it))}${it.colorCode ? ` <span class="muted small" style="font-weight:500">${U.esc(it.colorCode)}</span>` : ''}</div>
            <div class="muted small">${Number(it.qty) || 1} ks × ${U.grams(it.netWeight || 1000)}${Number(it.price) > 0 ? ` · ≈ ${U.money(Number(it.price) * (Number(it.qty) || 1))}` : ''}${it.shop ? ' · ' + U.esc(it.shop) : ''}${it.notes ? ' · ' + U.esc(it.notes) : ''}</div>
            ${from ? `<div class="muted small">Namiesto ${U.esc(from.code)}, zostáva ${U.grams(from.remaining)}</div>` : ''}
            ${have.length ? `<div class="small" style="color:var(--warn);margin-top:2px">Túto už máš: ${have.map(s => `${U.esc(s.code)} (${U.grams(s.remaining)})`).join(', ')}</div>` : ''}</div>
          <div class="row wrap">${it.shopUrl ? `<button class="btn sm" data-url="${U.esc(it.shopUrl)}">${FM.icons.external}Obchod</button>` : ''}<button class="btn sm ghost" data-plan-edit="${it.id}">${FM.icons.edit}Upraviť</button><button class="btn sm ghost icon" data-del-item="${it.id}" aria-label="Odstrániť z plánu" title="Odstrániť z plánu">${FM.icons.x}</button><button class="btn sm primary" data-plan-buy="${it.id}">${FM.icons.check}Kúpené → do skladu</button></div>
        </div>`;
      };
      body.innerHTML = `<div class="cols dash">
        <div class="panel">
          <div class="panel-head"><h2>Treba dokúpiť</h2><span class="muted small">podľa hraníc pri cievkach a tvojej spotreby</span></div>
          ${sug.length ? sug.map(x => `<div class="shop-item">
              ${FM.spoolEdge(x.spool.colorHex, x.spool.netWeight ? x.spool.remaining / x.spool.netWeight : 0, { w: 26, h: 50, flange: FM.flangeOf(x.spool), colors: x.spool.colors })}
              <div><div style="font-weight:700">${U.esc(FM.store.spoolLabel(x.spool))}</div>
                <div class="muted small">${U.esc(x.spool.code)} · zostáva ${U.grams(x.spool.remaining)}${x.days !== null ? ` · pri spotrebe ${U.grams(x.rate)} denne vydrží asi ${x.days} ${U.plural(x.days, 'deň', 'dni', 'dní')}` : ''}${x.spool.price ? ` · naposledy ${U.money(x.spool.price)}` : ''}</div></div>
              <div class="row wrap">${x.spool.shopUrl ? `<button class="btn sm" data-url="${U.esc(x.spool.shopUrl)}">${FM.icons.external}Obchod</button>` : ''}<button class="btn sm" data-add-list="${x.spool.id}">${FM.icons.plus}Do zoznamu</button><button class="btn sm ghost" data-norebuy="${x.spool.id}" title="Už ju nechcem kupovať – prestane sa ukazovať tu aj v upozorneniach">${FM.icons.x}Nekupovať znova</button><button class="btn sm primary" data-bought="${x.spool.id}">${FM.icons.check}Kúpené</button></div>
            </div>`).join('') : lowSup.length ? '<p class="muted small">Filamentu je dosť.</p>' : '<p class="muted">Nič nedochádza. Keď cievka klesne pod svoju hranicu a nemáš ďalšiu rovnakú, objaví sa tu.</p>'}
          ${lowSup.length ? `<h3 class="shop-sub">Doplnky</h3>${lowSup.map(s => `<div class="shop-item sup-shop">
              ${SP.icon(s.category)}
              <div><div style="font-weight:700">${U.esc(M.supplyTitle(s))}</div>
                <div class="muted small">zostáva ${SP.qty(s.remaining, s.unit)} · hranica ${SP.qty(s.minQty, s.unit)}${U.n(s.unitPrice) > 0 ? ` · naposledy ${SP.unitMoney(s.unitPrice)}/${M.unitShort(s.unit)}` : ''}</div></div>
              <div class="row wrap">${/^https?:/i.test(s.shop || '') ? `<button class="btn sm" data-url="${U.esc(s.shop)}">${FM.icons.external}Obchod</button>` : ''}${supListed.has(s.id) ? `<span class="badge good">${FM.icons.check}V zozname</span>` : `<button class="btn sm" data-sup-list="${s.id}">${FM.icons.plus}Do zoznamu</button>`}<button class="btn sm primary" data-sup-buy="${s.id}">${FM.icons.check}Kúpené</button></div>
            </div>`).join('')}` : ''}
          ${noRebuy.length ? `<details class="more section-gap"><summary>${FM.icons.chevron}Nekupujem znova (${noRebuy.length})</summary><div class="more-body stack tight">${noRebuy.map(s => `<div class="row"><span class="dot" style="background:${U.esc(s.colorHex)}"></span><span class="grow">${U.esc(s.code)} · ${U.esc(FM.store.spoolLabel(s))} <span class="muted small">· ${U.grams(s.remaining)}</span></span><button class="btn sm ghost" data-rebuy="${s.id}">Znova upozorňovať</button></div>`).join('')}</div></details>` : ''}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Môj zoznam</h2><div class="row" style="gap:6px">${FM.OFFLINE ? '<span class="muted small">len v tomto offline súbore</span>' : ''}<button class="btn sm primary" data-plan-new>${FM.icons.plus}Naplánovať filament</button></div></div>
          ${planned.length ? `<div class="stack tight" style="margin-bottom:14px">${planned.map(planHtml).join('')}</div>
            <div class="split small" style="margin-bottom:14px"><span class="muted">Plánované spolu</span><b>${planQty} ks${planSum > 0 ? ` · ≈ ${U.money(planSum)}` : ''}</b></div>`
            : '<p class="muted small" style="margin-top:0">Filament, ktorý ešte nemáš, si naplánuj tu alebo v Knižnici filamentov. Keď ho kúpiš, jedným klikom ho pridáš do skladu.</p>'}
          <div class="row" style="margin-bottom:12px"><input class="input" data-new-item placeholder="napr. PETG čierna 2 kg"><button class="btn" data-add-item>${FM.icons.plus}Pridať</button></div>
          <div class="stack tight">${manual.length ? manual.map(it => `<div class="row"><label class="check grow"><input type="checkbox" data-done="${it.id}" ${it.done ? 'checked' : ''}><span style="${it.done ? 'text-decoration:line-through;color:var(--ink-3)' : ''}">${listText(it)}</span></label>${listUrl(it) ? `<button class="btn ghost sm" data-url="${U.esc(listUrl(it))}">${FM.icons.external}Obchod</button>` : ''}${it.supplyId && !it.done && FM.store.supply(it.supplyId) ? `<button class="btn ghost sm" data-sup-buy="${it.supplyId}" data-shop-done="${it.id}">${FM.icons.check}Kúpené</button>` : ''}<button class="btn ghost sm icon" data-del-item="${it.id}" aria-label="Odstrániť">${FM.icons.x}</button></div>`).join('') : '<p class="muted small">Zoznam je prázdny.</p>'}</div>
          ${manual.some(i => i.done) ? '<button class="btn sm ghost section-gap" data-clear-done>Odstrániť kúpené</button>' : ''}
        </div></div>`;
      const addItem = async (text) => { if (!text) return; await FM.store.save('shopping', { text, done: false }); this.render(this.root); };
      body.querySelector('[data-add-item]').addEventListener('click', () => addItem(body.querySelector('[data-new-item]').value.trim()));
      body.querySelector('[data-new-item]').addEventListener('keydown', e => { if (e.key === 'Enter') addItem(e.target.value.trim()); });
      body.querySelectorAll('[data-done]').forEach(c => c.addEventListener('change', async () => { await FM.store.save('shopping', { id: c.dataset.done, done: c.checked }); this.render(this.root); }));
      body.querySelectorAll('[data-del-item]').forEach(b => b.addEventListener('click', async () => { await FM.store.remove('shopping', b.dataset.delItem); this.render(this.root); }));
      const cd = body.querySelector('[data-clear-done]');
      if (cd) cd.addEventListener('click', async () => { for (const it of manual.filter(i => i.done)) await FM.store.remove('shopping', it.id); this.render(this.root); });
      body.querySelectorAll('[data-url]').forEach(b => b.addEventListener('click', () => window.api.openExternal(b.dataset.url)));
      body.querySelectorAll('[data-sup-list]').forEach(b => b.addEventListener('click', async () => { await FM.views.supplies.toShopping([b.dataset.supList]); this.render(this.root); }));
      body.querySelectorAll('[data-sup-buy]').forEach(b => b.addEventListener('click', async () => {
        if (b.dataset.shopDone) await FM.store.save('shopping', { id: b.dataset.shopDone, done: true });
        FM.go('supplies', { id: b.dataset.supBuy, buy: b.dataset.supBuy });
      }));
      body.querySelectorAll('[data-add-list]').forEach(b => b.addEventListener('click', async () => {
        const s = FM.store.spool(b.dataset.addList);
        const p = rebuyPreset(s);
        if (planned.some(x => samePlan(x, p))) { U.toast('Už je v zozname', FM.store.spoolLabel(s)); return; }
        await FM.store.save('shopping', Object.assign({ kind: 'filament', done: false, qty: 1, fromSpool: s.id }, pick(p, PLAN_FIELDS)));
        U.toast('Pridané do zoznamu', FM.store.spoolLabel(s), 'good');
        this.render(this.root);
      }));
      const np = body.querySelector('[data-plan-new]');
      if (np) np.addEventListener('click', () => this.edit(null, null, { mode: 'plan' }));
      body.querySelectorAll('[data-plan-edit]').forEach(b => b.addEventListener('click', () => { const it = all.find(x => x.id === b.dataset.planEdit); if (it) this.edit(null, planPreset(it), { mode: 'plan', item: it }); }));
      body.querySelectorAll('[data-plan-buy]').forEach(b => b.addEventListener('click', () => { const it = all.find(x => x.id === b.dataset.planBuy); if (it) this.edit(null, Object.assign(planPreset(it), { remaining: it.netWeight || 1000, purchaseDate: U.today() }), { mode: 'buy', item: it }); }));
      body.querySelectorAll('[data-bought]').forEach(b => b.addEventListener('click', () => { const s = FM.store.spool(b.dataset.bought); this.edit(null, rebuyPreset(s)); }));
      body.querySelectorAll('[data-norebuy]').forEach(b => b.addEventListener('click', async () => {
        const s = FM.store.spool(b.dataset.norebuy);
        await FM.store.save('spools', { id: s.id, noRebuy: true });
        FM.rerender();
        U.toast('Už sa nebude ponúkať na dokúpenie', `${s.code} ${FM.store.spoolLabel(s)}`, 'good', { label: 'Vrátiť späť', onClick: async () => { await FM.store.save('spools', { id: s.id, noRebuy: false }); FM.rerender(); } });
      }));
      body.querySelectorAll('[data-rebuy]').forEach(b => b.addEventListener('click', async () => { await FM.store.save('spools', { id: b.dataset.rebuy, noRebuy: false }); FM.rerender(); }));
    },

    // ---------- Spotreba ----------
    renderUsage(body) {
      const jobs = FM.store.jobs().filter(j => j.status !== 'quote' && j.status !== 'planned');
      const days = this.usageDays || 90;
      const since = Date.now() - days * 86400000;
      const byMat = {}, byColor = {};
      let total = 0;
      jobs.filter(j => new Date(j.date).getTime() >= since).forEach(j => (j.filaments || []).forEach(f => {
        const s = FM.store.spool(f.spoolId);
        const g = Number(f.grams) * FM.calc.jobScale(j);
        const mat = M.materialBase((s && s.material) || f.material);
        byMat[mat] = (byMat[mat] || 0) + g; total += g;
        const key = s ? s.id : (f.colorHex || '?');
        byColor[key] = byColor[key] || { g: 0, label: s ? FM.store.spoolLabel(s) + (s.code ? ' · ' + s.code : '') : `${mat} ${U.colorName(f.colorHex)}`, color: (s && s.colorHex) || f.colorHex };
        byColor[key].g += g;
      }));
      const drying = FM.store.spools().flatMap(s => (s.dryLog || []).filter(d => new Date(d.date).getTime() >= since));
      const dryCost = drying.reduce((a, d) => a + Number(d.cost || 0), 0);
      const dryKWh = drying.reduce((a, d) => a + Number(d.kWh || 0), 0);
      const value = FM.store.activeSpools().reduce((a, s) => a + s.remaining / 1000 * FM.calc.spoolPricePerKg(s, FM.store.settings()), 0);
      body.innerHTML = `<div class="toolbar"><div class="chips">${[30, 90, 365].map(d => `<button class="chip ${days === d ? 'on' : ''}" data-days="${d}">${d === 365 ? 'Posledný rok' : 'Posledných ' + d + ' dní'}</button>`).join('')}</div></div>
        <div class="panel kpi-strip">
          <div class="kpi"><div class="lbl">Spotrebované</div><div class="val">${U.grams(total)}</div><div class="sub">${U.grams(total / days)} denne v priemere</div></div>
          <div class="kpi"><div class="lbl">Hodnota zásob</div><div class="val">${U.money(value)}</div><div class="sub">podľa nákupných cien</div></div>
          <div class="kpi"><div class="lbl">Sušenie</div><div class="val">${U.money(dryCost)}</div><div class="sub">${U.fmt(dryKWh, 1)} kWh, ${drying.length}× za obdobie</div></div>
          <div class="kpi"><div class="lbl">Zásoba vydrží</div><div class="val">${total > 0 ? Math.round(FM.store.activeSpools().reduce((a, s) => a + Number(s.remaining), 0) / (total / days)) + ' dní' : '–'}</div><div class="sub">pri rovnakom tempe tlače</div></div>
        </div>
        <div class="cols" style="grid-template-columns:1fr 1fr">
          <div class="panel"><div class="panel-head"><h2>Podľa materiálu</h2></div>${Object.keys(byMat).length ? FM.charts.hbars(Object.keys(byMat).sort((a, b) => byMat[b] - byMat[a]).map(k => ({ label: k, value: byMat[k] })), { fmt: U.grams }) : '<p class="muted">Za toto obdobie nie sú žiadne tlače.</p>'}</div>
          <div class="panel"><div class="panel-head"><h2>Najpoužívanejšie cievky</h2></div>${Object.keys(byColor).length ? FM.charts.hbars(Object.values(byColor).sort((a, b) => b.g - a.g).slice(0, 8).map(x => ({ label: x.label, value: x.g, color: x.color })), { fmt: U.grams, wide: true }) : '<p class="muted">Za toto obdobie nie sú žiadne tlače.</p>'}</div>
        </div>`;
      body.querySelectorAll('[data-days]').forEach(b => b.addEventListener('click', () => { this.usageDays = Number(b.dataset.days); this.renderUsage(body); }));
    },

    // ---------- Štítky ----------
    async labels() {
      const spools = FM.store.activeSpools();
      if (!spools.length) { U.toast('Nie je čo tlačiť', 'Najprv pridaj cievky.'); return; }
      U.modal({
        title: 'Štítky na cievky', wide: true,
        body: `<p class="muted">Štítok má farbu, materiál, teploty a QR kód s údajmi o cievke. Vytlačí sa dvojica štítkov vedľa seba na A4.</p>
          <div class="row"><button class="btn sm" data-all>Označiť všetky</button><button class="btn sm" data-none>Zrušiť výber</button></div>
          <div class="grid3">${spools.map(s => `<label class="check"><input type="checkbox" value="${s.id}" checked><span class="dot" style="background:${U.esc(s.colorHex)}"></span>${U.esc(s.code)} ${U.esc(FM.store.spoolLabel(s))}</label>`).join('')}</div>`,
        onOpen: el => {
          el.querySelector('[data-all]').addEventListener('click', () => el.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = true; }));
          el.querySelector('[data-none]').addEventListener('click', () => el.querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = false; }));
        },
        actions: [{ label: 'Zrušiť' }, { label: 'Vytlačiť', kind: 'primary', icon: 'print', onClick: async el => {
          const ids = U.$$('input[type=checkbox]:checked', el).map(c => c.value);
          const area = document.getElementById('print-area');
          const mats = M.materialTable(FM.store.settings());
          const items = [];
          for (const id of ids) {
            const s = FM.store.spool(id);
            const m = mats[M.materialBase(s.material)] || {};
            const qr = await window.api.qrSvg(`${s.code} | ${FM.store.spoolLabel(s)} | ${s.netWeight} g | ${s.purchaseDate || ''}`);
            items.push(`<div class="label"><div class="qr">${qr}</div><div><div class="c">${U.esc(s.code)}${s.colorCode ? ` <span style="font-weight:500">· ${U.esc(s.colorCode)}</span>` : ''}</div><div class="n">${labelSwatch(s)}${U.esc(FM.store.spoolLabel(s))}</div>
              <div class="d">Tryska ${U.esc(m.nozzle || '–')} · podložka ${U.esc(m.bed || '–')}</div><div class="d">${U.esc(s.netWeight)} g · ${U.esc(s.diameter)} mm${s.purchaseDate ? ' · kúpené ' + U.date(s.purchaseDate) : ''}</div></div></div>`);
          }
          area.innerHTML = `<div class="labels">${items.join('')}</div>`;
          setTimeout(() => window.print(), 50);
        } }]
      });
    }
  };

  /** Farebný krúžok na štítok ako SVG – vytlačí sa vždy (farba pozadia by sa pri tlači vynechala). */
  function labelSwatch(s) {
    const ok = c => /^#[0-9a-f]{3,8}$/i.test(String(c || ''));
    const cols = (Array.isArray(s.colors) ? s.colors.filter(ok) : []);
    const list = cols.length > 1 ? cols.slice(0, 6) : [ok(s.colorHex) ? s.colorHex : '#999999'];
    const r = 9.3, c = 10;
    let shapes;
    if (list.length === 1) shapes = `<circle cx="${c}" cy="${c}" r="${r}" fill="${list[0]}"/>`;
    else {
      const pt = a => [(c + r * Math.cos(a)).toFixed(3), (c + r * Math.sin(a)).toFixed(3)];
      shapes = list.map((col, i) => {
        const a0 = -Math.PI / 2 + i * 2 * Math.PI / list.length, a1 = a0 + 2 * Math.PI / list.length;
        const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
        return `<path d="M${c} ${c}L${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}Z" fill="${col}"/>`;
      }).join('');
    }
    return `<svg class="sw" viewBox="0 0 20 20" aria-hidden="true">${shapes}<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#000" stroke-width="0.7"/></svg>`;
  }

  // ---------- Plánovaný nákup ----------
  const PLAN_FIELDS = ['brand', 'material', 'subtype', 'colors', 'colorName', 'colorHex', 'colorCode', 'netWeight', 'tareWeight', 'tareType', 'diameter', 'price', 'shop', 'shopUrl'];
  const pick = (o, keys) => keys.reduce((a, k) => { if (o[k] !== undefined) a[k] = o[k]; return a; }, {});
  const nrm = v => String(v || '').trim().toLowerCase();
  /** Hodnoty pre formulár cievky z položky plánu. */
  function planPreset(it) { const p = pick(it, PLAN_FIELDS.concat(['notes'])); if (p.tareWeight === null) delete p.tareWeight; return p; }
  /** Rovnaký filament (výrobca, materiál, variant a farba). */
  function sameFilament(a, b) {
    return nrm(a.brand) === nrm(b.brand) && M.materialBase(a.material) === M.materialBase(b.material) && nrm(a.subtype) === nrm(b.subtype)
      && ((a.colorCode && b.colorCode) ? nrm(a.colorCode) === nrm(b.colorCode) : nrm(a.colorHex) === nrm(b.colorHex) || (a.colorName && nrm(a.colorName) === nrm(b.colorName)));
  }
  const samePlan = (x, p) => sameFilament(x, p);
  /** Aktívne cievky na sklade, ktoré sú rovnaký filament ako položka plánu. */
  function ownedLike(it) { return FM.store.activeSpools().filter(s => sameFilament(s, it)); }
  V.planned = () => (FM.state.data.shopping || []).filter(x => x.kind === 'filament');
  V.sameFilament = sameFilament;

  /** Kópia cievky: všetko o filamente, nič z toho, čo patrí len pôvodnej (kód, RFID, slot, zostatok, tlače). */
  function copyPreset(s) {
    return Object.assign(rebuyPreset(s), { location: s.ams ? '' : s.location || '', notes: s.notes || '', noRebuy: !!s.noRebuy, copyOf: s });
  }
  function rebuyPreset(s) {
    return { brand: s.brand, material: s.material, subtype: s.subtype, colorName: s.colorName, colorHex: s.colorHex, colorCode: s.colorCode || '', colors: s.colors || null, netWeight: s.netWeight, remaining: s.netWeight, tareWeight: s.tareWeight, tareType: M.tareTypeOf(s), price: s.price, shop: s.shop, shopUrl: s.shopUrl, lowThreshold: s.lowThreshold, diameter: s.diameter, location: '', purchaseDate: U.today(), rfid: '', status: 'active', notes: '' };
  }

  function suggestions() {
    const settings = FM.store.settings();
    const spools = FM.store.activeSpools();
    const rates = FM.calc.consumptionByKey(FM.store.jobs(), FM.store.spools(), Number(settings.forecastDays) || 60);
    const out = [];
    spools.forEach(s => {
      if (s.noRebuy) return; // označené „Nekupovať znova“
      const limit = Number(s.lowThreshold || settings.lowStockDefault);
      if (Number(s.remaining) > limit) return;
      const key = FM.calc.spoolKey(s);
      const backup = spools.find(o => o.id !== s.id && FM.calc.spoolKey(o) === key && Number(o.remaining) > Number(o.lowThreshold || settings.lowStockDefault));
      if (backup) return;
      const rate = rates[key] || 0;
      out.push({ spool: s, rate, days: rate > 0.5 ? Math.round(s.remaining / rate) : null });
    });
    return out.sort((a, b) => (a.days === null ? 9999 : a.days) - (b.days === null ? 9999 : b.days) || a.spool.remaining - b.spool.remaining);
  }
  V.suggestions = suggestions;

  /** Zostatok na karte cievky (so živým odpočtom bežiacej tlače). */
  const kilos = g => (g >= 1000 ? `${U.fmt(g / 1000, 1)} kg` : U.grams(g));
  function savedView() { try { const v = localStorage.getItem(VIEW_KEY); return ['shelf', 'grid', 'list'].includes(v) ? v : 'shelf'; } catch (e) { return 'shelf'; } }

  /** Cievka na regáli s cenovkou: výška návinu = zostatok, čiarkovane = je v tlačiarni. */
  function shelfSpool(s, use) {
    const left = ui.remainingNow(s, use);
    return `<span class="ss-spool">${FM.spoolEdge(s.colorHex, s.netWeight ? left / s.netWeight : 0, { flange: FM.flangeOf(s), colors: s.colors })}</span><span class="ss-board" aria-hidden="true"></span><span class="ss-tag"><span><b>${U.fmt(Math.round(left))} g</b><i>${U.esc(s.ams ? FM.store.printerName(s.ams.printerId) : s.colorName || U.colorName(s.colorHex))}</i></span></span>`;
  }

  /** Detail vybranej cievky vedľa regála. */
  function spoolDetail(s, use) {
    const left = ui.remainingNow(s, use), set = FM.store.settings();
    const ppk = FM.calc.spoolPricePerKg(s, set), low = !s.noRebuy && s.status === 'active' && Number(s.remaining) <= Number(s.lowThreshold || set.lowStockDefault);
    const days = ui.forecast(s, FM.calc.consumptionByKey(FM.store.jobs(), FM.store.spools(), Number(set.forecastDays) || 60));
    const where = s.ams ? `${FM.store.printerName(s.ams.printerId)}, ${String(s.ams.unit) === 'ext' ? 'externá cievka' : M.slotLabel(s.ams.unit, s.ams.tray).replace('·', ', slot ')}` : s.location;
    const kv = [['Cena', `${U.money(ppk)} za kg`], ['Hodnota zvyšku', U.money(left / 1000 * ppk)], ['Kde je', where && U.esc(where)], ['Vydrží približne', days !== null && s.status === 'active' ? `${days} ${U.plural(days, 'deň', 'dni', 'dní')}` : ''],
      ['Kód farby', s.colorCode && U.esc(s.colorCode)], ['Kúpená', s.purchaseDate && U.date(s.purchaseDate)], ['Sušená', s.dryLast && `${U.date(s.dryLast)}`], ['Priemer', s.diameter && Number(s.diameter) !== 1.75 ? s.diameter + ' mm' : ''], ['Poznámka', s.notes && U.esc(s.notes)]].filter(x => x[1]);
    const jobs = FM.store.jobs().filter(j => j.status !== 'quote' && j.status !== 'planned' && (j.filaments || []).some(f => f.spoolId === s.id)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const gramsOf = j => { const c = j.cost || FM.store.compute(j); const i = (j.filaments || []).findIndex(f => f.spoolId === s.id); return c.lines && c.lines[i] ? c.lines[i].grams : (j.filaments || []).filter(f => f.spoolId === s.id).reduce((a, f) => a + Number(f.grams || 0), 0); };
    return `<div class="sd-top">${FM.spoolEdge(s.colorHex, s.netWeight ? left / s.netWeight : 0, { w: 74, h: 146, flange: FM.flangeOf(s), colors: s.colors })}
        <div><p>${U.esc([s.code, s.brand].filter(Boolean).join(', '))}</p><h2>${U.esc(s.colorName || U.colorName(s.colorHex))}</h2><p>${U.esc(M.productName(s.material, s.subtype))}</p><b class="sd-g${low ? ' low' : ''}">${U.fmt(Math.round(left))} g</b><p>z ${U.grams(s.netWeight)}</p>${ui.liveUseHtml(s, use)}</div></div>
      ${low || s.status !== 'active' || s.noRebuy || s.rfid ? `<div class="row wrap" style="gap:6px;margin-top:10px">${s.status === 'empty' ? '<span class="badge">Prázdna</span>' : ''}${s.status === 'archived' ? '<span class="badge">Archív</span>' : ''}${low ? `<span class="badge warn">${FM.icons.warn}Dochádza</span>` : ''}${s.noRebuy ? '<span class="badge" title="Pri tejto cievke sa neupozorňuje na dokúpenie">Nekupujem znova</span>' : ''}${s.rfid ? '<span class="badge">RFID</span>' : ''}</div>` : ''}
      <dl class="sd-kv">${kv.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <div class="sd-act"><button class="btn primary" data-spool-act="weigh" data-id="${s.id}">${FM.icons.scale}Odvážiť</button><button class="btn" data-spool-act="calc" data-id="${s.id}">${FM.icons.calc}Naceniť</button>
        ${FM.OFFLINE ? '' : `<button class="btn" data-spool-act="dry" data-id="${s.id}">${FM.icons.heat}Sušenie</button>`}<button class="btn" data-spool-act="edit" data-id="${s.id}">${FM.icons.edit}Upraviť</button><button class="btn" data-spool-act="copy" data-id="${s.id}" title="Nová cievka s rovnakými údajmi, zmeníš len to, čo treba">${FM.icons.copy}Kópia</button></div>
      ${jobs.length ? `<h3>Čo z nej vzniklo</h3><div class="sd-jobs">${jobs.slice(0, 5).map(j => `<button type="button" data-job="${j.id}">${ui.printTile(j.thumbnail, 'sm')}<span class="grow" title="${U.esc(j.name)}">${U.nm(j.name)}</span><span class="muted">${U.grams(gramsOf(j))}</span></button>`).join('')}</div>${jobs.length > 5 ? `<p class="muted small" style="margin:6px 0 0">a ${jobs.length - 5} ${U.plural(jobs.length - 5, 'ďalšia tlač', 'ďalšie tlače', 'ďalších tlačí')}</p>` : ''}` : ''}`;
  }

  function cardWeight(s, low, use) {
    const left = ui.remainingNow(s, use);
    const frac = s.netWeight ? Math.min(1, left / s.netWeight) : 0;
    const ppk = FM.calc.spoolPricePerKg(s, FM.store.settings());
    return `<div class="spool-weight"><span class="g">${U.grams(left)}</span><span class="muted small">z ${U.grams(s.netWeight)} · ${U.money(ppk)}/kg</span></div>
        <div class="progress ${low ? 'warn' : ''}" style="height:5px;margin-top:4px"><i style="width:${(frac * 100).toFixed(1)}%;background:${low ? '' : U.esc(s.colorHex)};${U.luma(s.colorHex) > .85 && !low ? 'box-shadow:inset 0 0 0 1px var(--line-strong)' : ''}"></i></div>${ui.liveUseHtml(s, use)}`;
  }
  const tableWeight = (s, use) => `<b>${U.grams(ui.remainingNow(s, use))}</b>${ui.liveUseHtml(s, use)}`;
  const slotOf = s => (s.ams ? M.slotLabel(s.ams.unit, s.ams.tray) : '');

  function spoolCard(s, low, rates, use) {
    const frac = s.netWeight ? Math.min(1, ui.remainingNow(s, use) / s.netWeight) : 0;
    const days = ui.forecast(s, rates);
    const ams = slotOf(s);
    return `<div class="spool-card ${low ? 'low' : ''} ${s.status === 'empty' || s.status === 'archived' ? 'empty-spool' : ''}">
      <div class="spool-top">${FM.spoolEdge(s.colorHex, frac, { w: 44, h: 86, flange: FM.flangeOf(s), colors: s.colors })}
        <div class="grow"><div class="spool-code">${U.esc(s.code || 'nová')}${s.brand ? ', ' + U.esc(s.brand) : ''}${s.rfid ? ', RFID' : ''}</div>
          <div class="spool-name">${U.esc(s.colorName || U.colorName(s.colorHex))}</div>
          <div class="spool-sub">${U.esc(M.productName(s.material, s.subtype))}${s.colorCode ? ` · <span title="Kód farby">${U.esc(s.colorCode)}</span>` : ''}${s.diameter && Number(s.diameter) !== 1.75 ? ' · ' + s.diameter + ' mm' : ''}</div></div></div>
      <div data-live-w="${s.id}" data-low="${low ? 1 : ''}">${cardWeight(s, low, use)}</div>
      <div class="spool-badges">
        ${s.status === 'empty' ? '<span class="badge">Prázdna</span>' : ''}${s.status === 'archived' ? '<span class="badge">Archív</span>' : ''}
        ${low ? `<span class="badge warn">${FM.icons.warn}Dochádza</span>` : ''}${s.noRebuy && s.status !== 'archived' ? '<span class="badge" title="Pri tejto cievke sa neupozorňuje na dokúpenie">Nekupujem znova</span>' : ''}
        ${ams ? `<span class="badge accent">${ams}</span>` : (s.location ? `<span class="badge">${U.esc(s.location)}</span>` : '')}
        ${days !== null && s.status === 'active' ? `<span class="badge">${days} ${U.plural(days, 'deň', 'dni', 'dní')}</span>` : ''}
        ${s.dryLast ? `<span class="badge" title="Naposledy sušená">${FM.icons.heat}${U.dateShort(s.dryLast)}</span>` : ''}
      </div>
      <div class="spool-actions">
        <button class="btn sm" data-spool-act="weigh" data-id="${s.id}">${FM.icons.scale}Odvážiť</button>
        ${FM.OFFLINE ? '' : `<button class="btn sm" data-spool-act="dry" data-id="${s.id}" title="Zapísať sušenie">${FM.icons.heat}Sušenie</button>`}
        <button class="btn sm icon" data-spool-act="calc" data-id="${s.id}" title="Použiť v kalkulačke" aria-label="Použiť v kalkulačke">${FM.icons.calc}</button>
        <button class="btn sm icon" data-spool-act="edit" data-id="${s.id}" title="Upraviť" aria-label="Upraviť">${FM.icons.edit}</button>
        <button class="btn sm icon" data-spool-act="copy" data-id="${s.id}" title="Kópia: nová cievka s rovnakými údajmi" aria-label="Kópia cievky ${U.esc(s.code || '')}">${FM.icons.copy}</button>
      </div>
    </div>`;
  }

  function spoolTable(list, isLow, rates, use) {
    return `<div class="panel flush"><table class="list"><thead><tr><th></th><th>Kód</th><th>Cievka</th><th>Umiestnenie</th><th class="num">Zostáva</th><th class="num">Cena/kg</th><th class="num">Vydrží</th><th></th></tr></thead><tbody>
      ${list.map(s => { const d = ui.forecast(s, rates); return `<tr class="${isLow(s) ? 'review' : ''}"><td style="width:36px">${FM.spoolEdge(s.colorHex, s.netWeight ? ui.remainingNow(s, use) / s.netWeight : 0, { w: 20, h: 38, flange: FM.flangeOf(s), colors: s.colors })}</td>
        <td>${U.esc(s.code)}</td><td><b>${U.esc(s.colorName)}</b>${s.colorCode ? ` <span class="muted small">${U.esc(s.colorCode)}</span>` : ''} <span class="muted">${U.esc([s.brand, M.productName(s.material, s.subtype)].filter(Boolean).join(' '))}</span></td>
        <td>${s.ams ? slotOf(s) : U.esc(s.location || '')}</td>
        <td class="num" data-live-t="${s.id}">${tableWeight(s, use)}</td><td class="num">${U.money(FM.calc.spoolPricePerKg(s, FM.store.settings()))}</td>
        <td class="num">${d !== null ? d + ' dní' : '–'}</td>
        <td class="right nowrap"><button class="btn sm ghost" data-spool-act="weigh" data-id="${s.id}" aria-label="Odvážiť">${FM.icons.scale}</button><button class="btn sm ghost" data-spool-act="edit" data-id="${s.id}" aria-label="Upraviť">${FM.icons.edit}</button><button class="btn sm ghost" data-spool-act="copy" data-id="${s.id}" aria-label="Kópia" title="Kópia: nová cievka s rovnakými údajmi">${FM.icons.copy}</button></td></tr>`; }).join('')}
    </tbody></table></div>`;
  }
})();
