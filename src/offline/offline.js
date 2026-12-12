/*
 * Filamentár – offline sklad pre mobil a tablet.
 * Funguje bez počítača aj bez internetu. Dáta sú len v tomto prehliadači (localStorage).
 * Výmena s počítačom cez súbory: „Sklad pre mobil“ (z počítača) → zmeny (do počítača).
 */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models, LIB = FM.library, MS = FM.mobileSync;
  const KEY = 'filamentar-offline-v1';
  const nowIso = () => new Date().toISOString();
  const rid = () => Math.random().toString(36).slice(2, 10);
  const clone = o => JSON.parse(JSON.stringify(o));

  let storageOk = true;
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { storageOk = false; return null; }
  }
  let db = load() || { base: null, spools: [], library: [], settings: {}, device: 'm' + rid(), lastExport: null };
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); storageOk = true; } catch (e) { storageOk = false; }
  }
  persist();

  // ---------- rozhranie pre zdieľané moduly (util, libpicker) ----------
  const settings = () => Object.assign({}, M.DEFAULT_SETTINGS, db.settings || {});
  FM.state = { data: { settings: settings() } };
  FM.store = {
    settings, spools: () => db.spools, library: () => db.library, spoolLabel: M.spoolTitle,
    spool: id => db.spools.find(s => s.id === id) || null,
    async save(col, item) {
      const list = col === 'library' ? db.library : db.spools;
      if (!item.id) item.id = 'm-' + rid();
      const i = list.findIndex(x => x.id === item.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], item); else list.push(item);
      persist();
      return list.find(x => x.id === item.id);
    }
  };
  const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';

  const baseById = id => (db.base && db.base.spools || []).find(s => s.id === id);
  const isNew = s => !baseById(s.id);
  const changes = () => MS.diffMobile(db.base, db, db.device);
  const isLow = s => !s.noRebuy && s.status !== 'empty' && Number(s.remaining) <= Number(s.lowThreshold || settings().lowStockDefault);
  const view = { q: '', filter: 'all' };

  // ---------- hlavná obrazovka ----------
  function render() {
    FM.state.data.settings = settings();
    const ch = changes();
    const changedIds = new Set(ch.changed.map(c => c.id));
    const q = view.q.trim().toLowerCase();
    let list = db.spools.filter(s => {
      if (view.filter === 'low' && !isLow(s)) return false;
      if (view.filter === 'changed' && !(isNew(s) || changedIds.has(s.id))) return false;
      if (q && ![s.code, s.brand, s.material, s.subtype, s.colorName, s.colorCode, s.location].join(' ').toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => String(a.material).localeCompare(b.material) || String(a.brand).localeCompare(b.brand) || String(a.colorName).localeCompare(b.colorName));
    const base = db.base;
    const pendingText = ch.count ? `${ch.count} ${U.plural(ch.count, 'zmena', 'zmeny', 'zmien')} na prenos do počítača` : 'Žiadne zmeny na prenos';
    const parts = [ch.added.length && `${ch.added.length} ${U.plural(ch.added.length, 'nová', 'nové', 'nových')}`, ch.changed.length && `${ch.changed.length} ${U.plural(ch.changed.length, 'upravená', 'upravené', 'upravených')}`, ch.deleted.length && `${ch.deleted.length} ${U.plural(ch.deleted.length, 'odobratá', 'odobraté', 'odobratých')}`].filter(Boolean).join(', ');
    const share = !!(navigator.canShare && window.File);

    document.getElementById('app').innerHTML = `<div class="off-app">
      <header class="off-head"><div class="brand">${FM.logoSvg(36)}<div><div class="brand-name">Filamentár</div><div class="muted small">Offline sklad</div></div></div>
        <div class="grow"></div><button class="btn" data-a="import">${FM.icons.upload}Načítať sklad z počítača</button></header>
      ${storageOk ? '' : '<div class="note warn section-gap">Tento prehliadač neukladá dáta. Pred zatvorením stránky ulož zmeny pre počítač. Na iPhone otvor offline sklad zo Safari z adresy, nie ako súbor.</div>'}
      <section class="panel off-status">
        <div><h2>${base ? `Sklad z počítača: ${U.esc(new Date(base.exportedAt).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))}` : 'Sklad z počítača zatiaľ nie je načítaný'}</h2>
          <div class="${ch.count ? 'off-pending' : 'muted'}">${pendingText}${parts ? ` <span class="muted small" style="font-weight:400">(${parts})</span>` : ''}</div>
          ${db.lastExport ? `<div class="muted small">Naposledy uložené pre počítač ${U.esc(new Date(db.lastExport.at).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))}. Keď ich v počítači načítaš, stiahni si odtiaľ nový sklad.</div>` : ''}</div>
        <div class="acts"><button class="btn primary" data-a="export" ${ch.count ? '' : 'disabled'}>${FM.icons.download}Uložiť zmeny pre počítač</button>${share ? `<button class="btn" data-a="share" ${ch.count ? '' : 'disabled'}>${FM.icons.external}Zdieľať</button>` : ''}</div>
      </section>
      ${db.spools.length ? `<div class="toolbar">
          <div class="search">${FM.icons.search}<input class="input" data-q placeholder="Hľadať farbu, kód, výrobcu…" value="${U.esc(view.q)}"></div>
          <div class="chips">${[['all', 'Všetky'], ['low', 'Dochádza'], ['changed', 'Zmenené v mobile']].map(([k, l]) => `<button class="chip ${view.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
          <div class="grow"></div><span class="muted small">${db.spools.length} ${U.plural(db.spools.length, 'cievka', 'cievky', 'cievok')} · ${U.grams(db.spools.reduce((a, s) => a + Number(s.remaining || 0), 0))}</span></div>
        ${list.length ? `<div class="spool-grid">${list.map(s => card(s, changedIds)).join('')}</div>` : '<p class="muted">Tomuto filtru nezodpovedá žiadna cievka.</p>'}`
      : `<div class="panel off-empty"><h2>Sklad je prázdny</h2>
          <ol class="off-steps"><li>Vo Filamentári v počítači otvor <b>Sklad filamentov → Mobil → Stiahnuť sklad pre mobil</b>.</li><li>Súbor si pošli do mobilu a tu ho načítaj tlačidlom <b>Načítať sklad z počítača</b>.</li><li>Alebo rovno pridávaj cievky. V počítači sa potom pridajú ako nové.</li></ol></div>`}
      <button class="btn primary fab" data-a="new">${FM.icons.plus}Pridať cievku</button>
    </div>`;
    bind();
  }

  function card(s, changedIds) {
    const frac = s.netWeight ? Math.min(1, s.remaining / s.netWeight) : 0;
    const low = isLow(s);
    const tag = isNew(s) ? '<span class="badge good">Nová v mobile</span>' : changedIds.has(s.id) ? '<span class="badge accent">Zmenená v mobile</span>' : '';
    return `<div class="spool-card ${low ? 'low' : ''} ${s.status === 'empty' ? 'empty-spool' : ''}">
      <div class="spool-top">${FM.spoolSvg(s.colorHex, frac, { rfid: !!s.rfid, colors: s.colors })}
        <div class="grow"><div class="spool-code">${U.esc(s.code || 'nová')}${s.brand ? ' · ' + U.esc(s.brand) : ''}</div>
          <div class="spool-name">${U.esc(s.colorName || U.colorName(s.colorHex))}</div>
          <div class="spool-sub">${U.esc(M.productName(s.material, s.subtype))}${s.colorCode ? ' · ' + U.esc(s.colorCode) : ''}</div></div></div>
      <div><div class="spool-weight"><span class="g">${U.grams(s.remaining)}</span><span class="muted small">z ${U.grams(s.netWeight)}</span></div>
        <div class="progress ${low ? 'warn' : ''}" style="height:5px;margin-top:4px"><i style="width:${(frac * 100).toFixed(1)}%;background:${low ? '' : U.esc(s.colorHex)}"></i></div></div>
      <div class="spool-badges">${tag}${low ? `<span class="badge warn">${FM.icons.warn}Dochádza</span>` : ''}${s.status === 'empty' ? '<span class="badge">Prázdna</span>' : ''}${s.location ? `<span class="badge">${U.esc(s.location)}</span>` : ''}</div>
      <div class="spool-actions"><button class="btn sm" data-w="${s.id}">${FM.icons.scale}Odvážiť</button><button class="btn sm" data-e="${s.id}">${FM.icons.edit}Upraviť</button></div>
    </div>`;
  }

  function bind() {
    const app = document.getElementById('app');
    const qi = app.querySelector('[data-q]');
    if (qi) qi.addEventListener('input', U.debounce(e => { view.q = e.target.value; render(); const i = document.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 200));
    app.onclick = e => {
      const a = e.target.closest('[data-a]');
      if (a) { ({ new: () => edit(null), import: importSnapshot, export: () => exportChanges(false), share: () => exportChanges(true) })[a.dataset.a](); return; }
      const f = e.target.closest('[data-f]'); if (f) { view.filter = f.dataset.f; render(); return; }
      const w = e.target.closest('[data-w]'); if (w) { weigh(FM.store.spool(w.dataset.w)); return; }
      const ed = e.target.closest('[data-e]'); if (ed) edit(FM.store.spool(ed.dataset.e));
    };
  }

  // ---------- cievka ----------
  function edit(spool) {
    const isNewSpool = !spool;
    const st = settings();
    const s = Object.assign({ brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: '', colorHex: '#1B1B1D', netWeight: 1000, remaining: 1000, tareWeight: 250, price: '', purchaseDate: U.today(), location: '', lowThreshold: st.lowStockDefault, diameter: 1.75, status: 'active', notes: '' }, spool || {});
    let picker = null;
    U.modal({
      title: isNewSpool ? 'Nová cievka' : `Cievka ${s.code || ''}`.trim(), wide: true,
      body: `<div class="grid3">${FM.libPicker.html(s)}
          <label class="field">Filament na cievke (nová)<div class="input-unit"><input class="input" name="netWeight" data-num inputmode="decimal" value="${s.netWeight}"><span>g</span></div></label>
          <label class="field">Zostáva<div class="input-unit"><input class="input" name="remaining" data-num inputmode="decimal" value="${Math.round(s.remaining * 10) / 10}"><span>g</span></div></label>
          <label class="field">Prázdna cievka váži<div class="input-unit"><input class="input" name="tareWeight" data-num inputmode="decimal" value="${s.tareWeight}"><span>g</span></div></label>
          <label class="field">Cena cievky<div class="input-unit"><input class="input" name="price" data-num inputmode="decimal" value="${s.price}"><span>${U.esc(st.currency || 'EUR')}</span></div></label>
          <label class="field">Umiestnenie<input class="input" name="location" value="${U.esc(s.location || '')}" placeholder="Regál 2, sušička…"></label>
          <label class="field">Upozorniť pod<div class="input-unit"><input class="input" name="lowThreshold" data-num inputmode="decimal" value="${s.lowThreshold}"><span>g</span></div></label>
          <label class="field">Stav<select class="input" name="status"><option value="active" ${s.status !== 'empty' ? 'selected' : ''}>Aktívna</option><option value="empty" ${s.status === 'empty' ? 'selected' : ''}>Prázdna</option></select></label>
          <label class="field">Priemer<select class="input" name="diameter"><option ${Number(s.diameter) !== 2.85 ? 'selected' : ''}>1.75</option><option ${Number(s.diameter) === 2.85 ? 'selected' : ''}>2.85</option></select></label>
          ${isNewSpool ? '<label class="field">Počet rovnakých cievok<div class="input-unit"><input class="input" name="count" data-num inputmode="numeric" value="1"><span>ks</span></div></label>' : '<span></span>'}
          <label class="field span2">Poznámka<input class="input" name="notes" value="${U.esc(s.notes || '')}"></label>
          <label class="check" style="align-self:end;min-height:40px"><input type="checkbox" name="noRebuy" ${s.noRebuy ? 'checked' : ''}> Nekupovať znova</label>
        </div>`,
      onOpen: el => {
        picker = FM.libPicker.bind(el, s, { isNew: isNewSpool, onLine: line => {
          if (!isNewSpool || !line) return;
          const set = (n, v) => { const i = el.querySelector(`[name=${n}]`); if (i && v !== null && v !== undefined) i.value = v; };
          set('netWeight', line.netWeight); set('remaining', line.netWeight); if (line.tareWeight !== null) set('tareWeight', line.tareWeight); set('diameter', String(line.diameter || 1.75));
        } });
        const net = el.querySelector('[name=netWeight]'), rem = el.querySelector('[name=remaining]');
        if (isNewSpool) net.addEventListener('input', () => { rem.value = net.value; });
      },
      actions: [
        ...(isNewSpool ? [] : [{ label: 'Odobrať zo skladu', kind: 'danger', left: true, onClick: async () => {
          if (!(await U.confirm(`Odobrať ${M.spoolTitle(s)}? Po načítaní zmien v počítači sa cievka vymaže aj tam.`, { danger: true, okLabel: 'Odobrať' }))) return false;
          db.spools = db.spools.filter(x => x.id !== s.id); persist(); render(); U.toast('Cievka odobratá');
        } }]),
        { label: 'Zrušiť' },
        { label: isNewSpool ? 'Pridať' : 'Uložiť', kind: 'primary', onClick: async el => {
          const f = U.formData(el);
          const lv = picker.values();
          Object.assign(f, { brand: lv.brand, material: lv.material, subtype: lv.subtype, colors: lv.colors || null, diameter: Number(f.diameter) });
          if (lv.save) await FM.libPicker.remember(lv, { name: f.colorName, hex: f.colorHex, code: f.colorCode }, { diameter: f.diameter, netWeight: f.netWeight, tareWeight: f.tareWeight });
          const count = Math.max(1, Math.min(50, f.count || 1)); delete f.count;
          if (f.remaining > 0 && f.status === 'empty') f.status = 'active';
          if (isNewSpool) {
            for (let i = 0; i < count; i++) db.spools.push(Object.assign({}, f, { id: 'm-' + rid(), _created: nowIso(), _rAt: nowIso() }));
            U.toast(count > 1 ? `Pridaných ${count} cievok` : 'Cievka pridaná', M.spoolTitle(f), 'good');
          } else {
            const i = db.spools.findIndex(x => x.id === s.id);
            const changedRemaining = Math.round(Number(f.remaining) * 10) !== Math.round(Number(s.remaining) * 10);
            db.spools[i] = Object.assign({}, db.spools[i], f, changedRemaining ? { _rAt: nowIso() } : {});
            U.toast('Uložené', M.spoolTitle(db.spools[i]), 'good');
          }
          persist(); render();
        } }
      ]
    });
  }

  function weigh(s) {
    U.modal({
      title: `Odvážiť ${s.code || M.spoolTitle(s)}`,
      body: `<p class="muted">Polož cievku aj s filamentom na váhu. Od hmotnosti sa odpočíta prázdna cievka. V počítači sa potom odpočíta aj to, čo tlačiareň minula po tomto vážení.</p>
        <div class="grid2"><label class="field">Hmotnosť na váhe<div class="input-unit"><input class="input" name="gross" data-num inputmode="decimal" placeholder="${Math.round(Number(s.remaining) + Number(s.tareWeight || 0))}"><span>g</span></div></label>
        <label class="field">Prázdna cievka<div class="input-unit"><input class="input" name="tare" data-num inputmode="decimal" value="${s.tareWeight || 0}"><span>g</span></div></label></div>
        <div class="note" data-res>Teraz: <b>${U.grams(s.remaining)}</b></div>`,
      onOpen: el => {
        el.addEventListener('input', () => { const f = U.formData(el); el.querySelector('[data-res]').innerHTML = f.gross ? `Filamentu zostáva: <b>${U.grams(Math.max(0, f.gross - f.tare))}</b> (doteraz ${U.grams(s.remaining)})` : `Teraz: <b>${U.grams(s.remaining)}</b>`; });
        setTimeout(() => el.querySelector('[name=gross]').focus(), 50);
      },
      actions: [{ label: 'Zrušiť' }, { label: 'Uložiť zostatok', kind: 'primary', onClick: el => {
        const f = U.formData(el);
        if (!f.gross) return false;
        const rem = Math.max(0, Math.round((f.gross - f.tare) * 10) / 10);
        const i = db.spools.findIndex(x => x.id === s.id);
        db.spools[i] = Object.assign({}, db.spools[i], { remaining: rem, tareWeight: f.tare, _rAt: nowIso(), status: rem > 0 ? 'active' : 'empty' });
        persist(); render();
        U.toast('Zostatok uložený', U.grams(rem), 'good');
      } }]
    });
  }

  // ---------- výmena s počítačom ----------
  function pickFile() {
    return new Promise(resolve => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = () => { const f = inp.files[0]; if (!f) return resolve(null); const r = new FileReader(); r.onload = () => resolve({ name: f.name, text: String(r.result) }); r.readAsText(f); };
      inp.click();
    });
  }

  async function importSnapshot() {
    const f = await pickFile();
    if (!f) return;
    let snap;
    try { snap = MS.normalizeSnapshot(JSON.parse(f.text)); } catch (e) { U.toast('Súbor sa nedá načítať', e.message, 'bad'); return; }
    const ch = changes();
    const applied = db.lastExport && (snap.appliedChanges || []).includes(db.lastExport.id);
    if (ch.count && !applied) {
      const ok = await U.confirm(`V mobile máš ${ch.count} ${U.plural(ch.count, 'zmenu', 'zmeny', 'zmien')}, ktoré v tomto sklade z počítača ešte nie sú. Ak ich načítaš, tieto zmeny sa stratia. Najprv ich ulož pre počítač a načítaj ich tam.`, { danger: true, okLabel: 'Aj tak načítať' });
      if (!ok) return;
    }
    db.base = clone(snap);
    db.spools = clone(snap.spools || []);
    db.library = clone(snap.library || []);
    db.settings = Object.assign({}, db.settings, snap.settings || {});
    db.lastExport = null;
    persist(); render();
    U.toast('Sklad načítaný', `${db.spools.length} ${U.plural(db.spools.length, 'cievka', 'cievky', 'cievok')}`, 'good');
  }

  async function exportChanges(viaShare) {
    const ch = changes();
    if (!ch.count) { U.toast('Nie sú žiadne zmeny'); return; }
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const name = `filamentar-zmeny-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
    const text = JSON.stringify(ch, null, 1);
    if (viaShare && navigator.canShare) {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Zmeny zo skladu Filamentára' }); }
        catch (e) { if (e && e.name === 'AbortError') return; U.toast('Zdieľanie zlyhalo', 'Skús Uložiť zmeny pre počítač.', 'bad'); return; }
        db.lastExport = { id: ch.id, at: nowIso(), count: ch.count }; persist(); render();
        return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    db.lastExport = { id: ch.id, at: nowIso(), count: ch.count }; persist(); render();
    U.toast('Zmeny uložené', `${name}. Vo Filamentári v počítači: Sklad filamentov → Mobil → Načítať zmeny z mobilu.`, 'good');
  }

  // offline: na https (GitHub Pages) sa stránka uloží do zariadenia
  if ((location.protocol === 'https:' || location.hostname === 'localhost') && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }
  FM.offline = { render, db: () => db };
  render();
  FM.started = true;
})();
