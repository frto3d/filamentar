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

function humanize(err, mac) {
  const m = String(err && err.message || err || '');
  if (mac && /\b404\b|Cannot find latest/i.test(m)) return 'Na GitHube teraz nie je novšia verzia pre Mac.';
  if (/\b404\b/.test(m)) return 'Na GitHube sa nenašla žiadna zverejnená verzia.';
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR_|ENETUNREACH|EAI_AGAIN/i.test(m)) return 'Aktualizácie sa nepodarilo skontrolovať – počítač je asi bez internetu.';
  if (/404|No published versions|Cannot find latest/i.test(m)) return 'Na GitHube zatiaľ nie je zverejnená žiadna verzia.';
  if (/rate limit/i.test(m)) return 'GitHub dočasne obmedzil počet dopytov. Skúsim to neskôr.';
  return 'Kontrola aktualizácií zlyhala: ' + m.split('\n')[0].slice(0, 160);
}

function setupUpdater({ send, notify, beforeInstall, autoUpdater: injected, isPackaged }) {
  const mac = process.platform === 'darwin';
  const url = releasesUrl();
  const pub = publishConfig();
  const state = { state: 'idle', current: app.getVersion(), version: null, percent: 0, error: '', notes: '', checkedAt: null, manualDownload: mac, releasesUrl: url };
  const emit = patch => { Object.assign(state, patch); send('update:status', Object.assign({}, state)); };
  const api = {
    state: () => Object.assign({}, state),
    check: async () => state,
    install: () => {},
    open: () => { if (url) shell.openExternal(url); }
  };
  if (!(isPackaged === undefined ? app.isPackaged : isPackaged)) { state.state = 'dev'; return api; }

  let autoUpdater = injected;
  try { if (!autoUpdater) autoUpdater = require('electron-updater').autoUpdater; }
  catch (e) { state.state = 'off'; state.error = 'Modul aktualizácií chýba.'; return api; }

  autoUpdater.setFeedURL({ provider: 'github', owner: pub.owner, repo: pub.repo });
  autoUpdater.autoDownload = !mac;
  autoUpdater.autoInstallOnAppQuit = !mac;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;      // staršia verzia so známou chybou sa nesmie podstrčiť
  autoUpdater.disableWebInstaller = true;
  autoUpdater.on('checking-for-update', () => emit({ state: 'checking', error: '' }));
  autoUpdater.on('update-available', info => emit({ state: mac ? 'available' : 'downloading', version: info.version, percent: 0, notes: notesText(info.releaseNotes) }));
  autoUpdater.on('update-not-available', () => emit({ state: 'latest', checkedAt: Date.now() }));
  autoUpdater.on('download-progress', p => emit({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', info => {
    emit({ state: 'ready', version: info.version, percent: 100, notes: notesText(info.releaseNotes) || state.notes });
    notify('Nová verzia Filamentára je pripravená', `Verzia ${info.version} sa nainštaluje po reštarte aplikácie.`);
  });
  autoUpdater.on('error', err => emit({ state: 'error', error: humanize(err, mac), checkedAt: Date.now() }));

  let checking = false;
  api.check = async () => {
    if (checking || state.state === 'downloading' || state.state === 'ready') return api.state();
    checking = true;
    try { await autoUpdater.checkForUpdates(); }
    catch (e) { emit({ state: 'error', error: humanize(e, mac), checkedAt: Date.now() }); }
    finally { checking = false; }
    return api.state();
  };
  api.install = () => {
    if (mac || state.state !== 'ready') { api.open(); return; }
    if (beforeInstall) beforeInstall();
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
  };
  if (!injected) {
    setTimeout(api.check, 10000);
    setInterval(api.check, 4 * 3600 * 1000);
  }
  return api;
}

module.exports = { setupUpdater, notesText, humanize, publishConfig };
