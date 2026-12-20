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
    // externá cievka: keď sa z nej tlačí, alebo tlačiareň AMS nemá (napr. A1 mini s cievkou na držiaku)
    if (st.vt && !st.vt.empty && st.vt.color && (now === '254' || !(st.ams && st.ams.length))) return st.vt.color;
    return null;
  };

  /**
   * Živý odpočet: koľko gramov sa z ktorej cievky minulo v práve bežiacich tlačiach ({ id cievky: g }).
   * Počíta hlavný proces rovnako ako záznam na konci tlače; do skladu sa zapíše až po skončení.
   * Cievky, ktorých zostatok počíta samo AMS, tu nie sú.
   */
  ui.liveUse = () => {
    const out = {};
    Object.keys(FM.state.active || {}).forEach(pid => {
      const a = FM.state.active[pid];
      (a && Array.isArray(a.use) ? a.use : []).forEach(u => { if (u && u.deduct && u.spoolId && u.grams > 0) out[u.spoolId] = Math.round(((out[u.spoolId] || 0) + u.grams) * 10) / 10; });
    });
    return out;
  };
  /** Zostatok cievky teraz: v sklade mínus to, čo sa z nej minulo v bežiacej tlači. */
  ui.remainingNow = (s, use) => Math.max(0, Number(s.remaining || 0) - ((use || ui.liveUse())[s.id] || 0));
  /** Riadok pod zostatkom počas tlače: „−18 g počas tlače“. */
  ui.liveUseHtml = (s, use, cls) => {
    const g = (use || ui.liveUse())[s.id] || 0;
    return g > 0 ? `<div class="live-use ${cls || ''}" title="Počas bežiacej tlače sa z cievky minulo ${U.grams(g)}. Do skladu sa zapíše po skončení tlače (pri zrušenej tlači len to, čo sa naozaj minulo).">−${U.grams(g)} počas tlače</div>` : '';
  };
  /** Cievka v slote tlačiarne: ručne nastavená, podľa RFID, inak priradená k slotu. */
  ui.traySpool = (pid, unit, t) => {
    const man = unit === 'ext' ? ui.manualFor(pid, 'ext', '254') : ui.manualFor(pid, unit, t.id);
    if (man) return man;
    return FM.store.spools().find(s => s.status !== 'archived' && ((t.uid && s.rfid === t.uid) || (s.ams && s.ams.printerId === pid && String(s.ams.unit) === String(unit) && String(s.ams.tray) === String(t.id)))) || null;
  };

  /** Ručne nastavené sloty AMS tlačiarne (cievka má prednosť pred tým, čo hlási tlačiareň). */
  ui.manualSlots = pid => FM.store.spools().filter(s => s.status !== 'archived' && s.ams && s.ams.manual && s.ams.printerId === pid);
  ui.manualFor = (pid, unit, tray) => ui.manualSlots(pid).find(s => String(s.ams.unit) === String(unit) && String(s.ams.tray) === String(tray)) || null;
  /** AMS tak, ako ho má aplikácia: v ručne nastavených slotoch farba a materiál cievky zo skladu. */
  ui.withManual = (pid, ams) => {
    const man = ui.manualSlots(pid);
    if (!man.length || !Array.isArray(ams)) return ams;
    return ams.map(u => Object.assign({}, u, { trays: u.trays.map(t => {
      const sp = man.find(s => String(s.ams.unit) === String(u.id) && String(s.ams.tray) === String(t.id));
      return sp && !t.empty ? Object.assign({}, t, { color: sp.colorHex, type: sp.material, sub: [sp.material, sp.subtype].filter(Boolean).join(' '), unknown: false, manual: true }) : t;
    }) }));
  };

  /**
   * Farby výtlačku po vrstvách: počas tlače z aplikácie (podľa toho, z ktorého slotu sa ktorá vrstva tlačila),
   * po skončení zo záznamu poslednej tlače. Najvyššia (práve tlačená) vrstva má farbu aktívneho slotu.
   */
  ui.bandsFor = (p, st) => {
    const act = FM.state.active[p.id];
    let bands = act && Array.isArray(act.bands) ? act.bands : null;
    if (!act && ['FINISH', 'FAILED'].includes(st.gcodeState)) {
      const j = FM.store.jobs().filter(x => x.printerId === p.id && x.source === 'printer').sort((a, b) => String(b.finishedAt || b.date).localeCompare(String(a.finishedAt || a.date)))[0];
      if (j && Array.isArray(j.colorBands)) bands = j.colorBands;
    }
    return bands && bands.length ? bands : null;
  };

  /** Koľko je na cievkach v slotoch (pre ilustráciu): percentá z AMS, inak zostatok zo skladu so živým odpočtom. */
  ui.stockFill = (p, st, use) => {
    use = use || ui.liveUse();
    const pct = sp => Math.round(100 * ui.remainingNow(sp, use) / (Number(sp.netWeight) || 1000));
    const ams = (ui.withManual(p.id, st.ams) || []).map(u => Object.assign({}, u, { trays: (u.trays || []).map(t => {
      if (t.empty || (t.remain >= 0 && !t.manual)) return t;
      const sp = ui.traySpool(p.id, u.id, t);
      return sp ? Object.assign({}, t, { remain: pct(sp) }) : t;
    }) }));
    let vt = st.vt;
    // externá cievka: ručne nastavená (alebo tlačiareň farbu nehlási) – farba cievky zo skladu
    if (vt && !vt.empty) {
      const man = ui.manualFor(p.id, 'ext', '254');
      const linked = man || FM.store.spools().find(s => s.status !== 'archived' && s.ams && s.ams.printerId === p.id && String(s.ams.unit) === 'ext');
      if (man || (linked && !vt.color)) vt = Object.assign({}, vt, { color: linked.colorHex, type: linked.material });
      if (linked && (man || !(vt.remain >= 0))) vt = Object.assign({}, vt, { remain: pct(linked) });
    }
    return { ams, vt };
  };

  ui.svgFor = (p, snap, opts) => {
    snap = snap || ui.liveFor(p.id);
    const st = Object.assign({}, snap.state || {});
    Object.assign(st, ui.stockFill(p, st));
    if (snap.status !== 'connected') { st.gcodeState = 'IDLE'; }
    st.color = ui.activeColor(st) || (opts && opts.color) || '#2FA84F';
    st.bands = ui.bandsFor(p, st);
    return FM.printerSvg(p.model, st, { amsType: p.amsType });
  };

  ui.svgSignature = (p, snap) => {
    const st = (snap && snap.state) || {};
    return [snap && snap.status, st.gcodeState, Math.floor((st.percent || 0)), st.layer, st.light, st.trayNow,
      (st.ams || []).map(u => u.trays.map(t => (t.color || '') + (t.remain || '')).join(',')).join('|'), p.model, p.amsType,
      st.vt && !st.vt.empty ? (st.vt.color || '') + (st.vt.remain || '') : '',
      (ui.bandsFor(p, st) || []).map(b => b.color + b.from).join(','),
      ui.manualSlots(p.id).map(s => `${s.ams.unit}${s.ams.tray}${s.colorHex}`).join(','),
      (() => { const f = ui.stockFill(p, st); return f.ams.map(u => u.trays.map(t => t.remain).join(',')).join('|') + (f.vt ? f.vt.color + f.vt.remain : ''); })()].join(';');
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
      return `${head}<div class="job" title="${U.esc(st.subtaskName)}">${U.esc(st.subtaskName || 'Tlač')}</div>
        <div class="progress ${st.gcodeState === 'PAUSE' ? 'warn' : ''}"><i style="width:${st.percent || 0}%"></i></div>
        <div class="split small"><span class="nowrap"><b>${st.percent || 0} %</b> · vrstva ${st.layer || 0}/${st.totalLayers || '?'}</span><span class="muted nowrap" title="${eta ? 'Hotovo ' + ui.endLabel(eta) : ''}">${st.remainingMin ? U.duration(st.remainingMin) + (eta ? ' · ' + ui.endLabel(eta, true) : '') : ''}</span></div>
        ${lj && lj.slice ? `<div class="card-cost"><span>Doteraz <b>${U.grams(lj.now.gramsModel)}</b> · <b>${U.money(lj.nowCost)}</b></span><span class="muted">z ${U.grams(lj.all.gramsModel)} · ${U.money(lj.allCost)}</span></div>` : ''}
        ${ui.temps(st)}`;
    }
    if (done) {
      return `${head}<div class="job">${U.esc(st.subtaskName || '')}</div><div class="progress ${st.gcodeState === 'FAILED' ? 'bad' : 'good'}"><i style="width:${st.gcodeState === 'FAILED' ? st.percent || 0 : 100}%"></i></div>${ui.temps(st)}`;
    }
    if (snap.status === 'connected') return `${head}<div class="muted small">Pripravená na tlač.</div>${ui.temps(st)}`;
    return `${head}<div class="muted small">${U.esc(s.detail || (M.connectionOf(p) === 'none' ? 'Pripoj ju cez Bambu účet alebo priamo v sieti a uvidíš tu priebeh tlače.' : 'Živý stav sa zobrazí po pripojení.'))}</div>`;
  };

  /** Priradenie filamentu zo slicera ku cievke (podľa slotu AMS, RFID alebo farby). */
  ui.matchSliceSpool = (p, f, st, single) => {
    const spools = FM.store.spools().filter(s => s.status !== 'archived');
    // jeden filament: platí slot, z ktorého tlačiareň práve tlačí
    const now = String(st.trayNow || '');
    if (single && now && now !== '255' && now !== '254') {
      const g = Number(now);
      f = Object.assign({}, f, g >= 128 ? { unit: String(g), tray: '0' } : { unit: String(Math.floor(g / 4)), tray: String(g % 4) });
    }
    if (f.unit !== undefined && f.unit !== null && f.tray !== undefined && f.tray !== null) {
      const at = s => s.ams && s.ams.printerId === p.id && String(s.ams.unit) === String(f.unit) && String(s.ams.tray) === String(f.tray);
      const sp = spools.find(s => at(s) && s.ams.manual) || spools.find(at);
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
    // sloty podľa tlačiarne (ak ich hlási), aktívny filament = ten v slote, z ktorého sa práve tlačí
    const trayNow = String(st.trayNow || '');
    const nowKey = trayNow && trayNow !== '255' ? (trayNow === '254' ? 'ext' : Number(trayNow) >= 128 ? `${trayNow}|0` : `${Math.floor(Number(trayNow) / 4)}|${Number(trayNow) % 4}`) : null;
    const filaments = slice ? FM.calc.resolveSlots(slice.filaments, (act && act.printerMapping) || st.mapping).map((f, i) => {
      const u = act && Array.isArray(act.use) && act.use.length === slice.filaments.length ? act.use[i] : null;
      const spool = (u && u.spoolId && FM.store.spool(u.spoolId)) || ui.matchSliceSpool(p, f, st, slice.filaments.length === 1);
      const key = f.unit !== null && f.unit !== undefined ? `${f.unit}|${f.tray}` : 'ext';
      return Object.assign({}, f, { spool, active: printing && slice.filaments.length > 1 && !!nowKey && key === nowKey });
    }) : [];
    let cost = null;
    if (slice) {
      const elapsedMin = act.startedAt ? (Date.now() - act.startedAt) / 60000 : 0;
      cost = FM.store.compute({
        printerId: p.id, timeMin: slice.timeS ? slice.timeS / 60 : elapsedMin + (st.remainingMin || 0), startAt: act.startedAt ? new Date(act.startedAt).toISOString() : null,
        filaments: filaments.map(f => ({ spoolId: f.spool ? f.spool.id : '', material: f.type, colorHex: f.color, grams: f.usedG })),
        quantity: 1, runs: 1, prepMin: 0, postMin: 0, extras: []
      });
    }
    // doteraz: podľa vrstiev zo súboru (počíta hlavný proces), inak podľa percent
    let progress = null, now = null, all = null;
    if (slice) {
      progress = (act && act.progress) || FM.calc.sliceProgress(slice, st, null);
      const elapsedMin = act.startedAt ? Math.max(0, (Date.now() - act.startedAt) / 60000) : 0;
      const job = (grams, min) => FM.store.compute({ printerId: p.id, timeMin: min, startAt: act.startedAt ? new Date(act.startedAt).toISOString() : null,
        filaments: filaments.map((f, i) => ({ spoolId: f.spool ? f.spool.id : '', material: f.type, colorHex: f.color, grams: grams(f, i) })), quantity: 1, runs: 1, prepMin: 0, postMin: 0, extras: [] });
      now = job((f, i) => (progress && progress.filaments[i] ? progress.filaments[i].grams : 0), elapsedMin);
      all = job(f => f.usedG, slice.timeS ? slice.timeS / 60 : elapsedMin + (st.remainingMin || 0));
    }
    const run = c => (c ? c.material + c.energy + c.machine : 0);
    const eta = printing && st.remainingMin ? new Date(Date.now() + st.remainingMin * 60000) : null;
    return { act, slice, filaments, cost, printing, st, progress, now, all, nowCost: run(now), allCost: run(all), eta, thumb: FM.state.thumbs[p.id] && act && FM.state.thumbs[p.id].key === act.key ? FM.state.thumbs[p.id].url : null };
  };

  /** Koniec tlače slovom: „dnes o 22:59“, „zajtra o 02:53“, „po 14. 12. o 08:30“. */
  ui.endLabel = (d, short) => {
    const t = new Date(), tm = new Date(); tm.setDate(t.getDate() + 1);
    const day = d.toDateString() === t.toDateString() ? 'dnes' : d.toDateString() === tm.toDateString() ? 'zajtra'
      : d.toLocaleDateString('sk-SK', { weekday: 'short' }) + ' ' + d.toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' });
    return day + (short ? ' ' : ' o ') + U.time(d);
  };

  ui.jobNowHtml = p => {
    const j = ui.liveJob(p);
    if (!j) return '';
    const st = j.st, act = j.act || {};
    const facts = [];
    if (act.startedAt) facts.push(`začiatok ${U.time(act.startedAt)}`);
    if (j.slice && j.slice.timeS) facts.push(`podľa slicera ${U.duration(j.slice.timeS / 60)}`);
    if (j.printing && st.remainingMin) facts.push(`zostáva ${U.duration(st.remainingMin)}`);
    if (j.eta) facts.push(`hotovo <b>${ui.endLabel(j.eta)}</b>`);
    const src = j.slice ? (j.slice.source === 'cloud' ? 'podľa Bambu cloudu' : 'podľa súboru v tlačiarni') : '';
    let fil;
    if (j.slice) {
      const pr = j.progress || { filaments: [] };
      const rows = j.filaments.map((f, i) => {
        const ln = j.now.lines[i], la = j.all.lines[i];
        const fr = pr.filaments[i] ? pr.filaments[i].frac : 0;
        const est = !f.spool ? ' <span class="muted small" title="Cena za kg podľa materiálu z Nastavení">(odhad)</span>' : '';
        const where = f.unit !== null && f.unit !== undefined ? M.slotLabel(f.unit, f.tray) : 'Externá';
        return `<div class="lc-row ${f.active ? 'active' : ''}"><span class="lc-name"><span class="dot" style="background:${U.esc(f.spool ? f.spool.colorHex : f.color)}"></span><span>${U.esc(f.spool ? FM.store.spoolLabel(f.spool) : f.type + ' – bez priradenej cievky')}${f.spool ? ` <span class="muted small">${U.esc(f.spool.code)}</span>` : ''} <span class="muted small">· ${U.esc(where)}</span>${f.active ? ' <span class="badge accent">tlačí sa</span>' : ''}</span></span>
          <span class="lc-now"><b>${U.grams(ln.grams)}</b> · ${U.money(ln.cost)}${est}<span class="lc-bar"><i style="width:${Math.round(Math.min(1, fr) * 100)}%"></i></span></span>
          <span class="lc-all">${U.grams(la.grams)} · ${U.money(la.cost)}</span></div>`;
      }).join('');
      const how = pr.method === 'layers' ? `Doteraz podľa vrstiev zo súboru v tlačiarni (vrstva ${pr.layer} z ${pr.totalLayers}).` : `Doteraz podľa priebehu tlače (${U.fmt(pr.percent || 0, 0)} %)${j.slice.source === 'cloud' ? ' – Bambu cloud neposiela súbor s vrstvami' : ''}.`;
      fil = `<div class="lc">
        <div class="lc-head"><span>Filament</span><span>Doteraz</span><span>Celá tlač</span></div>${rows}
        <div class="lc-row lc-total"><span>Spolu filament <span class="muted small">${src}</span></span><span><b>${U.grams(j.now.gramsModel)}</b> · ${U.money(j.now.material)}</span><span>${U.grams(j.all.gramsModel)} · ${U.money(j.all.material)}</span></div>
        <div class="lc-sum">
          <div><div class="result-label">Tlač ťa zatiaľ stojí</div><div class="lc-big">${U.money(j.nowCost)}</div>
            <div class="muted small">filament ${U.money(j.now.material)} · elektrina ${U.money(j.now.energy)} · opotrebenie ${U.money(j.now.machine)}</div></div>
          <div class="lc-right"><div class="result-label">Celá tlač (odhad)</div><div class="lc-big2">${U.money(j.allCost)}</div>
            <div class="muted small">${U.grams(j.all.gramsModel)}${j.slice.timeS ? ' · ' + U.duration(j.slice.timeS / 60) : ''}</div>${j.eta ? `<div class="lc-end">Hotovo ${ui.endLabel(j.eta)}</div>` : ''}</div>
        </div>
        <div class="muted small">${how} Cena podľa ceny za kg priradenej cievky.</div>
      </div>`;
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

  /** Sila signálu Wi-Fi slovom: „Dobrý (−67 dBm)“, čiarky a farba. */
  ui.wifiLevel = raw => {
    const m = String(raw || '').match(/-?\d+/);
    if (!m) return null;
    const dbm = -Math.abs(Number(m[0]));
    const lv = dbm > -55 ? [4, 'Výborný', 'good'] : dbm >= -67 ? [3, 'Dobrý', 'good'] : dbm >= -75 ? [2, 'Slabší', 'warn'] : dbm >= -80 ? [1, 'Slabý', 'bad'] : [1, 'Veľmi slabý', 'bad'];
    return { dbm, bars: lv[0], label: lv[1], tone: lv[2] };
  };
  ui.wifiBars = (bars, tone) => `<svg class="wifi-bars ${tone}" viewBox="0 0 16 12" aria-hidden="true">${[0, 1, 2, 3].map(i => `<rect x="${i * 4}" y="${9 - i * 3}" width="3" height="${3 + i * 3}" rx="0.8" class="${i < bars ? 'on' : ''}"/>`).join('')}</svg>`;
  ui.wifiStat = raw => {
    const w = ui.wifiLevel(raw);
    const tip = 'Sila signálu Wi-Fi tlačiarne. Čím bližšie k nule, tým lepšie: nad −55 dBm výborný, do −67 dobrý, do −75 slabší, do −80 slabý, nižšie veľmi slabý. Pri slabšom signáli môže sekať kamera a posielanie súborov trvá dlhšie – pomôže router alebo opakovač bližšie k tlačiarni.';
    return `<div class="stat" title="${U.esc(tip)}"><div class="l">Sila signálu</div><div class="v">${w ? `${ui.wifiBars(w.bars, w.tone)} ${w.label} <small>(${String(w.dbm).replace('-', '−')} dBm)</small>` : '–'}</div></div>`;
  };

  ui.temps = st => {
    const t = (v) => (v === null || v === undefined ? '–' : Math.round(v) + ' °C');
    const hot = st.nozzle && st.nozzle.cur > 60;
    return `<div class="temps"><span class="${hot ? 'hot' : ''}">Tryska <b>${t(st.nozzle && st.nozzle.cur)}</b></span>${st.nozzle2 ? `<span>Tryska 2 <b>${t(st.nozzle2.cur)}</b></span>` : ''}<span>Podložka <b>${t(st.bed && st.bed.cur)}</b></span>${st.chamber !== null && st.chamber !== undefined ? `<span>Komora <b>${t(st.chamber)}</b></span>` : ''}</div>`;
  };

  ui.jobStatus = j => {
    const map = { done: ['Hotovo', 'good'], failed: ['Zlyhalo', 'bad'], cancelled: ['Zrušené', 'warn'], planned: ['Plánované', 'accent'], quote: ['Odhad', 'accent'] };
    const [t, c] = map[j.status] || [j.status, ''];
    return `<span class="badge ${c}">${t}</span>`;
  };

  ui.swatches = (job) => {
    const fil = Array.isArray(job.items) && job.items.length ? job.items.flatMap(it => it.filaments || []) : (job.filaments || []);
    return `<span class="swatches">${fil.slice(0, 5).map(f => { const s = FM.store.spool(f.spoolId); return `<span class="dot" style="background:${U.esc((s && s.colorHex) || f.colorHex || '#999')}" title="${U.esc(s ? FM.store.spoolLabel(s) : f.material || '')}"></span>`; }).join('')}</span>`;
  };

  // ---------- Výber cievky: farba, výrobca, typ, farba, zostatok a kód ----------
  const spoolSort = (a, b) => (a.status === 'empty') - (b.status === 'empty')
    || String(a.brand || '').localeCompare(String(b.brand || ''), 'sk')
    || M.productName(a.material, a.subtype).localeCompare(M.productName(b.material, b.subtype), 'sk')
    || String(a.colorName || '').localeCompare(String(b.colorName || ''), 'sk');
  const swatch = s => {
    const bg = s.colors && s.colors.length > 1 ? `linear-gradient(135deg, ${s.colors.join(', ')})` : (s.colorHex || '#999');
    return `<span class="sp-sw ${U.luma(s.colorHex || '#999') > 0.85 || U.luma(s.colorHex || '#999') < 0.12 ? 'ring' : ''}" style="background:${U.esc(bg)}"></span>`;
  };
  ui.spoolItemHtml = s => `${swatch(s)}<span class="sp-main"><span class="sp-brand">${U.esc(s.brand || 'Bez výrobcu')}</span><span class="sp-type">${U.esc(M.productName(s.material, s.subtype) || s.material || '')}</span><span class="sp-color">${U.esc(s.colorName || U.colorName(s.colorHex || '#999'))}</span></span><span class="sp-meta">${U.grams(s.remaining)}${s.code ? ' · ' + U.esc(s.code) : ''}</span>`;

  /** Tlačidlo, ktoré otvorí prehľadný zoznam cievok. Hodnotu drží skryté pole (name / data-f). */
  ui.spoolPicker = (selectedId, opts) => {
    opts = opts || {};
    const s = selectedId ? FM.store.spool(selectedId) : null;
    const ph = opts.placeholder || 'Bez cievky (zadám materiál)';
    return `<div class="sp-pick ${opts.cls || ''}" data-sp-pick data-ph="${U.esc(ph)}"${opts.suggested && opts.suggested.length ? ` data-suggest="${U.esc(opts.suggested.join(','))}"` : ''}>
      <button type="button" class="input sp-trigger" data-sp-open aria-haspopup="listbox" aria-expanded="false" aria-label="Vybrať cievku">${s ? ui.spoolItemHtml(s) : `<span class="sp-sw sp-none"></span><span class="sp-main"><span class="sp-ph">${U.esc(ph)}</span></span>`}${FM.icons.down}</button>
      <input type="hidden" ${opts.name ? `name="${U.esc(opts.name)}"` : ''} ${opts.f ? `data-f="${U.esc(opts.f)}"` : ''} value="${U.esc(selectedId || '')}"></div>`;
  };

  let pop = null;
  const closePicker = () => {
    if (!pop) return;
    const p = pop; pop = null;
    p.el.remove();
    p.trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', p.outside, true);
    window.removeEventListener('resize', closePicker);
    document.removeEventListener('scroll', p.onScroll, true);
  };
  ui.closeSpoolPicker = closePicker;

  function openPicker(wrap) {
    closePicker();
    const trigger = wrap.querySelector('[data-sp-open]');
    const input = wrap.querySelector('input[type=hidden]');
    const ph = wrap.dataset.ph;
    const all = FM.store.spools().filter(s => s.status !== 'archived' || s.id === input.value).slice().sort(spoolSort);
    const el = document.createElement('div');
    el.className = 'sp-pop';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `<div class="search sp-search">${FM.icons.search}<input class="input" placeholder="Hľadať farbu, výrobcu, materiál, kód…" aria-label="Hľadať cievku"></div><div class="sp-list" role="listbox"></div>`;
    document.body.appendChild(el);
    const listEl = el.querySelector('.sp-list');
    const search = el.querySelector('input');
    let items = [], active = 0;
    const render = () => {
      const q = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const match = s => { const t = [s.brand, M.productName(s.material, s.subtype), s.material, s.colorName, s.code, s.colorCode, s.location].join(' ').toLowerCase(); return q.every(w => t.includes(w)); };
      const act = all.filter(s => s.status !== 'empty' && match(s)), empty = all.filter(s => s.status === 'empty' && match(s));
      // návrhy (napr. cievky, ktoré sedia na slot AMS) navrchu
      const sug = q.length ? [] : (wrap.dataset.suggest || '').split(',').map(id => act.find(s => s.id === id)).filter(Boolean);
      const rest = act.filter(s => !sug.includes(s));
      items = (q.length ? [] : [{ id: '', ph: true }]).concat(sug, rest, empty);
      let html = '';
      items.forEach((it, i) => {
        if (sug.length && it === sug[0]) html += '<div class="sp-sep">Navrhnuté podľa slotu</div>';
        if (sug.length && it === rest[0]) html += '<div class="sp-sep">Ostatné cievky</div>';
        if (it === empty[0]) html += '<div class="sp-sep">Prázdne cievky</div>';
        html += `<button type="button" class="sp-opt ${it.id === input.value ? 'sel' : ''} ${it.status === 'empty' ? 'is-empty' : ''}" role="option" data-i="${i}" aria-selected="${it.id === input.value}">${it.ph ? `<span class="sp-sw sp-none"></span><span class="sp-main"><span class="sp-ph">${U.esc(ph)}</span></span>` : ui.spoolItemHtml(it)}</button>`;
      });
      listEl.innerHTML = html || '<p class="muted small" style="padding:10px">Žiadna cievka nezodpovedá hľadaniu.</p>';
      active = Math.max(0, items.findIndex(it => it.id === input.value));
      if (q.length) active = 0;
      mark();
    };
    const mark = () => {
      listEl.querySelectorAll('.sp-opt').forEach(b => b.classList.toggle('act', Number(b.dataset.i) === active));
      const a = listEl.querySelector('.sp-opt.act'); if (a) a.scrollIntoView({ block: 'nearest' });
    };
    const choose = it => {
      if (!it) return;
      input.value = it.id;
      trigger.innerHTML = (it.ph ? `<span class="sp-sw sp-none"></span><span class="sp-main"><span class="sp-ph">${U.esc(ph)}</span></span>` : ui.spoolItemHtml(it)) + FM.icons.down;
      closePicker();
      trigger.focus();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const place = () => {
      const r = trigger.getBoundingClientRect();
      const w = Math.min(Math.max(r.width, 380), window.innerWidth - 16);
      const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
      const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
      const h = Math.min(420, Math.max(below, above));
      el.style.width = w + 'px'; el.style.left = left + 'px'; el.style.maxHeight = h + 'px';
      if (below >= Math.min(300, above)) { el.style.top = (r.bottom + 4) + 'px'; el.style.bottom = ''; }
      else { el.style.top = ''; el.style.bottom = (window.innerHeight - r.top + 4) + 'px'; }
    };
    listEl.addEventListener('click', e => { const b = e.target.closest('.sp-opt'); if (b) choose(items[Number(b.dataset.i)]); });
    listEl.addEventListener('mousemove', e => { const b = e.target.closest('.sp-opt'); if (b && Number(b.dataset.i) !== active) { active = Number(b.dataset.i); mark(); } });
    search.addEventListener('input', render);
    el.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(items[active]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePicker(); trigger.focus(); }
      else if (e.key === 'Tab') closePicker();
    });
    const outside = e => { if (!el.contains(e.target) && !trigger.contains(e.target)) closePicker(); };
    const onScroll = e => { if (!el.contains(e.target)) closePicker(); };
    document.addEventListener('mousedown', outside, true);
    window.addEventListener('resize', closePicker);
    document.addEventListener('scroll', onScroll, true);
    pop = { el, trigger, outside, onScroll };
    trigger.setAttribute('aria-expanded', 'true');
    render(); place();
    setTimeout(() => search.focus(), 0);
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-sp-open]');
    if (!t) return;
    e.preventDefault();
    const wrap = t.closest('[data-sp-pick]');
    if (pop && pop.trigger === t) { closePicker(); return; }
    openPicker(wrap);
  });
  document.addEventListener('keydown', e => {
    const t = e.target.closest && e.target.closest('[data-sp-open]');
    if (t && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !pop) { e.preventDefault(); openPicker(t.closest('[data-sp-pick]')); }
  });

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
