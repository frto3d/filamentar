/* Sklad doplnkov – magnety, lepidlá, svetlá, kabeláž a všetko, čo sa pridáva k výtlačkom.
   Nákup → cena za jednotku; v kalkulácii sa doplnky vyberajú zo skladu a pri uložení ako vytlačené sa odpočítajú. */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models, ui = FM.ui;

  // ikony, z ktorých sa dá pri kategórii vybrať
  const ICONS = [['magnet', 'Magnet'], ['glue', 'Lepidlo'], ['bulb', 'Svetlo'], ['plug', 'Zástrčka'], ['cable', 'Kábel'], ['battery', 'Batéria'], ['bolt', 'Napájanie'], ['chip', 'Elektronika'],
    ['motor', 'Motor'], ['gear', 'Mechanika'], ['spring', 'Pružina'], ['screw', 'Skrutka'], ['nut', 'Matica'], ['wrench', 'Náradie'], ['ruler', 'Meradlo'], ['tape', 'Páska'],
    ['brush', 'Farba a lak'], ['drop', 'Kvapalina'], ['key', 'Kľúčenka'], ['star', 'Ozdoba'], ['tag', 'Štítok'], ['bag', 'Taška'], ['box', 'Balenie'], ['ring', 'Krúžok']];
  const ICON_KEYS = new Set(ICONS.map(x => x[0]));
  // predvolená ikona podľa slova v názve kategórie (bez dĺžňov a mäkčeňov)
  const GUESS = [[/magnet/, 'magnet'], [/lepid|epox/, 'glue'], [/svet|led|ziarov/, 'bulb'], [/kabel|vodic/, 'plug'], [/bater|akumul/, 'battery'], [/napaj|zdroj/, 'bolt'], [/elektr|modul|senzor/, 'chip'], [/motor|serv/, 'motor'],
    [/mechan|prevod|lozisk/, 'gear'], [/pruzin/, 'spring'], [/skrut|vlozk/, 'screw'], [/matic|podloz/, 'nut'], [/narad/, 'wrench'], [/pask/, 'tape'], [/farb|lak/, 'brush'], [/olej|maziv|tekut|kvapal/, 'drop'], [/kluc/, 'key'], [/ozdob|dekor/, 'star'], [/balen|krabic|obal/, 'box']];
  const guessIcon = cat => (GUESS.find(([re]) => re.test(M.fold(cat))) || [0, 'ring'])[1];
  /** Ikona kategórie: vlastná z „Upraviť kategórie“, inak podľa názvu. */
  const iconKey = cat => { const own = (FM.store.settings().supplyIcons || {})[cat]; return ICON_KEYS.has(own) ? own : guessIcon(cat); };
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
  const icon = (cat, cls) => `<span class="sup-ic ${cls || ''}" aria-hidden="true">${FM.icons[iconKey(cat)]}</span>`;
  const categories = () => {
    const set = FM.store.settings().supplyCategories;
    const base = Array.isArray(set) && set.length ? set.slice() : M.DEFAULT_SETTINGS.supplyCategories.slice();
    FM.store.supplies().forEach(s => { if (s.category && !base.includes(s.category)) base.push(s.category); });
    return base;
  };
  const value = s => U.n(s.remaining) * U.n(s.unitPrice);
  const lastBuy = s => M.lastPurchase(s.purchases);
  const isUrl = v => /^https?:\/\//i.test(String(v || '').trim());
  const round3 = v => Math.round(U.n(v) * 1000) / 1000;
  const round4 = v => Math.round(U.n(v) * 10000) / 10000;
  /** Číslo do políčka s desatinnou čiarkou, prázdne pri nule. */
  const nv = v => (U.n(v) ? String(round4(v)).replace('.', ',') : '');
  const iso = day => new Date((day || U.today()) + 'T12:00:00').toISOString();

  // ---------- Zápis nákupu: množstvo a cena spolu, alebo po baleniach ----------
  /** @param b upravovaný nákup alebo null, unit jednotka doplnku, packQty koľko býva v jednom balení */
  function buyFields(b, unit, packQty) {
    const packs = unit !== 'bal' && (b ? U.n(b.packs) > 0 : U.n(packQty) > 1);
    const per = b && U.n(b.packQty) > 0 ? b.packQty : packQty, cur = U.currency();
    const mode = (k, l, on) => `<label class="${on ? 'on' : ''}"><input type="radio" name="buyMode" value="${k}" ${on ? 'checked' : ''}>${l}</label>`;
    return `<div class="buy-form" data-buy>
      <fieldset class="seg ${unit === 'bal' ? 'hidden' : ''}" data-buy-modes><legend>Ako ho zapíšeš</legend>${mode('qty', 'Množstvo a cena spolu', !packs)}${mode('packs', 'Po baleniach', packs)}</fieldset>
      <div class="grid2 ${packs ? 'hidden' : ''}" data-mode="qty">
        <label class="field">Kúpené množstvo<div class="input-unit"><input class="input" name="qty" data-num inputmode="decimal" value="${b ? nv(b.qty) : ''}" placeholder="napr. 50"><span data-u>${M.unitShort(unit)}</span></div></label>
        <label class="field">Cena spolu<div class="input-unit"><input class="input" name="total" data-num inputmode="decimal" value="${b ? nv(b.total) : ''}" placeholder="napr. 4,90"><span>${cur}</span></div></label>
      </div>
      <div class="grid3 ${packs ? '' : 'hidden'}" data-mode="packs">
        <label class="field">Počet balení<input class="input" name="packs" data-num inputmode="decimal" value="${b && U.n(b.packs) > 0 ? nv(b.packs) : ''}" placeholder="napr. 4"></label>
        <label class="field">V jednom balení<div class="input-unit"><input class="input" name="packQty" data-num inputmode="decimal" value="${nv(per)}" placeholder="napr. 20"><span data-u>${M.unitShort(unit)}</span></div></label>
        <label class="field">Cena za balenie<div class="input-unit"><input class="input" name="packPrice" data-num inputmode="decimal" value="${b && U.n(b.packs) > 0 ? nv(U.n(b.total) / U.n(b.packs)) : ''}" placeholder="napr. 2,06"><span>${cur}</span></div></label>
      </div>
      <p class="info-line" data-calc></p>
    </div>`;
  }
  /** Čo je v zápise nákupu: { qty, total, packs, packQty }. */
  function readBuy(el) {
    const v = n => { const i = el.querySelector(`[data-buy] [name=${n}]`); return i ? U.n(i.value) : 0; };
    const m = el.querySelector('[data-buy] [name=buyMode]:checked');
    const packs = !!m && m.value === 'packs' && !el.querySelector('[data-buy-modes]').classList.contains('hidden');
    return packs ? { qty: round3(v('packs') * v('packQty')), total: round4(v('packs') * v('packPrice')), packs: v('packs'), packQty: v('packQty') } : { qty: round3(v('qty')), total: round4(v('total')), packs: 0, packQty: 0 };
  }
  /** Prepínanie spôsobu a priebežný výpočet. text(b) = veta pod políčkami. */
  function bindBuy(el, unitOf, text) {
    const box = el.querySelector('[data-buy]');
    const upd = () => {
      const unit = unitOf();
      box.querySelector('[data-buy-modes]').classList.toggle('hidden', unit === 'bal');
      box.querySelectorAll('.seg label').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
      const mode = unit !== 'bal' && box.querySelector('[name=buyMode]:checked').value === 'packs' ? 'packs' : 'qty';
      box.querySelectorAll('[data-mode]').forEach(d => d.classList.toggle('hidden', d.dataset.mode !== mode));
      box.querySelector('[data-calc]').innerHTML = text(readBuy(el), unit);
    };
    el.addEventListener('input', upd); el.addEventListener('change', upd); upd();
  }
  /** „Spolu 8 ks za 28,96 €, vychádza 3,62 € za ks“ */
  const buySum = (b, unit) => (b.packs ? `Spolu ${qty(b.qty, unit)}${b.total > 0 ? ` za ${U.money(b.total)}` : ''}. ` : '') + (b.total > 0 ? `Vychádza <b>${unitMoney(b.total / b.qty)} za ${M.unitShort(unit)}</b>` : '');
  /** Neúplný zápis: upozorní, vyznačí políčko a vráti true. */
  function badBuy(el, b) {
    if (b.qty > 0) return false;
    const packs = el.querySelector('[data-mode="packs"]'), inPacks = !packs.classList.contains('hidden');
    const need = inPacks ? (U.n(el.querySelector('[name=packs]').value) > 0 ? 'packQty' : 'packs') : 'qty';
    U.toast(need === 'packs' ? 'Zadaj počet balení' : need === 'packQty' ? 'Zadaj, koľko je v jednom balení' : 'Zadaj kúpené množstvo', '', 'bad');
    el.querySelector(`[data-buy] [name=${need}]`).focus();
    return true;
  }
  const buyRecord = (b, extra) => Object.assign({ qty: b.qty, total: b.total, packs: b.packs || undefined, packQty: b.packs ? b.packQty : undefined }, extra);
  /** Kde sa doplnok naposledy minul (vytlačené záznamy s odpočtom). */
  const usedIn = id => FM.store.jobs().filter(j => (j.deductedSupplies || []).some(x => x.supplyId === id))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map(j => ({ job: j, qty: (j.deductedSupplies.find(x => x.supplyId === id) || {}).qty || 0 }));

  // spoločné pre kalkulačku a nákupný zoznam
  // ---------- Zostavy (skupiny doplnkov do kalkulačky) ----------
  const sets = () => (FM.store.settings().supplySets || []).filter(x => x && x.id && Array.isArray(x.items));
  const setItems = set => set.items.map(i => ({ i, s: FM.store.supply(i.supplyId) }));
  const setText = set => setItems(set).map(({ i, s }) => (s ? `${M.supplyTitle(s)} ${qty(i.qty, s.unit)}` : 'zmazaný doplnok')).join(', ');
  const setPrice = set => setItems(set).reduce((a, { i, s }) => a + (s ? U.n(i.qty) * U.n(s.unitPrice) : 0), 0);

  FM.supplies = { icon, qty, unitMoney, unitName, categories, sets, setItems, setText, setPrice };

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
      const all = FM.store.supplies();
      const list = all.filter(s => (!this.cat || s.category === this.cat) && M.matches([s.name, s.variant, s.code, s.category, s.note, isUrl(s.shop) ? '' : s.shop], this.q));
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
          <div class="search">${FM.icons.search}<input class="input" data-q placeholder="Hľadať názov, kód alebo veľkosť, napr. 6 × 3" value="${U.esc(this.q)}" aria-label="Hľadať doplnok"></div>
          <div class="grow"></div>
          ${FM.OFFLINE ? '' : `<button class="btn" data-sets title="Skupiny doplnkov, ktoré v kalkulačke pridáš naraz">${FM.icons.list}Zostavy${sets().length ? ` (${sets().length})` : ''}</button>`}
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
                <td><span class="sup-name">${icon(s.category)}<span><b>${U.esc(s.name || 'Doplnok')}</b>${s.variant || s.code ? `<small>${[s.variant && U.esc(s.variant), s.code && `<span class="sup-code">${U.esc(s.code)}</span>`].filter(Boolean).join(' · ')}</small>` : ''}</span></span></td>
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
      const buys = (s.purchases || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at || '').localeCompare(String(a.at || '')));
      const used = usedIn(s.id).slice(0, 5);
      const shop = String(s.shop || '').trim();
      return `<div class="sup-head">${icon(s.category, 'lg')}<div><h2>${U.esc(s.name || 'Doplnok')}</h2><span class="muted">${U.esc([s.category, s.variant].filter(Boolean).join(' · '))}</span></div></div>
        <div class="sup-tiles">
          <div class="${M.supplyLow(s) ? 'low' : ''}"><span>Na sklade</span><b>${qty(s.remaining, s.unit)}</b></div>
          <div><span>Cena za ${unitName(s.unit)}</span><b>${U.n(s.unitPrice) > 0 ? unitMoney(s.unitPrice) : '–'}</b></div>
        </div>
        <dl class="kv">
          ${s.code ? `<dt class="k">Kód</dt><dd class="v">${U.esc(s.code)}</dd>` : ''}
          ${U.n(s.packQty) > 1 ? `<dt class="k">V balení</dt><dd class="v">${qty(s.packQty, s.unit)}${U.n(s.unitPrice) > 0 ? ` za ${U.money(U.n(s.unitPrice) * U.n(s.packQty))}` : ''}</dd>` : ''}
          <dt class="k">Upozorniť pri</dt><dd class="v">${U.n(s.minQty) > 0 ? `menej ako ${qty(s.minQty, s.unit)}` : '<span class="muted">nenastavené</span>'}</dd>
          ${shop ? `<dt class="k">Obchod</dt><dd class="v">${isUrl(shop) ? `<button class="link" data-url="${U.esc(shop)}">otvoriť odkaz${FM.icons.external}</button>` : U.esc(shop)}</dd>` : ''}
          <dt class="k">Hodnota</dt><dd class="v">${U.money(value(s))}</dd>
          ${s.note ? `<dt class="k">Poznámka</dt><dd class="v">${U.esc(s.note)}</dd>` : ''}
        </dl>
        <div class="sup-sec">
          <h3>Nákupy</h3>
          ${buys.length ? `<table class="sup-buys">
            <thead><tr><th>Dátum</th><th class="num">Množstvo</th><th class="num">Spolu</th><th><span class="sr-only">Úpravy</span></th></tr></thead>
            <tbody>${buys.map(b => `<tr><td>${U.date(b.date)}</td>
              <td class="num">${qty(b.qty, s.unit)}${U.n(b.packs) > 0 ? `<small>${qfmt.format(U.n(b.packs))} × ${qty(b.packQty, s.unit)}</small>` : ''}</td>
              <td class="num">${U.money(b.total)}${U.n(b.qty) > 0 && U.n(b.qty) !== 1 && U.n(b.total) > 0 ? `<small>${unitMoney(U.n(b.total) / U.n(b.qty))}/${M.unitShort(s.unit)}</small>` : ''}</td>
              <td class="act"><button class="btn ghost icon" data-buy-edit="${U.esc(b.id)}" aria-label="Upraviť nákup z ${U.date(b.date)}" title="Upraviť nákup">${FM.icons.edit}</button><button class="btn ghost icon" data-buy-del="${U.esc(b.id)}" aria-label="Zmazať nákup z ${U.date(b.date)}" title="Zmazať nákup">${FM.icons.trash}</button></td></tr>`).join('')}</tbody>
          </table><span class="muted small">Do kalkulácie sa berie cena ${s.priceFromBuy === false ? 'zadaná ručne' : 'z posledného nákupu'}.</span>` : '<p class="muted small">Zatiaľ žiadny nákup. Pridaj ho tlačidlom nižšie – cena za jednotku sa vypočíta sama.</p>'}
        </div>
        ${FM.OFFLINE ? '' : `<div class="sup-sec">
          <h3>Naposledy použité v</h3>
          ${used.length ? `<ul class="sup-used">${used.map(u => `<li><button class="link" data-job="${u.job.id}">${U.esc(u.job.name)}</button><span class="muted">${qty(u.qty, s.unit)} · ${U.dateShort(u.job.date)}</span></li>`).join('')}</ul>` : '<p class="muted small">Zatiaľ nikde. V kalkulačke ho pridáš cez „Vybrať zo skladu doplnkov“ – odpočíta sa pri uložení ako Vytlačené.</p>'}
        </div>`}
        <button class="btn primary" data-d="buy">${FM.icons.cart}Pridať nákup</button>
        <div class="sup-acts"><button class="btn" data-d="edit">${FM.icons.edit}Upraviť</button><button class="btn" data-d="copy" title="Nový doplnok s rovnakými údajmi, zmeníš len to, čo treba">${FM.icons.copy}Kópia</button><button class="btn" data-d="adjust">${FM.icons.scale}Opraviť stav</button><button class="btn ghost danger" data-d="del">${FM.icons.trash}Zmazať</button></div>`;
    },

    bind(root) {
      const q = root.querySelector('[data-q]');
      if (q) q.addEventListener('input', U.debounce(e => { this.q = e.target.value; this.render(root); const i = root.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200));
      const so = root.querySelector('[data-sort]'); if (so) so.addEventListener('change', e => { this.sort = e.target.value; this.render(root); });
      root.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { this.cat = b.dataset.cat; this.render(root); }));
      const ce = root.querySelector('[data-cats]'); if (ce) ce.addEventListener('click', () => this.editCategories());
      const se = root.querySelector('[data-sets]'); if (se) se.addEventListener('click', () => this.editSets());
      const sh = root.querySelector('[data-shop]'); if (sh) sh.addEventListener('click', () => this.toShopping());
      root.querySelectorAll('tr[data-id]').forEach(tr => {
        const pick = () => { this.sel = tr.dataset.id; this.render(root); const t = root.querySelector(`tr[data-id="${this.sel}"]`); if (t) t.focus(); };
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      });
      const det = root.querySelector('.sup-detail');
      if (det) det.addEventListener('click', e => {
        const b = e.target.closest('[data-d],[data-url],[data-job],[data-buy-edit],[data-buy-del]');
        if (!b) return;
        const s = FM.store.supply(this.sel);
        if (b.dataset.url) window.api.openExternal(b.dataset.url);
        else if (b.dataset.job) FM.go('calculator', { jobId: b.dataset.job });
        else if (b.dataset.d === 'buy') this.purchase(s);
        else if (b.dataset.buyEdit) this.editBuy(s, b.dataset.buyEdit);
        else if (b.dataset.buyDel) this.removeBuy(s, b.dataset.buyDel);
        else if (b.dataset.d === 'edit') this.edit(s);
        else if (b.dataset.d === 'copy') this.copy(s);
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

    /** Kópia: nový doplnok s údajmi pôvodného. Stav, nákupy a kód produktu patria pôvodnému. */
    copy(s) {
      if (!s) return;
      this.edit(null, { name: s.name, variant: s.variant, category: s.category, unit: s.unit, packQty: s.packQty, minQty: s.minQty, shop: s.shop, note: s.note, unitPrice: s.unitPrice, copyOf: s });
    },

    /** Nový doplnok alebo úprava. preset = { name, category } (napr. z kalkulačky) alebo údaje kópie. */
    edit(s, preset) {
      const isNew = !s, copyOf = isNew && preset && preset.copyOf;
      s = s || Object.assign({ name: '', variant: '', code: '', category: this.cat || categories()[0] || 'Iné', unit: 'ks', packQty: '', minQty: '', shop: '', note: '' }, preset || {});
      const keepPrice = copyOf ? U.n(copyOf.unitPrice) : 0;
      const cats = categories();
      const body = `${copyOf ? `<p class="muted" style="margin:0">Kópia doplnku <b>${U.esc(M.supplyTitle(copyOf))}</b>. Zmeň, čo treba – pôvodný ostane bez zmeny.</p>` : ''}
        <label class="field">Názov<input class="input input-lg" name="name" value="${U.esc(s.name)}" placeholder="napr. Neodymový magnet" required></label>
        <div class="grid2">
          <label class="field">Kategória<select class="input" name="category">${cats.map(c => `<option ${c === s.category ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}<option value="__new">+ Nová kategória…</option></select></label>
          <label class="field">Veľkosť alebo variant<input class="input" name="variant" value="${U.esc(s.variant || '')}" placeholder="napr. 6 × 3 mm, M3, teplá biela"></label>
        </div>
        <div class="grid2">
          <label class="field">Kód produktu<input class="input" name="code" value="${U.esc(s.code || '')}" placeholder="${copyOf && copyOf.code ? `pôvodný má ${U.esc(copyOf.code)}` : 'nepovinné, napr. CA001'}" autocomplete="off" spellcheck="false"></label>
          ${isNew ? '' : `<label class="field">V jednom balení<div class="input-unit"><input class="input" name="packSize" data-num inputmode="decimal" value="${nv(s.packQty)}" placeholder="nepovinné, napr. 20"><span data-u>${M.unitShort(M.supplyUnit(s))}</span></div></label>`}
        </div>
        <label class="field hidden" data-newcat>Názov novej kategórie<input class="input" name="newCategory" placeholder="napr. Farby a laky"></label>
        <div>${this.unitSeg(M.supplyUnit(s))}<span class="muted small">Lepidlo napr. v gramoch alebo ml, kábel a LED pásik v metroch. Každú veľkosť si ulož zvlášť – v kalkulácii ju vyberieš presne.</span></div>
        ${isNew ? `<fieldset class="sup-buy-box">
          <legend>Nákup</legend>
          ${buyFields(null, M.supplyUnit(s), s.packQty)}
          <label class="field" style="max-width:220px">Dátum<input class="input" type="date" name="date" value="${U.today()}"></label>
        </fieldset>`
        : `<label class="field">Cena za jednotku pre kalkuláciu<div class="input-unit" style="max-width:220px"><input class="input" name="unitPrice" data-num inputmode="decimal" value="${U.n(s.unitPrice) ? String(Math.round(U.n(s.unitPrice) * 10000) / 10000).replace('.', ',') : ''}"><span data-u2>${U.currency()}/${M.unitShort(M.supplyUnit(s))}</span></div><span class="muted small">Pri novom nákupe sa nastaví sama. Zostatok opravíš tlačidlom „Opraviť stav“.</span></label>`}
        <div class="grid2">
          <label class="field">Upozorniť, keď zostane menej ako<div class="input-unit"><input class="input" name="minQty" data-num inputmode="decimal" value="${U.n(s.minQty) ? String(s.minQty).replace('.', ',') : ''}" placeholder="nepovinné"><span data-u>${M.unitShort(M.supplyUnit(s))}</span></div></label>
          <label class="field">Obchod alebo odkaz<input class="input" name="shop" value="${U.esc(s.shop || '')}" placeholder="napr. odkaz na e-shop"></label>
        </div>
        <label class="field">Poznámka<input class="input" name="note" value="${U.esc(s.note || '')}" placeholder="nepovinné"></label>`;
      U.modal({
        title: copyOf ? 'Kópia doplnku' : isNew ? 'Nový doplnok' : 'Upraviť doplnok', body, wide: true,
        onClose: () => { this.onSaved = null; }, // zrušené okno z kalkulačky nesmie ovplyvniť ďalšie uloženie
        onOpen: el => {
          const sel = el.querySelector('[name=category]'), nc = el.querySelector('[data-newcat]');
          sel.addEventListener('change', () => { nc.classList.toggle('hidden', sel.value !== '__new'); if (sel.value === '__new') nc.querySelector('input').focus(); });
          const upd = () => {
            const unit = (el.querySelector('[name=unit]:checked') || {}).value || 'ks';
            el.querySelectorAll('.seg label').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
            el.querySelectorAll('[data-u]').forEach(x => { x.textContent = M.unitShort(unit); });
            const u2 = el.querySelector('[data-u2]'); if (u2) u2.textContent = `${U.currency()}/${M.unitShort(unit)}`;
          };
          el.addEventListener('input', upd); el.addEventListener('change', upd);
          if (isNew) bindBuy(el, () => (el.querySelector('[name=unit]:checked') || {}).value || 'ks', (b, unit) => (b.qty > 0
            ? [buySum(b, unit), `na sklade bude ${qty(b.qty, unit)}`].filter(Boolean).join(' · ')
            : keepPrice > 0 ? `Bez nákupu ostane cena ako pri pôvodnom: ${unitMoney(keepPrice)} za ${M.unitShort(unit)}, na sklade 0.` : 'Zadaj množstvo a cenu – cena za jednotku sa vypočíta sama.'));
          // pri kópii sa najčastejšie mení veľkosť
          if (copyOf) setTimeout(() => { const v = el.querySelector('[name=variant]'); v.focus(); v.select(); }, 60);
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
            const item = { editedAt: now, name, variant: String(fd.variant || '').trim(), code: String(fd.code || '').trim(), category, unit, minQty: U.n(fd.minQty) || 0, shop: String(fd.shop || '').trim(), note: String(fd.note || '').trim() };
            if (isNew) {
              const buy = readBuy(el);
              // rozpísaný, ale neúplný nákup sa nesmie potichu stratiť
              if (!(buy.qty > 0) && (buy.total > 0 || buy.packs > 0 || U.n(fd.total) > 0 || U.n(fd.packPrice) > 0) && badBuy(el, buy)) return false;
              item.packQty = buy.packQty || U.n(s.packQty) || '';
              item.remaining = buy.qty > 0 ? buy.qty : 0;
              item.unitPrice = buy.qty > 0 && buy.total > 0 ? buy.total / buy.qty : keepPrice;
              if (!(buy.qty > 0 && buy.total > 0)) item.priceFromBuy = false;
              item.priceAt = now;
              item.purchases = buy.qty > 0 ? [buyRecord(buy, { id: U.uid(), at: now, date: iso(fd.date), shop: item.shop })] : [];
            } else {
              item.id = s.id;
              item.packQty = U.n(fd.packSize) || '';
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
      this.buyDialog(s, null);
    },
    editBuy(s, id) {
      const b = s && (s.purchases || []).find(x => x.id === id);
      if (b) this.buyDialog(s, b);
    },

    /** Pridanie nového nákupu alebo úprava zapísaného (b). */
    buyDialog(s, b) {
      const unit = M.supplyUnit(s), hasPrice = U.n(s.unitPrice) > 0;
      const last = b && (lastBuy(s) || {}).id === b.id;
      const own = b && U.n(b.qty) > 0 ? U.n(b.total) / U.n(b.qty) : 0;
      // opravený posledný nákup: cena v kalkulácii ide s ním, ak z neho bola (alebo sa s ním zhoduje)
      const usePrice = !b || (last && (s.priceFromBuy !== false || Math.abs(own - U.n(s.unitPrice)) < 0.0006));
      const counts = !b || M.purchaseCounts(s, b);
      const day = b && b.date ? U.toLocalInput(b.date).slice(0, 10) : U.today();
      U.modal({
        title: b ? 'Upraviť nákup' : 'Pridať nákup', wide: true,
        body: `<div class="sup-head">${icon(s.category, 'lg')}<div><b>${U.esc(M.supplyTitle(s))}</b><div class="muted">na sklade ${qty(s.remaining, unit)}${hasPrice ? ` · ${b ? 'cena v kalkulácii' : 'doteraz'} ${unitMoney(s.unitPrice)}/${M.unitShort(unit)}` : ''}</div></div></div>
          ${buyFields(b, unit, s.packQty)}
          <div class="grid2">
            <label class="field">Dátum<input class="input" type="date" name="date" value="${day}"></label>
            <label class="field">Obchod alebo odkaz<input class="input" name="shop" value="${U.esc(b ? b.shop || '' : s.shop || '')}" placeholder="nepovinné"></label>
          </div>
          ${hasPrice ? `<label class="check"><input type="checkbox" name="usePrice" ${usePrice ? 'checked' : ''}> ${b ? 'Cenu z tohto nákupu použiť v kalkulácii' : 'Novú cenu použiť v kalkulácii'}</label>` : ''}`,
        onOpen: el => bindBuy(el, () => unit, x => {
          if (!(x.qty > 0)) return 'Zadaj množstvo a cenu.';
          const left = b ? (counts ? Math.max(0, round3(U.n(s.remaining) + x.qty - U.n(b.qty))) : U.n(s.remaining)) : round3(U.n(s.remaining) + x.qty);
          return [buySum(x, unit), counts ? `na sklade bude ${qty(left, unit)}` : 'stav na sklade sa nezmení, po tomto nákupe si ho spočítal ručne'].filter(Boolean).join(' · ');
        }),
        actions: [{ label: 'Zrušiť' }, {
          label: b ? 'Uložiť nákup' : 'Pridať nákup', kind: 'primary', icon: b ? undefined : 'cart', onClick: async el => {
            const fd = U.formData(el), x = readBuy(el);
            if (badBuy(el, x)) return false;
            const cur = FM.store.supply(s.id) || s, now = new Date().toISOString(), shop = String(fd.shop || '').trim();
            const use = x.total > 0 && (!hasPrice || !!fd.usePrice);
            let item;
            if (b) {
              item = M.editPurchase(cur, b.id, buyRecord(x, { packs: x.packs || 0, packQty: x.packs ? x.packQty : 0, date: iso(fd.date), shop }), use, now);
              if (!item) { U.toast('Nákup sa nenašiel', 'Medzitým bol zmazaný.', 'bad'); return; }
            } else {
              item = { id: s.id, remaining: round3(U.n(cur.remaining) + x.qty), purchases: [buyRecord(x, { id: U.uid(), at: now, date: iso(fd.date), shop })].concat(cur.purchases || []) };
              if (shop && shop !== (cur.shop || '')) Object.assign(item, { shop, editedAt: now });
              if (use) Object.assign(item, { unitPrice: x.total / x.qty, priceFromBuy: true, priceAt: now });
            }
            if (x.packs && x.packQty !== U.n(cur.packQty)) Object.assign(item, { packQty: x.packQty, editedAt: now });
            const saved = await FM.store.save('supplies', item);
            this.sel = saved.id;
            U.toast(b ? 'Nákup opravený' : 'Nákup pridaný', `${M.supplyTitle(saved)} · na sklade ${qty(saved.remaining, saved.unit)}`, 'good');
            if (FM.views.supplies === this && this.root && document.body.contains(this.root)) this.render(this.root);
          }
        }]
      });
    },

    removeBuy(s, id) {
      const b = s && (s.purchases || []).find(x => x.id === id);
      if (!b) return;
      const counts = M.purchaseCounts(s, b), next = M.removePurchase(s, id);
      const left = next.remaining === undefined ? U.n(s.remaining) : next.remaining;
      U.modal({
        title: 'Zmazať nákup?',
        body: `<p>Nákup <b>${qty(b.qty, s.unit)}${U.n(b.total) > 0 ? ` za ${U.money(b.total)}` : ''}</b> z ${U.date(b.date)} sa odstráni z doplnku ${U.esc(M.supplyTitle(s))}.</p>
          <p class="note small">${counts ? `Na sklade ostane ${qty(left, s.unit)} (teraz ${qty(s.remaining, s.unit)}).` : 'Stav na sklade sa nezmení, po tomto nákupe si ho spočítal ručne.'}${next.unitPrice !== undefined && Math.abs(next.unitPrice - U.n(s.unitPrice)) > 1e-6 ? ` Cena v kalkulácii bude ${unitMoney(next.unitPrice)} za ${M.unitShort(s.unit)} podľa predchádzajúceho nákupu.` : ''}</p>`,
        actions: [{ label: 'Nechať' }, {
          label: 'Zmazať nákup', kind: 'danger solid', onClick: async () => {
            const cur = FM.store.supply(s.id) || s, item = M.removePurchase(cur, id);
            if (!item) return;
            const saved = await FM.store.save('supplies', item);
            U.toast('Nákup zmazaný', `${M.supplyTitle(saved)} · na sklade ${qty(saved.remaining, saved.unit)}`, 'good');
            if (this.root && document.body.contains(this.root)) this.render(this.root);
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
      const own = FM.store.settings().supplyIcons || {};
      const row = (c, i) => `<div class="row cat-row" data-i="${i}" data-icon="${c && ICON_KEYS.has(own[c]) ? own[c] : ''}"><button type="button" class="btn icon cat-ic" data-ic aria-expanded="false" aria-label="Ikona kategórie ${U.esc(c || 'bez názvu')}" title="Zmeniť ikonu">${FM.icons[iconKey(c)]}</button><input class="input grow" value="${U.esc(c)}" data-orig="${U.esc(c)}" aria-label="Kategória ${i + 1}"><span class="muted small" style="width:80px">${used(c)} ${U.plural(used(c), 'doplnok', 'doplnky', 'doplnkov')}</span><button class="btn ghost icon" data-del aria-label="Odstrániť kategóriu ${U.esc(c)}">${FM.icons.trash}</button></div>`;
      U.modal({
        title: 'Kategórie doplnkov',
        body: `<p class="muted" style="margin-top:0">Premenovanie sa prenesie na všetky doplnky. Doplnky z odstránenej kategórie sa presunú do „Iné“. Ikonu zmeníš kliknutím na ňu.</p>
          <div class="stack tight" data-rows>${cats.map(row).join('')}</div>
          <button class="btn dashed" data-add style="margin-top:10px">${FM.icons.plus}Pridať kategóriu</button>`,
        onOpen: el => {
          el.querySelector('[data-add]').addEventListener('click', () => {
            const box = el.querySelector('[data-rows]');
            box.insertAdjacentHTML('beforeend', row('', box.children.length));
            box.lastElementChild.querySelector('input').focus();
          });
          const rowsEl = el.querySelector('[data-rows]');
          const closePal = () => { rowsEl.querySelectorAll('.ic-pal').forEach(x => x.remove()); rowsEl.querySelectorAll('[data-ic]').forEach(x => x.setAttribute('aria-expanded', 'false')); };
          const shown = r => r.dataset.icon || guessIcon(r.querySelector('input').value);
          rowsEl.addEventListener('click', e => {
            const pickB = e.target.closest('[data-pick-ic]');
            if (pickB) {
              const r = pickB.closest('.ic-pal').previousElementSibling, k = pickB.dataset.pickIc;
              r.dataset.icon = k === guessIcon(r.querySelector('input').value) ? '' : k; // predvolená sa neukladá, aby sa menila s názvom
              r.querySelector('[data-ic]').innerHTML = FM.icons[k];
              closePal(); r.querySelector('[data-ic]').focus();
              return;
            }
            const r = e.target.closest('.cat-row');
            if (!r) return;
            if (e.target.closest('[data-del]')) { closePal(); r.remove(); return; }
            const ib = e.target.closest('[data-ic]');
            if (!ib) return;
            const wasOpen = ib.getAttribute('aria-expanded') === 'true';
            closePal();
            if (wasOpen) return;
            ib.setAttribute('aria-expanded', 'true');
            const cur = shown(r);
            r.insertAdjacentHTML('afterend', `<div class="ic-pal" role="group" aria-label="Vyber ikonu">${ICONS.map(([k, l]) => `<button type="button" class="btn icon ${k === cur ? 'on' : ''}" data-pick-ic="${k}" aria-label="${l}" title="${l}" aria-pressed="${k === cur}">${FM.icons[k]}</button>`).join('')}</div>`);
            r.nextElementSibling.scrollIntoView({ block: 'nearest' });
          });
          rowsEl.addEventListener('input', e => { const r = e.target.closest('.cat-row'); if (r && !r.dataset.icon) r.querySelector('[data-ic]').innerHTML = FM.icons[shown(r)]; });
        },
        actions: [{ label: 'Zrušiť' }, {
          label: 'Uložiť', kind: 'primary', onClick: async el => {
            const rows = [...el.querySelectorAll('.cat-row')].map(r => { const i = r.querySelector('input'); return { orig: i.dataset.orig, name: i.value.trim(), icon: r.dataset.icon }; }).filter(r => r.name);
            const icons = {}; rows.forEach(r => { if (r.icon) icons[r.name] = r.icon; });
            const next = [...new Set(rows.map(r => r.name))];
            if (!next.includes('Iné')) next.push('Iné');
            const rename = Object.fromEntries(rows.filter(r => r.orig && r.orig !== r.name).map(r => [r.orig, r.name]));
            for (const s of FM.store.supplies()) {
              const to = rename[s.category] || (next.includes(s.category) ? null : 'Iné');
              if (to && to !== s.category) await FM.store.save('supplies', { id: s.id, category: to, editedAt: new Date().toISOString() });
            }
            await FM.store.setSettings({ supplyCategories: next, supplyIcons: icons });
            if (this.cat && !next.includes(this.cat)) this.cat = rename[this.cat] || '';
            U.toast('Kategórie uložené');
            if (this.root && document.body.contains(this.root)) this.render(this.root);
          }
        }]
      });
    },

    /** Zoznam zostáv: skupiny doplnkov, ktoré sa v kalkulačke pridajú jedným kliknutím. */
    editSets() {
      const list = sets();
      const m = U.modal({
        title: 'Zostavy doplnkov', wide: true,
        body: `<p class="muted" style="margin:0">Skupina doplnkov, ktoré používaš spolu, napr. LED, vypínač a batéria. V kalkulačke ju pridáš jedným kliknutím cez „Vybrať zo skladu doplnkov“ → Zostavy.</p>
          ${list.length ? `<ul class="set-list">${list.map(x => `<li><span class="grow"><b>${U.esc(x.name || 'Zostava')}</b><small>${U.esc(setText(x))}</small></span><b class="nowrap">${U.money(setPrice(x))}</b><button type="button" class="btn ghost icon" data-set-edit="${U.esc(x.id)}" aria-label="Upraviť zostavu ${U.esc(x.name || '')}">${FM.icons.edit}</button><button type="button" class="btn ghost icon" data-set-del="${U.esc(x.id)}" aria-label="Zmazať zostavu ${U.esc(x.name || '')}">${FM.icons.trash}</button></li>`).join('')}</ul>` : '<p class="note">Zatiaľ žiadna zostava. Vytvor ju tu, alebo v kalkulačke z doplnkov, ktoré si práve pridal.</p>'}
          <button type="button" class="btn dashed" data-set-new style="align-self:flex-start">${FM.icons.plus}Nová zostava</button>`,
        actions: [{ label: 'Zavrieť' }]
      });
      m.el.addEventListener('click', async e => {
        const b = e.target.closest('[data-set-new],[data-set-edit],[data-set-del]');
        if (!b) return;
        if (b.dataset.setDel) {
          const x = list.find(y => y.id === b.dataset.setDel);
          if (!(await U.confirm(`Zmazať zostavu „${x.name || 'Zostava'}“? Doplnky v sklade ostanú.`, { danger: true, okLabel: 'Zmazať' }))) return;
          await FM.store.setSettings({ supplySets: sets().filter(y => y.id !== x.id) });
          U.toast('Zostava zmazaná', x.name || '');
          m.close(); this.refreshView(); this.editSets();
          return;
        }
        m.close();
        this.editSet(list.find(y => y.id === b.dataset.setEdit) || null, null, () => this.editSets());
      });
    },
    refreshView() { if (this.root && document.body.contains(this.root)) this.render(this.root); },

    /** Nová zostava alebo úprava. items = predvyplnené doplnky (z kalkulačky), after = čo po uložení. */
    editSet(set, items, after) {
      const all = FM.store.supplies().slice().sort((a, b) => M.supplyTitle(a).localeCompare(M.supplyTitle(b), 'sk', { numeric: true }));
      if (!all.length) { U.toast('Sklad doplnkov je prázdny', 'Najprv pridaj doplnky.', 'bad'); return; }
      const start = (set ? set.items : items || []).filter(i => FM.store.supply(i.supplyId));
      const gone = set ? set.items.length - start.length : 0;
      const row = i => {
        const s = FM.store.supply(i.supplyId) || all[0];
        return `<div class="set-row"><select class="input" data-k="supplyId" aria-label="Doplnok">${all.map(x => `<option value="${U.esc(x.id)}" ${x.id === s.id ? 'selected' : ''}>${U.esc(M.supplyTitle(x))}${x.code ? ` · ${U.esc(x.code)}` : ''}</option>`).join('')}</select>
          <div class="input-unit"><input class="input" data-k="qty" inputmode="decimal" value="${nv(i.qty) || '1'}" aria-label="Množstvo"><span data-un>${M.unitShort(M.supplyUnit(s))}</span></div>
          <select class="input" data-k="per" aria-label="Ako sa účtuje"><option value="piece" ${i.per !== 'job' ? 'selected' : ''}>na kus</option><option value="job" ${i.per === 'job' ? 'selected' : ''}>raz</option></select>
          <button type="button" class="btn ghost icon" data-row-del aria-label="Odstrániť zo zostavy">${FM.icons.trash}</button></div>`;
      };
      U.modal({
        title: set ? 'Upraviť zostavu' : 'Nová zostava', wide: true,
        body: `<label class="field">Názov<input class="input input-lg" name="name" value="${U.esc(set ? set.name : '')}" placeholder="napr. Svietiaci stojan"></label>
          ${gone > 0 ? `<p class="note small">${gone === 1 ? 'Jeden doplnok' : `${gone} doplnky`} z tejto zostavy v sklade už nie je. Po uložení sa z nej odstráni.</p>` : ''}
          <div class="stack tight" data-set-rows>${(start.length ? start : [{ supplyId: all[0].id, qty: 1 }]).map(row).join('')}</div>
          <button type="button" class="btn dashed" data-row-add style="align-self:flex-start">${FM.icons.plus}Pridať doplnok</button>
          <p class="info-line" data-set-sum></p>`,
        onOpen: el => {
          const box = el.querySelector('[data-set-rows]');
          const upd = () => {
            let sum = 0;
            box.querySelectorAll('.set-row').forEach(r => { const s = FM.store.supply(r.querySelector('[data-k=supplyId]').value); r.querySelector('[data-un]').textContent = M.unitShort(M.supplyUnit(s)); sum += U.n(r.querySelector('[data-k=qty]').value) * U.n(s && s.unitPrice); });
            el.querySelector('[data-set-sum]').innerHTML = `Doplnky v zostave spolu <b>${U.money(sum)}</b> podľa terajších cien.`;
          };
          el.querySelector('[data-row-add]').addEventListener('click', () => {
            const used = new Set([...box.querySelectorAll('[data-k=supplyId]')].map(x => x.value));
            box.insertAdjacentHTML('beforeend', row({ supplyId: (all.find(x => !used.has(x.id)) || all[0]).id, qty: 1 }));
            box.lastElementChild.querySelector('select').focus(); upd();
          });
          box.addEventListener('click', e => { const b = e.target.closest('[data-row-del]'); if (b) { b.closest('.set-row').remove(); upd(); } });
          box.addEventListener('input', upd); box.addEventListener('change', upd); upd();
        },
        actions: [{ label: 'Zrušiť', onClick: () => { if (after && set) setTimeout(after, 0); } }, {
          label: 'Uložiť zostavu', kind: 'primary', onClick: async el => {
            const name = el.querySelector('[name=name]').value.trim();
            if (!name) { U.toast('Zadaj názov zostavy', 'napr. Svietiaci stojan', 'bad'); el.querySelector('[name=name]').focus(); return false; }
            // ten istý doplnok dvakrát = jeden riadok so súčtom
            const map = new Map();
            el.querySelectorAll('.set-row').forEach(r => {
              const g = k => r.querySelector(`[data-k=${k}]`).value, q = round3(g('qty')), key = g('supplyId') + '|' + g('per');
              if (q > 0) map.set(key, { supplyId: g('supplyId'), qty: round3(q + (map.get(key) ? map.get(key).qty : 0)), per: g('per') });
            });
            if (!map.size) { U.toast('Zostava je prázdna', 'Pridaj aspoň jeden doplnok s množstvom.', 'bad'); return false; }
            const next = { id: set ? set.id : 'z' + U.uid(), name, items: [...map.values()] };
            await FM.store.setSettings({ supplySets: set ? sets().map(x => (x.id === set.id ? next : x)) : sets().concat(next) });
            U.toast('Zostava uložená', `${name} · ${next.items.length} ${U.plural(next.items.length, 'doplnok', 'doplnky', 'doplnkov')}`, 'good');
            this.refreshView();
            if (after) setTimeout(after, 0);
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
        await FM.store.save('shopping', { text: M.supplyTitle(s), done: false, supplyId: s.id });
        n++;
      }
      U.toast(n ? 'Pridané do nákupného zoznamu' : 'Už je v nákupnom zozname', low.map(s => M.supplyTitle(s)).join(', '), n ? 'good' : '', { label: 'Otvoriť zoznam', onClick: () => FM.go('inventory', 'shopping') });
      if (this.root && document.body.contains(this.root) && FM.views.supplies === this) this.render(this.root);
    }
  };
})();
