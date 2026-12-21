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
      const recent = d.jobs.filter(j => j.status !== 'quote').sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 7);

      const months = [];
      for (let i = 5; i >= 0; i--) {
        const a = new Date(now.getFullYear(), now.getMonth() - i, 1), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const s = FM.store.summary(a, b);
        months.push({ label: U.monthShort(a.getFullYear(), a.getMonth()), title: U.monthName(a.getFullYear(), a.getMonth()), value: s.cost, extra: `${s.count} ${U.plural(s.count, 'tlač', 'tlače', 'tlačí')} · ${U.grams(s.grams)}` });
      }

      root.innerHTML = `
        <div class="kpis">
          ${kpi('Náklady tento mesiac', U.money(cur.cost), `minulý mesiac ${U.money(prev.cost)}`)}
          ${kpi('Spotrebovaný filament', U.grams(cur.grams), `minulý mesiac ${U.grams(prev.grams)}`)}
          ${kpi('Elektrina', U.fmt(cur.kWh, 1) + ' kWh', `${U.money(cur.kWh * FM.calc.electricityPrice(FM.store.settings()).price)} pri aktuálnej cene`)}
          ${kpi('Čas tlače', U.duration(cur.minutes), `${cur.count} ${U.plural(cur.count, 'tlač', 'tlače', 'tlačí')}`)}
          ${kpi('Úspešnosť', rate === null ? '–' : rate + ' %', cur.failed ? `${cur.failed} ${U.plural(cur.failed, 'nepodarená', 'nepodarené', 'nepodarených')}` : 'bez zlyhaní')}
        </div>
        <div class="cols dash">
          <div class="stack">
            <div class="panel">
              <div class="panel-head"><h2>Tlačiarne</h2><button class="btn sm ghost" data-go="printers">Spravovať</button></div>
              ${d.printers.length ? `<div class="printer-grid">${d.printers.map(p => ui.printerCard(p)).join('')}</div>` : ui.empty('Zatiaľ žiadna tlačiareň', 'Pridaj Bambu Lab tlačiareň – použije sa na výpočet elektriny a opotrebenia a uvidíš tu priebeh tlače.', `<button class="btn primary" data-go="printers" data-param="account">${FM.icons.user}Pridať z Bambu účtu</button> <button class="btn" data-go="printers" data-param="new">${FM.icons.plus}Pridať ručne</button>`)}
            </div>
            <div class="panel">
              <div class="panel-head"><h2>Náklady po mesiacoch</h2><button class="btn sm ghost" data-go="history">História</button></div>
              ${FM.charts.bars(months, { fmt: v => U.money(v), fmtAxis: v => U.money(v, { digits: 0 }), label: 'Náklady za posledných 6 mesiacov' })}
            </div>
          </div>
          <div class="stack">
            <div class="panel">
              <div class="panel-head"><h2>Dochádza</h2><button class="btn sm ghost" data-go="inventory" data-param="shopping">${FM.icons.cart}Nákupný zoznam</button></div>
              ${low.length ? `<div class="stack tight">${low.slice(0, 6).map(s => lowRow(s, rates)).join('')}</div>` : '<p class="muted">Všetkých filamentov je dosť. Hranicu pre upozornenie nastavíš pri každej cievke.</p>'}
              ${lowSup.length ? `<div class="sup-dash"><span class="muted small">Doplnky</span>${lowSup.slice(0, 5).map(x => `<button type="button" class="sup-dash-row" data-sup="${x.id}">${FM.supplies.icon(x.category)}<span class="grow">${U.esc(FM.models.supplyTitle(x))}</span><span class="badge warn">${FM.supplies.qty(x.remaining, x.unit)}</span></button>`).join('')}</div>` : ''}
            </div>
            <div class="panel">
              <div class="panel-head"><h2>Posledné tlače</h2><button class="btn sm ghost" data-go="history">Všetky</button></div>
              ${recent.length ? `<table class="list"><tbody>${recent.map(j => `<tr class="click ${j.needsReview ? 'review' : ''}" data-job="${j.id}">
                <td style="width:48px">${j.thumbnail ? `<img class="thumb-sm" src="${j.thumbnail}" alt="">` : ui.swatches(j)}</td>
                <td><div style="font-weight:600">${U.esc(j.name)}</div><div class="muted tiny">${U.daysAgo(j.date)} · ${U.esc(FM.store.printerName(j.printerId))}</div></td>
                <td class="num"><div style="font-weight:600">${U.money((j.cost || FM.store.compute(j)).cost)}</div><div>${ui.jobStatus(j)}</div></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Tlače sa sem zapíšu automaticky z pripojených tlačiarní alebo ich uložíš z kalkulačky.</p>'}
            </div>
          </div>
        </div>`;
      root.querySelectorAll('[data-job]').forEach(tr => tr.addEventListener('click', () => FM.go('calculator', { jobId: tr.dataset.job })));
      root.querySelectorAll('[data-sup]').forEach(b => b.addEventListener('click', () => FM.go('supplies', { id: b.dataset.sup })));
      root.querySelectorAll('[data-printer]').forEach(b => b.addEventListener('click', () => FM.go('printers', { id: b.dataset.printer })));
    },

    onPrinter(id) {
      if (!this.root) return;
      const p = FM.store.printer(id);
      if (!p) return;
      const snap = ui.liveFor(id);
      const stage = this.root.querySelector(`[data-svg="${id}"]`);
      const info = this.root.querySelector(`[data-info="${id}"]`);
      if (stage) {
        const sig = ui.svgSignature(p, snap);
        if (stage.dataset.sig !== sig) {
          const card = stage.closest('.printer-card');
          const tmp = document.createElement('div'); tmp.innerHTML = ui.printerCard(p);
          card.replaceWith(tmp.firstElementChild);
          this.root.querySelector(`[data-printer="${id}"]`).addEventListener('click', () => FM.go('printers', { id }));
          return;
        }
      }
      if (info) ui.setHtml(info, ui.printerInfo(p, snap));
    }
  };

  function kpi(lbl, val, sub) { return `<div class="kpi"><div class="lbl">${U.esc(lbl)}</div><div class="val">${U.esc(val)}</div><div class="sub">${U.esc(sub)}</div></div>`; }

  function lowRow(s, rates) {
    const days = ui.forecast(s, rates);
    const frac = s.netWeight ? s.remaining / s.netWeight : 0;
    return `<div class="row" style="gap:12px">
      <div style="width:42px;height:42px;flex:none">${FM.spoolSvg(s.colorHex, frac)}</div>
      <div class="grow"><div style="font-weight:600">${U.esc(FM.store.spoolLabel(s))}</div><div class="muted tiny">${U.esc(s.code)}${days !== null ? ` · pri tvojej spotrebe vydrží asi ${days} ${U.plural(days, 'deň', 'dni', 'dní')}` : ''}</div></div>
      <span class="badge ${s.remaining <= 50 ? 'bad' : 'warn'}">${U.grams(s.remaining)}</span>
    </div>`;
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
        <div class="printer-stage" style="border:1px solid var(--line);border-radius:12px">${FM.printerSvg('P1S', { gcodeState: 'RUNNING', percent: 55, color: '#F27A1A', nozzle: { cur: 220 }, ams: [{ id: '0', trays: [{ id: '0', color: '#1B1B1D', remain: 70 }, { id: '1', color: '#F4F4F1', remain: 90 }, { id: '2', color: '#F27A1A', remain: 40 }, { id: '3', color: '#1F5FC4', remain: 100 }] }], trayNow: '2' }, {})}</div>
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
