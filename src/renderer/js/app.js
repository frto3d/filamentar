/* Filamentár – navigácia a spustenie */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui;
  const OFFLINE = !!(window.api && window.api.isOffline);
  const NAV = OFFLINE ? [
    ['inventory', 'Sklad filamentov', 'spool'],
    ['supplies', 'Sklad doplnkov', 'magnet'],
    ['calculator', 'Kalkulačka', 'calc'],
    ['estimates', 'Zoznam 3D návrhov', 'cube']
  ] : [
    ['dashboard', 'Prehľad', 'dashboard'],
    ['calculator', 'Kalkulačka', 'calc'],
    ['estimates', 'Zoznam 3D návrhov', 'cube'],
    ['inventory', 'Sklad filamentov', 'spool'],
    ['supplies', 'Sklad doplnkov', 'magnet'],
    ['printers', 'Tlačiarne', 'printer'],
    ['history', 'História tlačí', 'history']
  ];
  FM.OFFLINE = OFFLINE;

  /** Offline súbor: odkiaľ sú dáta a koľko zmien čaká na import vo Filamentári. */
  function offlineBox() {
    const i = window.api.offlineInfo();
    const n = i.changes.count;
    const when = i.exportedAt ? new Date(i.exportedAt).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return `<div class="note info small offline-box"><b>Offline súbor</b>
      <div>${i.empty ? 'Bez dát z Filamentára' : `Dáta z Filamentára: ${U.esc(when)}`}</div>
      <div class="${n ? 'pending' : 'muted'}">${n ? `${n} ${U.plural(n, 'zmena', 'zmeny', 'zmien')} na import` : 'Žiadne zmeny'}</div>
      ${i.storageOk ? '' : '<div class="store-bad">Prehliadač neukladá zmeny – pred zatvorením ich exportuj.</div>'}
      <button class="btn sm primary" data-offline-export ${n ? '' : 'disabled'} aria-label="Exportovať zmeny" title="Exportovať zmeny">${FM.icons.download}<span>Exportovať zmeny</span></button></div>`;
  }
  FM.offlineExport = () => {
    const r = window.api.offlineExport();
    if (!r) { U.toast('Nie sú žiadne zmeny'); return; }
    U.toast('Zmeny exportované', `${r.name} – vo Filamentári: Sklad filamentov → Offline súbor → Importovať zmeny.`, 'good');
    FM.rerender();
  };
  let current = null;

  FM.applyTheme = () => {
    const t = FM.store.settings().theme;
    const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  };

  // ---------- Späť a pamätanie posunu ----------
  const LABELS = { dashboard: 'Prehľad', calculator: 'Kalkulačka', estimates: 'Zoznam 3D návrhov', inventory: 'Sklad filamentov', supplies: 'Sklad doplnkov', printers: 'Tlačiarne', history: 'História tlačí', settings: 'Nastavenia' };
  const scrollMem = {};   // kde bola každá obrazovka posunutá
  const backStack = [];   // odkiaľ sme prišli (len prechody z obsahu, nie z ľavého menu)

  /**
   * @param opts.nav  prechod z ľavého menu – zabudne cestu späť
   * @param opts.back návrat tlačidlom Späť – obnoví presné miesto
   */
  FM.go = (name, params, opts) => {
    opts = opts || {};
    if (OFFLINE && !NAV.some(n => n[0] === name)) name = 'inventory'; // offline súbor má len sklady, kalkulačku a odhady
    const view = document.getElementById('view');
    if (current) scrollMem[current] = view.scrollTop;
    if (opts.nav) backStack.length = 0;
    else if (!opts.back && current && current !== name) { backStack.push({ view: current, scroll: view.scrollTop }); if (backStack.length > 20) backStack.shift(); }
    const prev = FM.views[current];
    if (prev && prev.destroy && current !== name) prev.destroy();
    current = name;
    const v = FM.views[name];
    if (v.open) v.open(params);
    renderChrome();
    view.scrollTop = 0;
    v.render(view);
    // Späť → presne to isté miesto; otvorenie s parametrom (napr. cievka do kalkulačky) → hore; inak naposledy použité miesto
    view.scrollTop = opts.back ? opts.scroll : (params ? 0 : (scrollMem[name] || 0));
  };

  let lastBack = 0;
  FM.back = () => {
    if (Date.now() - lastBack < 350) return false; // bočné tlačidlo myši môže prísť dvakrát
    const b = backStack.pop();
    if (!b) return false;
    lastBack = Date.now();
    document.querySelectorAll('.modal-backdrop').forEach(m => m.remove());
    if (FM.ui && FM.ui.closeSpoolPicker) FM.ui.closeSpoolPicker();
    FM.go(b.view, undefined, { back: true, scroll: b.scroll });
    return true;
  };

  FM.rerender = () => {
    if (!current) return;
    const view = document.getElementById('view');
    const top = view.scrollTop;
    renderChrome();
    FM.views[current].render(view);
    view.scrollTop = top;
  };

  function renderChrome() {
    const v = FM.views[current];
    const low = FM.views.inventory.suggestions ? FM.views.inventory.suggestions().length : 0;
    const review = FM.store.jobs().filter(j => j.needsReview).length;
    const lowSup = FM.store.lowSupplies().length;
    document.getElementById('sidebar').innerHTML = `
      <div class="brand">${FM.logoSvg(36)}<span class="brand-name">Filamentár</span></div>
      ${window.api.isDesktop ? '' : OFFLINE ? offlineBox() : '<div class="note info small demo-note" style="margin:0 4px 14px;padding:8px 10px">Náhľad so simulovanými dátami. Tlačiareň sa pripojí len v desktopovej aplikácii.</div>'}
      <nav class="nav">${NAV.map(([k, l, i]) => `<button class="${k === current ? 'active' : ''}" data-go="${k}">${FM.icons[i]}<span>${l}</span>${k === 'inventory' && low ? `<span class="count" title="Treba dokúpiť">${low}</span>` : ''}${k === 'supplies' && lowSup ? `<span class="count" title="Doplnky, ktoré dochádzajú">${lowSup}</span>` : ''}${k === 'history' && review ? `<span class="count" title="Na kontrolu" style="background:var(--warn)">${review}</span>` : ''}</button>`).join('')}</nav>
      <div data-update>${updateBox()}</div>
      ${OFFLINE ? '' : `<div class="side-printers" data-side-printers>${sidePrinters()}</div>
      <nav class="nav side-foot"><button class="${current === 'settings' ? 'active' : ''}" data-go="settings">${FM.icons.settings}<span>Nastavenia</span></button></nav>`}`;
    const back = backStack[backStack.length - 1];
    document.getElementById('topbar').innerHTML = `<div>${back ? `<button class="btn ghost sm back-btn" data-back title="Späť (Alt+←)">${FM.icons.back || '←'}Späť: ${U.esc(LABELS[back.view] || '')}</button>` : ''}<h1>${U.esc(v.title)}</h1><div class="sub">${v.subtitle ? v.subtitle.call(v) : ''}</div></div><div class="row">${v.actions ? v.actions.call(v) : ''}</div>`;
  }

  function openPendingSlice() {
    const f = FM.state.pendingSlice;
    if (!f) { FM.go('calculator'); return; }
    FM.state.pendingSlice = null;
    const c = FM.views.calculator;
    c.editing = null; c.job = null; c.plates = null; c.step = 1;
    FM.go('calculator');
    c.importBytes(f.name, f.data);
  }

  function updateBox() {
    const u = FM.state.update;
    if (!u) return '';
    if (u.state === 'ready') return `<div class="note info small" style="margin:12px 4px 0;padding:10px"><b>Nová verzia ${U.esc(u.version)} je pripravená.</b><button class="btn sm primary" data-update-install style="margin-top:8px;width:100%">${FM.icons.refresh}Reštartovať a aktualizovať</button></div>`;
    if (u.state === 'downloading') return `<div class="note small" style="margin:12px 4px 0;padding:10px">Sťahujem verziu ${U.esc(u.version || '')}… ${u.percent || 0} %<div class="progress" style="height:4px;margin-top:6px"><i style="width:${u.percent || 0}%"></i></div></div>`;
    if (u.state === 'available') return `<div class="note info small" style="margin:12px 4px 0;padding:10px"><b>Je dostupná verzia ${U.esc(u.version)}.</b><button class="btn sm primary" data-update-install style="margin-top:8px;width:100%">${FM.icons.download}Stiahnuť</button></div>`;
    return '';
  }
  FM.updateBox = updateBox;

  function sidePrinters() {
    return FM.store.printers().map(p => {
      const snap = ui.liveFor(p.id);
      const s = ui.printerStatus(p, snap);
      const st = snap.state || {};
      const printing = snap.status === 'connected' && ['RUNNING', 'PAUSE'].includes(st.gcodeState);
      return `<button class="side-printer" data-go="printers" data-id="${p.id}"><span class="status-dot ${s.dot}"></span><span class="nm">${U.esc(p.name || p.model)}</span><span class="st">${printing ? (st.percent || 0) + ' %' : U.esc(s.text)}</span>${printing ? `<span></span><span class="bar"><i style="width:${st.percent || 0}%"></i></span>` : ''}</button>`;
    }).join('');
  }

  // súbor pustený mimo miesta, ktoré ho prijme, nesmie otvoriť okno ako stránku
  document.addEventListener('dragover', e => e.preventDefault());
  document.addEventListener('drop', e => e.preventDefault());

  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) {
      e.preventDefault();
      const param = g.dataset.id ? { id: g.dataset.id } : (g.dataset.param || undefined);
      if (g.closest('.modal-backdrop')) g.closest('.modal-backdrop').remove();
      FM.go(g.dataset.go, param, { nav: !!g.closest('#sidebar') });
      return;
    }
    if (e.target.closest('[data-back]')) { FM.back(); return; }
    if (e.target.closest('[data-update-install]')) { window.api.updateInstall(); return; }
    if (e.target.closest('[data-offline-export]')) { FM.offlineExport(); return; }
    const a = e.target.closest('#topbar [data-act]');
    if (a) { const v = FM.views[current]; if (v.onAction) v.onAction(a.dataset.act); }
  });

  document.addEventListener('keydown', e => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === 'ArrowLeft') { e.preventDefault(); FM.back(); return; }
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const idx = ['1', '2', '3', '4', '5'].indexOf(e.key);
    if (idx >= 0 && NAV[idx]) { e.preventDefault(); FM.go(NAV[idx][0], undefined, { nav: true }); }
    if (e.key === ',' && !OFFLINE) { e.preventDefault(); FM.go('settings', undefined, { nav: true }); }
  });
  window.addEventListener('resize', U.debounce(() => { const v = FM.views[current]; if (v && v.onResize) v.onResize(); }, 150));
  // bočné tlačidlo myši „späť“
  window.addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); FM.back(); } });

  async function start() {
    document.body.classList.add('platform-' + ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '').toLowerCase().replace(/^mac.*/, 'darwin').replace(/^win.*/, 'win32'));
    await FM.store.init();
    FM.applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', FM.applyTheme); else if (mq.addListener) mq.addListener(FM.applyTheme); // staršie Safari
    FM.store.on('data', kind => {
      if (kind === 'menu:import-backup') { FM.restoreBackup(); return; }
      if (kind === 'menu:back') { FM.back(); return; }
      const v = FM.views[current];
      const ae = document.activeElement;
      const typing = ae && document.getElementById('view').contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
      if (document.querySelector('.modal-backdrop') || typing) { FM._pendingData = kind; return; }
      if (v && v.onData) v.onData(kind); else FM.rerender();
    });
    FM.store.on('slice', (f, open) => {
      if (open) { openPendingSlice(); return; }
      const c = FM.views.calculator;
      const blank = !c.job || (!c.job.name && !(c.job.timeMin > 0) && !(c.job.filaments || []).some(x => x.grams > 0));
      if (current === 'calculator' && !c.editing && blank) { openPendingSlice(); return; }
      U.toast('Nový narezaný súbor', f.name, 'good', { label: 'Otvoriť v kalkulačke', onClick: openPendingSlice });
    });
    FM.store.on('update', () => {
      const box = document.querySelector('[data-update]');
      if (box) ui.setHtml(box, updateBox());
      const v = FM.views[current];
      if (v && v.onUpdate) v.onUpdate();
    });
    FM.store.on('printer', (id, what) => {
      const side = document.querySelector('[data-side-printers]');
      if (side) ui.setHtml(side, sidePrinters());
      const v = FM.views[current];
      if (v && v.onPrinter) v.onPrinter(id, what);
    });
    // po zatvorení modálneho okna dobehne odložené prekreslenie
    new MutationObserver(() => {
      if (FM._pendingData && !document.querySelector('.modal-backdrop')) {
        const k = FM._pendingData; FM._pendingData = null;
        const v = FM.views[current];
        if (v && v.onData) v.onData(k); else FM.rerender();
      }
    }).observe(document.getElementById('modal-root'), { childList: true });
    document.getElementById('view').addEventListener('focusout', () => setTimeout(() => {
      const ae = document.activeElement;
      if (!FM._pendingData || document.querySelector('.modal-backdrop') || (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && document.getElementById('view').contains(ae))) return;
      const k = FM._pendingData; FM._pendingData = null;
      const v = FM.views[current];
      if (v && v.onData) v.onData(k); else FM.rerender();
    }, 150));
    const hash = location.hash.replace('#', '');
    const allowed = NAV.map(n => n[0]).concat(OFFLINE ? [] : ['settings']);
    FM.go(allowed.includes(hash) ? hash : OFFLINE ? 'inventory' : 'dashboard');
    FM.started = true;
  }

  const run = () => start().catch(err => console.error(err));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
