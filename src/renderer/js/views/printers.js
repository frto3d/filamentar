/* Tlačiarne – živý stav, AMS, kamera, ovládanie a nastavenia */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui, M = FM.models;
  // ISO čas → hodnota pre <input type="datetime-local"> v miestnom čase
  const toLocalInput = iso => { const d = new Date(iso); if (isNaN(d)) return ''; const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };

  const V = FM.views.printers = {
    title: 'Tlačiarne',
    selected: null, camOn: false, camUrl: null,
    subtitle() { const n = FM.store.printers().length; return n ? `${n} ${U.plural(n, 'tlačiareň', 'tlačiarne', 'tlačiarní')}` : 'Bambu Lab tlačiarne v tvojej sieti'; },
    actions: () => { const c = FM.state.data.cloud || {}; return `<button class="btn" data-act="account">${FM.icons.user}${c.loggedIn ? U.esc(c.email || 'Bambu účet') : 'Bambu účet'}</button><button class="btn primary" data-act="new">${FM.icons.plus}Pridať tlačiareň</button>`; },
    open(params) {
      if (params === 'new') setTimeout(() => V.edit(null), 50);
      else if (params === 'account') setTimeout(() => V.account(), 50);
      else if (params && params.id) this.selected = params.id;
    },
    onAction(act) { if (act === 'new') this.edit(null); if (act === 'account') this.account(); },
    onData(kind) { if (kind !== 'jobs') FM.rerender(); },
    destroy() { this.stopCamera(); if (this.offCam) this.offCam(); this.offCam = null; },

    render(root) {
      this.root = root;
      const printers = FM.store.printers();
      if (!printers.length) {
        root.innerHTML = `<div class="cols" style="grid-template-columns:1fr 1fr">
          <div class="panel stack"><h2>${FM.icons.cloud}Cez Bambu účet</h2>
            <p class="muted">Rovnako ako Bambu Studio. Na tlačiarni nič neprepínaš a Bambu Handy funguje ďalej. Uvidíš stav tlače a AMS a tlače sa zapíšu aj so spotrebou filamentu.</p>
            <div><button class="btn primary" data-account>${FM.icons.user}${(FM.state.data.cloud || {}).loggedIn ? 'Načítať tlačiarne z účtu' : 'Prihlásiť sa a načítať tlačiarne'}</button></div></div>
          <div class="panel stack"><h2>${FM.icons.wifi}Priamo v sieti alebo bez pripojenia</h2>
            <p class="muted">Priamo v sieti funguje aj kamera a ovládanie, ale tlačiareň musí byť v režime LAN Only + Developer Mode. Bez pripojenia sa tlačiareň použije len na výpočet elektriny a opotrebenia.</p>
            <div><button class="btn" data-new>${FM.icons.plus}Pridať ručne</button></div></div>
        </div><div class="section-gap">${guide(true)}</div>`;
        root.querySelector('[data-new]').addEventListener('click', () => this.edit(null));
        root.querySelector('[data-account]').addEventListener('click', () => this.account());
        return;
      }
      if (!this.selected || !FM.store.printer(this.selected)) this.selected = printers[0].id;
      const p = FM.store.printer(this.selected);
      root.innerHTML = `<div class="printer-layout">
        <div class="printer-list" data-plist>${printers.map((x, i) => this.itemHtml(x, i, printers.length)).join('')}
          ${printers.length > 1 ? '<p class="muted tiny" style="margin:4px 2px 0">Poradie zmeníš potiahnutím alebo šípkami.</p>' : ''}</div>
        <div class="printer-detail stack" data-detail>${this.detailHtml(p)}</div>
      </div>`;
      root.querySelectorAll('[data-sel]').forEach(b => b.addEventListener('click', () => { if (this.selected !== b.dataset.sel) { this.stopCamera(); this.selected = b.dataset.sel; FM.rerender(); } }));
      this.bindReorder(root.querySelector('[data-plist]'));
      this.bindDetail(p);
      if (!this.offCam) this.offCam = FM.store.on('camera', (id, buf, err) => this.onCamera(id, buf, err));
    },

    itemHtml(p, i, n) {
      return `<div class="printer-item" data-pid="${p.id}" ${n > 1 ? 'draggable="true"' : ''}>${this.rowHtml(p)}
        ${n > 1 ? `<div class="reorder"><button class="btn ghost icon sm" data-move="-1" ${i === 0 ? 'disabled' : ''} aria-label="Posunúť vyššie" title="Posunúť vyššie">${FM.icons.up}</button><button class="btn ghost icon sm" data-move="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Posunúť nižšie" title="Posunúť nižšie">${FM.icons.down}</button></div>` : ''}</div>`;
    },

    /** Ručné poradie tlačiarní: potiahnutie myšou alebo šípky. */
    bindReorder(list) {
      if (!list) return;
      const ids = () => [...list.querySelectorAll('.printer-item')].map(x => x.dataset.pid);
      const save = async order => { await window.api.reorderPrinters(order); };
      list.addEventListener('click', e => {
        const b = e.target.closest('[data-move]');
        if (!b) return;
        e.stopPropagation();
        const id = b.closest('.printer-item').dataset.pid;
        const order = ids(); const i = order.indexOf(id); const j = i + Number(b.dataset.move);
        if (j < 0 || j >= order.length) return;
        order.splice(i, 1); order.splice(j, 0, id);
        save(order);
      });
      let dragId = null;
      list.addEventListener('dragstart', e => {
        const it = e.target.closest('.printer-item'); if (!it) return;
        dragId = it.dataset.pid; it.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', dragId); } catch (err) { /* */ }
      });
      list.addEventListener('dragend', () => { dragId = null; list.querySelectorAll('.printer-item').forEach(x => x.classList.remove('dragging', 'drop-before', 'drop-after')); });
      list.addEventListener('dragover', e => {
        const it = e.target.closest('.printer-item'); if (!dragId || !it) return;
        e.preventDefault();
        const r = it.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
        list.querySelectorAll('.printer-item').forEach(x => x.classList.remove('drop-before', 'drop-after'));
        if (it.dataset.pid !== dragId) it.classList.add(after ? 'drop-after' : 'drop-before');
      });
      list.addEventListener('drop', e => {
        const it = e.target.closest('.printer-item'); if (!dragId || !it) return;
        e.preventDefault();
        const after = it.classList.contains('drop-after');
        const order = ids().filter(x => x !== dragId);
        let j = order.indexOf(it.dataset.pid); if (j < 0) return;
        if (after) j++;
        order.splice(j, 0, dragId);
        save(order);
      });
    },

    rowHtml(p) {
      const snap = ui.liveFor(p.id);
      const s = ui.printerStatus(p, snap);
      const st = snap.state || {};
      const printing = snap.status === 'connected' && ['RUNNING', 'PAUSE'].includes(st.gcodeState);
      return `<button class="printer-row ${p.id === this.selected ? 'selected' : ''}" data-sel="${p.id}">
        ${ui.svgFor(p, snap)}
        <div style="min-width:0"><div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${U.esc(p.name || p.model)}</div>
          <div class="row small" style="gap:6px"><span class="status-dot ${s.dot}"></span><span class="muted">${U.esc(s.text)}${printing ? ' · ' + (st.percent || 0) + ' %' : ''}</span></div></div>
      </button>`;
    },

    /** Odpracované hodiny: Bambu cloud alebo História, ručná oprava a práve bežiaca tlač. */
    hours(p) {
      const snap = ui.liveFor(p.id);
      const st = snap.state || {};
      const act = FM.state.active[p.id];
      const printing = snap.status === 'connected' && ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState);
      const liveMin = printing && act && act.startedAt ? (Date.now() - act.startedAt) / 60000 : 0;
      return FM.calc.printerHours(p, FM.store.jobs(), liveMin);
    },

    hoursHtml(p, H) {
      H = H || this.hours(p);
      const pct = Math.min(100, H.pct * 100);
      const warn = H.pct >= 0.9;
      const fmtH = v => U.fmt(v, v < 10 ? 1 : 0) + ' h';
      const cnt = n => `${n} ${U.plural(n, 'tlač', 'tlače', 'tlačí')}`;
      const src = H.source === 'manual'
        ? `<span class="k">Zadané ručne ${U.esc(U.date(H.manualAt))}</span><span class="v">${fmtH(H.manualHours)}</span>
           <span class="k">Odvtedy ${H.afterSource === 'cloud' ? 'podľa Bambu cloudu' : 'podľa Histórie'}</span><span class="v">+ ${fmtH(H.after)} · ${cnt(H.afterCount)}</span>`
        : H.source === 'cloud'
        ? `<span class="k">Z Bambu cloudu</span><span class="v">${fmtH(H.cloud)} · ${H.cloudCount} ${U.plural(H.cloudCount, 'tlač', 'tlače', 'tlačí')}${H.since ? ' od ' + U.date(H.since) : ''}</span>`
        : `<span class="k">Z Histórie Filamentára</span><span class="v">${fmtH(H.history)} · ${H.jobs} ${U.plural(H.jobs, 'tlač', 'tlače', 'tlačí')}</span>`;
      return `<div data-hours-body>
        <div class="split"><span>Odpracované</span><b>${U.fmt(H.total, 0)} h z ${U.fmt(H.life, 0)} h</b></div>
        <div class="progress ${warn ? 'warn' : ''}" style="margin:8px 0 6px"><i style="width:${pct.toFixed(1)}%"></i></div>
        <div class="split small"><span class="muted">${Math.round(H.pct * 100)} % životnosti</span>${H.total > H.life
          ? `<b class="t-bad">prekročená o ${U.fmt(H.total - H.life, 0)} h</b>`
          : `<span class="muted">zostáva ${U.fmt(H.remaining, 0)} h</span>`}</div>
        ${H.total > H.life ? `<div class="note warn small" style="margin-top:8px">Odhadovaná životnosť (${U.fmt(H.life, 0)} h) je prekročená o ${U.fmt(H.total - H.life, 0)} h. Tlačiareň môže fungovať ďalej – sleduj údržbu nižšie (remene, ložiská, motory), prípadne po servise zvýš životnosť v úprave tlačiarne. Opotrebenie sa do ceny tlače ráta ďalej rovnako.</div>`
          : warn ? '<div class="note warn small" style="margin-top:8px">Tlačiareň je na konci odhadovanej životnosti. Zváž servis (tryska, remene, ložiská) alebo uprav životnosť v nastaveniach tlačiarne.</div>' : ''}
        <div class="kv" style="margin-top:10px">${src}
          ${H.manual ? `<span class="k">Ručne pripočítané</span><span class="v">${fmtH(H.manual)}</span>` : ''}
          ${H.live > 0 ? `<span class="k">Práve tlačí</span><span class="v">+ ${fmtH(H.live)}</span>` : ''}
          ${H.source === 'cloud' && H.fetchedAt ? `<span class="k">Načítané z cloudu</span><span class="v">${U.esc(new Date(H.fetchedAt).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span>` : ''}
        </div>
        ${H.source === 'history' && M.connectionOf(p) !== 'cloud' ? '<p class="muted small" style="margin:8px 0 0">Pri pripojení cez Bambu účet sa hodiny načítajú z celej histórie tlačí v Bambu cloude. Stav môžeš zadať aj ručne cez Upraviť.</p>' : ''}
        ${this.maintHtml(p, H)}
      </div>`;
    },

    /** Údržba podľa odpracovaných hodín: čo je na rade, čo sa blíži, tlačidlo Hotovo. */
    maintHtml(p, H) {
      const plan = FM.calc.maintenancePlan(p, H.total);
      const shown = plan.filter(t => t.status !== 'ok').concat(plan.filter(t => t.status === 'ok').slice(0, 2));
      const when = t => t.status === 'due' ? `<b class="t-bad">je čas</b>${t.left < 0 ? ` <span class="muted">(od ${U.fmt(t.due, 0)} h)</span>` : ''}` : `o ${U.fmt(t.left, 0)} h <span class="muted">(pri ${U.fmt(t.due, 0)} h)</span>`;
      return `<div class="maint">
        <div class="split small" style="margin-top:14px"><b>Údržba</b><button class="btn ghost sm" data-maint-guide>${FM.icons.external}Návod na Bambu Lab Wiki</button></div>
        ${shown.map(t => `<div class="maint-row ${t.status}">
          <div class="grow"><div class="small"><b>${U.esc(t.title)}</b> · ${when(t)}</div>
            ${t.status !== 'ok' ? `<div class="muted small">${U.esc(t.text)}</div>` : ''}
            ${t.lastHours !== null ? `<div class="muted small">Naposledy pri ${U.fmt(t.lastHours, 0)} h${t.lastAt ? ' · ' + U.esc(U.date(t.lastAt)) : ''}</div>` : ''}</div>
          ${t.status !== 'ok' ? `<button class="btn sm" data-maint-done="${t.key}" title="Zapíše, že je to urobené pri ${U.fmt(H.total, 0)} h">${FM.icons.check || ''}Hotovo</button>` : ''}
        </div>`).join('')}
        <p class="muted small" style="margin:6px 0 0">Odporúčania podľa hodín: Bambu Lab udáva údržbu v mesiacoch, hodiny pri opotrebení dielov sú zo skúseností majiteľov.</p>
      </div>`;
    },

    detailHtml(p) {
      const snap = ui.liveFor(p.id);
      const st = snap.state || {};
      const s = ui.printerStatus(p, snap);
      const connected = snap.status === 'connected';
      const prof = M.modelProfile(p.model);
      const conn = M.connectionOf(p);
      const cloudAcc = FM.state.data.cloud || {};
      const camMode = conn === 'cloud' && !(p.ip && p.accessCode) ? 'cloud' : (p.cameraMode && p.cameraMode !== 'auto' ? p.cameraMode : prof.camera);
      const canConnect = conn === 'cloud' ? !!p.serial : conn === 'lan' && !!(p.ip && p.serial && p.accessCode);
      const jobs = FM.store.jobs().filter(j => j.printerId === p.id && j.status !== 'quote' && j.status !== 'planned');
      const kwh = jobs.reduce((a, j) => a + (j.cost ? j.cost.energyKWh : 0), 0);
      const H = this.hours(p);
      return `
        <div class="split">
          <div><h2 style="font-size:26px">${U.esc(p.name || p.model)}</h2>
            <div class="row small muted" style="gap:8px;margin-top:2px"><span>Bambu Lab ${U.esc(p.model)}</span><span class="badge">${conn === 'cloud' ? FM.icons.cloud + 'cez Bambu účet' : conn === 'lan' ? FM.icons.wifi + 'priamo v sieti' : 'bez pripojenia'}</span>${conn === 'lan' && p.ip ? `<span>${U.esc(p.ip)}</span>` : ''}${FM.state.firmware[p.id] ? `<span>firmvér ${U.esc(FM.state.firmware[p.id])}</span>` : ''}</div></div>
          <div class="row">
            <span class="badge ${s.tone}"><span class="status-dot ${s.dot}"></span>${U.esc(s.text)}</span>
            ${canConnect ? (p.connect ? `<button class="btn" data-disconnect>Odpojiť</button>` : `<button class="btn primary" data-connect>${conn === 'cloud' ? FM.icons.cloud : FM.icons.wifi}Pripojiť</button>`) : ''}
            <button class="btn" data-edit>${FM.icons.edit}Upraviť</button>
          </div>
        </div>
        ${s.detail ? `<div class="note bad">${U.esc(s.detail)}</div>` : ''}
        ${conn === 'none' && !connected ? `<div class="note info row"><span class="grow"><b>Živý stav nie je zapnutý.</b> Pripoj tlačiareň cez Bambu účet (tak ako Bambu Studio) a uvidíš priebeh tlače a AMS a tlače sa budú zapisovať do histórie samé.</span><button class="btn sm primary" data-account>${FM.icons.user}Bambu účet</button></div>` : ''}
        ${conn === 'cloud' && !cloudAcc.loggedIn ? `<div class="note bad row"><span class="grow"><b>Nie si prihlásený do Bambu účtu.</b> Bez prihlásenia sa aplikácia k tlačiarni nepripojí.</span><button class="btn sm primary" data-account>${FM.icons.user}Prihlásiť sa</button></div>` : ''}
        ${conn === 'lan' && s.detail && /Developer|8883/.test(s.detail) ? `<div class="note row"><span class="grow">Bambu Studio ti funguje cez Wi-Fi a cloud? Prepni túto tlačiareň na pripojenie cez Bambu účet. Na tlačiarni netreba nič meniť.</span><button class="btn sm" data-to-cloud>${FM.icons.cloud}Prepnúť na Bambu účet</button></div>` : ''}
        <div class="hero">
          <div class="printer-stage" data-svg="${p.id}" data-sig="${U.esc(ui.svgSignature(p, snap))}">${ui.svgFor(p, snap)}</div>
          <div class="camera-box" data-cam>${camMode === 'cloud' ? '<div style="max-width:340px">Cez Bambu účet Bambu Lab nesprístupňuje kameru iným aplikáciám. Obraz uvidíš v Bambu Studiu alebo Handy. V tejto aplikácii ide kamera len pri pripojení priamo v sieti (LAN + Developer Mode).</div>' : camMode === 'none' ? 'Tento model nemá podporovanú kameru.' : this.camOn ? 'Pripájam kameru…' : `<div><div style="margin-bottom:10px">${camMode === 'rtsps322' ? 'Kamera X1 / P2S / X2D / H2 potrebuje nainštalovaný ffmpeg a v tlačiarni zapnuté „LAN Mode Liveview“.' : 'Živý obraz z kamery tlačiarne.'}</div><button class="btn" data-cam-start ${connected ? '' : 'disabled'}>${FM.icons.camera}Zapnúť kameru</button></div>`}
            ${this.camOn ? `<div class="cam-actions"><button class="btn sm" data-cam-stop>${FM.icons.stop}Vypnúť</button></div>` : ''}</div>
        </div>
        <div class="panel" data-live>${this.liveHtml(p)}</div>
        <div class="panel"><div class="panel-head"><h2>AMS a filamenty</h2>${connected ? `<button class="btn sm ghost" data-refresh>${FM.icons.refresh}Obnoviť</button>` : ''}</div><div data-ams>${this.amsHtml(p)}</div></div>
        <div class="cols" style="grid-template-columns:1fr 1fr">
          <div class="panel" data-hours><div class="panel-head"><h2>Opotrebenie</h2><div class="row" style="gap:4px">${conn === 'cloud' ? `<button class="btn sm ghost" data-hours-refresh title="Načítať celú históriu tlačí z Bambu cloudu">${FM.icons.refresh}Obnoviť hodiny</button>` : ''}<button class="btn sm ghost" data-hours-edit title="Zadať natlačené hodiny ručne">${FM.icons.edit}Upraviť</button></div></div>
            ${this.hoursHtml(p, H)}
            <div class="kv" style="margin-top:10px"><span class="k">Zaznamenané tlače vo Filamentári</span><span class="v">${jobs.length}</span>
              <span class="k">Spotreba elektriny</span><span class="v">${U.fmt(kwh, 1)} kWh</span>
              <span class="k">Opotrebenie na hodinu</span><span class="v">${U.money((Number(p.purchasePrice) + Number(p.upgradesPrice || 0)) / H.life + Number(p.maintenancePerHour || 0), { digits: 3 })}</span>
              <span class="k">Príkon pri PLA</span><span class="v">${Math.round(M.printerPowerW(p, 'PLA', FM.store.settings()))} W${prof.estimated && !(p.powerOverride && p.powerOverride.PLA) ? ' (odhad)' : ''}</span>
              ${p.plug && p.plug.type !== 'none' ? `<span class="k">Smart zásuvka</span><span class="v">${U.esc(p.plug.ip)}</span>` : ''}</div></div>
          <div class="panel"><div class="panel-head"><h2>Denník</h2></div><div class="log" data-log>${this.logHtml(p)}</div></div>
        </div>`;
    },

    liveHtml(p) {
      const snap = ui.liveFor(p.id);
      const st = snap.state || {};
      if (snap.status !== 'connected') return `<p class="muted" style="margin:0">Keď bude tlačiareň pripojená, uvidíš tu percentá, vrstvy, teploty a čas do konca.</p>`;
      const printing = ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState);
      const eta = printing && st.remainingMin ? new Date(Date.now() + st.remainingMin * 60000) : null;
      const act = FM.state.active[p.id];
      const t = v => (v === null || v === undefined ? '–' : Math.round(v));
      return `<div class="split" style="align-items:flex-start">
          <div class="grow"><div class="result-label">${U.esc(M.STATE_LABELS[st.gcodeState] || st.gcodeState)}</div>
            <div class="row" style="align-items:baseline;gap:14px"><span class="big-percent">${printing || st.gcodeState === 'FINISH' ? (st.percent || 0) + ' %' : '–'}</span><span style="font-weight:600;font-size:17px">${U.esc(st.subtaskName || '')}</span></div></div>
          ${M.connectionOf(p) === 'cloud' ? '<span class="muted small" style="max-width:260px;text-align:right">Cez Bambu účet je ovládanie z iných aplikácií zablokované. Tlač pozastavíš v Bambu Studiu alebo Handy.</span>' : `<div class="row">
            ${st.gcodeState === 'RUNNING' ? `<button class="btn" data-cmd="pause">${FM.icons.pause}Pozastaviť</button>` : ''}
            ${st.gcodeState === 'PAUSE' ? `<button class="btn primary" data-cmd="resume">${FM.icons.play}Pokračovať</button>` : ''}
            ${printing ? `<button class="btn danger" data-cmd="stop">${FM.icons.stop}Zastaviť</button>` : ''}
            <button class="btn ${st.light === 'on' ? 'on' : ''}" data-cmd="light" data-arg="${st.light === 'on' ? '' : '1'}">${FM.icons.bulb}${st.light === 'on' ? 'Zhasnúť' : 'Rozsvietiť'}</button>
            ${printing ? `<select class="input" data-speed style="width:130px" aria-label="Rýchlosť">${Object.keys(M.SPEED_LEVELS).map(k => `<option value="${k}" ${Number(k) === st.speedLevel ? 'selected' : ''}>${M.SPEED_LEVELS[k]}</option>`).join('')}</select>` : ''}
          </div>`}</div>
        ${printing ? `<div class="progress ${st.gcodeState === 'PAUSE' ? 'warn' : ''}" style="margin:12px 0"><i style="width:${st.percent || 0}%"></i></div>` : '<div style="height:12px"></div>'}
        <div class="statgrid">
          <div class="stat"><div class="l">Zostáva</div><div class="v">${printing && st.remainingMin ? U.duration(st.remainingMin) : '–'}</div></div>
          <div class="stat"><div class="l">Hotovo o</div><div class="v">${eta ? U.time(eta) : '–'}${eta && eta.toDateString() !== new Date().toDateString() ? ` <small>${U.dateShort(eta)}</small>` : ''}</div></div>
          <div class="stat"><div class="l">Vrstva</div><div class="v">${st.layer || 0}<small> / ${st.totalLayers || '–'}</small></div></div>
          ${(() => {
            // výška vrstvy z nastavení tlače (Bambu Studio); prvá vrstva býva iná
            const a = FM.state.active[p.id] || {};
            const mm = v => String(Math.round(Number(v) * 1000) / 1000).replace('.', ',') + ' mm';
            const first = a.firstLayerHeight && Number(st.layer) === 1 && a.firstLayerHeight !== a.layerHeight;
            const val = a.layerHeight ? (first ? mm(a.firstLayerHeight) : mm(a.layerHeight)) : '–';
            const tip = a.layerHeight ? `Výška vrstvy ${mm(a.layerHeight)}${a.firstLayerHeight ? `, prvá vrstva ${mm(a.firstLayerHeight)}` : ''}` : 'Výška vrstvy sa zistí z nastavení tlače chvíľu po štarte.';
            return `<div class="stat" title="${U.esc(tip)}"><div class="l">Výška vrstvy</div><div class="v">${val}${first ? ' <span class="muted small">1. vrstva</span>' : ''}</div></div>`;
          })()}
          <div class="stat"><div class="l">Tryska</div><div class="v" style="${st.nozzle && st.nozzle.cur > 60 ? 'color:var(--heat)' : ''}">${t(st.nozzle && st.nozzle.cur)} °C<small> / ${t(st.nozzle && st.nozzle.target)}</small></div></div>
          <div class="stat"><div class="l">Podložka</div><div class="v">${t(st.bed && st.bed.cur)} °C<small> / ${t(st.bed && st.bed.target)}</small></div></div>
          <div class="stat"><div class="l">${st.chamber !== null && st.chamber !== undefined ? 'Komora' : 'Ventilátor'}</div><div class="v">${st.chamber !== null && st.chamber !== undefined ? t(st.chamber) + ' °C' : (st.fanPart !== null && st.fanPart !== undefined ? t(st.fanPart / 15 * 100) + ' %' : '–')}</div></div>
          ${ui.wifiStat(st.wifi)}
        </div>
        ${st.hms && st.hms.length ? `<div class="hms section-gap">${st.hms.map(h => { const i = M.hmsInfo(h.code); return `<div class="note ${i.routine ? '' : 'warn'} row">${FM.icons.warn}<span class="grow">Hlásenie tlačiarne <b>HMS ${U.esc(h.code)}</b>${i.area ? ` <span class="muted small">· ${U.esc(i.area)}</span>` : ''}${i.text ? `<br><span class="small">${U.esc(i.text)}</span>` : ''}</span><button class="btn sm" data-hms="${U.esc(h.code)}">${FM.icons.external}${i.text ? 'Viac' : 'Čo to znamená'}</button></div>`; }).join('')}</div>` : ''}
        ${act || printing ? `<div class="section-gap" style="border-top:1px solid var(--line);padding-top:14px">${ui.jobNowHtml(p)}${act ? `<div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn sm ghost" data-finish-now>Ukončiť záznam tlače</button></div>` : ''}</div>` : ''}`;
    },

    amsHtml(p) {
      const snap = ui.liveFor(p.id);
      const st = snap.state || {};
      if (snap.status !== 'connected' || !(st.ams && st.ams.length) && !(st.vt && !st.vt.empty)) {
        const linked = FM.store.spools().filter(s => s.ams && s.ams.printerId === p.id && s.status !== 'archived');
        return linked.length ? `<p class="muted small">Naposledy priradené cievky:</p><div class="ams-trays">${linked.map(s => `<div class="tray"><div style="width:46px;height:46px">${FM.spoolSvg(s.colorHex, s.remaining / (s.netWeight || 1000))}</div><div class="t1">${U.esc(s.material)} ${U.esc(s.subtype || '')}</div><div class="t2">${U.esc(s.code)} · AMS ${Number(s.ams.unit) + 1}·${Number(s.ams.tray) + 1}</div></div>`).join('')}</div>`
          : '<p class="muted" style="margin:0">Obsah AMS sa zobrazí po pripojení tlačiarne.</p>';
      }
      const spools = FM.store.spools();
      const trayHtml = (unit, t, label) => {
        const global = unit === 'ext' ? '254' : String(Number(unit) * 4 + Number(t.id));
        const active = String(st.trayNow) === global && ['RUNNING', 'PAUSE'].includes(st.gcodeState);
        const man = unit === 'ext' ? ui.manualFor(p.id, 'ext', '254') : ui.manualFor(p.id, unit, t.id);
        const sp = man || spools.find(s => s.status !== 'archived' && ((t.uid && s.rfid === t.uid) || (s.ams && s.ams.printerId === p.id && String(s.ams.unit) === String(unit) && String(s.ams.tray) === String(t.id))));
        if (t.empty) return `<div class="tray"><div style="width:46px;height:46px">${FM.spoolSvg(null, 0)}</div><div class="t1">${label}</div><div class="t2">prázdny</div></div>`;
        if (t.unknown && !sp) return `<div class="tray" title="Tlačiareň o tejto cievke nič nevie – nastav filament na displeji tlačiarne alebo v Bambu Studiu, potom sa tu ukáže farba aj materiál."><div style="width:46px;height:46px">${FM.spoolSvg(null, 0)}</div><div class="t1">Neznámy filament</div><div class="t2">${label} · nastav v tlačiarni</div>
          <button class="btn sm" data-link="${unit}|${t.id}">${FM.icons.link}Priradiť</button></div>`;
        const conflict = man && (p.amsConflict || {})[`${unit}|${t.id}`];
        if (man) {
          // ručne nastavený slot: farba a materiál cievky zo skladu, tlačiareň hlási niečo iné
          return `<div class="tray manual ${active ? 'active' : ''} ${conflict ? 'conflict' : ''}" title="Ručne nastavené. Tlačiareň hlási: ${U.esc(M.slotText(t))}"><div style="width:46px;height:46px">${FM.spoolSvg(man.colorHex, man.remaining / (man.netWeight || 1000))}</div>
            <div class="t1">${U.esc(man.material)} ${U.esc(man.subtype || '')}</div>
            <div class="t2">${label} · ručne</div>
            <button class="badge accent tray-spool" data-link="${unit}|${t.id}" title="${U.esc(FM.store.spoolLabel(man))} – klikni a zmeň alebo zruš priradenie">${U.esc(man.code)} · ${U.grams(man.remaining)}${FM.icons.edit}</button></div>`;
        }
        const frac = t.remain >= 0 ? t.remain / 100 : (sp ? sp.remaining / (sp.netWeight || 1000) : 0.8);
        // tlačiareň farbu nehlási (nenastavená) – farba priradenej cievky zo skladu
        return `<div class="tray ${active ? 'active' : ''}"><div style="width:46px;height:46px">${FM.spoolSvg(t.color || (sp && sp.colorHex) || null, frac, { rfid: !!t.uid })}</div>
          <div class="t1">${t.unknown ? 'Neznámy filament' : `${U.esc(t.type)} ${U.esc((t.sub || '').replace(t.type, '').trim())}`}</div>
          <div class="t2">${label}${t.remain >= 0 ? ' · ' + t.remain + ' %' : ''}</div>
          ${(() => {
            const k = `${unit}|${t.id}`;
            const pend = (p.amsPending || {})[k];
            const n = pend && pend.candidates ? pend.candidates.filter(id => FM.store.spool(id)).length : 0;
            if (sp) return `<button class="badge accent tray-spool" data-link="${k}" title="${U.esc(FM.store.spoolLabel(sp))} – klikni a zmeň alebo zruš priradenie">${U.esc(sp.code)} · ${U.grams(sp.remaining)}${FM.icons.edit}</button>`;
            if (n) return `<button class="btn sm primary" data-link="${k}" title="V sklade sedí viac cievok – vyber, ktorá to je">${FM.icons.link}Vybrať (${n})</button>`;
            return `<button class="btn sm" data-link="${k}">${FM.icons.link}${pend && pend.reason === 'new' ? 'Pridať' : 'Priradiť'}</button>`;
          })()}
        </div>`;
      };
      // nesúlad ručne nastaveného slotu s tým, čo hlási tlačiareň
      let html = Object.keys(p.amsConflict || {}).map(k => {
        const c = p.amsConflict[k]; const [u, tr] = k.split('|');
        const sp = ui.manualFor(p.id, u, tr);
        if (!sp) return '';
        return `<div class="note warn ams-conflict"><div>${c.reason === 'restart' ? 'Po zapnutí tlačiarne: ' : ''}<b>${U.esc(M.slotLabel(u, tr))}</b> – tlačiareň hlási <b>${U.esc(c.text || '')}</b>, vo Filamentári je ručne nastavená <b>${U.esc(sp.code)}</b> ${U.esc(FM.store.spoolLabel(sp))}.</div>
          <div class="row" style="margin-top:8px"><button class="btn sm primary" data-ams-keep="${U.esc(k)}">Ponechať ${U.esc(sp.code)}</button><button class="btn sm" data-ams-printer="${U.esc(k)}">Prevziať z tlačiarne</button></div></div>`;
      }).join('');
      html += '<div class="ams-units">';
      (st.ams || []).forEach(u => {
        const hum = u.humidity !== null && u.humidity !== undefined ? (u.humidityIsLevel ? `vlhkosť ${u.humidity}/5` : `vlhkosť ${u.humidity} %`) : '';
        html += `<div class="ams-unit"><div class="split small"><b>AMS ${Number(u.id) >= 128 ? 'HT ' + (Number(u.id) - 127) : Number(u.id) + 1}</b><span class="muted">${[hum, u.temp ? u.temp + ' °C' : ''].filter(Boolean).join(' · ')}</span></div>
          <div class="ams-trays">${u.trays.map(t => trayHtml(u.id, t, 'Slot ' + (Number(t.id) + 1))).join('')}</div></div>`;
      });
      if (st.vt && !st.vt.empty) html += `<div class="ams-unit"><b class="small">Externá cievka</b><div class="ams-trays">${trayHtml('ext', Object.assign({ id: '254' }, st.vt), 'Externá')}</div></div>`;
      return html + '</div>';
    },

    logHtml(p) {
      const logs = (FM.state.logs[p.id] || []).slice(-40).reverse();
      return logs.length ? logs.map(l => `<div><span class="t">${U.time(l.t)}</span>${U.esc(l.text)}</div>`).join('') : '<span class="muted">Zatiaľ bez záznamov.</span>';
    },

    bindDetail(p) {
      const root = this.root;
      const q = sel => root.querySelector(sel);
      if (q('[data-hours-refresh]')) q('[data-hours-refresh]').addEventListener('click', async e => {
        const b = e.currentTarget; b.disabled = true;
        const r = await window.api.printerRefreshHours(p.id);
        b.disabled = false;
        if (r && r.ok) U.toast('Hodiny načítané', `${U.fmt(r.hours || 0, 0)} h z ${r.count || 0} tlačí v Bambu cloude`, 'good');
        else U.toast('Hodiny sa nenačítali', (r && r.message) || '', 'bad');
      });
      q('[data-edit]').addEventListener('click', () => this.edit(p));
      q('[data-hours-edit]').addEventListener('click', () => this.editHours(p));
      if (q('[data-connect]')) q('[data-connect]').addEventListener('click', async () => { await window.api.printerConnect(p.id); FM.store.printer(p.id).connect = true; FM.rerender(); });
      if (q('[data-disconnect]')) q('[data-disconnect]').addEventListener('click', async () => { this.stopCamera(); await window.api.printerDisconnect(p.id); FM.store.printer(p.id).connect = false; FM.rerender(); });
      root.querySelectorAll('[data-account]').forEach(b => b.addEventListener('click', () => this.account()));
      if (q('[data-to-cloud]')) q('[data-to-cloud]').addEventListener('click', async () => {
        const acc = FM.state.data.cloud || {};
        await FM.store.save('printers', { id: p.id, connection: 'cloud', connect: true });
        if (!acc.loggedIn) this.account(); else U.toast('Prepnuté na Bambu účet', 'Pripájam sa cez cloud…', 'good');
        FM.rerender();
      });
      const detail = q('[data-detail]');
      detail.onclick = async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.camStart !== undefined) this.startCamera(p);
        if (b.dataset.camStop !== undefined) { this.stopCamera(); this.refreshCam(p); }
        if (b.dataset.refresh !== undefined) {
          b.disabled = true;
          const r = await window.api.printerCommand(p.id, 'refresh');
          b.disabled = false;
          if (!r || !r.ok) U.toast('Obnovenie sa nepodarilo', (r && r.message) || 'Tlačiareň nie je pripojená.', 'bad');
          else if (r.full) U.toast('Údaje obnovené', 'Tlačiareň poslala celý stav vrátane AMS.', 'good');
          else U.toast('Tlačiareň neodpovedala', p.connection === 'cloud' || (ui.liveFor(p.id) || {}).cloud
            ? 'Cez Bambu cloud neposlala celý stav do 10 s. Zmeny AMS sa prejavia, keď ich tlačiareň pošle sama (napr. po nastavení filamentu v tlačiarni alebo v Bambu Studiu).'
            : 'Do 10 s neposlala celý stav. Skús to o chvíľu znova.', 'warn');
        }
        if (b.dataset.cmd) {
          const cmd = b.dataset.cmd;
          if (cmd === 'stop' && !(await U.confirm('Zastaviť prebiehajúcu tlač? Toto sa nedá vrátiť.', { danger: true, okLabel: 'Zastaviť tlač' }))) return;
          const r = await window.api.printerCommand(p.id, cmd, cmd === 'light' ? !!b.dataset.arg : undefined);
          if (!r.ok) U.toast('Príkaz sa neodoslal', r.message || 'Tlačiareň nie je pripojená.', 'bad');
        }
        if (b.dataset.link) this.linkTray(p, b.dataset.link);
        if (b.dataset.maintDone) {
          const H = this.hours(p);
          const key = b.dataset.maintDone;
          const t = FM.calc.maintenancePlan(p, H.total).find(x => x.key === key);
          const maintenance = Object.assign({}, p.maintenance || {}, { [key]: { hours: Math.round(H.total), at: new Date().toISOString() } });
          await FM.store.save('printers', { id: p.id, maintenance });
          U.toast('Údržba zapísaná', `${t ? t.title : ''} pri ${U.fmt(H.total, 0)} h`, 'good');
          FM.rerender();
        }
        if (b.dataset.maintGuide !== undefined) window.api.openExternal('https://www.google.com/search?q=' + encodeURIComponent(`Bambu Lab Wiki ${p.model} maintenance`));
        if (b.dataset.amsKeep || b.dataset.amsPrinter) {
          const key = b.dataset.amsKeep || b.dataset.amsPrinter;
          const keep = !!b.dataset.amsKeep;
          b.disabled = true;
          const r = await window.api.amsResolve(p.id, key, keep ? 'keep' : 'printer');
          if (r && r.ok) U.toast(keep ? 'Cievka ponechaná' : 'Prevzaté z tlačiarne', keep ? 'Ďalšia pripomienka príde, až keď tlačiareň začne hlásiť niečo iné alebo sa znova zapne.' : 'Slot sa riadi tým, čo hlási tlačiareň.', 'good');
          else U.toast('Nepodarilo sa', (r && r.message) || '', 'bad');
        }
        if (b.dataset.hms) window.api.openExternal('https://www.google.com/search?q=' + encodeURIComponent('Bambu Lab HMS ' + b.dataset.hms));
        if (b.dataset.retrySlice) {
          b.disabled = true;
          const r = await window.api.printerRetrySlice(p.id);
          if (!r.ok) U.toast('Spotreba sa nenačítala', r.message || '', 'bad');
        }
        if (b.dataset.finishNow !== undefined) {
          if (await U.confirm('Ukončiť záznam tejto tlače teraz? Zapíše sa ako zrušená s doterajšou spotrebou.', { okLabel: 'Ukončiť záznam' })) await window.api.printerFinishNow(p.id, 'cancelled');
        }
      };
      detail.onchange = e => { if (e.target.dataset.speed !== undefined) window.api.printerCommand(p.id, 'speed', e.target.value); };
    },

    onPrinter(id, what) {
      if (!this.root) return;
      const p = FM.store.printer(id);
      if (!p) return;
      const row = this.root.querySelector(`[data-sel="${id}"]`);
      if (row) { const html = this.rowHtml(p); if (row._src !== html) { const tmp = document.createElement('div'); tmp.innerHTML = html; const n = tmp.firstElementChild; n._src = html; row.replaceWith(n); n.addEventListener('click', () => { if (this.selected !== id) { this.stopCamera(); this.selected = id; FM.rerender(); } }); } }
      if (id !== this.selected) return;
      if (what === 'log') { ui.setHtml(this.root.querySelector('[data-log]'), this.logHtml(p)); return; }
      const hb = this.root.querySelector('[data-hours-body]');
      if (hb) { const html = this.hoursHtml(p); if (hb._src !== html) { hb._src = html; hb.outerHTML = html; } }
      const snap = ui.liveFor(id);
      const stage = this.root.querySelector(`[data-svg="${id}"]`);
      const sig = ui.svgSignature(p, snap);
      if (stage && stage.dataset.sig !== sig) { stage.dataset.sig = sig; ui.setHtml(stage, ui.svgFor(p, snap)); }
      const live = this.root.querySelector('[data-live]');
      const focused = live && live.contains(document.activeElement) && document.activeElement.tagName === 'SELECT';
      if (live && !focused) ui.setHtml(live, this.liveHtml(p));
      const ams = this.root.querySelector('[data-ams]');
      if (ams) ui.setHtml(ams, this.amsHtml(p));
      const prevStatus = this.lastStatus; this.lastStatus = snap.status;
      if (prevStatus && prevStatus !== snap.status) FM.rerender();
    },

    // ---------- Kamera ----------
    async startCamera(p) {
      this.camOn = true; this.camPrinter = p.id; this.camFrames = 0;
      this.refreshCam(p);
      const r = await window.api.cameraStart(p.id);
      if (!r.ok) { this.camOn = false; this.refreshCam(p, r.message); }
      clearTimeout(this.camTimer);
      this.camTimer = setTimeout(() => { if (this.camOn && !this.camFrames) this.refreshCam(p, 'Kamera zatiaľ neposlala obraz. Na A1 skontroluj, či je v nastaveniach tlačiarne zapnuté video, na X1/H2 „LAN Mode Liveview“.'); }, 15000);
    },
    stopCamera() {
      if (this.camOn && this.camPrinter) window.api.cameraStop(this.camPrinter);
      this.camOn = false; clearTimeout(this.camTimer);
      if (this.camUrl) { URL.revokeObjectURL(this.camUrl); this.camUrl = null; }
    },
    refreshCam(p, msg) {
      const box = this.root && this.root.querySelector('[data-cam]');
      if (!box) return;
      if (this.camOn) box.innerHTML = `<span data-cam-msg>${U.esc(msg || 'Pripájam kameru…')}</span><img alt="Kamera tlačiarne" class="${this.camFrames ? '' : 'hidden'}"><div class="cam-actions"><button class="btn sm" data-cam-stop>${FM.icons.stop}Vypnúť</button></div>`;
      else box.innerHTML = `<div><div style="margin-bottom:10px">${U.esc(msg || 'Živý obraz z kamery tlačiarne.')}</div><button class="btn" data-cam-start>${FM.icons.camera}Zapnúť kameru</button></div>`;
    },
    onCamera(id, buf, err) {
      if (!this.camOn || id !== this.camPrinter || !this.root) return;
      const box = this.root.querySelector('[data-cam]');
      if (!box) return;
      if (err) { const m = box.querySelector('[data-cam-msg]'); if (m) m.textContent = err; return; }
      this.camFrames++;
      const url = URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
      const img = box.querySelector('img');
      if (!img) return;
      img.onload = () => { if (this.camUrl && this.camUrl !== url) URL.revokeObjectURL(this.camUrl); this.camUrl = url; };
      img.src = url; img.classList.remove('hidden');
      const m = box.querySelector('[data-cam-msg]'); if (m) m.textContent = '';
    },

    /** Priradí slot AMS cievke (alebo ho uvoľní, keď newId chýba). Zlej cievke zruší aj RFID kód slotu. */
    async assignTray(p, t, unit, trayKey, cur, newId, opts) {
      const manual = !!(opts && opts.manual);
      for (const s of FM.store.spools().filter(x => x.ams && x.ams.printerId === p.id && String(x.ams.unit) === unit && String(x.ams.tray) === String(trayKey))) await FM.store.save('spools', { id: s.id, ams: null });
      // RFID kód slotu patrí zle priradenej cievke – pri ručnom nastavení ostáva (štítok je stále na cievke v slote)
      if (!manual && cur && t.uid && cur.rfid === t.uid && cur.id !== newId) await FM.store.save('spools', { id: cur.id, rfid: '', ams: null });
      if (newId) {
        const now = new Date().toISOString();
        const sig = M.slotSig(t);
        const patch = { id: newId, ams: Object.assign({ printerId: p.id, unit, tray: trayKey, since: now, sig }, manual ? { manual: true, printerSig: sig, ackAt: now } : {}), location: M.slotLabel(unit, trayKey) };
        if (t.uid && !manual) patch.rfid = t.uid;
        await FM.store.save('spools', patch);
      }
      const k = `${unit}|${t.id || trayKey}`;
      const pend = Object.assign({}, p.amsPending || {}), conf = Object.assign({}, p.amsConflict || {});
      if (pend[k] || conf[k]) { delete pend[k]; delete conf[k]; await FM.store.save('printers', { id: p.id, amsPending: pend, amsConflict: conf }); }
      FM.rerender();
    },

    /** Cievka nesedí s tým, čo tlačiareň o slote hlási – opýtať sa a nastaviť slot ručne. */
    confirmManual(p, t, unit, trayKey, cur, id) {
      const sp = FM.store.spool(id);
      if (!sp) return;
      const label = M.slotLabel(unit, trayKey);
      U.modal({
        title: 'Iná cievka, než hlási tlačiareň',
        body: `<div class="row"><div style="width:48px;height:48px">${FM.spoolSvg(t.color, 0.8, { rfid: !!t.uid })}</div><div>Tlačiareň v <b>${U.esc(label)}</b> hlási <b>${U.esc(M.slotText(t))}</b>.</div></div>
          <div class="row" style="margin-top:10px"><div style="width:48px;height:48px">${FM.spoolSvg(sp.colorHex, sp.remaining / (sp.netWeight || 1000))}</div><div>Naozaj je tam <b>${U.esc(sp.code)}</b> ${U.esc(FM.store.spoolLabel(sp))}?</div></div>
          <p class="muted small" style="margin-top:12px">Filamentár potom bude pre tento slot brať tvoju cievku: jej farbu, spotrebu z tlače a zostatok (ten sa z AMS nepreberá).${t.uid ? ' RFID štítok v slote patrí inej cievke, preto sa k slotu sama nepriradí.' : ''} Keď tlačiareň o slote začne hlásiť niečo iné alebo sa znova zapne, dá ti vedieť.</p>`,
        actions: [{ label: 'Zrušiť' }, { label: `Áno, je tam ${sp.code}`, kind: 'primary', onClick: async () => {
          await this.assignTray(p, t, unit, trayKey, cur, id, { manual: true });
          U.toast('Slot nastavený ručne', `${label}: ${sp.code} ${FM.store.spoolLabel(sp)}`, 'good');
          if (cur && cur.id !== id) setTimeout(() => this.offerMove(p, cur, sp), 80);
        } }]
      });
    },

    /** Po zmene zle priradenej cievky ponúkne presun spotreby z jej tlačí na správnu cievku. */
    offerMove(p, from, to) {
      const since = from.ams && from.ams.since ? new Date(from.ams.since).getTime() : null;
      const from14 = Date.now() - 14 * 86400000;
      const when = j => new Date(j.finishedAt || j.date).getTime();
      const grams = j => (j.filaments || []).filter(f => f.spoolId === from.id).reduce((a, f) => a + Number(f.grams || 0) * Math.max(1, Number(j.runs) || 1), 0);
      const jobs = FM.store.jobs().filter(j => j.printerId === p.id && j.status !== 'quote' && j.status !== 'planned' && (j.filaments || []).some(f => f.spoolId === from.id) && when(j) >= (since ? since - 60000 : from14))
        .sort((a, b) => when(b) - when(a));
      if (!jobs.length) return;
      const total = jobs.reduce((a, j) => a + grams(j), 0);
      const toSynced = to && to.rfid && to.syncRemain !== false;
      U.modal({
        title: to ? `Presunúť spotrebu na ${to.code}?` : `Vrátiť spotrebu cievke ${from.code}?`,
        body: `<p>${since ? 'Od priradenia (' + U.esc(U.date(from.ams.since)) + ')' : 'Za posledných 14 dní'} sa cievke <b>${U.esc(from.code)}</b> ${U.esc(FM.store.spoolLabel(from))} pripísalo <b>${U.grams(total)}</b> v ${jobs.length} ${U.plural(jobs.length, 'tlači', 'tlačiach', 'tlačiach')} na tejto tlačiarni.
          ${to ? `Presunúť ich na <b>${U.esc(to.code)}</b> ${U.esc(FM.store.spoolLabel(to))}? ${U.esc(from.code)} dostane odpočítané gramy späť${toSynced ? '' : `, ${U.esc(to.code)} sa odpočítajú`} a náklady v záznamoch sa prepočítajú.` : `Vrátiť gramy späť na ${U.esc(from.code)}? Záznamy ostanú bez cievky, označené na kontrolu.`}</p>
          ${since ? '' : '<p class="muted small">Kedy bola cievka priradená, nie je známe – odznač tlače, ktoré boli naozaj z inej cievky.</p>'}
          ${toSynced ? `<p class="muted small">Zostatok ${U.esc(to.code)} sa berie z AMS, preto sa mu gramy neodpočítajú – presunú sa len záznamy.</p>` : ''}
          <div class="stack tight">${jobs.map(j => `<label class="check"><input type="checkbox" value="${j.id}" checked><span class="grow">${U.esc(j.name || 'Tlač')} <span class="muted small">· ${U.esc(U.date(j.finishedAt || j.date))}</span></span><b>${U.grams(grams(j))}</b></label>`).join('')}</div>`,
        actions: [{ label: 'Nechať tak' }, { label: to ? 'Presunúť' : 'Vrátiť', kind: 'primary', onClick: async el => {
          const ids = U.$$('input[type=checkbox]:checked', el).map(c => c.value);
          if (!ids.length) return;
          const r = await window.api.moveSpoolUsage(from.id, to ? to.id : null, ids);
          if (r && r.ok) U.toast(to ? 'Spotreba presunutá' : 'Spotreba vrátená', `${r.jobs} ${U.plural(r.jobs, 'záznam', 'záznamy', 'záznamov')}${r.grams ? ` · ${U.grams(r.grams)}` : ''}`, 'good');
          else U.toast('Nepodarilo sa', (r && r.message) || '', 'bad');
        } }]
      });
    },

    // ---------- Natlačené hodiny: automaticky alebo ručne zadaný stav ----------
    editHours(p) {
      const H = this.hours(p);
      const man = p.hoursManual;
      const auto = H.source === 'cloud' ? `z Bambu cloudu (${U.fmt(H.cloud, 0)} h)` : `z Histórie Filamentára (${U.fmt(H.history, 0)} h)`;
      U.modal({
        title: `Natlačené hodiny – ${p.name || p.model}`,
        body: `<div class="stack">
          <label class="check"><input type="radio" name="mode" value="auto" ${man ? '' : 'checked'}> Počítať automaticky ${auto}</label>
          <label class="check"><input type="radio" name="mode" value="manual" ${man ? 'checked' : ''}> Zadať aktuálny stav ručne</label>
          <div class="grid2" data-man>
            <label class="field">Natlačené hodiny spolu<div class="input-unit"><input class="input" name="hours" data-num value="${man ? man.hours : Math.round(H.total)}"><span>h</span></div></label>
            <label class="field">Stav k<input class="input" type="datetime-local" name="at" value="${U.esc(toLocalInput(man ? man.at : new Date().toISOString()))}"></label>
          </div>
          <p class="muted small" data-man>Napríklad podľa tlačiarne. Od tohto času sa pripočítajú len nové tlače${M.connectionOf(p) === 'cloud' ? ' z Bambu cloudu' : ' z Histórie'} a práve bežiaca tlač, nič sa nezráta dvakrát.</p>
        </div>`,
        onOpen: el => {
          const sync = () => { const m = el.querySelector('[name=mode]:checked').value === 'manual'; el.querySelectorAll('[data-man]').forEach(x => x.classList.toggle('hidden', !m)); };
          el.querySelectorAll('[name=mode]').forEach(r => r.addEventListener('change', sync)); sync();
        },
        actions: [{ label: 'Zrušiť' }, { label: 'Uložiť', kind: 'primary', onClick: async el => {
          const f = U.formData(el);
          const mode = el.querySelector('[name=mode]:checked').value;
          let hoursManual = null;
          if (mode === 'manual') {
            const at = f.at ? new Date(f.at) : new Date();
            if (!(Number(f.hours) >= 0) || f.hours === '') { U.toast('Zadaj počet hodín', '', 'bad'); return false; }
            hoursManual = { hours: Math.max(0, Number(f.hours)), at: isNaN(at) ? new Date().toISOString() : at.toISOString() };
          }
          await FM.store.save('printers', { id: p.id, hoursManual });
          if (M.connectionOf(p) === 'cloud') window.api.printerRefreshHours(p.id);
          U.toast('Hodiny uložené', hoursManual ? `${U.fmt(hoursManual.hours, 0)} h k ${U.date(hoursManual.at)}` : 'Počítajú sa automaticky', 'good');
          FM.rerender();
        } }]
      });
    },

    // ---------- Priradenie slotu AMS ku cievke ----------
    linkTray(p, key) {
      const [unit, tray] = key.split('|');
      const trayKey = unit === 'ext' ? '254' : tray;
      const st = ui.liveFor(p.id).state;
      const t = unit === 'ext' ? st.vt : ((st.ams.find(u => String(u.id) === unit) || { trays: [] }).trays.find(x => String(x.id) === tray));
      if (!t) return;
      const sub = (t.sub || '').replace(t.type, '').trim();
      const inSlot = s => s.ams && s.ams.printerId === p.id && String(s.ams.unit) === unit && String(s.ams.tray) === String(trayKey);
      const cur = ui.manualFor(p.id, unit, trayKey) || FM.store.spools().find(s => s.status !== 'archived' && ((t.uid && s.rfid === t.uid) || inSlot(s))) || null;
      const pend = (p.amsPending || {})[key];
      const sug = pend && pend.candidates ? pend.candidates.filter(id => FM.store.spool(id)) : [];
      U.modal({
        title: `${unit === 'ext' ? 'Externá cievka' : `${M.slotLabel(unit, trayKey).replace('·', ', slot ')}`}`,
        body: `<div class="row"><div style="width:56px;height:56px">${FM.spoolSvg(t.unknown ? null : t.color, t.remain >= 0 ? t.remain / 100 : 0.8)}</div><div><b>${t.unknown ? 'Neznámy filament' : `${U.esc(t.type)} ${U.esc(sub)}`}</b><div class="muted small">${t.unknown ? 'Tlačiareň o tejto cievke nič nevie – nastav filament na displeji tlačiarne alebo v Bambu Studiu. Priradiť ju môžeš aj ručne.' : `${t.uid ? 'Originálna Bambu cievka (RFID)' : 'Cievka bez RFID'}${t.remain >= 0 ? ' · ' + t.remain + ' %' : ''}`}</div></div></div>
          ${cur ? `<div class="note small">Teraz priradená: <b>${U.esc(cur.code)}</b> ${U.esc(FM.store.spoolLabel(cur))}${cur.ams && cur.ams.since ? ` · od ${U.esc(U.date(cur.ams.since))}` : ''}${cur.ams && cur.ams.manual ? ' · <b>nastavená ručne</b> (tlačiareň hlási to, čo je hore)' : ''}</div>` : ''}
          ${sug.length ? `<div class="note small">Na tento slot v sklade sedí ${sug.length} ${U.plural(sug.length, 'cievka', 'cievky', 'cievok')} – sú navrchu zoznamu.</div>` : ''}
          ${pend && pend.reason === 'new' && !cur ? '<div class="note small">Túto cievku v sklade nemáš – pridaj ju ako novú, údaje sa vyplnia z AMS.</div>' : ''}
          <label class="field">${cur ? 'Zmeniť na' : 'Priradiť cievku zo skladu'}${ui.spoolPicker(cur ? cur.id : '', { name: 'spool', placeholder: 'Vyber cievku…', suggested: sug })}</label>
          <p class="muted small">Alebo ju pridaj ako novú${t.unknown ? '' : ' – údaje sa vyplnia z AMS'}.</p>`,
        actions: [
          { label: 'Pridať ako novú', left: true, icon: 'plus', onClick: () => {
            const preset = {
              brand: t.uid ? 'Bambu Lab' : '', material: M.materialBase(t.type), subtype: sub, colorHex: t.color || '#999999', colorName: U.colorName(t.color || '#999999'),
              netWeight: t.weight || 1000, remaining: t.remain >= 0 ? Math.round(t.remain / 100 * (t.weight || 1000)) : (t.weight || 1000),
              rfid: t.uid || '', tareWeight: t.uid ? 250 : 230, ams: { printerId: p.id, unit, tray: trayKey, since: new Date().toISOString(), sig: M.slotSig(t) }, location: M.slotLabel(unit, trayKey)
            };
            // originálna Bambu cievka: oficiálny rad, názov a kód farby z knižnice
            const m = t.uid ? FM.library.matchTray(t, FM.store.library()) : null;
            if (m) {
              Object.assign(preset, { material: m.line.material, subtype: m.line.subtype, diameter: m.line.diameter });
              if (m.color) Object.assign(preset, { colorName: m.color.name, colorCode: m.color.code, colors: m.color.hexes || null });
            }
            setTimeout(() => FM.views.inventory.edit(null, preset), 50);
          } },
          ...(cur ? [{ label: 'Zrušiť priradenie', left: true, icon: 'x', onClick: async () => {
            await this.assignTray(p, t, unit, trayKey, cur, null);
            U.toast('Priradenie zrušené', `${cur.code} už nie je v ${M.slotLabel(unit, trayKey)}.`, 'good');
            setTimeout(() => this.offerMove(p, cur, null), 80);
          } }] : []),
          { label: 'Zrušiť' },
          { label: cur ? 'Uložiť' : 'Priradiť', kind: 'primary', onClick: async el => {
            const id = el.querySelector('[name=spool]').value;
            if (!id) return false;
            if (cur && id === cur.id) return;
            // cievka nesedí s tým, čo hlási tlačiareň (iná farba, materiál alebo RFID inej cievky) – opýtať sa
            if (!t.empty && !M.slotMatchesSpool(t, FM.store.spool(id))) { setTimeout(() => this.confirmManual(p, t, unit, trayKey, cur, id), 80); return; }
            await this.assignTray(p, t, unit, trayKey, cur, id);
            U.toast(cur ? 'Cievka zmenená' : 'Cievka priradená', 'Spotreba z tohto slotu sa bude odpočítavať z nej.', 'good');
            if (cur) setTimeout(() => this.offerMove(p, cur, FM.store.spool(id)), 80);
          } }
        ]
      });
    },

    // ---------- Bambu účet ----------
    account() {
      const acc = FM.state.data.cloud || {};
      const m = U.modal({ title: 'Bambu účet', wide: true, body: '<div data-acc class="stack" style="padding-bottom:14px"></div>', actions: [], onClose: () => FM.rerender() });
      m.el.querySelector('.modal-foot').remove();
      const box = m.el.querySelector('[data-acc]');
      let step = acc.loggedIn ? 'devices' : 'login';
      let info = '';
      let email = acc.email || '';
      let region = acc.region || 'global';
      const msg = (text, tone) => { const e = box.querySelector('[data-msg]'); if (e) { e.textContent = text || ''; e.style.color = tone === 'bad' ? 'var(--bad)' : tone === 'good' ? 'var(--good)' : 'var(--ink-3)'; } };
      const busy = on => box.querySelectorAll('button, input, select').forEach(x => { x.disabled = on; });
      const handle = async (promise) => {
        busy(true); msg('Komunikujem s Bambu Lab…');
        let r;
        try { r = await promise; } catch (e) { r = { status: 'error', message: e.message }; }
        busy(false);
        if (r.status === 'ok') { U.toast('Prihlásené do Bambu účtu', email || '', 'good'); const d = await window.api.getData(); FM.state.data = d.data; step = 'devices'; render(); }
        else if (r.status === 'code' || r.status === 'tfa') { step = r.status; info = r.message; render(); }
        else if (r.status === 'cancel') msg(r.message);
        else msg(r.message || 'Prihlásenie zlyhalo.', 'bad');
      };

      const render = () => {
        if (step === 'login') {
          box.innerHTML = `<div class="note info">Aplikácia sa pripojí tak ako Bambu Studio. Na tlačiarni nič neprepínaš a Bambu Handy funguje ďalej. Uvidíš stav tlače a AMS a každá tlač sa zapíše do histórie aj so spotrebou filamentu. Ovládanie a kameru Bambu Lab cez účet iným aplikáciám nepovoľuje.</div>
            <div class="grid3">
              <label class="field">E-mail<input class="input" name="email" type="email" value="${U.esc(email)}" autocomplete="username"></label>
              <label class="field">Heslo<input class="input" name="password" type="password" autocomplete="current-password"></label>
              <label class="field">Región účtu<select class="input" name="region"><option value="global" ${region !== 'china' ? 'selected' : ''}>Svet (Európa, Amerika…)</option><option value="china" ${region === 'china' ? 'selected' : ''}>Čína</option></select></label>
            </div>
            <div class="row"><button class="btn primary" data-login>${FM.icons.user}Prihlásiť sa</button><span class="small" data-msg></span></div>
            <p class="muted small">Heslo ide iba do Bambu Lab a aplikácia si ho neukladá. Uloží si len prihlasovací token, zašifrovaný systémom počítača.</p>
            <details class="more"><summary>${FM.icons.chevron}Iné spôsoby prihlásenia</summary><div class="more-body stack">
              <p class="small">Ak si sa do Bambu Lab registroval cez Google alebo Apple, prihlás sa cez web. Druhá možnosť je nastaviť si heslo v Bambu Handy (profil → Zabezpečenie účtu → Zmeniť heslo).</p>
              <div><button class="btn" data-web>${FM.icons.external}Prihlásiť sa cez web Bambu Lab</button></div>
              <label class="field">Prihlasovací token (pre pokročilých)<div class="row"><input class="input" name="token" placeholder="vlož token z bambulab.com"><button class="btn" data-token>Použiť</button></div></label>
            </div></details>`;
          const read = () => { email = box.querySelector('[name=email]').value.trim(); region = box.querySelector('[name=region]').value; return box.querySelector('[name=password]').value; };
          const go = () => { const pw = read(); if (!email || !pw) { msg('Zadaj e-mail aj heslo.', 'bad'); return; } handle(window.api.cloudLogin(email, pw, region)); };
          box.querySelector('[data-login]').addEventListener('click', go);
          box.querySelector('[name=password]').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
          box.querySelector('[data-web]').addEventListener('click', () => { read(); msg('Prihlás sa v otvorenom okne Bambu Lab…'); handle(window.api.cloudWeb(region)); });
          box.querySelector('[data-token]').addEventListener('click', () => { read(); const t = box.querySelector('[name=token]').value.trim(); if (t) handle(window.api.cloudToken(t, region)); });
          setTimeout(() => box.querySelector(email ? '[name=password]' : '[name=email]').focus(), 30);
        } else if (step === 'code' || step === 'tfa') {
          box.innerHTML = `<p>${U.esc(info)}</p>
            <label class="field" style="max-width:260px">${step === 'tfa' ? 'Kód z autentifikátora' : 'Overovací kód z e-mailu'}<input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" style="font-size:22px;letter-spacing:.2em"></label>
            <div class="row"><button class="btn primary" data-verify>${FM.icons.check}Overiť</button>${step === 'code' ? '<button class="btn" data-again>Poslať kód znova</button>' : ''}<button class="btn ghost" data-back>Späť</button><span class="small" data-msg></span></div>
            ${step === 'code' ? '<p class="muted small">Kód príde z adresy Bambu Lab do pár minút. Ak ho nevidíš, pozri priečinok so spamom.</p>' : ''}`;
          const verify = () => { const c = box.querySelector('[name=code]').value.trim(); if (!c) return; handle(step === 'tfa' ? window.api.cloudTfa(c) : window.api.cloudCode(c)); };
          box.querySelector('[data-verify]').addEventListener('click', verify);
          box.querySelector('[name=code]').addEventListener('keydown', e => { if (e.key === 'Enter') verify(); });
          box.querySelector('[data-back]').addEventListener('click', () => { step = 'login'; render(); });
          const again = box.querySelector('[data-again]'); if (again) again.addEventListener('click', () => { step = 'login'; render(); msg('Zadaj heslo znova a pošle sa nový kód.'); });
          setTimeout(() => box.querySelector('[name=code]').focus(), 30);
        } else {
          const a = FM.state.data.cloud || {};
          box.innerHTML = `<div class="split"><div>Prihlásený ako <b>${U.esc(a.email || 'Bambu účet')}</b>${a.expiresAt ? `<div class="muted small">Prihlásenie platí do ${U.date(a.expiresAt)}, potom sa prihlás znova.</div>` : ''}</div><button class="btn danger" data-logout>Odhlásiť</button></div>
            <h3>Tlačiarne v tomto účte</h3><div data-devs class="stack tight"><p class="muted">Načítavam tlačiarne…</p></div>
            <p class="muted small">Cez Bambu účet aplikácia tlačiareň iba sleduje: stav, teploty, AMS a záznam tlačí so spotrebou. Ovládanie a kameru Bambu Lab cez cloud iným aplikáciám nepovoľuje. Na tie treba pripojenie priamo v sieti.</p>`;
          box.querySelector('[data-logout]').addEventListener('click', async () => {
            if (!(await U.confirm('Odhlásiť sa z Bambu účtu? Tlačiarne pripojené cez účet sa odpoja.', { okLabel: 'Odhlásiť' }))) return;
            await window.api.cloudLogout(); const d = await window.api.getData(); FM.state.data = d.data; step = 'login'; render();
          });
          loadDevices();
        }
      };

      const loadDevices = async () => {
        const list = box.querySelector('[data-devs]');
        const r = await window.api.cloudDevices();
        if (!list.isConnected) return;
        if (r.status !== 'ok') { list.innerHTML = `<div class="note bad">${U.esc(r.message || 'Tlačiarne sa nepodarilo načítať.')}</div>`; return; }
        if (!r.devices.length) { list.innerHTML = '<p class="muted">V tomto účte nie je priradená žiadna tlačiareň.</p>'; return; }
        list.innerHTML = r.devices.map((d, i) => {
          const existing = FM.store.printers().find(p => p.serial && p.serial === d.serial);
          const viaCloud = existing && M.connectionOf(existing) === 'cloud';
          return `<div class="printer-row" style="cursor:default;grid-template-columns:56px 1fr auto">
            ${FM.printerSvg(d.model, { gcodeState: 'IDLE' }, { ams: false })}
            <div><div style="font-weight:700">${U.esc(d.name || d.model)}</div><div class="row small muted" style="gap:8px"><span>Bambu Lab ${U.esc(d.product || d.model)}</span><span>${U.esc(d.serial)}</span><span class="badge ${d.online ? 'good' : ''}">${d.online ? 'online' : 'offline'}</span></div></div>
            <div>${viaCloud ? '<span class="badge accent">Pridaná</span>' : existing ? `<button class="btn sm" data-switch="${i}">${FM.icons.cloud}Pripojiť cez účet</button>` : `<button class="btn sm primary" data-add="${i}">${FM.icons.plus}Pridať</button>`}</div>
          </div>`;
        }).join('');
        list.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', async () => {
          const d = r.devices[Number(b.dataset.add)];
          const pr = M.defaultPrinter(d.model);
          const saved = await FM.store.save('printers', Object.assign(pr, { name: d.name || d.model, serial: d.serial, accessCode: d.accessCode || '', connection: 'cloud', connect: true }));
          this.selected = saved.id;
          U.toast('Tlačiareň pridaná', `${saved.name} · pripájam cez Bambu účet`, 'good');
          loadDevices();
        }));
        list.querySelectorAll('[data-switch]').forEach(b => b.addEventListener('click', async () => {
          const d = r.devices[Number(b.dataset.switch)];
          const existing = FM.store.printers().find(p => p.serial === d.serial);
          await FM.store.save('printers', { id: existing.id, connection: 'cloud', connect: true, accessCode: existing.accessCode || d.accessCode || '' });
          U.toast('Prepnuté na Bambu účet', existing.name || existing.model, 'good');
          loadDevices();
        }));
      };
      render();
    },

    // ---------- Formulár tlačiarne ----------
    edit(printer) {
      const isNew = !printer;
      const p = Object.assign(M.defaultPrinter('P1S'), printer || {});
      p.plug = Object.assign({ type: 'none', ip: '' }, p.plug || {});
      p.powerOverride = p.powerOverride || {};
      const prof = M.modelProfile(p.model);
      const acc = FM.state.data.cloud || {};
      const conn = isNew ? 'cloud' : M.connectionOf(p);
      U.modal({
        title: isNew ? 'Nová tlačiareň' : `Upraviť ${p.name || p.model}`, wide: true,
        body: `<div class="grid3">
            <label class="field">Názov<input class="input" name="name" value="${U.esc(p.name)}" placeholder="napr. Dielňa"></label>
            <label class="field">Model<select class="input" name="model">${ui.modelOptions(p.model)}</select></label>
            <label class="field">AMS<div class="row"><select class="input" name="amsType">${Object.keys(M.AMS_TYPES).map(k => `<option value="${k}" ${p.amsType === k ? 'selected' : ''}>${M.AMS_TYPES[k].label}</option>`).join('')}</select><input class="input" name="amsCount" data-num value="${p.amsCount || 1}" style="width:64px" aria-label="Počet AMS"></div></label>
          </div>
          <h3>Pripojenie</h3>
          <label class="field">Spôsob pripojenia<select class="input" name="connection">
            <option value="cloud" ${conn === 'cloud' ? 'selected' : ''}>Cez Bambu účet, ako Bambu Studio (sledovanie stavu, bez kamery a ovládania)</option>
            <option value="lan" ${conn === 'lan' ? 'selected' : ''}>Priamo v sieti, LAN Only + Developer Mode (aj kamera a ovládanie)</option>
            <option value="none" ${conn === 'none' ? 'selected' : ''}>Bez pripojenia (len na výpočet nákladov)</option></select></label>
          <div class="note info row" data-show="cloud">${acc.loggedIn ? `<span class="grow">Prihlásený do Bambu účtu ako <b>${U.esc(acc.email || '')}</b>. Tlačiarne z účtu pridáš aj naraz cez tlačidlo Bambu účet.</span>` : `<span class="grow"><b>Nie si prihlásený do Bambu účtu.</b> Prihlás sa tým istým účtom ako v Bambu Studiu.</span><button type="button" class="btn sm primary" data-acc-login>${FM.icons.user}Prihlásiť sa</button>`}</div>
          <div class="grid3">
            <label class="field" data-show="lan">IP adresa<input class="input" name="ip" value="${U.esc(p.ip)}" placeholder="192.168.1.50"></label>
            <label class="field" data-show="lan cloud">Sériové číslo<input class="input" name="serial" value="${U.esc(p.serial)}" placeholder="01P00C…"></label>
            <label class="field" data-show="lan">Prístupový kód (Access Code)<div class="row"><input class="input" type="password" name="accessCode" value="${U.esc(p.accessCode)}" autocomplete="off"><button type="button" class="btn icon" data-show-code aria-label="Zobraziť kód">${FM.icons.search}</button></div></label>
            <label class="field" data-show="lan">Kamera<select class="input" name="cameraMode">${[['auto', 'Automaticky podľa modelu'], ['jpeg6000', 'JPEG stream (A1, P1)'], ['rtsps322', 'RTSPS cez ffmpeg (X1, P2S, H2)'], ['none', 'Bez kamery']].map(([k, l]) => `<option value="${k}" ${p.cameraMode === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="check span2" data-show="lan cloud" style="align-self:end;padding-bottom:8px"><input type="checkbox" name="connect" ${p.connect || isNew ? 'checked' : ''}> Pripájať automaticky a zaznamenávať tlače</label>
          </div>
          <div class="row" data-show="lan cloud"><button type="button" class="btn" data-test>${FM.icons.wifi}Otestovať pripojenie</button><span class="small" data-test-res></span></div>
          <div data-show="lan">${guide(false)}</div>
          <h3>Náklady</h3>
          <div class="grid4">
            <label class="field">Kúpna cena<div class="input-unit"><input class="input" name="purchasePrice" data-num value="${p.purchasePrice}"><span>${U.currency()}</span></div></label>
            <label class="field">Vylepšenia a AMS<div class="input-unit"><input class="input" name="upgradesPrice" data-num value="${p.upgradesPrice || ''}" placeholder="0"><span>${U.currency()}</span></div></label>
            <label class="field">Životnosť<div class="input-unit"><input class="input" name="lifetimeHours" data-num value="${p.lifetimeHours}"><span>h</span></div></label>
            <label class="field">Údržba<div class="input-unit"><input class="input" name="maintenancePerHour" data-num value="${p.maintenancePerHour}"><span>${U.currency()}/h</span></div><span class="hint">trysky, podložky, mazivo</span></label>
            <label class="field">Natlačené hodiny spolu<div class="input-unit"><input class="input" name="hoursManualTotal" data-num value="${p.hoursManual ? p.hoursManual.hours : ''}" placeholder="automaticky"><span>h</span></div><span class="hint">${p.hoursManual ? `Zadané ${U.esc(U.date(p.hoursManual.at))}, odvtedy sa pripočítavajú nové tlače. Prázdne = automaticky.` : 'Stav, napr. z tlačiarne. Odvtedy sa pripočítajú len nové tlače. Prázdne = automaticky.'}</span></label>
            <label class="field">Ručne pripočítať hodiny<div class="input-unit"><input class="input" name="hoursOffset" data-num value="${p.hoursOffset || ''}" placeholder="0"><span>h</span></div><span class="hint">Pri automatickom výpočte: tlače, ktoré nie sú v Bambu cloude (napr. z SD karty), alebo oprava.</span></label>
            ${['PLA', 'PETG', 'ABS', 'PC'].map(c => `<label class="field">Príkon ${c}<div class="input-unit"><input class="input" name="powerOverride.${c}" data-num value="${p.powerOverride[c] || ''}" placeholder="${Math.round(prof.power[c] || (prof.power.PLA * ({ PETG: 1, ABS: 1.45, PC: 1.4 }[c] || 1)))}" data-pw="${c}"><span>W</span></div></label>`).join('')}
          </div>
          <p class="muted small" data-pw-note>Priemerný príkon počas tlače podľa Bambu Lab Wiki${prof.estimated ? ' – pre tento model ho výrobca nezverejnil, ide o odhad' : ''}. Ak meriaš zásuvkou, prepíš ho vlastnými číslami.</p>
          <h3>Smart zásuvka na meranie spotreby</h3>
          <div class="grid3">
            <label class="field">Typ<select class="input" name="plug.type">${[['none', 'Žiadna'], ['shelly2', 'Shelly Plus / Gen2 / Gen3'], ['shelly1', 'Shelly Plug S (Gen1)'], ['tasmota', 'Tasmota']].map(([k, l]) => `<option value="${k}" ${p.plug.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="field">IP adresa zásuvky<input class="input" name="plug.ip" value="${U.esc(p.plug.ip)}" placeholder="192.168.1.60"></label>
            <div class="field" style="justify-content:flex-end"><button type="button" class="btn" data-plug-test>${FM.icons.plug}Prečítať zásuvku</button></div>
          </div>
          <span class="small" data-plug-res></span>
          <label class="field">Poznámka<input class="input" name="notes" value="${U.esc(p.notes || '')}"></label>`,
        onOpen: el => {
          const connSel = el.querySelector('[name=connection]');
          const toggle = () => el.querySelectorAll('[data-show]').forEach(x => x.classList.toggle('hidden', !x.dataset.show.split(' ').includes(connSel.value)));
          connSel.addEventListener('change', toggle); toggle();
          const al = el.querySelector('[data-acc-login]'); if (al) al.addEventListener('click', () => this.account());
          const model = el.querySelector('[name=model]');
          model.addEventListener('change', () => {
            const pr = M.modelProfile(model.value);
            if (isNew) { el.querySelector('[name=purchasePrice]').value = pr.price; el.querySelector('[name=lifetimeHours]').value = pr.lifetimeHours; el.querySelector('[name=amsType]').value = pr.ams || (pr.kind === 'open' ? 'AMS lite' : 'AMS'); }
            el.querySelectorAll('[data-pw]').forEach(i => { const c = i.dataset.pw; i.placeholder = Math.round(pr.power[c] || pr.power.PLA * ({ PETG: 1, ABS: 1.45, PC: 1.4 }[c] || 1)); });
            el.querySelector('[data-pw-note]').textContent = `Priemerný príkon počas tlače podľa Bambu Lab Wiki${pr.estimated ? ' – pre tento model ho výrobca nezverejnil, ide o odhad' : ''}. Ak meriaš zásuvkou, prepíš ho vlastnými číslami.`;
            if (!el.querySelector('[name=name]').value) el.querySelector('[name=name]').placeholder = model.value;
          });
          el.querySelector('[data-show-code]').addEventListener('click', () => { const i = el.querySelector('[name=accessCode]'); i.type = i.type === 'password' ? 'text' : 'password'; });
          el.querySelector('[data-test]').addEventListener('click', async () => {
            const f = U.formData(el); const res = el.querySelector('[data-test-res]');
            res.textContent = 'Skúšam sa pripojiť…'; res.style.color = '';
            const r = await window.api.printerTest({ connection: f.connection, ip: f.ip.trim(), serial: f.serial.trim(), accessCode: f.accessCode.trim(), model: f.model });
            res.textContent = r.message; res.style.color = r.ok ? 'var(--good)' : 'var(--bad)';
          });
          el.querySelector('[data-plug-test]').addEventListener('click', async () => {
            const f = U.formData(el); const res = el.querySelector('[data-plug-res]');
            res.textContent = 'Čítam zásuvku…';
            const r = await window.api.plugRead(f.plug);
            res.textContent = r.ok ? `Funguje: teraz ${U.fmt(r.powerW, 1)} W, počítadlo ${U.fmt(r.totalKWh, 2)} kWh.` : (r.message || 'Zásuvka neodpovedá.');
            res.style.color = r.ok ? 'var(--good)' : 'var(--bad)';
          });
        },
        actions: [
          ...(isNew ? [] : [{ label: 'Odstrániť', kind: 'danger', left: true, onClick: async () => {
            if (!(await U.confirm(`Odstrániť tlačiareň ${p.name || p.model}? Záznamy v histórii zostanú.`, { danger: true, okLabel: 'Odstrániť' }))) return false;
            await FM.store.remove('printers', p.id); this.selected = null; U.toast('Tlačiareň odstránená'); FM.rerender();
          } }]),
          { label: 'Zrušiť' },
          { label: isNew ? 'Pridať tlačiareň' : 'Uložiť', kind: 'primary', onClick: async el => {
            const f = U.formData(el);
            ['ip', 'serial', 'accessCode'].forEach(k => { f[k] = String(f[k] || '').trim(); });
            if (!f.name) f.name = f.model;
            Object.keys(f.powerOverride).forEach(k => { if (!f.powerOverride[k]) delete f.powerOverride[k]; });
            if (f.connection === 'none') f.connect = false;
            const mt = f.hoursManualTotal; delete f.hoursManualTotal;
            const prevMan = printer && printer.hoursManual;
            if (mt === '' || mt === null || mt === undefined) f.hoursManual = null;
            else if (!prevMan || Number(prevMan.hours) !== Number(mt)) f.hoursManual = { hours: Math.max(0, Number(mt)), at: new Date().toISOString() };
            if (f.connection === 'lan' && f.connect && (!f.ip || !f.serial || !f.accessCode)) { U.toast('Chýbajú údaje na pripojenie', 'Na pripojenie v sieti treba IP adresu, sériové číslo aj prístupový kód.', 'bad'); return false; }
            if (f.connection === 'cloud' && f.connect && !f.serial) { U.toast('Chýba sériové číslo', 'Sériové číslo nájdeš v okne Bambu účet alebo na displeji tlačiarne.', 'bad'); return false; }
            const saved = await FM.store.save('printers', Object.assign({}, printer || {}, f));
            if (f.hoursManual && M.connectionOf(saved) === 'cloud') window.api.printerRefreshHours(saved.id);
            this.selected = saved.id;
            U.toast(isNew ? 'Tlačiareň pridaná' : 'Tlačiareň uložená', saved.connect ? 'Pripájam sa…' : '', 'good');
            FM.go('printers', { id: saved.id });
          } }
        ]
      });
    }
  };

  function guide(open) {
    return `<details class="more" ${open ? 'open' : ''}><summary>${FM.icons.chevron}Ktoré pripojenie zvoliť a kde nájdem údaje</summary>
      <div class="more-body note">
        <p><b>Cez Bambu účet</b> je najjednoduchšie: funguje tak ako Bambu Studio cez Wi-Fi a na tlačiarni nič nemeníš. Prihlásiš sa e-mailom a heslom k Bambu Lab a tlačiarne sa načítajú samé. Aplikácia ich tak môže iba sledovať, bez kamery a ovládania.</p>
        <p><b>Priamo v sieti</b> funguje aj kamera, pozastavenie a svetlo. Tlačiareň však musí byť v režime <b>LAN Only Mode</b> so zapnutým <b>Developer Mode</b> a vtedy nefunguje Bambu Handy ani cloud. Potrebuješ:</p>
        <ul>
          <li><b>IP adresu</b> a <b>prístupový kód (Access Code)</b> z nastavení siete / WLAN na displeji tlačiarne,</li>
          <li><b>sériové číslo</b> z informácií o zariadení alebo z Bambu Studia,</li>
          <li>v routeri ideálne pevnú IP adresu pre tlačiareň.</li>
        </ul>
        <div class="row section-gap"><button type="button" class="btn sm" data-wiki>${FM.icons.external}Developer Mode na Bambu Lab Wiki</button></div>
      </div></details>`;
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-wiki]')) window.api.openExternal('https://wiki.bambulab.com/en/knowledge-sharing/enable-developer-mode'); });
})();
