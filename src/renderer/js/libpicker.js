/* Výber filamentu z knižnice vo formulári cievky: výrobca → materiál → variant → farba. */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models, LIB = FM.library;
  const NEW = '__new';

  const norm = s => String(s || '').trim().toLowerCase();
  const swatchBg = c => c.hexes && c.hexes.length > 1 ? `linear-gradient(135deg, ${c.hexes.join(', ')})` : c.hex;
  const variantText = l => (l.subtype || 'Základný') + (Number(l.diameter) !== 1.75 ? ` · ${String(l.diameter).replace('.', ',')} mm` : '');

  function tile(c, i, extra) {
    const light = U.luma(c.hex) > 0.85 || U.luma(c.hex) < 0.12;
    return `<button type="button" class="sw-tile" data-i="${i}" ${extra || ''} title="${U.esc(c.name)}${c.code ? ' · ' + U.esc(c.code) : ''}${c.translucent ? ' · priesvitná' : ''}">
      <span class="sw ${light ? 'light' : ''} ${c.translucent ? 'tr' : ''}" style="background:${swatchBg(c)}"></span>
      <span class="nm">${U.esc(c.name)}</span>${c.code ? `<span class="cd">${U.esc(c.code)}</span>` : ''}</button>`;
  }
  FM.swatchTile = tile;
  FM.swatchBg = swatchBg;

  FM.libPicker = {
    html(s) {
      return `<div class="lib-pick span3" data-lib>
        <div class="grid3">
          <label class="field">Výrobca<select class="input" data-l="brand"></select><input class="input hidden" data-l="brandNew" placeholder="Názov nového výrobcu"></label>
          <label class="field">Materiál<select class="input" name="material" data-l="material"></select></label>
          <label class="field">Variant<select class="input" data-l="subtype"></select><input class="input hidden" data-l="subNew" placeholder="napr. Silk, Matte, HF…"></label>
        </div>
        <div class="lib-colors">
          <div class="lib-colors-head"><div><b>Farba</b> <span class="muted small" data-l="info"></span></div>
            <div class="search sm">${FM.icons.search}<input class="input" data-l="find" placeholder="Hľadať farbu alebo kód"></div></div>
          <div class="swatches" data-l="swatches"></div>
          <div class="lib-hint hidden" data-l="hint"></div>
        </div>
        <div class="grid3">
          <label class="field">Názov farby<input class="input" name="colorName" value="${U.esc(s.colorName || '')}" placeholder="napr. Jade White"></label>
          <label class="field">Kód farby<input class="input" name="colorCode" value="${U.esc(s.colorCode || '')}" placeholder="napr. 10100 zo štítka"></label>
          <label class="field">Odtieň<input type="color" class="input" name="colorHex" value="${U.esc(s.colorHex || '#1B1B1D')}"></label>
        </div>
        <label class="check hidden" data-l="saveWrap"><input type="checkbox" data-l="save" checked> <span data-l="saveText">Uložiť do mojej knižnice, aby som to nabudúce mohol vybrať</span></label>
        <input type="hidden" name="brand" value="${U.esc(s.brand || '')}"><input type="hidden" name="subtype" value="${U.esc(s.subtype || '')}">
      </div>`;
    },

    /**
     * @param el koreň formulára
     * @param s cievka (alebo predvyplnené hodnoty)
     * @param opts { isNew, onLine(line) }
     */
    bind(el, s, opts) {
      opts = opts || {};
      const q = k => el.querySelector(`[data-l="${k}"]`);
      const nameEl = el.querySelector('[name=colorName]'), codeEl = el.querySelector('[name=colorCode]'), hexEl = el.querySelector('[name=colorHex]');
      const brandHidden = el.querySelector('[name=brand]'), subHidden = el.querySelector('[name=subtype]');
      const st = { colors: s.colors || null, line: null, variants: [], found: [], touched: !!opts.isNew && !s.rfid };
      const custom = () => FM.store.library();
      const spools = FM.store.spools();

      // ---------- výrobca ----------
      const brands = LIB.brands(custom(), spools);
      const cur = s.brand && norm(s.brand) !== 'iný' ? s.brand : '';
      const hasCur = !cur || brands.some(b => norm(b.name) === norm(cur));
      const opt = b => `<option value="${U.esc(b.name)}" ${norm(b.name) === norm(cur) ? 'selected' : ''}>${U.esc(b.name)}${b.lineCount ? '' : ' (bez farieb)'}</option>`;
      const own = brands.filter(b => b.own && norm(b.name) !== 'bambu lab');
      q('brand').innerHTML = `<option value="" ${cur ? '' : 'selected'}>Neuvedený</option>${opt(brands[0])}
        ${own.length ? `<optgroup label="Moji výrobcovia">${own.map(opt).join('')}</optgroup>` : ''}
        <optgroup label="Ďalší výrobcovia">${brands.slice(1).filter(b => !b.own).map(opt).join('')}</optgroup>
        ${hasCur ? '' : `<option value="${U.esc(cur)}" selected>${U.esc(cur)}</option>`}
        <option value="${NEW}">+ Pridať výrobcu…</option>`;

      const brand = () => (q('brand').value === NEW ? q('brandNew').value.trim() : q('brand').value);
      const lines = () => (brand() ? LIB.linesFor(brand(), custom()) : []);

      // ---------- materiál ----------
      const fillMaterials = (keep, force) => {
        const all = Object.keys(M.materialTable(FM.store.settings()));
        const ls = lines();
        const mine = all.filter(m => ls.some(l => l.material === m));
        const sel = keep && all.includes(keep) && (force || !mine.length || mine.includes(keep)) ? keep : (mine[0] || 'PLA');
        const o = m => `<option ${m === sel ? 'selected' : ''}>${m}</option>`;
        q('material').innerHTML = mine.length ? `<optgroup label="Materiály výrobcu">${mine.map(o).join('')}</optgroup><optgroup label="Ostatné">${all.filter(m => !mine.includes(m)).map(o).join('')}</optgroup>` : all.map(o).join('');
      };

      // ---------- variant ----------
      const fillVariants = (keepSub, keepDia) => {
        const mat = q('material').value;
        const ls = lines().filter(l => l.material === mat);
        st.variants = ls.map(l => ({ key: 'L' + LIB.lineKey(l), label: variantText(l) + (l.colors.length ? ` (${l.colors.length})` : ''), line: l, sub: l.subtype }));
        const known = new Set(ls.map(l => norm(l.subtype)));
        const extra = new Set();
        spools.filter(x => norm(x.brand) === norm(brand()) && M.materialBase(x.material) === mat && x.subtype).forEach(x => extra.add(x.subtype));
        if (!ls.length) M.SUBTYPES.forEach(x => extra.add(x));
        if (keepSub) extra.add(keepSub);
        [...extra].filter(x => !known.has(norm(x))).forEach(x => st.variants.push({ key: 'S' + x, label: x, line: null, sub: x }));
        if (!known.has('')) st.variants.unshift({ key: 'S', label: 'Základný', line: null, sub: '' });
        const keep = keepSub !== undefined;
        const pick = (keep && st.variants.find(v => v.line && norm(v.sub) === norm(keepSub) && (!keepDia || Number(v.line.diameter) === Number(keepDia))))
          || (keep && st.variants.find(v => norm(v.sub) === norm(keepSub)))
          || (!keep && st.variants.find(v => v.line && v.line.colors.length)) || st.variants[0];
        q('subtype').innerHTML = st.variants.map(v => `<option value="${U.esc(v.key)}" ${v === pick ? 'selected' : ''}>${U.esc(v.label)}</option>`).join('') + `<option value="${NEW}">+ Pridať variant…</option>`;
      };

      const variant = () => st.variants.find(v => v.key === q('subtype').value) || null;
      const subtype = () => (q('subtype').value === NEW ? q('subNew').value.trim() : (variant() ? variant().sub : ''));

      // ---------- farby ----------
      const inLine = () => st.line && nameEl.value.trim() && LIB.findColor(st.line, nameEl.value.trim());
      const updateSave = () => {
        const b = brand(), sub = subtype();
        const builtinBrand = LIB.brands([], []).some(x => norm(x.name) === norm(b));
        const newBrand = b && !builtinBrand && !custom().some(x => norm(x.brand) === norm(b));
        const newLine = b && !st.line && (sub || newBrand);
        const newColor = b && nameEl.value.trim() && !inLine();
        q('saveWrap').classList.toggle('hidden', !st.touched || !(newBrand || newLine || newColor));
        // stará cievka s vlastným názvom farby: ponúkni najbližšiu oficiálnu
        const near = st.line && st.line.colors.length && nameEl.value.trim() && !inLine() ? LIB.nearestColor(st.line, hexEl.value, 90) : null;
        st.near = near;
        q('hint').classList.toggle('hidden', !near);
        if (near) q('hint').innerHTML = `<span class="sw" style="background:${swatchBg(near)}"></span><span class="grow">V knižnici je podobná farba <b>${U.esc(near.name)}</b>${near.code ? ' · ' + U.esc(near.code) : ''}.</span><button type="button" class="btn sm" data-l="useNear">Použiť oficiálny názov</button>`;
        q('saveText').textContent = newColor ? 'Uložiť túto farbu do mojej knižnice, aby som ju nabudúce mohol vybrať' : 'Uložiť do mojej knižnice, aby som to nabudúce mohol vybrať';
      };
      const markSelected = () => {
        const f = inLine();
        el.querySelectorAll('[data-l=swatches] .sw-tile').forEach(t => t.classList.toggle('on', !!f && t.dataset.i !== undefined && !t.dataset.other && st.line.colors[t.dataset.i] === f));
      };
      const renderSwatches = () => {
        const term = norm(q('find').value);
        const line = st.line;
        const box = q('swatches');
        st.found = [];
        if (line && line.colors.length) {
          const list = line.colors.map((c, i) => [c, i]).filter(([c]) => !term || norm(c.name).includes(term) || norm(c.code).includes(term));
          let html = list.map(([c, i]) => tile(c, i)).join('');
          if (!list.length && term) html = '';
          if (term && list.length < 3) {
            const own = norm(brand());
            st.found = LIB.search(term, custom(), 60).filter(r => r.line !== line && !(LIB.lineKey(r.line) === LIB.lineKey(line)))
              .sort((a, b) => (norm(b.line.brand) === own) - (norm(a.line.brand) === own)).slice(0, 24);
            if (st.found.length) html += `<div class="sw-sep">${list.length ? 'Ďalšie zhody' : 'Nájdené v iných radoch'}</div>` + st.found.map((r, i) => tile(r.color, i, `data-other="1" title="${U.esc(r.line.brand + ' ' + M.productName(r.line.material, r.line.subtype) + ' · ' + r.color.name)}"`).replace('<span class="nm">', `<span class="br">${U.esc(r.line.brand + ' ' + M.productName(r.line.material, r.line.subtype))}</span><span class="nm">`)).join('');
          }
          box.innerHTML = html || '<p class="muted small">Takú farbu ani kód som nenašiel. Zadaj ju nižšie, uloží sa do tvojej knižnice.</p>';
          q('info').textContent = `${M.productName(line.material, line.subtype)} · ${line.colors.length} ${U.plural(line.colors.length, 'farba', 'farby', 'farieb')}${line.official ? ' · oficiálne názvy a kódy výrobcu' : line.custom ? ' · tvoja knižnica' : ''}`;
        } else {
          const presets = M.COLOR_PRESETS.map(([n, h]) => ({ name: n, hex: h, code: '' }));
          st.presets = presets;
          if (term) {
            st.found = LIB.search(term, custom(), 40);
            box.innerHTML = st.found.length ? st.found.map((r, i) => tile(r.color, i, 'data-other="1"').replace('<span class="nm">', `<span class="br">${U.esc(r.line.brand + ' ' + M.productName(r.line.material, r.line.subtype))}</span><span class="nm">`)).join('') : '<p class="muted small">Nič som nenašiel.</p>';
          } else box.innerHTML = presets.map((c, i) => tile(c, i, 'data-preset="1"')).join('');
          q('info').textContent = brand() ? 'Knižnica pre tento výber nemá farby. Vyber podobnú alebo zadaj vlastnú.' : '';
        }
        markSelected();
      };

      const applyLine = (fromUser) => {
        const v = variant();
        st.line = v && v.line ? v.line : null;
        brandHidden.value = brand();
        subHidden.value = subtype();
        renderSwatches();
        updateSave();
        if (fromUser && opts.onLine) opts.onLine(st.line, { brand: brand(), material: q('material').value, subtype: subtype() });
      };

      const selectColor = (c, line) => {
        nameEl.value = c.name; codeEl.value = c.code || ''; hexEl.value = c.hex; st.colors = c.hexes || null;
        if (line && st.line !== line) {
          // farba z iného radu – prepni výrobcu, materiál aj variant
          const bOpt = [...q('brand').options].find(o => norm(o.value) === norm(line.brand));
          if (bOpt) { q('brand').value = bOpt.value; q('brandNew').classList.add('hidden'); }
          fillMaterials(line.material, true);
          fillVariants(line.subtype, line.diameter);
          q('find').value = '';
          applyLine(true);
        }
        markSelected();
        updateSave();
      };

      q('hint').addEventListener('click', e => { if (e.target.closest('[data-l=useNear]') && st.near) { st.touched = true; selectColor(st.near); } });
      el.querySelector('[data-lib]').addEventListener('input', () => { st.touched = true; }, true);
      el.querySelector('[data-lib]').addEventListener('change', () => { st.touched = true; }, true);
      q('swatches').addEventListener('click', e => {
        const t = e.target.closest('.sw-tile');
        if (!t) return;
        const i = Number(t.dataset.i);
        if (t.dataset.other) { const r = st.found[i]; if (r) selectColor(r.color, r.line); return; }
        if (t.dataset.preset) { const c = st.presets[i]; nameEl.value = c.name; hexEl.value = c.hex; codeEl.value = ''; st.colors = null; updateSave(); return; }
        selectColor(st.line.colors[i]);
      });
      q('brand').addEventListener('change', () => {
        const isNewB = q('brand').value === NEW;
        q('brandNew').classList.toggle('hidden', !isNewB);
        if (isNewB) q('brandNew').focus();
        fillMaterials(q('material').value);
        fillVariants(undefined);
        applyLine(true);
      });
      q('brandNew').addEventListener('input', () => { brandHidden.value = brand(); updateSave(); });
      q('material').addEventListener('change', () => { fillVariants(undefined); applyLine(true); });
      q('subtype').addEventListener('change', () => {
        const isNewS = q('subtype').value === NEW;
        q('subNew').classList.toggle('hidden', !isNewS);
        if (isNewS) q('subNew').focus();
        applyLine(true);
      });
      q('subNew').addEventListener('input', () => { subHidden.value = subtype(); updateSave(); });
      q('find').addEventListener('input', U.debounce(renderSwatches, 120));
      q('find').addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const first = q('swatches').querySelector('.sw-tile');
        if (first) first.click();
      });
      [nameEl, codeEl].forEach(x => x.addEventListener('input', () => { st.colors = null; markSelected(); updateSave(); }));
      hexEl.addEventListener('input', () => { st.colors = null; if (!nameEl.value) nameEl.value = U.colorName(hexEl.value); markSelected(); updateSave(); });

      // úvodný stav
      if (!cur && !opts.isNew) q('brand').value = '';
      fillMaterials(M.materialBase(s.material), true);
      fillVariants(s.subtype === undefined ? undefined : (s.subtype || ''), s.diameter);
      applyLine(false);

      return {
        /** Hodnoty pre uloženie cievky a prípadný zápis do vlastnej knižnice. */
        values() {
          return { brand: brand(), material: q('material').value, subtype: subtype(), colors: st.colors, line: st.line, save: !q('saveWrap').classList.contains('hidden') && q('save').checked };
        }
      };
    },

    /** Zápis novej značky, variantu alebo farby do vlastnej knižnice. */
    async remember(v, color, extra) {
      if (!v.brand) return;
      const list = FM.store.library();
      const dia = Number(extra && extra.diameter) || 1.75;
      const ex = list.find(x => norm(x.brand) === norm(v.brand) && x.material === v.material && norm(x.subtype) === norm(v.subtype) && (Number(x.diameter) || 1.75) === dia);
      const colors = ex ? (ex.colors || []).slice() : [];
      if (color && color.name && !colors.some(c => norm(c.name) === norm(color.name)) && !(v.line && LIB.findColor(v.line, color.name))) colors.push({ name: color.name, hex: color.hex, code: color.code || '' });
      const item = Object.assign({}, ex || { brand: v.brand, material: v.material, subtype: v.subtype, diameter: dia, netWeight: extra && extra.netWeight, tareWeight: extra && extra.tareWeight }, { colors });
      await FM.store.save('library', item);
    }
  };
})();
