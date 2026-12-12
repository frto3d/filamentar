/*
 * Automatické aktualizácie z GitHub Releases (electron-updater).
 * Windows: nová verzia sa stiahne na pozadí a nainštaluje po kliknutí „Reštartovať a aktualizovať“
 * alebo pri najbližšom ukončení aplikácie.
 * macOS: Apple povoľuje automatickú inštaláciu len podpísaným aplikáciám, preto aplikácia
 * novú verziu iba oznámi a otvorí stránku na stiahnutie.
 */
const { app, shell } = require('electron');

// Kde sú zverejnené verzie. Pevne v kóde, lebo electron-builder pri zostavení
// z package.json vyhodí časť „build“ a nainštalovaná aplikácia by adresu nepoznala.
const REPO = { provider: 'github', owner: 'frto3d', repo: 'filamentar' };

function publishConfig() {
  let pub = null;
  try { pub = [].concat(require('../../package.json').build.publish || [])[0] || null; } catch (e) { /* v zostavenej aplikácii tu nie je */ }
  return pub && pub.owner && pub.repo ? { provider: 'github', owner: pub.owner, repo: pub.repo } : Object.assign({}, REPO);
}

function releasesUrl() {
  const pub = publishConfig();
  return pub && pub.owner && pub.repo ? `https://github.com/${pub.owner}/${pub.repo}/releases/latest` : null;
}

function notesText(notes) {
  if (!notes) return '';
  const raw = Array.isArray(notes) ? notes.map(n => n.note || '').join('\n') : String(notes);
  return raw.replace(/<\/(p|li|h\d)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500);
}

function humanize(err, hasToken) {
  const m = String(err && err.message || err || '');
  if (/\b401\b|Bad credentials/i.test(m)) return 'Kľúč na aktualizácie je neplatný alebo mu vypršala platnosť. Vytvor nový a vlož ho v Nastaveniach.';
  if (/\b404\b/.test(m) && hasToken) return 'Kľúč na aktualizácie nemá prístup k repozitáru filamentar, alebo v ňom ešte nie je zverejnená verzia.';
  if (/\b404\b/.test(m)) return 'Aktualizácie sa nedajú načítať. Ak je repozitár súkromný, vlož v Nastaveniach kľúč na aktualizácie.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_|ENETUNREACH|EAI_AGAIN/i.test(m)) return 'Aktualizácie sa nepodarilo skontrolovať – počítač je asi bez internetu.';
  if (/404|No published versions|Cannot find latest/i.test(m)) return 'Na GitHube zatiaľ nie je zverejnená žiadna verzia.';
  if (/rate limit/i.test(m)) return 'GitHub dočasne obmedzil počet dopytov. Skúsim to neskôr.';
  return 'Kontrola aktualizácií zlyhala: ' + m.split('\n')[0].slice(0, 160);
}

function setupUpdater({ send, notify, beforeInstall, getToken, saveToken, autoUpdater: injected, isPackaged }) {
  const mac = process.platform === 'darwin';
  const url = releasesUrl();
  const pub = publishConfig();
  const hasToken = () => !!(getToken && getToken());
  const state = { state: 'idle', current: app.getVersion(), version: null, percent: 0, error: '', notes: '', checkedAt: null, manualDownload: mac, releasesUrl: url, hasToken: hasToken() };
  const emit = patch => { Object.assign(state, patch); send('update:status', Object.assign({}, state)); };
  const api = {
    state: () => Object.assign({}, state, { hasToken: hasToken() }),
    check: async () => state,
    install: () => {},
    open: () => { if (url) shell.openExternal(url); },
    setToken: async token => {
      if (saveToken) saveToken(token ? String(token).trim() : null);
      state.hasToken = hasToken();
      return api.state();
    }
  };
  if (!(isPackaged === undefined ? app.isPackaged : isPackaged)) { state.state = 'dev'; return api; }

  let autoUpdater = injected;
  try { if (!autoUpdater) autoUpdater = require('electron-updater').autoUpdater; }
  catch (e) { state.state = 'off'; state.error = 'Modul aktualizácií chýba.'; return api; }

  // súkromný repozitár: aktualizácie cez GitHub API s kľúčom len na čítanie (zadáva ho používateľ)
  const configureFeed = () => {
    const token = getToken ? getToken() : null;
    if (token) autoUpdater.setFeedURL({ provider: 'github', owner: pub.owner, repo: pub.repo, private: true, token });
    else autoUpdater.setFeedURL({ provider: 'github', owner: pub.owner, repo: pub.repo });
  };
  configureFeed();
  autoUpdater.autoDownload = !mac;
  autoUpdater.autoInstallOnAppQuit = !mac;
  autoUpdater.allowPrerelease = false;
  autoUpdater.on('checking-for-update', () => emit({ state: 'checking', error: '' }));
  autoUpdater.on('update-available', info => emit({ state: mac ? 'available' : 'downloading', version: info.version, percent: 0, notes: notesText(info.releaseNotes) }));
  autoUpdater.on('update-not-available', () => emit({ state: 'latest', checkedAt: Date.now() }));
  autoUpdater.on('download-progress', p => emit({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', info => {
    emit({ state: 'ready', version: info.version, percent: 100, notes: notesText(info.releaseNotes) || state.notes });
    notify('Nová verzia Filamentára je pripravená', `Verzia ${info.version} sa nainštaluje po reštarte aplikácie.`);
  });
  autoUpdater.on('error', err => emit({ state: 'error', error: humanize(err, hasToken()), checkedAt: Date.now() }));

  let checking = false;
  api.check = async () => {
    if (checking || state.state === 'downloading' || state.state === 'ready') return api.state();
    checking = true;
    try { await autoUpdater.checkForUpdates(); }
    catch (e) { emit({ state: 'error', error: humanize(e, hasToken()), checkedAt: Date.now() }); }
    finally { checking = false; }
    return api.state();
  };
  api.install = () => {
    if (mac || state.state !== 'ready') { api.open(); return; }
    if (beforeInstall) beforeInstall();
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
  };
  const baseSetToken = api.setToken;
  api.setToken = async token => {
    await baseSetToken(token);
    configureFeed();
    if (state.state !== 'downloading' && state.state !== 'ready') { state.state = 'idle'; await api.check(); }
    return api.state();
  };
  if (!injected) {
    setTimeout(api.check, 10000);
    setInterval(api.check, 4 * 3600 * 1000);
  }
  return api;
}

module.exports = { setupUpdater, notesText, humanize, publishConfig };
