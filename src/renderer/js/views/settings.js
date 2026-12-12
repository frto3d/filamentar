/* Nastavenia */
(function () {
  const FM = window.FM;
  const U = FM.util, M = FM.models;

  FM.views.settings = {
    title: 'Nastavenia',
    subtitle: () => 'Zmeny sa ukladajú hneď',
    actions: () => '',
    onData(kind) { if (kind === 'all' || (kind && kind.startsWith('menu:'))) FM.rerender(); },

    render(root) {
      this.root = root;
      const s = FM.store.settings();
      const t = s.tariff;
      const mats = M.materialTable(s);
      const hasDemo = ['printers', 'spools', 'jobs'].some(c => FM.state.data[c].some(x => x.demo));
      const app = FM.state.app || {};
      root.innerHTML = `<div class="stack" style="max-width:980px">
        <div class="panel"><div class="panel-head"><h2>${FM.icons.bolt}Elektrina</h2></div>
          <div class="grid4">
            <label class="field">Sadzba<select class="input" name="tariff.mode"><option value="single" ${t.mode !== 'dual' ? 'selected' : ''}>Jednotarifová</option><option value="dual" ${t.mode === 'dual' ? 'selected' : ''}>Dvojtarifová (VT / NT)</option></select></label>
            <label class="field ${t.mode === 'dual' ? 'hidden' : ''}">Cena za kWh<div class="input-unit"><input class="input" name="tariff.price" data-num value="${t.price}"><span>${U.currency()}</span></div></label>
            <label class="field ${t.mode === 'dual' ? '' : 'hidden'}">Vysoká tarifa (VT)<div class="input-unit"><input class="input" name="tariff.high" data-num value="${t.high}"><span>${U.currency()}</span></div></label>
            <label class="field ${t.mode === 'dual' ? '' : 'hidden'}">Nízka tarifa (NT)<div class="input-unit"><input class="input" name="tariff.low" data-num value="${t.low}"><span>${U.currency()}</span></div></label>
            <label class="field ${t.mode === 'dual' ? '' : 'hidden'}">Časy nízkej tarify<input class="input" name="tariff.lowWindows" value="${U.esc(t.lowWindows)}" placeholder="22:00-06:00, 13:00-15:00"><span class="hint">Podľa HDO na tvojom odbernom mieste.</span></label>
          </div>
          <p class="muted small" style="margin-top:10px">Zadaj cenu za kWh vrátane distribúcie, poplatkov a DPH – tak, ako ju platíš na faktúre. Pri dvojtarife sa elektrina rozpočíta podľa času, kedy tlač beží.</p>
          <label class="check"><input type="checkbox" name="tariffConfirmed" ${s.tariffConfirmed ? 'checked' : ''}> Cena zodpovedá mojej faktúre</label>
        </div>

        <div class="panel"><div class="panel-head"><h2>${FM.icons.calc}Práca a predajná cena</h2></div>
          <div class="grid4">
            <label class="field">Mena<select class="input" name="currency">${['EUR', 'CZK', 'USD', 'GBP', 'PLN', 'HUF', 'CHF'].map(c => `<option ${s.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
            <label class="field">Hodinová sadzba za prácu<div class="input-unit"><input class="input" name="laborRate" data-num value="${s.laborRate}"><span>${U.currency()}/h</span></div></label>
            <label class="field">Prirážka (zisk)<div class="input-unit"><input class="input" name="markupPct" data-num value="${s.markupPct}"><span>%</span></div></label>
            <label class="field">Rezerva na zlyhanie<div class="input-unit"><input class="input" name="failurePct" data-num value="${s.failurePct}"><span>%</span></div><span class="hint">Koľko tlačí ti v priemere nevyjde.</span></label>
            <label class="field">Poplatok platformy<div class="input-unit"><input class="input" name="platformFeePct" data-num value="${s.platformFeePct}"><span>%</span></div><span class="hint">Napr. predaj cez e-shop alebo bazár.</span></label>
            <label class="field">Zaokrúhliť cenu za kus nahor na<div class="input-unit"><input class="input" name="roundPriceTo" data-num value="${s.roundPriceTo}"><span>${U.currency()}</span></div></label>
            <label class="field">Sadzba DPH<div class="input-unit"><input class="input" name="vatPct" data-num value="${s.vatPct}"><span>%</span></div></label>
            <label class="check" style="align-self:end;padding-bottom:8px"><input type="checkbox" name="vatEnabled" ${s.vatEnabled ? 'checked' : ''}> Som platiteľ DPH</label>
          </div>
        </div>

        <div class="panel"><div class="panel-head"><h2>${FM.icons.spool}Sklad a automatické záznamy</h2></div>
          <div class="grid4">
            <label class="field">Predvolená hranica „dochádza“<div class="input-unit"><input class="input" name="lowStockDefault" data-num value="${s.lowStockDefault}"><span>g</span></div></label>
            <label class="field">Spotrebu počítať za posledných<div class="input-unit"><input class="input" name="forecastDays" data-num value="${s.forecastDays}"><span>dní</span></div></label>
            <label class="field">Práca pri auto. zázname – príprava<div class="input-unit"><input class="input" name="autoJobPrepMin" data-num value="${s.autoJobPrepMin}"><span>min</span></div></label>
            <label class="field">Práca pri auto. zázname – na kus<div class="input-unit"><input class="input" name="autoJobPostMin" data-num value="${s.autoJobPostMin}"><span>min</span></div></label>
          </div>
          <div class="stack tight section-gap">
            <label class="check"><input type="checkbox" name="autoDeduct" ${s.autoDeduct ? 'checked' : ''}> Po skončení tlače odpočítať filament z priradených cievok</label>
            <label class="check"><input type="checkbox" name="runInBackground" ${s.runInBackground !== false ? 'checked' : ''}> Po zatvorení okna bežať ďalej v lište a zaznamenávať tlače</label>
          </div>
        </div>

        <div class="panel"><div class="panel-head"><h2>${FM.icons.file}Súbory zo slicera</h2></div>
          <p class="muted small">Vyber priečinok, kam ukladáš narezané súbory. V Bambu Studiu po narezaní použi <b>File → Export → Export plate sliced file</b> (v Orca Sliceri podobne) a ulož ho sem. Filamentár ho hneď prečíta a ukáže čas, spotrebu filamentu a cenu, ešte pred tlačou.</p>
          <div class="row wrap section-gap"><span class="badge ${s.watchFolder ? 'good' : ''}" style="max-width:520px;overflow:hidden;text-overflow:ellipsis">${s.watchFolder ? U.esc(s.watchFolder) : 'Priečinok nie je nastavený'}</span>
            <button class="btn" data-watch-choose>${FM.icons.folder}${s.watchFolder ? 'Zmeniť priečinok' : 'Vybrať priečinok'}</button>${s.watchFolder ? '<button class="btn ghost" data-watch-clear>Prestať sledovať</button>' : ''}</div>
        </div>

        <div class="panel"><div class="panel-head"><h2>Materiály</h2><span class="muted small">Predvolená cena sa použije, keď filament nemá priradenú cievku.</span></div>
          <table class="list"><thead><tr><th>Materiál</th><th>Hustota (g/cm³)</th><th>Predvolená cena za kg</th><th>Príkon tlačiarne ako pri</th><th>Teploty</th></tr></thead><tbody>
            ${Object.keys(mats).map(k => `<tr><td><b>${U.esc(k)}</b></td>
              <td><input class="input sm" data-mat="${U.esc(k)}" data-k="density" data-num value="${mats[k].density}" style="width:90px"></td>
              <td><div class="input-unit" style="width:130px"><input class="input sm" data-mat="${U.esc(k)}" data-k="price" data-num value="${mats[k].price}"><span>${U.currency()}</span></div></td>
              <td><select class="input sm" data-mat="${U.esc(k)}" data-k="powerClass" style="width:110px">${['PLA', 'PETG', 'ABS', 'PC'].map(c => `<option ${mats[k].powerClass === c ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
              <td class="muted small">${U.esc(mats[k].nozzle || '')}${mats[k].bed ? ' · podložka ' + U.esc(mats[k].bed) : ''}</td></tr>`).join('')}
          </tbody></table>
        </div>

        <div class="panel"><div class="panel-head"><h2>Vzhľad a upozornenia</h2></div>
          <div class="grid3">
            <label class="field">Vzhľad<select class="input" name="theme"><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Svetlý</option><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Tmavý</option><option value="system" ${s.theme === 'system' ? 'selected' : ''}>Podľa systému</option></select></label>
            <label class="field span2">Cesta k ffmpeg (kamera X1, P2S, X2D, H2)<input class="input" name="ffmpegPath" value="${U.esc(s.ffmpegPath)}" placeholder="nechaj prázdne – hľadá sa automaticky"></label>
          </div>
          <div class="stack tight section-gap">
            <label class="check"><input type="checkbox" name="notifyFinish" ${s.notifyFinish ? 'checked' : ''}> Upozorniť, keď tlač skončí alebo zlyhá</label>
            <label class="check"><input type="checkbox" name="notifyLowStock" ${s.notifyLowStock ? 'checked' : ''}> Upozorniť, keď filament klesne pod hranicu</label>
            <label class="check"><input type="checkbox" name="notifyErrors" ${s.notifyErrors ? 'checked' : ''}> Upozorniť na hlásenia tlačiarne (HMS)</label>
          </div>
        </div>

        <div class="panel"><div class="panel-head"><h2>${FM.icons.refresh}Aktualizácie</h2></div><div data-upd>${this.updateHtml()}</div></div>

        <div class="panel"><div class="panel-head"><h2>${FM.icons.folder}Dáta a záloha</h2></div>
          <p class="muted small">Všetko je uložené len v tomto počítači${app.dataPath ? `: <code>${U.esc(app.dataPath)}</code>` : ''}. Aplikácia si každý deň robí zálohu a posledných 14 si nechá.</p>
          <div class="row wrap section-gap">
            <button class="btn" data-backup>${FM.icons.download}Exportovať zálohu</button>
            <button class="btn" data-restore>${FM.icons.upload}Obnoviť zo zálohy</button>
            ${window.api.isDesktop ? `<button class="btn" data-folder>${FM.icons.folder}Otvoriť priečinok s dátami</button>` : ''}
            ${hasDemo ? `<button class="btn danger" data-clear-demo>${FM.icons.trash}Odstrániť ukážkové dáta</button>` : ''}
          </div>
          <p class="muted tiny section-gap">Filamentár ${U.esc(app.version || '')}. Copyright © 2026 FRTO3D. Príkon tlačiarní podľa Bambu Lab Wiki, protokol tlačiarní podľa komunitnej dokumentácie OpenBambuAPI.</p>
        </div>
      </div>`;
      this.bind(root);
    },

    updateHtml() {
      const u = FM.state.update || { state: 'off' };
      const cur = (FM.state.app && FM.state.app.version) || u.current || '';
      const msg = {
        dev: 'Aktualizácie fungujú v nainštalovanej aplikácii (nie pri spustení zo zdrojových súborov).',
        off: 'Automatické aktualizácie nie sú nastavené.',
        idle: 'Aplikácia skontroluje novú verziu pri spustení a potom každé 4 hodiny.',
        checking: 'Hľadám novú verziu…',
        latest: 'Máš najnovšiu verziu.' + (u.checkedAt ? ` Skontrolované o ${U.time(u.checkedAt)}.` : ''),
        downloading: `Sťahujem verziu ${u.version || ''}… ${u.percent || 0} %`,
        ready: `Verzia ${u.version} je stiahnutá. Nainštaluje sa po reštarte – alebo sama pri ďalšom ukončení aplikácie.`,
        available: `Je dostupná verzia ${u.version}. Na Macu ju stiahneš z GitHubu a presunieš do Aplikácií.`,
        error: u.error || 'Kontrola zlyhala.'
      }[u.state] || '';
      return `<div class="split"><div><div>Máš verziu <b>${U.esc(cur)}</b></div><div class="muted small" style="margin-top:2px;${u.state === 'error' ? 'color:var(--warn)' : ''}">${U.esc(msg)}</div>
          ${u.notes && (u.state === 'ready' || u.state === 'available') ? `<div class="note small" style="margin-top:8px;white-space:pre-line">${U.esc(u.notes)}</div>` : ''}</div>
        <div class="row" style="align-self:flex-start">${u.state === 'ready' ? `<button class="btn primary" data-update-install>${FM.icons.refresh}Reštartovať a aktualizovať</button>` : u.state === 'available' ? `<button class="btn primary" data-update-install>${FM.icons.download}Stiahnuť</button>` : ['dev', 'off'].includes(u.state) ? '' : `<button class="btn" data-update-check ${u.state === 'checking' || u.state === 'downloading' ? 'disabled' : ''}>${FM.icons.refresh}Skontrolovať teraz</button>`}</div></div>
        <details class="more section-gap" ${u.hasToken || /kľúč/i.test(u.error || '') ? 'open' : ''}><summary>${FM.icons.chevron}Kľúč na aktualizácie zo súkromného repozitára ${u.hasToken ? '<span class="badge good">uložený</span>' : ''}</summary>
          <div class="more-body stack">
            <p class="small muted">Treba ho len vtedy, keď je repozitár s aplikáciou súkromný. Kľúč vie aktualizácie iba čítať. Uloží sa zašifrovaný v tomto počítači a do zálohy sa nedostane.</p>
            <ol class="small" style="margin:0;padding-left:20px">
              <li>Na github.com klikni na svoju ikonu → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token.</li>
              <li>Názov napr. „Filamentár aktualizácie“, platnosť 1 rok, Repository access: <b>Only select repositories</b> → <b>filamentar</b>.</li>
              <li>Permissions → Repository permissions → <b>Contents: Read-only</b>. Nič iné nepridávaj.</li>
              <li>Generate token, skopíruj ho (začína sa <code>github_pat_</code>) a vlož ho sem.</li>
            </ol>
            <div class="row"><input class="input" type="password" data-upd-token-input placeholder="${u.hasToken ? 'Kľúč je uložený – sem vlož nový, ak ho chceš vymeniť' : 'github_pat_…'}" autocomplete="off" style="max-width:420px">
              <button class="btn" data-upd-token-save>Uložiť kľúč</button>${u.hasToken ? '<button class="btn danger" data-upd-token-del>Odstrániť</button>' : ''}</div>
          </div></details>`;
    },
    onUpdate() { const el = this.root && this.root.querySelector('[data-upd]'); if (el) el.innerHTML = this.updateHtml(); },

    bind(root) {
      root.firstElementChild.addEventListener('click', async e => {
        if (e.target.closest('[data-update-check]')) window.api.updateCheck();
        if (e.target.closest('[data-watch-choose]')) { const pth = await window.api.chooseWatchFolder(); if (pth) { FM.state.data.settings.watchFolder = pth; U.toast('Priečinok nastavený', pth, 'good'); FM.rerender(); } }
        if (e.target.closest('[data-watch-clear]')) { await window.api.clearWatchFolder(); FM.state.data.settings.watchFolder = ''; FM.rerender(); }
        if (e.target.closest('[data-upd-token-save]')) {
          const inp = root.querySelector('[data-upd-token-input]');
          const t = inp.value.trim();
          if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t)) { U.toast('Toto nevyzerá ako kľúč z GitHubu', 'Kľúč sa začína github_pat_.', 'bad'); return; }
          FM.state.update = await window.api.updateSetToken(t);
          inp.value = '';
          U.toast('Kľúč uložený', 'Skúšam s ním skontrolovať aktualizácie…', 'good');
          this.onUpdate();
        }
        if (e.target.closest('[data-upd-token-del]')) { FM.state.update = await window.api.updateSetToken(null); this.onUpdate(); U.toast('Kľúč odstránený'); }
      });
      const save = async (patch, rerender) => {
        await FM.store.setSettings(patch);
        if (patch.theme) FM.applyTheme();
        if (rerender) FM.rerender();
      };
      root.firstElementChild.addEventListener('change', async e => {
        const el = e.target;
        if (el.dataset.mat) {
          const mats = JSON.parse(JSON.stringify(M.materialTable(FM.store.settings())));
          mats[el.dataset.mat][el.dataset.k] = el.dataset.num !== undefined ? U.n(el.value) : el.value;
          await save({ materials: mats });
          return;
        }
        if (!el.name) return;
        const v = el.type === 'checkbox' ? el.checked : (el.dataset.num !== undefined ? U.n(el.value) : el.value);
        if (el.name.startsWith('tariff.')) {
          const t = Object.assign({}, FM.store.settings().tariff, { [el.name.slice(7)]: v });
          await save({ tariff: t }, el.name === 'tariff.mode');
        } else await save({ [el.name]: v }, el.name === 'currency');
        U.toast('Nastavenie uložené');
      });
      root.querySelector('[data-backup]').addEventListener('click', async () => { const r = await window.api.exportBackup(); if (r && r.ok) U.toast('Záloha uložená', r.path || '', 'good'); });
      root.querySelector('[data-restore]').addEventListener('click', () => FM.restoreBackup());
      const f = root.querySelector('[data-folder]'); if (f) f.addEventListener('click', () => window.api.openDataFolder());
      const cd = root.querySelector('[data-clear-demo]');
      if (cd) cd.addEventListener('click', async () => {
        if (!(await U.confirm('Odstrániť ukážkové tlačiarne, cievky a záznamy? Tvoje vlastné dáta zostanú.', { danger: true, okLabel: 'Odstrániť' }))) return;
        const d = FM.state.data;
        const keep = c => d[c].filter(x => !x.demo);
        await window.api.replaceData(Object.assign({}, d, { printers: keep('printers'), spools: keep('spools'), jobs: keep('jobs'), shopping: keep('shopping') }));
        U.toast('Ukážkové dáta odstránené');
      });
    }
  };

  FM.restoreBackup = async () => {
    const f = await window.api.openFile({ title: 'Vyber zálohu Filamentára', filters: [{ name: 'Záloha', extensions: ['json'] }] });
    if (!f) return;
    let data;
    try { data = JSON.parse(new TextDecoder().decode(f.data)); } catch (e) { U.toast('Súbor nie je platná záloha', '', 'bad'); return; }
    if (!Array.isArray(data.spools) || !Array.isArray(data.jobs)) { U.toast('Súbor nie je záloha Filamentára', '', 'bad'); return; }
    if (!(await U.confirm(`Obnoviť zálohu? Nahradí sa ${data.spools.length} cievok, ${data.jobs.length} záznamov a ${(data.printers || []).length} tlačiarní. Aktuálne dáta sa prepíšu.`, { danger: true, okLabel: 'Obnoviť' }))) return;
    await window.api.replaceData(data);
    U.toast('Záloha obnovená', '', 'good');
  };
})();
