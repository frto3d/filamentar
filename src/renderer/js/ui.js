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
      if (M.slotGlobal(u.id, t.id) === String(now) && t.color) return t.color;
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
      const j = ui.lastPrint(p);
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

  /** Posledná tlač zapísaná z tejto tlačiarne (na náhľad po dotlačení). */
  ui.lastPrint = p => FM.store.jobs().filter(x => x.printerId === p.id && x.source === 'printer').sort((a, b) => String(b.finishedAt || b.date).localeCompare(String(a.finishedAt || a.date)))[0] || null;

  /** Adresa obrázka výtlačku: počas tlače zo slicera, po skončení zo záznamu v Histórii. */
  ui.printThumb = (p, st) => {
    const act = FM.state.active[p.id], th = FM.state.thumbs[p.id];
    if (act) return th && th.key === act.key ? th.url : null;
    if (!['FINISH', 'FAILED'].includes((st || {}).gcodeState)) return null;
    const j = ui.lastPrint(p);
    return j && j.thumbnail ? j.thumbnail : null;
  };

  /** Kresba tlačiarne (FM.machine) so stavom, cievkami a obrázkom výtlačku. */
  ui.artFor = (p, snap, opts) => {
    snap = snap || ui.liveFor(p.id);
    const st = Object.assign({}, snap.state || {});
    Object.assign(st, ui.stockFill(p, st));
    if (snap.status !== 'connected') { st.gcodeState = 'IDLE'; st.light = null; }
    st.color = ui.activeColor(st) || (opts && opts.color) || '#2FA84F';
    st.bands = ui.bandsFor(p, st);
    const img = snap.status === 'connected' ? FM.printImage(ui.printThumb(p, st), () => FM.store.emit('printer', p.id)) : null;
    return FM.machine(p.model, st, { amsType: p.amsType, img: img || null });
  };
  ui.svgFor = (p, snap, opts) => ui.artFor(p, snap, opts).svg;

  ui.svgSignature = (p, snap) => {
    const st = (snap && snap.state) || {};
    const url = ui.printThumb(p, st);
    return [snap && snap.status, st.gcodeState, Math.floor((st.percent || 0)), st.layer, st.light, st.trayNow, !!(st.nozzle && st.nozzle.cur > 60),
      (st.ams || []).map(u => u.id + ':' + u.trays.map(t => (t.color || '') + (t.remain || '')).join(',')).join('|'), p.model, p.amsType,
      st.vt && !st.vt.empty ? (st.vt.color || '') + (st.vt.remain || '') : '',
      (ui.bandsFor(p, st) || []).map(b => b.color + b.from).join(','),
      ui.manualSlots(p.id).map(s => `${s.ams.unit}${s.ams.tray}${s.colorHex}`).join(','),
      url ? url.length + (FM.printImage(url) ? 'i' : 'w') : '',
      (() => { const f = ui.stockFill(p, st); return f.ams.map(u => u.trays.map(t => t.remain).join(',')).join('|') + (f.vt ? f.vt.color + f.vt.remain : ''); })()].join(';');
  };

  // ---------- Tlačiareň na stole s popismi ----------
  const PAD = 14;
  /** Miesto nad tlačiarňou v px: pri tlačiarňach s ramenom sa popis kreslí nad hlavu. */
  ui.stageNeed = (art, sc) => art.h * sc + (art.open ? 62 : 26);
  ui.stageWidth = (art, sc) => PAD + art.w * sc + (art.layer ? 94 : art.slot ? 62 : PAD);

  /** Popisy pri kresbe: cievka a slot, teplota trysky, vrstva. Pozície v px podľa mierky sc a výšky H. */
  ui.stageNotes = (p, snap, art, sc, H) => {
    const st = (snap && snap.state) || {};
    if (!snap || snap.status !== 'connected') return '';
    const printing = ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState);
    const X = v => PAD + v * sc, Y = v => H - art.h * sc + v * sc;
    const x2 = X(art.w) + 14;
    const out = [], used = [];
    const line = (x, y, big, small) => {
      if (used.some(v => Math.abs(v - y) < 40)) return false;
      used.push(y);
      out.push(`<div class="pn" style="left:${(x - 3.5).toFixed(0)}px;top:${(y - 21).toFixed(0)}px"><span class="pn-line" aria-hidden="true" style="width:${Math.max(12, x2 - x - 4).toFixed(0)}px"></span><span class="pn-t"><b>${big}</b><br>${small}</span></div>`);
      return true;
    };
    if (art.slot) {
      const g = printing && st.trayNow && String(st.trayNow) !== '255' ? M.slotFromGlobal(st.trayNow) : { unit: 'ext', tray: '254' };
      const unit = g && (st.ams || []).find(u => String(u.id) === String(g.unit));
      const tray = g && (g.unit === 'ext' ? st.vt : unit && unit.trays.find(t => String(t.id) === String(g.tray)));
      const sp = g && (g.unit === 'ext' ? ui.manualFor(p.id, 'ext', '254') || FM.store.spools().find(s => s.status !== 'archived' && s.ams && s.ams.printerId === p.id && String(s.ams.unit) === 'ext') : tray && ui.traySpool(p.id, g.unit, tray));
      const where = !g || g.unit === 'ext' ? 'držiak' : Number(g.unit) >= 128 ? M.unitLabel(g.unit) : `${(st.ams || []).length > 1 ? M.unitLabel(g.unit) + ', ' : ''}slot ${Number(g.tray) + 1}`;
      const name = sp ? sp.code : tray && tray.type ? tray.type : '';
      if (name) line(X(art.slot[0]), Y(art.slot[1]), U.esc(name), U.esc(where)); else if (g && g.unit !== 'ext') line(X(art.slot[0]), Y(art.slot[1]), U.esc(where), 'bez cievky');
    }
    if (printing) {
      const temp = st.nozzle && st.nozzle.cur !== null && st.nozzle.cur !== undefined ? `${Math.round(st.nozzle.cur)} °C` : '';
      const lay = st.totalLayers ? [`vrstva ${st.layer || 0}`, `z ${st.totalLayers}`] : null;
      if (art.open) {
        const x = X(art.noz[0]), y = Y(art.noz[1]);
        const top = Math.max(2, Math.min(y - 100, Y(art.top) - 46)); // popis nad rámom tlačiarne, nech ho neprekrýva
        if (temp || lay) out.push(`<div class="pn-up" style="left:${x.toFixed(0)}px;top:${top.toFixed(0)}px"><i style="height:${Math.max(8, y - top - 4).toFixed(0)}px" aria-hidden="true"></i><span class="pn-t"><b>${temp || lay[0]}</b><br>${lay ? lay.join(' ') : 'tryska'}</span></div>`);
      } else {
        const ly = lay ? Y(art.layer[1]) : null, ny = Y(art.noz[1]);
        const joined = lay && ly - ny < 40;
        if (temp) line(X(art.noz[0]), ny, temp, joined ? lay.join(' ') : 'tryska');
        if (lay && !joined) line(X(art.layer[0]), ly, lay[0], lay[1]);
      }
    }
    return out.join('');
  };
  /** Kresba s popismi na stole; H = výška steny v px. */
  ui.stageHtml = (p, snap, sc, H) => {
    const art = ui.artFor(p, snap);
    return `<div class="ps-wall" style="height:${Math.round(H)}px"><div class="ps-art${snap.status === 'connected' ? '' : ' off'}" style="width:${(art.w * sc).toFixed(0)}px;height:${(art.h * sc).toFixed(0)}px" data-svg="${p.id}" data-sig="${U.esc(ui.svgSignature(p, snap))}">${art.svg}</div><div data-notes="${p.id}">${ui.stageNotes(p, snap, art, sc, H)}</div></div>`;
  };
  /** Farba priebehu: farby filamentov tlače, inak farba aktívnej cievky. */
  ui.jobColors = (p, st) => {
    const lj = ui.liveJob(p);
    const c = lj && lj.slice ? lj.filaments.map(f => (f.spool ? f.spool.colorHex : f.color)).filter(Boolean) : [];
    if (c.length) return c;
    const j = !lj && ['FINISH', 'FAILED'].includes(st.gcodeState) ? ui.lastPrint(p) : null;
    const jc = j ? (j.filaments || []).map(f => { const s = FM.store.spool(f.spoolId); return (s && s.colorHex) || f.colorHex; }).filter(Boolean) : [];
    if (jc.length) return jc;
    const act = ui.activeColor(Object.assign({}, st, ui.stockFill(p, st)));
    return act ? [act] : [];
  };
  ui.colorBar = (pct, colors) => {
    const n = colors.length;
    const bg = n > 1 ? `linear-gradient(90deg, ${colors.map((c, i) => `${c} ${(i * 100 / n).toFixed(1)}% ${((i + 1) * 100 / n).toFixed(1)}%`).join(', ')})` : n ? colors[0] : 'var(--accent)';
    return `<div class="ps-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="Priebeh tlače"><i style="width:${Math.max(0, Math.min(100, pct))}%;background:${U.esc(bg)}"></i></div>`;
  };
  /** Dlaždica s obrázkom výtlačku (bez obrázka ikona). */
  ui.printTile = (url, cls, alt) => {
    const img = url ? FM.printImage(url) : null;
    return `<span class="tile ${cls || ''}">${url ? `<img src="${U.esc(img ? img.src : url)}" alt="">` : alt || FM.icons.cube}</span>`;
  };

  /** Jedna tlačiareň v páse na Prehľade. */
  ui.stageCol = (p, sc, H) => {
    const snap = ui.liveFor(p.id);
    const w = ui.stageWidth(ui.artFor(p, snap), sc);
    return `<button type="button" class="ps-col" data-printer="${p.id}" style="flex:${Math.round(w)} 1 ${Math.max(236, Math.round(w))}px" aria-label="Otvoriť tlačiareň ${U.esc(p.name || p.model)}">${ui.stageHtml(p, snap, sc, H)}<span class="ps-floor" aria-hidden="true"></span><span class="ps-info" data-info="${p.id}">${ui.stageInfo(p, snap)}</span></button>`;
  };
  ui.stageInfo = (p, snap) => {
    const st = snap.state || {}, s = ui.printerStatus(p, snap), on = snap.status === 'connected';
    const printing = on && ['RUNNING', 'PAUSE', 'PREPARE'].includes(st.gcodeState), done = on && st.gcodeState === 'FINISH', failed = on && st.gcodeState === 'FAILED';
    const name = p.name || p.model, model = name === p.model ? '' : p.model;
    const more = `<span class="ps-more">Podrobnosti${FM.icons.chevron}</span>`;
    const head = (tile, title, sub) => `<span class="ps-head">${tile}<span class="ps-names"><b title="${U.esc(title)}">${U.esc(title)}</b><span>${sub}${st.light === 'on' && on ? `<span title="Svetlo v tlačiarni svieti">${FM.icons.bulb}</span>` : ''}</span></span></span>`;
    const row = (big, cls, right) => `<span class="ps-row"><b class="${cls || ''}">${big}</b><span>${right || ''}</span></span>`;
    const sub = U.esc([name, model].filter(Boolean).join(', '));
    if (printing || done || failed) {
      const lj = printing ? ui.liveJob(p) : null, last = printing ? null : ui.lastPrint(p);
      const eta = printing && st.remainingMin ? new Date(Date.now() + st.remainingMin * 60000) : null;
      const pct = done ? 100 : st.percent || 0;
      const right = eta ? `<span title="Hotovo ${U.esc(ui.endLabel(eta))}">do ${eta.toDateString() === new Date().toDateString() ? U.time(eta) : U.esc(ui.endLabel(eta, true))}</span>` : !printing && last && last.finishedAt ? `od ${U.time(new Date(last.finishedAt))}` : '';
      const big = printing ? `${pct} %` : done ? 'voľná' : 'zlyhala';
      const cost = lj && lj.slice ? `${U.money(lj.nowCost)} z ${U.money(lj.allCost)}` : last ? `${done ? 'hotové, stálo' : 'stálo'} ${U.money((last.cost || FM.store.compute(last)).cost)}` : printing && st.gcodeState === 'PAUSE' ? '' : '';
      return `${head(ui.printTile(ui.printThumb(p, st)), st.subtaskName || (lj && lj.act && lj.act.name) || (last && last.name) || 'Tlač', sub)}${row(big, done ? 'ok' : failed ? 'bad' : st.gcodeState === 'PAUSE' ? 'warn' : '', st.gcodeState === 'PAUSE' ? 'pozastavená' : right)}${ui.colorBar(pct, ui.jobColors(p, st))}<span class="ps-foot"><span>${cost}</span>${more}</span>`;
    }
    const t = v => (v === null || v === undefined ? '' : Math.round(v) + ' °C');
    const temps = on ? [t(st.nozzle && st.nozzle.cur) && `tryska ${t(st.nozzle.cur)}`, t(st.bed && st.bed.cur) && `podložka ${t(st.bed.cur)}`].filter(Boolean).join(', ') : '';
    const text = on ? 'Pripravená na tlač.' : s.detail || (M.connectionOf(p) === 'none' ? 'Pripoj ju cez Bambu účet alebo v domácej sieti a uvidíš tu priebeh tlače.' : 'Živý stav sa zobrazí po pripojení.');
    return `${head(`<span class="tile">${FM.icons.printer}</span>`, name, U.esc(model || 'Bambu Lab ' + p.model))}${row(on ? 'voľná' : U.esc(s.text), on ? 'ok' : s.tone === 'bad' ? 'bad off' : 'off', '')}<span class="ps-text">${U.esc(text)}</span><span class="ps-foot"><span>${temps}</span>${more}</span>`;
  };

  /** Priradenie filamentu zo slicera ku cievke (podľa slotu AMS, RFID alebo farby). */
  ui.matchSliceSpool = (p, f, st, single) => {
    const spools = FM.store.spools().filter(s => s.status !== 'archived');
    // jeden filament: platí slot, z ktorého tlačiareň práve tlačí
    const now = String(st.trayNow || '');
    if (single && now && now !== '255' && now !== '254') {
      f = Object.assign({}, f, M.slotFromGlobal(now));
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
    const nowSlot = M.slotFromGlobal(trayNow);
    const nowKey = nowSlot ? (nowSlot.unit === 'ext' ? 'ext' : `${nowSlot.unit}|${nowSlot.tray}`) : null;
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

  /** Panel „Práve sa tlačí“: náhľad, časy, filamenty doteraz a za celú tlač, cena. */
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
        const where = f.unit !== null && f.unit !== undefined ? M.slotLabel(f.unit, f.tray).replace('·', ', slot ') : 'Externá';
        return `<tr class="${f.active ? 'active' : ''}"><th scope="row"><span class="lc-name"><span class="dot" style="background:${U.esc(f.spool ? f.spool.colorHex : f.color)}"></span><span><b>${U.esc(f.spool ? FM.store.spoolLabel(f.spool) : f.type + ' – bez priradenej cievky')}</b>${f.spool ? ` <span class="muted">${U.esc(f.spool.code)}</span>` : ''}${f.active ? ' <span class="badge accent">tlačí sa</span>' : ''}</span></span></th>
          <td>${U.esc(where)}</td>
          <td class="num"><b>${U.grams(ln.grams)}</b>, ${U.money(ln.cost)}${est}<span class="lc-bar" aria-hidden="true"><i style="width:${Math.round(Math.min(1, fr) * 100)}%"></i></span></td>
          <td class="num muted">${U.grams(la.grams)}, ${U.money(la.cost)}</td></tr>`;
      }).join('');
      const how = pr.method === 'layers' ? `Doteraz podľa vrstiev zo súboru v tlačiarni (vrstva ${pr.layer} z ${pr.totalLayers}).` : `Doteraz podľa priebehu tlače (${U.fmt(pr.percent || 0, 0)} %)${j.slice.source === 'cloud' ? ' – Bambu cloud neposiela súbor s vrstvami' : ''}.`;
      const br = c => `filament ${U.money(c.material)}, elektrina ${U.money(c.energy)}, opotrebenie ${U.money(c.machine)}`;
      fil = `<div class="lc">
        <div class="lc-scroll"><table class="lc-table"><thead><tr><th scope="col">Filament</th><th scope="col">Kde je</th><th scope="col" class="num">Doteraz</th><th scope="col" class="num">Celá tlač</th></tr></thead><tbody>${rows}</tbody>
          <tfoot><tr><th scope="row">Spolu filament <span class="muted">${src}</span></th><td></td><td class="num">${U.grams(j.now.gramsModel)}, ${U.money(j.now.material)}</td><td class="num">${U.grams(j.all.gramsModel)}, ${U.money(j.all.material)}</td></tr></tfoot></table></div>
        <div class="lc-sums"><div class="lc-sum now"><span>Tlač ťa zatiaľ stojí</span><b>${U.money(j.nowCost)}</b><span>${br(j.now)}</span></div>
          <div class="lc-sum"><span>Celá tlač (odhad)</span><b>${U.money(j.allCost)}</b><span>${br(j.all)}</span></div></div>
        <p class="muted small" style="margin:0">${how} Cena podľa ceny za kg priradenej cievky.</p>
      </div>`;
    } else {
      const state = act.sliceState;
      const viaCloud = M.connectionOf(p) === 'cloud';
      fil = state === 'missing' || state === 'error'
        ? `<div class="row small"><span class="muted grow">Spotrebu filamentu sa nepodarilo zistiť${viaCloud ? ' z Bambu cloudu' : ' zo súboru v tlačiarni'}. Po skončení sa odhadne podľa AMS, prípadne ju doplníš v histórii.</span><button class="btn sm" data-retry-slice="${p.id}">${FM.icons.refresh}Skúsiť znova</button></div>`
        : `<p class="muted" style="margin:0">${act.name ? `Zisťujem spotrebu filamentu ${viaCloud ? 'z Bambu cloudu' : 'zo súboru v tlačiarni'}…` : 'Spotreba filamentu sa zobrazí chvíľu po začiatku tlače.'}</p>`;
    }
    return `<div class="job-now">
      <div class="jn-side">${ui.printTile(j.thumb, 'wall big')}<div><h3>${U.esc(act.name || st.subtaskName || 'Tlač')}</h3><p class="jn-facts">${facts.join('<br>')}</p></div></div>
      <div class="jn-main">${fil}</div></div>`;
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
  ui.WIFI_TIP = 'Sila signálu Wi-Fi tlačiarne. Čím bližšie k nule, tým lepšie: nad −55 dBm výborný, do −67 dobrý, do −75 slabší, do −80 slabý, nižšie veľmi slabý. Pri slabšom signáli môže sekať kamera a posielanie súborov trvá dlhšie – pomôže router alebo opakovač bližšie k tlačiarni.';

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
