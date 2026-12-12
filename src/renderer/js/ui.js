/* Filamentár – zdieľané časti rozhrania */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models;
  const ui = FM.ui = {};
  FM.views = FM.views || {};

  // Živé aktualizácie nesmú prepísať tlačidlo, na ktoré práve klikáš.
  const pending = new Set();
  let pointerDown = false;
  window.addEventListener('pointerdown', () => { pointerDown = true; }, true);
  window.addEventListener('pointerup', () => {
    pointerDown = false;
    setTimeout(() => { pending.forEach(el => { if (el.isConnected && el._pending !== undefined) { el.innerHTML = el._pending; el._html = el._pending; } delete el._pending; }); pending.clear(); }, 250);
  }, true);
  ui.setHtml = (el, html) => {
    if (!el || el._html === html) return;
    if (pointerDown) { el._pending = html; pending.add(el); return; }
    el.innerHTML = html; el._html = html;
  };

  ui.liveFor = id => FM.state.live[id] || { status: 'disconnected', state: { gcodeState: 'UNKNOWN', ams: [] } };

  ui.printerStatus = (p, snap) => {
    snap = snap || ui.liveFor(p.id);
    const st = snap.state || {};
    if (!p.connect && snap.status !== 'connected') return { text: M.connectionOf(p) === 'none' ? 'Bez pripojenia' : 'Nepripojená', tone: '', dot: '' };
    if (snap.status === 'connecting') return { text: 'Pripájam…', tone: 'warn', dot: 'connecting' };
    if (snap.status === 'error' || snap.status === 'offline') return { text: snap.status === 'offline' ? 'Offline' : 'Chyba pripojenia', tone: 'bad', dot: 'error', detail: snap.error };
    if (snap.status !== 'connected') return { text: 'Nepripojená', tone: '', dot: '' };
    const label = M.STATE_LABELS[st.gcodeState] || st.gcodeState;
    const tone = st.gcodeState === 'RUNNING' ? 'accent' : st.gcodeState === 'FAILED' ? 'bad' : st.gcodeState === 'PAUSE' ? 'warn' : st.gcodeState === 'FINISH' ? 'good' : '';
    return { text: label, tone, dot: 'connected' };
  };

  ui.activeColor = st => {
    if (!st || !st.ams) return null;
    const now = st.trayNow;
    for (const u of st.ams) for (const t of u.trays) {
      const g = Number(u.id) * 4 + Number(t.id);
      if (String(g) === String(now) && t.color) return t.color;
    }
    if (now === '254' && st.vt && st.vt.color) return st.vt.color;
    return null;
  };

  ui.svgFor = (p, snap, opts) => {
    snap = snap || ui.liveFor(p.id);
    const st = Object.assign({}, snap.state || {});
    if (snap.status !== 'connected') { st.gcodeState = 'IDLE'; }
    st.color = ui.activeColor(st) || (opts && opts.color) || '#2FA84F';
    return FM.printerSvg(p.model, st, { amsType: p.amsType });
  };

  ui.svgSignature = (p, snap) => {
    const st = (snap && snap.state) || {};
    return [snap && snap.status, st.gcodeState, Math.floor((st.percent || 0)), st.layer, st.light, st.trayNow,
      (st.ams || []).map(u => u.trays.map(t => (t.color || '') + (t.remain || '')).join(',')).join('|'), p.model, p.amsType].join(';');
  };

  ui.printerCard = (p, opts) => {
    opts = opts || {};
    const snap = ui.liveFor(p.id);
    const st = snap.state || {};
    const s = ui.printerStatus(p, snap);
    const printing = snap.status === 'connected' && ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState);
    const done = snap.status === 'connected' && ['FINISH', 'FAILED'].includes(st.gcodeState);
    const eta = printing && st.remainingMin ? new Date(Date.now() + st.remainingMin * 60000) : null;
    return `<button class="printer-card ${opts.selected ? 'selected' : ''}" data-printer="${p.id}">
      <div class="printer-stage" data-svg="${p.id}" data-sig="${U.esc(ui.svgSignature(p, snap))}">
        <span class="badge ${s.tone} stage-tag"><span class="status-dot ${s.dot}"></span>${U.esc(s.text)}</span>
        ${st.light === 'on' && snap.status === 'connected' ? `<span class="badge stage-tag2">${FM.icons.bulb}Svetlo</span>` : ''}
        ${ui.svgFor(p, snap)}
      </div>
      <div class="printer-info" data-info="${p.id}">${ui.printerInfo(p, snap, printing, done, eta)}</div>
    </button>`;
  };

  ui.printerInfo = (p, snap, printing, done, eta) => {
    const st = snap.state || {};
    if (printing === undefined) {
      printing = snap.status === 'connected' && ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState);
      done = snap.status === 'connected' && ['FINISH', 'FAILED'].includes(st.gcodeState);
      eta = printing && st.remainingMin ? new Date(Date.now() + st.remainingMin * 60000) : null;
    }
    const s = ui.printerStatus(p, snap);
    const head = `<div class="split"><h3>${U.esc(p.name || p.model)}</h3><span class="muted small">${U.esc(p.model)}</span></div>`;
    if (printing) {
      const lj = ui.liveJob(p);
      return `${head}<div class="job" title="${U.esc(st.subtaskName)}">${U.esc(st.subtaskName || 'Tlač')}${lj && lj.slice ? `<span class="muted small" style="font-weight:500"> · ${U.grams(lj.slice.weightG)} · ${U.money(lj.cost.cost)}</span>` : ''}</div>
        <div class="progress ${st.gcodeState === 'PAUSE' ? 'warn' : ''}"><i style="width:${st.percent || 0}%"></i></div>
        <div class="split small"><span class="nowrap"><b>${st.percent || 0} %</b> · vrstva ${st.layer || 0}/${st.totalLayers || '?'}</span><span class="muted nowrap" title="${eta ? 'Hotovo o ' + U.time(eta) : ''}">${st.remainingMin ? U.duration(st.remainingMin) + (eta ? ' · do ' + U.time(eta) : '') : ''}</span></div>
        ${ui.temps(st)}`;
    }
    if (done) {
      return `${head}<div class="job">${U.esc(st.subtaskName || '')}</div><div class="progress ${st.gcodeState === 'FAILED' ? 'bad' : 'good'}"><i style="width:${st.gcodeState === 'FAILED' ? st.percent || 0 : 100}%"></i></div>${ui.temps(st)}`;
    }
    if (snap.status === 'connected') return `${head}<div class="muted small">Pripravená na tlač.</div>${ui.temps(st)}`;
    return `${head}<div class="muted small">${U.esc(s.detail || (M.connectionOf(p) === 'none' ? 'Pripoj ju cez Bambu účet alebo priamo v sieti a uvidíš tu priebeh tlače.' : 'Živý stav sa zobrazí po pripojení.'))}</div>`;
  };

  /** Priradenie filamentu zo slicera ku cievke (podľa slotu AMS, RFID alebo farby). */
  ui.matchSliceSpool = (p, f, st) => {
    const spools = FM.store.spools().filter(s => s.status !== 'archived');
    if (f.unit !== undefined && f.unit !== null && f.tray !== undefined && f.tray !== null) {
      const sp = spools.find(s => s.ams && s.ams.printerId === p.id && String(s.ams.unit) === String(f.unit) && String(s.ams.tray) === String(f.tray));
      if (sp) return sp;
      const unit = (st.ams || []).find(u => String(u.id) === String(f.unit));
      const tray = unit && unit.trays.find(t => String(t.id) === String(f.tray));
      if (tray && tray.uid) { const r = spools.find(s => s.rfid === tray.uid); if (r) return r; }
    }
    const base = M.materialBase(f.type);
    const dist = (a, b) => { const x = U.hexToRgb(a), y = U.hexToRgb(b); return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2); };
    let best = null;
    spools.filter(s => M.materialBase(s.material) === base && s.status !== 'empty').forEach(s => {
      const d = dist(s.colorHex, f.color) - (s.ams && s.ams.printerId === p.id ? 25 : 0);
      if (!best || d < best.d) best = { s, d };
    });
    return best && best.d < 70 ? best.s : null;
  };

  /** Čo sa práve tlačí: názov, časy, filament podľa slicera a odhad nákladov. */
  ui.liveJob = p => {
    const snap = ui.liveFor(p.id);
    const st = snap.state || {};
    const act = FM.state.active[p.id];
    const printing = snap.status === 'connected' && ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState);
    if (!act && !printing) return null;
    const slice = act && act.slice;
    const filaments = slice ? slice.filaments.map(f => Object.assign({}, f, { spool: ui.matchSliceSpool(p, f, st) })) : [];
    let cost = null;
    if (slice) {
      const elapsedMin = act.startedAt ? (Date.now() - act.startedAt) / 60000 : 0;
      cost = FM.store.compute({
        printerId: p.id, timeMin: slice.timeS ? slice.timeS / 60 : elapsedMin + (st.remainingMin || 0), startAt: act.startedAt ? new Date(act.startedAt).toISOString() : null,
        filaments: filaments.map(f => ({ spoolId: f.spool ? f.spool.id : '', material: f.type, colorHex: f.color, grams: f.usedG })),
        quantity: 1, runs: 1, prepMin: 0, postMin: 0, extras: []
      });
    }
    return { act, slice, filaments, cost, printing, st, thumb: FM.state.thumbs[p.id] && act && FM.state.thumbs[p.id].key === act.key ? FM.state.thumbs[p.id].url : null };
  };

  ui.jobNowHtml = p => {
    const j = ui.liveJob(p);
    if (!j) return '';
    const st = j.st, act = j.act || {};
    const facts = [];
    if (act.startedAt) facts.push(`začiatok ${U.time(act.startedAt)}`);
    if (j.slice && j.slice.timeS) facts.push(`podľa slicera ${U.duration(j.slice.timeS / 60)}`);
    if (j.printing && st.remainingMin) facts.push(`zostáva ${U.duration(st.remainingMin)}`);
    const src = j.slice ? (j.slice.source === 'cloud' ? 'z Bambu cloudu' : 'zo súboru v tlačiarni') : '';
    let fil;
    if (j.slice) {
      fil = `<div class="kv" style="margin-top:10px">${j.filaments.map(f => `<span class="k row" style="gap:6px"><span class="dot" style="background:${U.esc(f.color)}"></span>${U.esc(f.spool ? FM.store.spoolLabel(f.spool) + ' (' + f.spool.code + ')' : f.type + ' – bez priradenej cievky')}</span><span class="v">${U.grams(f.usedG)}</span>`).join('')}
        <span class="k"><b>Spolu filament</b> <span class="muted small">${src}</span></span><span class="v">${U.grams(j.slice.weightG)}</span>
        <span class="k"><b>Odhad nákladov tejto tlače</b></span><span class="v" style="color:var(--accent)">${U.money(j.cost.cost)}</span></div>`;
    } else {
      const state = act.sliceState;
      const viaCloud = M.connectionOf(p) === 'cloud';
      fil = state === 'missing' || state === 'error'
        ? `<div class="row small" style="margin-top:8px"><span class="muted grow">Spotrebu filamentu sa nepodarilo zistiť${viaCloud ? ' z Bambu cloudu' : ' zo súboru v tlačiarni'}. Po skončení sa odhadne podľa AMS, prípadne ju doplníš v histórii.</span><button class="btn sm" data-retry-slice="${p.id}">${FM.icons.refresh}Skúsiť znova</button></div>`
        : `<div class="muted small" style="margin-top:8px">${act.name ? `Zisťujem spotrebu filamentu ${viaCloud ? 'z Bambu cloudu' : 'zo súboru v tlačiarni'}…` : 'Spotreba filamentu sa zobrazí chvíľu po začiatku tlače.'}</div>`;
    }
    return `<div class="job-now">
      <div class="thumb">${j.thumb ? `<img src="${j.thumb}" alt="">` : FM.icons.box}</div>
      <div style="min-width:0"><div class="result-label">Práve sa tlačí</div>
        <h3 style="margin:2px 0 2px">${U.esc(act.name || st.subtaskName || 'Tlač')}</h3>
        <div class="muted small">${facts.join(', ')}</div>${fil}</div></div>`;
  };

  ui.temps = st => {
    const t = (v) => (v === null || v === undefined ? '–' : Math.round(v) + ' °C');
    const hot = st.nozzle && st.nozzle.cur > 60;
    return `<div class="temps"><span class="${hot ? 'hot' : ''}">Tryska <b>${t(st.nozzle && st.nozzle.cur)}</b></span>${st.nozzle2 ? `<span>Tryska 2 <b>${t(st.nozzle2.cur)}</b></span>` : ''}<span>Podložka <b>${t(st.bed && st.bed.cur)}</b></span>${st.chamber !== null && st.chamber !== undefined ? `<span>Komora <b>${t(st.chamber)}</b></span>` : ''}</div>`;
  };

  ui.jobStatus = j => {
    const map = { done: ['Hotovo', 'good'], failed: ['Zlyhalo', 'bad'], cancelled: ['Zrušené', 'warn'], planned: ['Plánované', 'accent'], quote: ['Cenová ponuka', 'accent'] };
    const [t, c] = map[j.status] || [j.status, ''];
    return `<span class="badge ${c}">${t}</span>`;
  };

  ui.swatches = (job) => {
    const fil = job.filaments || [];
    return `<span class="swatches">${fil.slice(0, 5).map(f => { const s = FM.store.spool(f.spoolId); return `<span class="dot" style="background:${U.esc((s && s.colorHex) || f.colorHex || '#999')}" title="${U.esc(s ? FM.store.spoolLabel(s) : f.material || '')}"></span>`; }).join('')}</span>`;
  };

  ui.spoolOptions = (selectedId, opts) => {
    opts = opts || {};
    const spools = FM.store.spools().filter(s => s.status !== 'archived' || s.id === selectedId)
      .sort((a, b) => (a.status === 'empty') - (b.status === 'empty') || String(a.material).localeCompare(b.material) || String(a.colorName).localeCompare(b.colorName));
    const groups = {};
    spools.forEach(s => { const k = M.materialBase(s.material); (groups[k] = groups[k] || []).push(s); });
    let html = `<option value="">${opts.placeholder || 'Bez cievky (zadám materiál)'}</option>`;
    Object.keys(groups).sort().forEach(g => {
      html += `<optgroup label="${U.esc(g)}">` + groups[g].map(s => `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${U.esc(s.code)} · ${U.esc([s.brand, s.subtype, s.colorName].filter(Boolean).join(' '))} (${Math.round(s.remaining)} g)</option>`).join('') + '</optgroup>';
    });
    return html;
  };

  ui.materialOptions = (sel) => Object.keys(M.materialTable(FM.store.settings())).map(m => `<option ${m === sel ? 'selected' : ''}>${m}</option>`).join('');
  ui.modelOptions = (sel) => Object.keys(M.PRINTER_MODELS).map(m => `<option value="${m}" ${m === sel ? 'selected' : ''}>${m === 'Iný' ? 'Iný model' : 'Bambu Lab ' + m}</option>`).join('');
  ui.printerOptions = (sel, allowNone) => (allowNone ? '<option value="">Bez tlačiarne</option>' : '') + FM.store.printers().map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${U.esc(p.name || p.model)}</option>`).join('');

  ui.empty = (title, text, btn) => `<div class="empty"><h3>${U.esc(title)}</h3><p>${U.esc(text)}</p>${btn || ''}</div>`;

  /** Odhad, koľko dní cievka vydrží pri doterajšej spotrebe. */
  ui.forecast = (spool, rates) => {
    const rate = rates[FM.calc.spoolKey(spool)] || 0;
    if (!(rate > 0.5)) return null;
    return Math.max(0, Math.round(spool.remaining / rate));
  };
})();
