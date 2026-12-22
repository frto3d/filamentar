/* Prehľad */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui;

  const V = FM.views.dashboard = {
    title: 'Prehľad',
    subtitle: () => new Date().toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' }),
    actions: () => `<button class="btn" data-go="inventory" data-param="new">${FM.icons.plus}Pridať cievku</button><button class="btn primary" data-go="calculator">${FM.icons.calc}Nová kalkulácia</button>`,

    render(root) {
      this.root = root;
      const d = FM.state.data;
      if (!d.printers.length && !d.spools.length && !d.jobs.length) { root.innerHTML = welcome(); bindWelcome(root); return; }
      const now = new Date();
      const mStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const cur = FM.store.summary(mStart, new Date(now.getFullYear(), now.getMonth() + 1, 1));
      const prev = FM.store.summary(prevStart, mStart);
      const rate = cur.ok + cur.failed ? Math.round(cur.ok / (cur.ok + cur.failed) * 100) : null;

      const low = FM.store.activeSpools().filter(s => !s.noRebuy && Number(s.remaining) <= Number(s.lowThreshold || FM.store.settings().lowStockDefault)).sort((a, b) => a.remaining - b.remaining);
      const rates = FM.calc.consumptionByKey(d.jobs, d.spools, Number(FM.store.settings().forecastDays) || 60);
      const lowSup = FM.store.lowSupplies();
      const recent = d.jobs.filter(j => j.status !== 'quote').sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6);

      const months = [];
      for (let i = 5; i >= 0; i--) {
        const a = new Date(now.getFullYear(), now.getMonth() - i, 1), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const s = FM.store.summary(a, b);
        months.push({ label: U.monthShort(a.getFullYear(), a.getMonth()), title: U.monthName(a.getFullYear(), a.getMonth()), value: s.cost, extra: `${s.count} ${U.plural(s.count, 'tlač', 'tlače', 'tlačí')}, ${U.grams(s.grams)}` });
      }

      root.innerHTML = `
        <div data-stage>${this.stageSection()}</div>
        <div class="panel kpi-strip">
          ${kpi('Náklady tento mesiac', U.money(cur.cost), `minulý mesiac ${U.money(prev.cost)}`)}
          ${kpi('Spotrebovaný filament', U.grams(cur.grams), `minulý mesiac ${U.grams(prev.grams)}`)}
          ${kpi('Elektrina', U.fmt(cur.kWh, 1) + ' kWh', `${U.money(cur.kWh * FM.calc.electricityPrice(FM.store.settings()).price)} pri aktuálnej cene`)}
          ${kpi('Čas tlače', U.duration(cur.minutes), `${cur.count} ${U.plural(cur.count, 'tlač', 'tlače', 'tlačí')}`)}
          ${kpi('Úspešnosť', rate === null ? '–' : rate + ' %', cur.failed ? `${cur.failed} ${U.plural(cur.failed, 'nepodarená', 'nepodarené', 'nepodarených')}` : 'bez zlyhaní')}
        </div>
        <div class="dash-3">
          <div class="panel">
            <div class="panel-head"><h2>Náklady po mesiacoch</h2><button class="btn sm ghost" data-go="history">História</button></div>
            ${FM.charts.columns(months, { fmt: v => U.money(v, { digits: 0 }), full: v => U.money(v), label: 'Náklady za posledných 6 mesiacov' })}
          </div>
          <div class="panel">
            <div class="panel-head"><h2>Posledné tlače</h2><button class="btn sm ghost" data-go="history">Všetky</button></div>
            ${recent.length ? `<table class="list prints"><thead><tr><th>Čo a na čom</th><th class="num">Náklady</th></tr></thead><tbody>${recent.map(j => `<tr class="click ${j.needsReview ? 'review' : ''}" data-job="${j.id}">
              <td><div class="row" style="gap:12px">${ui.printTile(j.thumbnail, 'sm', ui.swatches(j))}<div style="min-width:0"><div class="pr-name">${U.esc(j.name)}</div><div class="muted small">${U.esc(FM.store.printerName(j.printerId))}, ${U.daysAgo(j.date)}</div></div></div></td>
              <td class="num"><div style="font-weight:600">${U.money((j.cost || FM.store.compute(j)).cost)}</div>${j.status === 'done' ? '' : `<div>${ui.jobStatus(j)}</div>`}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Tlače sa sem zapíšu automaticky z pripojených tlačiarní alebo ich uložíš z kalkulačky.</p>'}
          </div>
          <div class="panel">
            <div class="panel-head"><h2>Dochádza</h2><button class="btn sm ghost" data-go="inventory" data-param="shopping">${FM.icons.cart}Nákupný zoznam</button></div>
            ${low.length || lowSup.length ? `<div class="low-list">${low.slice(0, 6).map(s => lowRow(s, rates)).join('')}${lowSup.slice(0, 5).map(x => `<button type="button" class="low-row" data-sup="${x.id}"><span class="low-ic">${FM.supplies.icon(x.category)}</span><span class="grow"><b>${U.esc(FM.models.supplyTitle(x))}</b><span class="muted small">doplnok</span></span><span class="badge warn">${FM.supplies.qty(x.remaining, x.unit)}</span></button>`).join('')}</div>` : ''}
            ${low.length ? '' : `<p class="muted" style="margin:${lowSup.length ? '10px' : '0'} 0 0">Všetkých filamentov je dosť. Hranicu pre upozornenie nastavíš pri každej cievke.</p>`}
          </div>
        </div>`;
      this.bindStage(root);
      root.querySelectorAll('[data-job]').forEach(tr => tr.addEventListener('click', () => FM.go('calculator', { jobId: tr.dataset.job })));
      root.querySelectorAll('[data-sup]').forEach(b => b.addEventListener('click', () => FM.go('supplies', { id: b.dataset.sup })));
      root.querySelectorAll('[data-spool]').forEach(b => b.addEventListener('click', () => FM.go('inventory', { id: b.dataset.spool })));
    },

    /** Mierka kresieb (px na mm) a rozdelenie do radov; každý rad má výšku podľa svojej najvyššej tlačiarne. */
    metrics() {
      const list = FM.store.printers(), n = list.length;
      const arts = list.map(p => ui.artFor(p));
      const max = n >= 3 ? 0.37 : n === 2 ? 0.42 : 0.46;
      // do jedného radu: kresby sa trochu zmenšia, a keď to nestačí, tlačiarne sa rozdelia do rovnakých radov (4 → 2 + 2)
      const free = (document.getElementById('view').clientWidth || 1200) - 70;
      const need = (row, k) => row.reduce((a, i) => a + Math.max(236, ui.stageWidth(arts[i], k)), 0);
      let sc = 0.3, rows = [];
      for (let r = 1; r <= Math.max(1, n); r++) {
        const per = Math.ceil(n / r);
        rows = [];
        for (let i = 0; i < n; i += per) rows.push(list.slice(i, i + per).map((_, d) => i + d));
        let k = max;
        while (k > 0.3 && !rows.every(row => need(row, k) <= free)) k -= 0.01;
        sc = Math.round(k * 100) / 100;
        if (rows.every(row => need(row, sc) <= free)) break;
      }
      const out = rows.map(row => ({ ids: row.map(i => list[i].id), H: Math.round(Math.max(rows.length > 1 ? 240 : 290, ...row.map(i => ui.stageNeed(arts[i], sc)))) }));
      return { sc, rows: out, key: JSON.stringify([sc, out]), H: id => (out.find(r => r.ids.includes(id)) || { H: 290 }).H };
    },
    /** Všetky tlačiarne vedľa seba na jednom stole. */
    stageSection() {
      const list = FM.store.printers();
      if (!list.length) return `<div class="panel" style="margin-bottom:18px"><div class="panel-head"><h2>Tlačiarne</h2></div>${ui.empty('Zatiaľ žiadna tlačiareň', 'Pridaj Bambu Lab tlačiareň – použije sa na výpočet elektriny a opotrebenia a uvidíš tu priebeh tlače.', `<button class="btn primary" data-go="printers" data-param="account">${FM.icons.user}Pridať z Bambu účtu</button> <button class="btn" data-go="printers" data-param="new">${FM.icons.plus}Pridať ručne</button>`)}</div>`;
      const m = this.stageM = this.metrics();
      return `<section class="pstage wall" aria-label="Tlačiarne">${m.rows.map(r => `<div class="ps-line">${r.ids.map(id => ui.stageCol(FM.store.printer(id), m.sc, r.H)).join('')}</div>`).join('')}</section>`;
    },
    onResize() {
      if (!this.root || !this.stageM) return;
      const m = this.metrics(), box = this.root.querySelector('[data-stage]');
      if (box && m.key !== this.stageM.key) { box.innerHTML = this.stageSection(); this.bindStage(box); }
    },
    bindStage(root) {
      root.querySelectorAll('[data-printer]').forEach(b => b.addEventListener('click', () => FM.go('printers', { id: b.dataset.printer })));
    },

    onPrinter(id, what) {
      if (!this.root || what === 'log') return;
      const p = FM.store.printer(id);
      const col = this.root.querySelector(`[data-printer="${id}"]`);
      if (!p || !col) return;
      const snap = ui.liveFor(id);
      const art = col.querySelector('[data-svg]');
      if (art.dataset.sig !== ui.svgSignature(p, snap)) {
        // zmenila sa výška alebo šírka kresby (napr. pribudol AMS): prekresliť celý pás
        const m = this.metrics(), box = this.root.querySelector('[data-stage]');
        if (m.key !== this.stageM.key) { box.innerHTML = this.stageSection(); this.bindStage(box); return; }
        const tmp = document.createElement('div'); tmp.innerHTML = ui.stageCol(p, m.sc, m.H(id));
        const next = tmp.firstElementChild, focus = document.activeElement === col;
        col.replaceWith(next);
        next.addEventListener('click', () => FM.go('printers', { id }));
        if (focus) next.focus();
        return;
      }
      ui.setHtml(col.querySelector('[data-notes]'), ui.stageNotes(p, snap, ui.artFor(p, snap), this.stageM.sc, this.stageM.H(id)));
      ui.setHtml(col.querySelector('[data-info]'), ui.stageInfo(p, snap));
    }
  };

  function kpi(lbl, val, sub) { return `<div class="kpi"><div class="lbl">${U.esc(lbl)}</div><div class="val">${U.esc(val)}</div><div class="sub">${U.esc(sub)}</div></div>`; }

  function lowRow(s, rates) {
    const days = ui.forecast(s, rates);
    const frac = s.netWeight ? s.remaining / s.netWeight : 0;
    return `<button type="button" class="low-row" data-spool="${s.id}"><span class="low-ic">${FM.spoolEdge(s.colorHex, frac, { w: 30, h: 46, flange: FM.flangeOf(s), colors: s.colors })}</span>
      <span class="grow"><b>${U.esc(FM.store.spoolLabel(s))}</b><span class="muted small">${U.esc(s.code)}${days !== null ? `, vydrží asi ${days} ${U.plural(days, 'deň', 'dni', 'dní')}` : ''}</span></span>
      <span class="badge ${s.remaining <= 50 ? 'bad' : 'warn'}">${U.grams(s.remaining)}</span></button>`;
  }

  function welcome() {
    const d = FM.state.data;
    const steps = [
      { done: d.printers.length > 0, t: 'Pridaj tlačiareň', p: 'Prihlás sa do Bambu účtu ako v Bambu Studiu a tlačiarne sa načítajú samé, aj so živým priebehom tlače. Model určí príkon pre výpočet elektriny.', b: `<button class="btn primary" data-go="printers" data-param="account">${FM.icons.user}Pridať z Bambu účtu</button>` },
      { done: !!d.settings.tariffConfirmed, t: 'Nastav cenu elektriny', p: `Teraz počítam s ${U.money(d.settings.tariff.price, { digits: 3 })} za kWh. Presnú cenu nájdeš na faktúre od dodávateľa.`, b: `<button class="btn" data-go="settings">${FM.icons.bolt}Otvoriť nastavenia</button>` },
      { done: d.spools.length > 0, t: 'Zapíš filamenty', p: 'Pri každej cievke cena a zostatok. Aplikácia ťa upozorní, keď niektorý dochádza.', b: `<button class="btn" data-go="inventory" data-param="new">${FM.icons.spool}Pridať cievku</button>` }
    ];
    return `<div class="welcome">
      <div class="welcome-hero">
        <div><h1>Koľko ťa naozaj stojí každá tlač</h1>
          <p>Filamentár sčíta filament, elektrinu, opotrebenie tlačiarne aj tvoj čas, sleduje zásoby cievok a ukáže, čo práve robia tvoje Bambu Lab tlačiarne.</p>
          <div class="row" style="margin-top:14px"><button class="btn" data-demo>${FM.icons.box}Vyskúšať s ukážkovými dátami</button></div></div>
        <div class="wall welcome-art">${FM.printerSvg('P1S', { gcodeState: 'RUNNING', percent: 55, color: '#F27A1A', nozzle: { cur: 220 }, ams: [{ id: '0', trays: [{ id: '0', color: '#1B1B1D', remain: 70 }, { id: '1', color: '#F4F4F1', remain: 90 }, { id: '2', color: '#F27A1A', remain: 40 }, { id: '3', color: '#1F5FC4', remain: 100 }] }], trayNow: '2' }, {})}</div>
      </div>
      <div class="steps">${steps.map((s, i) => `<div class="step ${s.done ? 'done' : ''}"><span class="n">${s.done ? 'Hotovo' : 'Krok ' + (i + 1)}</span><h3>${s.t}</h3><p>${s.p}</p><div>${s.b}</div></div>`).join('')}</div>
    </div>`;
  }

  function bindWelcome(root) {
    const b = root.querySelector('[data-demo]');
    if (b) b.addEventListener('click', async () => {
      const demo = FM.demo.build();
      const d = FM.state.data;
      await window.api.replaceData(Object.assign({}, d, { printers: demo.printers, spools: demo.spools, jobs: demo.jobs, shopping: demo.shopping, supplies: demo.supplies, meta: Object.assign({}, d.meta, { spoolCounter: 12 }) }));
      U.toast('Ukážkové dáta sú načítané', 'Odstrániš ich v Nastaveniach jedným tlačidlom.');
    });
  }
})();
