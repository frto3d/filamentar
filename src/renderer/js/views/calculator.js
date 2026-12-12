/* Kalkulačka nákladov */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui, M = FM.models;

  const blank = () => {
    const printers = FM.store.printers();
    return {
      name: '', printerId: printers[0] ? printers[0].id : '', status: 'quote', source: 'manual',
      startAt: null, timeMin: 0, filaments: [{ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 }],
      purgeG: 0, quantity: 1, runs: 1, prepMin: 0, postMin: 0, extras: [], overrides: {},
      energyMode: 'estimate', energyKWh: null, thumbnail: null, notes: ''
    };
  };

  const V = FM.views.calculator = {
    title: 'Kalkulačka',
    job: null, plates: null, editing: null,
    subtitle() { return this.editing ? `Upravuješ záznam z ${U.date(this.editing.date)}` : 'Koľko stojí tlač a za koľko ju predať'; },
    actions() {
      return this.editing
        ? `<button class="btn" data-act="duplicate">${FM.icons.copy}Uložiť ako novú</button><button class="btn" data-act="cancel-edit">Zahodiť úpravy</button>`
        : `<button class="btn" data-act="reset">${FM.icons.refresh}Začať odznova</button>`;
    },

    open(params) {
      params = params || {};
      if (params.jobId) {
        const j = FM.store.jobs().find(x => x.id === params.jobId);
        if (j) { this.editing = j; this.job = JSON.parse(JSON.stringify(j)); this.job.overrides = this.job.overrides || {}; this.plates = null; }
      } else if (params.spoolId) {
        if (!this.job) this.job = blank();
        const s = FM.store.spool(params.spoolId);
        if (s) this.job.filaments = [{ spoolId: s.id, material: s.material, colorHex: s.colorHex, grams: 0 }];
      } else if (!this.job) this.job = blank();
    },

    onAction(act) {
      if (act === 'reset') { this.job = blank(); this.plates = null; FM.rerender(); }
      if (act === 'cancel-edit') { this.editing = null; this.job = blank(); this.plates = null; FM.rerender(); }
      if (act === 'duplicate') { this.editing = null; delete this.job.id; delete this.job.deducted; this.job.date = new Date().toISOString(); this.job.status = 'quote'; this.saveDialog(); }
    },

    render(root) {
      this.root = root;
      if (!this.job) this.job = blank();
      const j = this.job;
      const s = FM.store.settings();
      const p = FM.store.printer(j.printerId);
      const dual = s.tariff.mode === 'dual';
      const h = Math.floor((j.timeMin || 0) / 60), m = Math.round((j.timeMin || 0) % 60);
      root.innerHTML = `<div class="calc">
        <div class="stack">
          <div class="panel">
            <div class="grid2">
              <label class="field span2">Názov zákazky<input class="input" name="name" value="${U.esc(j.name)}" placeholder="napr. Držiak na slúchadlá"></label>
              <label class="field">Tlačiareň<select class="input" name="printerId">${ui.printerOptions(j.printerId, true)}</select></label>
              <label class="field">Zákazník alebo poznámka<input class="input" name="notes" value="${U.esc(j.notes)}" placeholder="nepovinné"></label>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h2>Filament</h2><button class="btn sm" data-add-fil>${FM.icons.plus}Pridať filament</button></div>
            <div class="stack tight" data-fils>${this.filRows()}</div>
            <div class="grid3 section-gap">
              <label class="field">Odpad pri výmene farieb<div class="input-unit"><input class="input" name="purgeG" data-num value="${j.purgeG || ''}" placeholder="0"><span>g</span></div><span class="hint">Pri .3mf z Bambu Studia je už v spotrebe.</span></label>
              <label class="field">Kusov na jednej doske<div class="input-unit"><input class="input" name="quantity" data-num value="${j.quantity || 1}"><span>ks</span></div></label>
              <label class="field">Počet tlačí (dosiek)<div class="input-unit"><input class="input" name="runs" data-num value="${j.runs || 1}"><span>×</span></div></label>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h2>Čas tlače a energia</h2></div>
            <div class="grid4">
              <label class="field">Hodiny<input class="input" name="th" data-num value="${h || ''}" placeholder="0"></label>
              <label class="field">Minúty<input class="input" name="tm" data-num value="${m || ''}" placeholder="0"></label>
              <label class="field span2">Spotreba energie
                <select class="input" name="energyMode"><option value="estimate" ${j.energyMode !== 'measured' ? 'selected' : ''}>Odhad podľa tlačiarne${p ? ` (${Math.round(M.printerPowerW(p, (j.filaments[0] || {}).material, s))} W)` : ''}</option><option value="measured" ${j.energyMode === 'measured' ? 'selected' : ''}>Namerané – zadám kWh</option></select></label>
              <label class="field ${j.energyMode === 'measured' ? '' : 'hidden'}" data-kwh>Namerané<div class="input-unit"><input class="input" name="energyKWh" data-num value="${j.energyKWh || ''}"><span>kWh</span></div></label>
              <label class="field span2 ${dual ? '' : 'hidden'}">Začiatok tlače (kvôli nízkej tarife)<input class="input" type="datetime-local" name="startAt" value="${U.toLocalInput(j.startAt)}"></label>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h2>Práca a doplnky</h2><button class="btn sm" data-add-extra>${FM.icons.plus}Pridať položku</button></div>
            <div class="grid2">
              <label class="field">Príprava (raz za zákazku)<div class="input-unit"><input class="input" name="prepMin" data-num value="${j.prepMin || ''}" placeholder="0"><span>min</span></div><span class="hint">Model, slicovanie, príprava podložky.</span></label>
              <label class="field">Dokončovanie na kus<div class="input-unit"><input class="input" name="postMin" data-num value="${j.postMin || ''}" placeholder="0"><span>min</span></div><span class="hint">Podpery, brúsenie, montáž, balenie.</span></label>
            </div>
            <div class="stack tight section-gap" data-extras>${this.extraRows()}</div>
            <details class="more section-gap" ${Object.keys(j.overrides || {}).some(k => j.overrides[k] !== '' && j.overrides[k] !== undefined) ? 'open' : ''}>
              <summary>${FM.icons.chevron}Prirážky a sadzby pre túto zákazku</summary>
              <div class="more-body grid3">
                ${ov('laborRate', 'Hodinová sadzba', U.currency() + '/h', s.laborRate)}
                ${ov('markupPct', 'Prirážka (zisk)', '%', s.markupPct)}
                ${ov('failurePct', 'Rezerva na zlyhanie', '%', s.failurePct)}
                ${ov('platformFeePct', 'Poplatok platformy', '%', s.platformFeePct)}
                ${ov('electricityPrice', 'Cena elektriny', U.currency() + '/kWh', FM.calc.electricityPrice(s).price)}
                <label class="field">DPH<select class="input" name="ov.vatEnabled"><option value="" ${j.overrides.vatEnabled === undefined || j.overrides.vatEnabled === '' ? 'selected' : ''}>Podľa nastavení (${s.vatEnabled ? s.vatPct + ' %' : 'bez DPH'})</option><option value="1" ${j.overrides.vatEnabled === true ? 'selected' : ''}>Pripočítať ${s.vatPct} %</option><option value="0" ${j.overrides.vatEnabled === false ? 'selected' : ''}>Bez DPH</option></select></label>
              </div>
            </details>
          </div>

          <div class="panel">
            <div class="panel-head"><h2>Zo slicera</h2><span class="muted small">nepovinné</span></div>
            <div class="dropzone" data-drop tabindex="0" role="button" aria-label="Načítať narezaný súbor">
              <div class="thumb">${j.thumbnail ? `<img src="${j.thumbnail}" alt="">` : FM.icons.file}</div>
              <div class="grow"><div style="font-weight:600">Načítať čas a spotrebu zo slicera</div>
                <div class="muted small">Pretiahni sem .gcode.3mf z Bambu Studia / Orca Slicera alebo .gcode, prípadne klikni a vyber súbor.</div>
                ${this.plates && this.plates.length > 1 ? `<div class="chips" style="margin-top:8px">${this.plates.map((pl, i) => `<button class="chip ${pl.index === this.plateIndex ? 'on' : ''}" data-plate="${i}">Doska ${pl.index} · ${U.duration(pl.timeS / 60)} · ${U.grams(pl.weightG)}</button>`).join('')}</div>` : ''}
              </div>
            </div>
          </div>
        </div>
        <div class="calc-result"><div class="panel"><div data-result></div>
          <div class="stack tight section-gap">
            <button class="btn primary ${FM.OFFLINE ? 'hidden' : ''}" data-save>${FM.icons.check}${this.editing ? 'Uložiť zmeny' : 'Uložiť do histórie'}</button>
            <div class="row"><button class="btn grow" data-copy>${FM.icons.copy}Kopírovať ponuku</button><button class="btn grow" data-print>${FM.icons.print}Vytlačiť ponuku</button></div>
          </div></div></div>
      </div>`;
      this.bind();
      this.update();

      function ov(key, label, unit, def) {
        const v = j.overrides[key];
        return `<label class="field">${label}<div class="input-unit"><input class="input" name="ov.${key}" data-num value="${v === undefined || v === null ? '' : v}" placeholder="${U.fmt(def, key === 'electricityPrice' ? 3 : (def % 1 ? 2 : 0))}"><span>${unit}</span></div></label>`;
      }
    },

    filRows() {
      const j = this.job;
      return j.filaments.map((f, i) => {
        const s = f.spoolId ? FM.store.spool(f.spoolId) : null;
        const color = s ? s.colorHex : f.colorHex;
        return `<div class="fil-row" data-fil="${i}">
          <div class="row" style="gap:8px">
            ${ui.spoolPicker(f.spoolId, { f: 'spoolId', cls: 'grow' })}
            ${s ? '' : `<select class="input" data-f="material" style="width:110px" aria-label="Materiál">${ui.materialOptions(M.materialBase(f.material))}</select><input type="color" class="input" data-f="colorHex" value="${U.esc((f.colorHex || '#8E9196').slice(0, 7))}" aria-label="Farba">`}
          </div>
          <div class="input-unit"><input class="input" data-f="grams" data-num value="${f.grams || ''}" placeholder="0" aria-label="Gramy"><span>g</span></div>
          <button class="btn ghost icon" data-del-fil="${i}" aria-label="Odstrániť">${FM.icons.trash}</button>
        </div>`;
      }).join('') || '<p class="muted">Pridaj aspoň jeden filament.</p>';
    },

    extraRows() {
      return (this.job.extras || []).map((e, i) => `<div class="extra-row" data-extra="${i}">
        <input class="input" data-e="name" value="${U.esc(e.name)}" placeholder="napr. magnety, závitové vložky, krabica">
        <div class="input-unit"><input class="input" data-e="cost" data-num value="${e.cost || ''}" placeholder="0"><span>${U.currency()}</span></div>
        <select class="input" data-e="per"><option value="piece" ${e.per === 'piece' ? 'selected' : ''}>na kus</option><option value="job" ${e.per !== 'piece' ? 'selected' : ''}>za zákazku</option></select>
        <button class="btn ghost icon" data-del-extra="${i}" aria-label="Odstrániť">${FM.icons.trash}</button></div>`).join('');
    },

    bind() {
      const root = this.root, j = this.job;
      const read = () => {
        const fd = U.formData(root.querySelector('.calc > .stack'));
        j.name = fd.name; j.printerId = fd.printerId; j.notes = fd.notes;
        j.purgeG = fd.purgeG || 0; j.quantity = Math.max(1, fd.quantity || 1); j.runs = Math.max(1, fd.runs || 1);
        j.timeMin = (fd.th || 0) * 60 + (fd.tm || 0);
        j.energyMode = fd.energyMode; j.energyKWh = fd.energyKWh || null;
        if (fd.startAt) j.startAt = new Date(fd.startAt).toISOString();
        j.prepMin = fd.prepMin || 0; j.postMin = fd.postMin || 0;
        const o = fd.ov || {};
        j.overrides = {};
        ['laborRate', 'markupPct', 'failurePct', 'platformFeePct', 'electricityPrice'].forEach(k => { if (o[k] !== '' && o[k] !== undefined) j.overrides[k] = o[k]; });
        if (o.vatEnabled === '1') j.overrides.vatEnabled = true; else if (o.vatEnabled === '0') j.overrides.vatEnabled = false;
        root.querySelector('[data-kwh]').classList.toggle('hidden', j.energyMode !== 'measured');
      };
      root.querySelector('.calc > .stack').addEventListener('input', e => {
        const t = e.target;
        const row = t.closest('[data-fil]'), ex = t.closest('[data-extra]');
        if (row && t.dataset.f) {
          const f = j.filaments[Number(row.dataset.fil)];
          f[t.dataset.f] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
          if (t.dataset.f === 'colorHex') { const d = row.querySelector('.dot'); if (d) d.style.background = t.value; }
        } else if (ex && t.dataset.e) {
          const x = j.extras[Number(ex.dataset.extra)];
          x[t.dataset.e] = t.dataset.num !== undefined ? U.n(t.value) : t.value;
        } else read();
        this.update();
      });
      root.querySelector('.calc > .stack').addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.f === 'spoolId') {
          const f = j.filaments[Number(t.closest('[data-fil]').dataset.fil)];
          f.spoolId = t.value;
          const s = FM.store.spool(t.value);
          if (s) { f.material = s.material; f.colorHex = s.colorHex; }
          root.querySelector('[data-fils]').innerHTML = this.filRows();
          this.update();
        }
        if (t.name === 'printerId' || t.name === 'energyMode') { read(); FM.rerender(); }
      });
      root.querySelector('[data-add-fil]').addEventListener('click', () => {
        j.filaments.push({ spoolId: '', material: 'PLA', colorHex: '#8E9196', grams: 0 });
        root.querySelector('[data-fils]').innerHTML = this.filRows(); this.update();
      });
      root.querySelector('[data-fils]').addEventListener('click', e => {
        const b = e.target.closest('[data-del-fil]'); if (!b) return;
        j.filaments.splice(Number(b.dataset.delFil), 1);
        root.querySelector('[data-fils]').innerHTML = this.filRows(); this.update();
      });
      root.querySelector('[data-add-extra]').addEventListener('click', () => {
        j.extras.push({ name: '', cost: 0, per: 'piece' });
        root.querySelector('[data-extras]').innerHTML = this.extraRows(); this.update();
      });
      root.querySelector('[data-extras]').addEventListener('click', e => {
        const b = e.target.closest('[data-del-extra]'); if (!b) return;
        j.extras.splice(Number(b.dataset.delExtra), 1);
        root.querySelector('[data-extras]').innerHTML = this.extraRows(); this.update();
      });
      root.querySelector('[data-extras]').addEventListener('change', e => {
        const ex = e.target.closest('[data-extra]');
        if (ex && e.target.tagName === 'SELECT') { j.extras[Number(ex.dataset.extra)][e.target.dataset.e] = e.target.value; this.update(); }
      });

      root.querySelector('[data-save]').addEventListener('click', () => this.saveDialog());
      root.querySelector('[data-copy]').addEventListener('click', async () => { await U.copy(quoteText(this.job, this.result)); U.toast('Ponuka skopírovaná', 'Vlož ju do e-mailu alebo správy.'); });
      root.querySelector('[data-print]').addEventListener('click', () => printQuote(this.job, this.result));

      const dz = root.querySelector('[data-drop]');
      dz.addEventListener('click', async e => {
        const chip = e.target.closest('[data-plate]');
        if (chip) { e.stopPropagation(); this.applyPlate(this.plates[Number(chip.dataset.plate)]); return; }
        const f = await window.api.openFile({ title: 'Vyber narezaný súbor', filters: [{ name: 'Narezané súbory', extensions: ['3mf', 'gcode', 'gco', 'g'] }] });
        if (f) this.importBytes(f.name, f.data);
      });
      dz.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dz.click(); } });
      dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', async e => {
        e.preventDefault(); dz.classList.remove('over');
        const file = e.dataTransfer.files[0]; if (!file) return;
        if (/\.3mf$/i.test(file.name)) this.importBytes(file.name, new Uint8Array(await file.arrayBuffer()));
        else this.importGcode(file.name, await file.slice(0, 600000).text(), file.size > 600000 ? await file.slice(-300000).text() : '');
      });
    },

    async importBytes(name, bytes) {
      try {
        if (/\.3mf$/i.test(name)) {
          const r = await FM.parsers.parse3mf(bytes);
          if (!r.sliced) { U.toast('Súbor nie je narezaný', r.message, 'bad'); return; }
          this.plates = r.plates;
          this.job.name = this.job.name || r.projectName || cleanName(name);
          this.job.source = '3mf';
          for (const p of r.plates) if (p.thumbnail) p.thumbUrl = await U.shrinkImage(U.bytesToDataUrl(p.thumbnail), 220);
          this.applyPlate(r.plates[0]);
          U.toast('Súbor načítaný', `${r.plates.length > 1 ? r.plates.length + ' dosky · ' : ''}${U.duration(r.plates[0].timeS / 60)} · ${U.grams(r.plates[0].weightG)}`, 'good');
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
      this.job.source = 'gcode';
      this.applyPlate({ index: 1, timeS: r.timeS, weightG: r.weightG, filaments: r.filaments });
      U.toast('G-kód načítaný', `${r.slicer ? r.slicer + ' · ' : ''}${U.duration(r.timeS / 60)} · ${U.grams(r.weightG)}`, 'good');
    },

    applyPlate(pl) {
      const j = this.job;
      this.plateIndex = pl.index;
      j.timeMin = Math.round(pl.timeS / 60);
      j.thumbnail = pl.thumbUrl || j.thumbnail || null;
      const used = new Set();
      j.filaments = (pl.filaments.length ? pl.filaments : [{ type: 'PLA', color: '#8E9196', usedG: pl.weightG }]).map(f => {
        const s = matchSpool(f.type, f.color, used);
        if (s) used.add(s.id);
        return { spoolId: s ? s.id : '', material: M.materialBase(f.type), colorHex: f.color, grams: Math.round(f.usedG * 100) / 100 };
      });
      j.purgeG = 0;
      FM.rerender();
    },

    update() {
      const box = this.root && this.root.querySelector('[data-result]');
      if (!box) return;
      const r = FM.store.compute(this.job);
      this.result = r;
      const s = FM.store.settings();
      const vatOn = r.vatRate > 0;
      box.innerHTML = `
        <div class="result-label">Náklady spolu</div>
        <div class="result-total">${U.money(r.cost)}</div>
        <div class="muted small" style="margin-top:4px">${r.totalPieces > 1 ? `<b style="color:var(--ink)">${U.money(r.costPerPiece)}</b> za kus · ` : ''}${U.grams(r.grams)} · ${U.duration(r.hours * 60)} · ${U.fmt(r.energyKWh, 2)} kWh</div>
        <div class="section-gap">${FM.charts.breakdown(r.breakdown)}</div>
        <div class="price-box section-gap">
          <span class="result-label">Predajná cena za kus${vatOn ? ' s DPH' : ''}</span><span class="p">${U.money(r.piecePrice)}</span>
          <span class="small muted">${r.totalPieces > 1 ? `Spolu za ${r.totalPieces} ks: <b>${U.money(r.priceGross)}</b>` : 'Prirážka ' + Math.round(r.markup * 100) + ' %'}</span><span class="small">zisk <b>${U.money(r.profit)}</b></span>
        </div>
        <div class="kv section-gap">
          ${r.lines.map(l => `<span class="k row" style="gap:6px"><span class="dot" style="background:${U.esc(l.colorHex)}"></span>${U.esc(l.label)} · ${U.grams(l.grams)}</span><span class="v">${U.money(l.cost)}</span>`).join('')}
          ${r.purgeG ? `<span class="k">Odpad ${U.grams(r.purgeG)}</span><span class="v">v cene filamentu</span>` : ''}
          <span class="k">Elektrina ${r.energyMeasured ? '(namerané)' : `(${Math.round(r.powerW)} W)`}</span><span class="v">${U.fmt(r.energyKWh, 2)} kWh × ${U.money(r.energyPrice, { digits: 3 })}</span>
          <span class="k">Opotrebenie tlačiarne</span><span class="v">${U.money(r.deprPerHour + r.maintPerHour, { digits: 3 })} / h</span>
          ${r.laborMin ? `<span class="k">Práca ${U.duration(r.laborMin)}</span><span class="v">${U.money(r.labor)}</span>` : ''}
          ${vatOn ? `<span class="k">DPH ${Math.round(r.vatRate * 100)} %</span><span class="v">${U.money(r.vat)}</span>` : ''}
          ${r.platformFee ? `<span class="k">Poplatok platformy</span><span class="v">${U.money(r.platformFee)}</span>` : ''}
          <span class="k">Náklad na hodinu tlače</span><span class="v">${U.money(r.costPerHour)}</span>
        </div>
        ${r.warnings.length ? `<div class="warnings section-gap">${r.warnings.map(w => `<div class="w">${FM.icons.warn}<span>${U.esc(w.text)}</span></div>`).join('')}</div>` : ''}`;
    },

    saveDialog() {
      const j = this.job;
      if (!j.name) j.name = 'Tlač ' + U.date(new Date());
      const wasDeducted = this.editing && (this.editing.deducted || []).length > 0;
      const hasSpools = j.filaments.some(f => f.spoolId);
      U.modal({
        title: this.editing ? 'Uložiť zmeny' : 'Uložiť do histórie',
        body: `<label class="field">Stav<select class="input" name="status">
            <option value="done" ${j.status === 'done' ? 'selected' : ''}>Vytlačené</option>
            <option value="failed" ${j.status === 'failed' ? 'selected' : ''}>Zlyhalo</option>
            <option value="planned" ${j.status === 'planned' ? 'selected' : ''}>Plánované</option>
            <option value="quote" ${j.status === 'quote' ? 'selected' : ''}>Cenová ponuka</option></select></label>
          <label class="field">Dátum<input class="input" type="date" name="date" value="${(j.date || new Date().toISOString()).slice(0, 10)}"></label>
          <label class="check ${hasSpools ? '' : 'hidden'}"><input type="checkbox" name="deduct" ${wasDeducted || (!this.editing && j.status === 'done') ? 'checked' : ''}> Odpočítať spotrebovaný filament zo skladu</label>
          <p class="muted small">Plánované tlače a ponuky sa do štatistík nákladov nezapočítavajú.</p>`,
        onOpen: el => {
          const st = el.querySelector('[name=status]'), d = el.querySelector('[name=deduct]');
          st.addEventListener('change', () => { if (!wasDeducted) d.checked = st.value === 'done' || st.value === 'failed'; });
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
            const saved = await FM.store.saveJob(j, { deduct: !!fd.deduct && hasSpools });
            U.toast(this.editing ? 'Zmeny uložené' : 'Uložené do histórie', `${saved.name} · ${U.money(saved.cost.cost)}`, 'good');
            this.editing = null; this.job = blank(); this.plates = null;
            FM.go('history');
          }
        }]
      });
    },

    onData(kind) { if (kind === 'spools' || kind === 'printers' || kind === 'settings' || kind === 'all') FM.rerender(); }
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

  function quoteText(j, r) {
    const mats = r.lines.map(l => `${l.label}`).join(', ');
    return [
      `Cenová ponuka: ${j.name || '3D tlač'}`,
      `Množstvo: ${r.totalPieces} ks`,
      `Cena za kus: ${U.money(r.piecePrice)}${r.vatRate ? ' s DPH' : ''}`,
      `Cena spolu: ${U.money(r.priceGross)}${r.vatRate ? ` (z toho DPH ${U.money(r.vat)})` : ''}`,
      `Materiál: ${mats || '—'}`,
      `Čas tlače: ${U.duration(r.hours * 60)}`,
      `Dátum: ${U.date(new Date())}`
    ].join('\n');
  }

  function printQuote(j, r) {
    const area = document.getElementById('print-area');
    area.innerHTML = `<div class="quote"><h1>Cenová ponuka</h1>
      <p><b>${U.esc(j.name || '3D tlač')}</b>${j.notes ? '<br>' + U.esc(j.notes) : ''}<br>Dátum: ${U.date(new Date())}</p>
      <table><thead><tr><th>Položka</th><th class="r">Množstvo</th><th class="r">Cena</th></tr></thead><tbody>
      <tr><td>3D tlač – ${U.esc(r.lines.map(l => l.label).join(', ') || 'filament')}</td><td class="r">${r.totalPieces} ks</td><td class="r">${U.money(r.piecePrice * r.totalPieces / (1 + r.vatRate))}</td></tr>
      ${r.vatRate ? `<tr><td>DPH ${Math.round(r.vatRate * 100)} %</td><td></td><td class="r">${U.money(r.vat)}</td></tr>` : ''}
      <tr class="total"><td>Spolu</td><td class="r">${U.money(r.piecePrice)} / ks</td><td class="r">${U.money(r.priceGross)}</td></tr>
      </tbody></table><p>Odhadovaný čas tlače: ${U.duration(r.hours * 60)}.</p></div>`;
    window.print();
  }
})();
