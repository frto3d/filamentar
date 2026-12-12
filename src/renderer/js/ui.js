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
      return `${head}<div class="job" title="${U.esc(st.subtaskName)}">${U.esc(st.subtaskName || 'Tlač')}</div>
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
