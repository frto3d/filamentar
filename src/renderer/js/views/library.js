/* Sklad → Knižnica: výrobcovia, rady a farby s oficiálnymi názvami a kódmi, vlastné rady. */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models, LIB = FM.library;
  const norm = s => String(s || '').trim().toLowerCase();

  const T = FM.libraryTab = {
    brand: 'Bambu Lab', q: '', mat: '', onlyOwned: false,

    ownedCount(line, c) {
      return FM.store.spools().filter(s => s.status !== 'archived' && s.status !== 'empty'
        && norm(s.brand) === norm(line.brand) && M.materialBase(s.material) === line.material && norm(s.subtype) === norm(line.subtype)
        && ((c.code && norm(s.colorCode) === norm(c.code)) || norm(s.colorName) === norm(c.name))).length;
    },

    tiles(line, colors) {
      const planned = FM.views.inventory.planned ? FM.views.inventory.planned() : [];
      return colors.map(c => {
        const i = line.colors.indexOf(c);
        const n = this.ownedCount(line, c);
        const me = { brand: line.brand, material: line.material, subtype: line.subtype, colorName: c.name, colorHex: c.hex, colorCode: c.code };
        const plan = planned.filter(x => FM.views.inventory.sameFilament(x, me)).reduce((a, x) => a + (Number(x.qty) || 1), 0);
        return FM.swatchTile(c, i, `data-line="${U.esc(LIB.lineKey(line))}"`).replace('</button>', `${n ? `<span class="own" title="Máš na sklade">${n}×</span>` : ''}${plan ? `<span class="own plan" title="V pláne nákupu: ${plan} ks">plán ${plan}×</span>` : ''}</button>`);
      }).join('');
    },

    lineHtml(line, colors) {
      const meta = [line.id, Number(line.diameter) !== 1.75 ? String(line.diameter).replace('.', ',') + ' mm' : '', line.netWeight ? U.grams(line.netWeight) : '', `${line.colors.length} ${U.plural(line.colors.length, 'farba', 'farby', 'farieb')}`].filter(Boolean).join(' · ');
      return `<div class="lib-line">
        <div class="lib-line-head"><h3>${U.esc(M.productName(line.material, line.subtype) || line.material)}</h3><span class="muted small">${U.esc(meta)}</span>
          ${line.custom ? '<span class="badge">Moje</span>' : ''}<div class="grow"></div>
          ${line.libId ? `<button class="btn sm ghost" data-edit-line="${line.libId}">${FM.icons.edit}${line.custom ? 'Upraviť' : 'Moje farby'}</button>` : ''}
          <button class="btn sm ghost" data-add-color="${U.esc(LIB.lineKey(line))}">${FM.icons.plus}Farba</button></div>
        <div class="swatches lib">${colors.length ? this.tiles(line, colors) : '<p class="muted small">Zatiaľ bez farieb. Pridaj ich cez tlačidlo Farba.</p>'}</div>
      </div>`;
    },

    render(body) {
      this.body = body;
      const custom = FM.store.library();
      const brands = LIB.brands(custom, FM.store.spools());
      if (!brands.some(b => norm(b.name) === norm(this.brand))) this.brand = 'Bambu Lab';
      const st = LIB.stats();
      const term = this.q.trim();
      let main;
      this.lineMap = new Map();

      if (term) {
        const res = LIB.search(term, custom, 300).filter(r => !this.onlyOwned || this.ownedCount(r.line, r.color));
        const groups = new Map();
        res.forEach(r => { const k = LIB.lineKey(r.line); if (!groups.has(k)) groups.set(k, { line: r.line, colors: [] }); groups.get(k).colors.push(r.color); });
        main = `<div class="lib-title"><h2>Výsledky pre „${U.esc(term)}“</h2><span class="muted">${res.length} ${U.plural(res.length, 'farba', 'farby', 'farieb')}${res.length >= 300 ? ' (zobrazených prvých 300)' : ''}</span></div>
          ${[...groups.values()].map(g => { this.lineMap.set(LIB.lineKey(g.line), g.line); return this.lineHtml(Object.assign({}, g.line, { brandShown: true }), g.colors).replace('<h3>', `<h3><span class="muted" style="font-weight:500">${U.esc(g.line.brand)}</span> `); }).join('') || '<p class="muted">Nič som nenašiel. Skús iný názov alebo kód farby.</p>'}`;
      } else {
        const b = brands.find(x => norm(x.name) === norm(this.brand));
        const lines = LIB.linesFor(b.name, custom);
        const mats = [...new Set(lines.map(l => l.material))];
        if (this.mat && !mats.includes(this.mat)) this.mat = '';
        const shown = lines.filter(l => !this.mat || l.material === this.mat);
        const nColors = lines.reduce((a, l) => a + l.colors.length, 0);
        let html = '';
        let lastMat = null;
        shown.forEach(l => {
          this.lineMap.set(LIB.lineKey(l), l);
          const colors = this.onlyOwned ? l.colors.filter(c => this.ownedCount(l, c)) : l.colors;
          if (this.onlyOwned && !colors.length) return;
          if (l.material !== lastMat && !this.mat && mats.length > 1) { html += `<div class="lib-mat">${U.esc(l.material)}</div>`; lastMat = l.material; }
          html += this.lineHtml(l, colors);
        });
        main = `<div class="lib-title"><h2>${U.esc(b.name)}</h2>
            ${b.official ? '<span class="badge good">Oficiálne názvy a kódy farieb</span>' : ''}
            <span class="muted">${lines.length} ${U.plural(lines.length, 'rad', 'rady', 'radov')} · ${nColors} ${U.plural(nColors, 'farba', 'farby', 'farieb')}</span>
            <div class="grow"></div><button class="btn" data-new-line>${FM.icons.plus}Pridať vlastný rad</button></div>
          ${mats.length > 1 ? `<div class="chips" style="margin-bottom:14px"><button class="chip ${this.mat ? '' : 'on'}" data-lmat="">Všetko</button>${mats.map(m => `<button class="chip ${this.mat === m ? 'on' : ''}" data-lmat="${U.esc(m)}">${U.esc(m)}</button>`).join('')}</div>` : ''}
          ${html || (lines.length ? '<p class="muted">Z tohto výrobcu nemáš na sklade žiadnu farbu.</p>' : `<div class="note">Pre výrobcu ${U.esc(b.name)} knižnica nemá farby. Pridaj si vlastný rad a farby, ktoré používaš. Uložia sa len u teba.</div>`)}`;
      }

      body.innerHTML = `<div class="toolbar">
          <div class="search" style="width:340px">${FM.icons.search}<input class="input" data-lq placeholder="Hľadať v knižnici: farba, kód, výrobca…" value="${U.esc(this.q)}"></div>
          <label class="check"><input type="checkbox" data-owned ${this.onlyOwned ? 'checked' : ''}> Len farby, ktoré mám</label>
          <div class="grow"></div><span class="muted small">${st.brands} výrobcov · ${st.colors} farieb</span>
        </div>
        <div class="lib-layout">
          <nav class="lib-brands" aria-label="Výrobcovia">${brands.map(b => `<button class="${!term && norm(b.name) === norm(this.brand) ? 'on' : ''}" data-brand="${U.esc(b.name)}"><span class="grow">${U.esc(b.name)}</span>${b.own ? '<span class="dot accent" title="Máš ich na sklade alebo v knižnici"></span>' : ''}<span class="muted small">${b.lineCount || ''}</span></button>`).join('')}</nav>
          <div class="lib-main">${main}</div>
        </div>
        <p class="muted small section-gap">Farby Bambu Lab: oficiálne názvy a kódy z údajov Bambu Studia. Ostatní výrobcovia: otvorená databáza SpoolmanDB (licencia MIT). Odtieň na obrazovke je orientačný.</p>`;

      const input = body.querySelector('[data-lq]');
      input.addEventListener('input', U.debounce(e => { this.q = e.target.value; this.render(body); const i = body.querySelector('[data-lq]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250));
      body.querySelector('[data-owned]').addEventListener('change', e => { this.onlyOwned = e.target.checked; this.render(body); });
      body.onclick = e => {
        const br = e.target.closest('[data-brand]');
        if (br) { this.brand = br.dataset.brand; this.q = ''; this.mat = ''; this.render(body); body.querySelector('.lib-main').scrollIntoView({ block: 'nearest' }); return; }
        const lm = e.target.closest('[data-lmat]');
        if (lm) { this.mat = lm.dataset.lmat; this.render(body); return; }
        if (e.target.closest('[data-new-line]')) { this.editLine(null, { brand: this.brand }); return; }
        const el = e.target.closest('[data-edit-line]');
        if (el) { this.editLine(FM.store.library().find(x => x.id === el.dataset.editLine)); return; }
        const ac = e.target.closest('[data-add-color]');
        if (ac) { const l = this.lineMap.get(ac.dataset.addColor); if (l) this.addColor(l); return; }
        const t = e.target.closest('.sw-tile[data-line]');
        if (t) {
          const line = this.lineMap.get(t.dataset.line);
          const c = line && line.colors[Number(t.dataset.i)];
          if (c) FM.views.inventory.edit(null, Object.assign(LIB.presetFrom(line, c), { remaining: line.netWeight || 1000 }));
        }
      };
    },

    addColor(line) {
      const ex = FM.store.library().find(x => x.id === line.libId) || { brand: line.brand, material: line.material, subtype: line.subtype, diameter: line.diameter, netWeight: line.netWeight, tareWeight: line.tareWeight, colors: [] };
      U.modal({
        title: `Nová farba – ${line.brand} ${M.productName(line.material, line.subtype)}`,
        body: `<div class="grid3"><label class="field">Názov farby<input class="input" name="name" placeholder="napr. Jade White"></label>
          <label class="field">Kód farby<input class="input" name="code" placeholder="zo štítka cievky"></label>
          <label class="field">Odtieň<input type="color" class="input" name="hex" value="#808080"></label></div>
          <p class="muted small">Farba sa uloží do tvojej knižnice a nabudúce ju vyberieš pri pridávaní cievky.</p>`,
        actions: [{ label: 'Zrušiť' }, { label: 'Uložiť farbu', kind: 'primary', onClick: async el => {
          const f = U.formData(el);
          if (!f.name.trim()) { U.toast('Zadaj názov farby', '', 'bad'); return false; }
          if (line.colors.some(c => norm(c.name) === norm(f.name))) { U.toast('Táto farba už v rade je', f.name, 'bad'); return false; }
          await FM.store.save('library', Object.assign({}, ex, { colors: (ex.colors || []).concat([{ name: f.name.trim(), hex: f.hex, code: f.code.trim() }]) }));
          U.toast('Farba uložená', f.name, 'good');
          this.render(this.body);
        } }]
      });
    },

    editLine(item, preset) {
      const isNew = !item;
      const x = Object.assign({ brand: '', material: 'PLA', subtype: '', diameter: 1.75, netWeight: 1000, tareWeight: '', colors: [] }, item || {}, preset || {});
      const brandsDl = LIB.brands(FM.store.library(), FM.store.spools()).map(b => `<option value="${U.esc(b.name)}">`).join('');
      const row = c => `<div class="row color-row"><input type="color" class="input" data-c="hex" value="${U.esc(c.hex || '#808080')}"><input class="input grow" data-c="name" value="${U.esc(c.name || '')}" placeholder="Názov farby"><input class="input" data-c="code" value="${U.esc(c.code || '')}" placeholder="Kód" style="width:110px"><button type="button" class="btn sm ghost icon" data-del-row aria-label="Odstrániť farbu">${FM.icons.x}</button></div>`;
      U.modal({
        title: isNew ? 'Vlastný rad filamentu' : `${x.brand} ${M.productName(x.material, x.subtype)}`, wide: true,
        body: `<div class="grid3">
            <label class="field">Výrobca<input class="input" name="brand" list="dl-lib-brands" value="${U.esc(x.brand)}" placeholder="napr. Filament PM"></label>
            <label class="field">Materiál<select class="input" name="material">${FM.ui.materialOptions(x.material)}</select></label>
            <label class="field">Variant<input class="input" name="subtype" value="${U.esc(x.subtype)}" placeholder="napr. Silk, Matte (nepovinné)"></label>
            <label class="field">Filament na cievke<div class="input-unit"><input class="input" name="netWeight" data-num value="${x.netWeight || ''}"><span>g</span></div></label>
            <label class="field">Prázdna cievka<div class="input-unit"><input class="input" name="tareWeight" data-num value="${x.tareWeight === null ? '' : x.tareWeight}"><span>g</span></div></label>
            <label class="field">Priemer<select class="input" name="diameter"><option ${Number(x.diameter) !== 2.85 ? 'selected' : ''}>1.75</option><option ${Number(x.diameter) === 2.85 ? 'selected' : ''}>2.85</option></select></label>
          </div>
          <h3 class="section-gap" style="margin-bottom:8px">Farby</h3>
          <div class="stack" data-rows>${(x.colors.length ? x.colors : [{}]).map(row).join('')}</div>
          <button type="button" class="btn sm section-gap" data-add-row>${FM.icons.plus}Ďalšia farba</button>
          <datalist id="dl-lib-brands">${brandsDl}</datalist>`,
        onOpen: el => {
          el.addEventListener('click', e => {
            if (e.target.closest('[data-add-row]')) { el.querySelector('[data-rows]').insertAdjacentHTML('beforeend', row({})); el.querySelector('[data-rows] .color-row:last-child [data-c=name]').focus(); }
            const d = e.target.closest('[data-del-row]'); if (d) d.closest('.color-row').remove();
          });
        },
        actions: [
          ...(isNew ? [] : [{ label: 'Vymazať', kind: 'danger', left: true, onClick: async () => {
            if (!(await U.confirm(`Vymazať z knižnice ${x.brand} ${M.productName(x.material, x.subtype)}? Cievky na sklade zostanú.`, { danger: true, okLabel: 'Vymazať' }))) return false;
            await FM.store.remove('library', x.id); this.render(this.body);
          } }]),
          { label: 'Zrušiť' },
          { label: 'Uložiť', kind: 'primary', onClick: async el => {
            const f = U.formData(el);
            if (!String(f.brand || '').trim()) { U.toast('Zadaj výrobcu', '', 'bad'); return false; }
            const colors = U.$$('.color-row', el).map(r => ({ hex: r.querySelector('[data-c=hex]').value, name: r.querySelector('[data-c=name]').value.trim(), code: r.querySelector('[data-c=code]').value.trim() })).filter(c => c.name);
            await FM.store.save('library', Object.assign({}, item || {}, { brand: f.brand.trim(), material: f.material, subtype: String(f.subtype || '').trim(), netWeight: f.netWeight, tareWeight: f.tareWeight, diameter: Number(f.diameter), colors }));
            this.brand = f.brand.trim(); this.q = '';
            U.toast('Uložené do knižnice', `${f.brand} ${M.productName(f.material, f.subtype)}`, 'good');
            this.render(this.body);
          } }
        ]
      });
    }
  };
})();
