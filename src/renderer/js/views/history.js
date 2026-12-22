/* História tlačí a štatistiky */
(function () {
  const FM = window.FM;
  const U = FM.util, ui = FM.ui;

  const V = FM.views.history = {
    title: 'História tlačí',
    period: 'month', printer: '', status: '', q: '',
    subtitle() { return 'Zapísané tlače, ich náklady a spotreba'; },
    actions: () => `<button class="btn" data-act="csv">${FM.icons.download}Exportovať CSV</button><button class="btn primary" data-act="new">${FM.icons.plus}Zapísať tlač</button>`,
    onAction(act) {
      if (act === 'new') { FM.views.calculator.editing = null; FM.views.calculator.job = null; FM.go('calculator'); }
      if (act === 'csv') this.exportCsv();
    },
    onData() { FM.rerender(); },

    range() {
      const now = new Date();
      const y = now.getFullYear(), m = now.getMonth();
      switch (this.period) {
        case 'month': return [new Date(y, m, 1), new Date(y, m + 1, 1)];
        case 'prev': return [new Date(y, m - 1, 1), new Date(y, m, 1)];
        case '90': return [new Date(Date.now() - 90 * 86400000), new Date(Date.now() + 86400000)];
        case 'year': return [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
        default: return [new Date(2000, 0, 1), new Date(2100, 0, 1)];
      }
    },

    list() {
      const [a, b] = this.range();
      const q = this.q.toLowerCase();
      return FM.store.jobs().filter(j => {
        const d = new Date(j.date);
        if (d < a || d >= b) return false;
        if (this.printer && j.printerId !== this.printer) return false;
        if (this.status === 'done' && j.status !== 'done') return false;
        if (this.status === 'failed' && !['failed', 'cancelled'].includes(j.status)) return false;
        if (this.status === 'plan' && !['planned', 'quote'].includes(j.status)) return false;
        if (this.status === 'review' && !j.needsReview) return false;
        if (q && !`${j.name} ${j.notes || ''}`.toLowerCase().includes(q)) return false;
        return true;
      }).sort((x, y) => new Date(y.date) - new Date(x.date));
    },

    render(root) {
      this.root = root;
      const all = FM.store.jobs();
      if (!all.length) {
        root.innerHTML = `<div class="panel">${ui.empty('História je prázdna', 'Tlače z pripojených tlačiarní sa sem zapíšu samé po skončení. Ručne ich uložíš z kalkulačky.', `<button class="btn primary" data-go="calculator">${FM.icons.calc}Otvoriť kalkulačku</button>`)}</div>`;
        return;
      }
      const list = this.list();
      const counted = list.filter(j => j.status !== 'quote' && j.status !== 'planned');
      const cost = j => j.cost || FM.store.compute(j);
      const tot = counted.reduce((acc, j) => { const c = cost(j); acc.cost += c.cost; acc.grams += c.grams; acc.kwh += c.energyKWh; acc.h += c.hours; c.breakdown.forEach(b => { acc.bd[b.key] = (acc.bd[b.key] || 0) + b.value; }); return acc; }, { cost: 0, grams: 0, kwh: 0, h: 0, bd: {} });
      const failed = counted.filter(j => j.status === 'failed' || j.status === 'cancelled');
      const failCost = failed.reduce((a, j) => a + cost(j).cost, 0);
      const review = all.filter(j => j.needsReview).length;
      const labels = { material: 'Filament', energy: 'Elektrina', machine: 'Opotrebenie tlačiarne', labor: 'Práca', extras: 'Doplnky a balenie', failure: 'Rezerva na zlyhanie' };

      const now = new Date();
      const months = [];
      for (let i = 11; i >= 0; i--) {
        const a = new Date(now.getFullYear(), now.getMonth() - i, 1), b = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const s = FM.store.summary(a, b);
        months.push({ label: U.monthShort(a.getFullYear(), a.getMonth()), title: U.monthName(a.getFullYear(), a.getMonth()), value: s.cost, extra: `${s.count} ${U.plural(s.count, 'tlač', 'tlače', 'tlačí')} · ${U.grams(s.grams)} · ${U.fmt(s.kWh, 1)} kWh` });
      }

      root.innerHTML = `
        <div class="toolbar">
          <div class="chips">${[['month', 'Tento mesiac'], ['prev', 'Minulý mesiac'], ['90', '90 dní'], ['year', 'Tento rok'], ['all', 'Všetko']].map(([k, l]) => `<button class="chip ${this.period === k ? 'on' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
          <select class="input" data-printer style="width:170px" aria-label="Tlačiareň"><option value="">Všetky tlačiarne</option>${FM.store.printers().map(p => `<option value="${p.id}" ${this.printer === p.id ? 'selected' : ''}>${U.esc(p.name || p.model)}</option>`).join('')}</select>
          <select class="input" data-status style="width:180px" aria-label="Stav"><option value="">Všetky stavy</option><option value="done" ${this.status === 'done' ? 'selected' : ''}>Vytlačené</option><option value="failed" ${this.status === 'failed' ? 'selected' : ''}>Zlyhané a zrušené</option><option value="plan" ${this.status === 'plan' ? 'selected' : ''}>Plánované a odhady</option><option value="review" ${this.status === 'review' ? 'selected' : ''}>Na kontrolu${review ? ' (' + review + ')' : ''}</option></select>
          <div class="search">${FM.icons.search}<input class="input" data-q placeholder="Hľadať podľa názvu" value="${U.esc(this.q)}"></div>
        </div>
        ${review && this.status !== 'review' ? `<div class="note warn row" style="margin-bottom:14px">${FM.icons.warn}<span class="grow"><b>${review} ${U.plural(review, 'záznam čaká', 'záznamy čakajú', 'záznamov čaká')} na kontrolu.</b> Pri automatickom zázname chýbala spotreba filamentu alebo priradenie cievky.</span><button class="btn sm" data-show-review>Zobraziť</button></div>` : ''}
        <div class="panel kpi-strip">
          <div class="kpi"><div class="lbl">Tlače</div><div class="val">${counted.length}</div><div class="sub">${failed.length ? `${failed.length} nepodarených za ${U.money(failCost)}` : 'bez zlyhaní'}</div></div>
          <div class="kpi"><div class="lbl">Náklady</div><div class="val">${U.money(tot.cost)}</div><div class="sub">priemerne ${U.money(counted.length ? tot.cost / counted.length : 0)} na tlač</div></div>
          <div class="kpi"><div class="lbl">Filament</div><div class="val">${U.grams(tot.grams)}</div><div class="sub">${U.money(tot.bd.material || 0)}</div></div>
          <div class="kpi"><div class="lbl">Elektrina</div><div class="val">${U.fmt(tot.kwh, 1)} kWh</div><div class="sub">${U.money(tot.bd.energy || 0)}</div></div>
          <div class="kpi"><div class="lbl">Čas tlače</div><div class="val">${U.duration(tot.h * 60)}</div><div class="sub">opotrebenie ${U.money(tot.bd.machine || 0)}</div></div>
        </div>
        <div class="cols" style="grid-template-columns:minmax(0,1.5fr) minmax(300px,1fr);margin-bottom:18px">
          <div class="panel"><div class="panel-head"><h2>Posledných 12 mesiacov</h2></div>${FM.charts.bars(months, { fmt: v => U.money(v), fmtAxis: v => U.money(v, { digits: 0 }), height: 190, label: 'Náklady po mesiacoch' })}</div>
          <div class="panel"><div class="panel-head"><h2>Na čo išli peniaze</h2></div>${tot.cost > 0 ? FM.charts.breakdown(Object.keys(labels).map(k => ({ key: k, label: labels[k], value: tot.bd[k] || 0 }))) : '<p class="muted">Za toto obdobie nie sú žiadne náklady.</p>'}</div>
        </div>
        <div class="panel flush">${list.length ? `<table class="list"><thead><tr><th>Dátum</th><th></th><th>Názov</th><th>Tlačiareň</th><th class="num">Čas</th><th>Filament</th><th class="num">kWh</th><th class="num">Náklady</th><th class="num">Cena</th><th>Stav</th><th></th></tr></thead><tbody>
          ${list.map(j => { const c = cost(j); return `<tr class="click ${j.needsReview ? 'review' : ''}" data-job="${j.id}">
            <td class="nowrap">${U.date(j.date)}<div class="muted tiny">${U.time(j.date)}</div></td>
            <td style="width:52px">${j.thumbnail ? `<img class="thumb-sm" src="${j.thumbnail}" alt="">` : ''}</td>
            <td class="nm"><b>${U.nm(j.name)}</b>${c.totalPieces > 1 ? ` <span class="muted">· ${c.totalPieces} ks</span>` : ''}${FM.calc.isQuote(j) && j.items.length > 1 ? ` <span class="muted">· ${j.items.length} ${U.plural(j.items.length, 'vec', 'veci', 'vecí')}</span>` : ''}<div class="muted tiny">${j.source === 'printer' ? 'z tlačiarne' : j.source === '3mf' ? 'zo súboru .3mf' : j.source === 'gcode' ? 'z G-kódu' : 'ručne'}${j.needsReview ? ' · <span style="color:var(--warn)">skontrolovať</span>' : ''}${j.notes ? ' · ' + U.esc(j.notes) : ''}</div></td>
            <td>${U.esc(FM.store.printerName(j.printerId))}</td>
            <td class="num nowrap">${U.duration(c.hours * 60)}</td>
            <td><div class="row" style="gap:6px">${ui.swatches(j)}<span class="nowrap">${U.grams(c.grams)}</span></div></td>
            <td class="num">${U.fmt(c.energyKWh, 2)}${c.energyMeasured ? '' : '<span class="muted">*</span>'}</td>
            <td class="num"><b>${U.money(c.cost)}</b></td>
            <td class="num">${j.status === 'quote' || j.status === 'planned' ? U.money(c.priceGross) : '<span class="muted">–</span>'}</td>
            <td>${ui.jobStatus(j)}</td>
            <td class="right nowrap"><button class="btn sm ghost icon" data-del="${j.id}" aria-label="Vymazať">${FM.icons.trash}</button></td></tr>`; }).join('')}
          </tbody></table>` : '<div class="empty">Tomuto filtru nezodpovedá žiadna tlač.</div>'}</div>
        <p class="muted small" style="margin-top:8px">* odhad spotreby podľa príkonu tlačiarne. Bez hviezdičky = namerané smart zásuvkou alebo zadané ručne. Plánované tlače a odhady sa do súčtov nezapočítavajú.</p>`;

      root.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => { this.period = b.dataset.period; this.render(root); }));
      root.querySelector('[data-printer]').addEventListener('change', e => { this.printer = e.target.value; this.render(root); });
      root.querySelector('[data-status]').addEventListener('change', e => { this.status = e.target.value; this.render(root); });
      root.querySelector('[data-q]').addEventListener('input', U.debounce(e => { this.q = e.target.value; this.render(root); const i = root.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250));
      const sr = root.querySelector('[data-show-review]'); if (sr) sr.addEventListener('click', () => { this.status = 'review'; this.period = 'all'; this.render(root); });
      root.querySelectorAll('tr[data-job]').forEach(tr => tr.addEventListener('click', e => {
        if (e.target.closest('[data-del]')) return;
        FM.go('calculator', { jobId: tr.dataset.job });
      }));
      root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        const j = FM.store.jobs().find(x => x.id === b.dataset.del);
        const ded = (j.deducted || []).reduce((a, x) => a + x.grams, 0);
        const sup = (j.deductedSupplies || []).map(x => { const s = FM.store.supply(x.supplyId); return s ? `${FM.supplies.qty(x.qty, s.unit)} ${U.esc(FM.models.supplyTitle(s))}` : null; }).filter(Boolean);
        const what = [ded ? `${U.grams(ded)} filamentu na cievky` : '', sup.length ? `doplnky do skladu (${sup.join(', ')})` : ''].filter(Boolean).join(' a ');
        const el = await U.confirm(`Vymazať záznam „${j.name}“?`, { danger: true, okLabel: 'Vymazať', extra: what ? `<label class="check"><input type="checkbox" name="restore" checked> Vrátiť ${what}</label>` : ' ' });
        if (!el) return;
        const restore = !!(el.querySelector && el.querySelector('[name=restore]') && el.querySelector('[name=restore]').checked);
        await FM.store.removeJob(j.id, { restore });
        U.toast('Záznam vymazaný', restore && what ? (sup.length && ded ? 'Filament aj doplnky sa vrátili do skladu.' : sup.length ? 'Doplnky sa vrátili do skladu.' : 'Filament sa vrátil do skladu.') : '');
        FM.rerender();
      }));
    },

    async exportCsv() {
      const rows = [['Dátum', 'Názov', 'Tlačiareň', 'Stav', 'Kusov', 'Čas (min)', 'Filament (g)', 'Energia (kWh)', 'Filament', 'Elektrina', 'Opotrebenie', 'Práca', 'Doplnky', 'Rezerva', 'Náklady spolu', 'Predajná cena', 'Poznámka']];
      const num = v => String(Math.round(v * 100) / 100).replace('.', ',');
      this.list().forEach(j => {
        const c = j.cost || FM.store.compute(j);
        const bd = Object.fromEntries(c.breakdown.map(b => [b.key, b.value]));
        rows.push([U.dateTime(j.date), j.name, FM.store.printerName(j.printerId), { done: 'Hotovo', failed: 'Zlyhalo', cancelled: 'Zrušené', planned: 'Plánované', quote: 'Odhad' }[j.status] || j.status, c.totalPieces, Math.round(c.hours * 60), num(c.grams), num(c.energyKWh), num(bd.material), num(bd.energy), num(bd.machine), num(bd.labor), num(bd.extras), num(bd.failure), num(c.cost), num(c.priceGross), j.notes || '']);
      });
      const r = await window.api.saveFile({ defaultName: `filamentar-historia-${U.today()}.csv`, content: '﻿' + U.csv(rows), filters: [{ name: 'CSV (Excel)', extensions: ['csv'] }] });
      if (r && r.ok) U.toast('Export hotový', r.path || 'CSV súbor je uložený.', 'good');
    }
  };
})();
