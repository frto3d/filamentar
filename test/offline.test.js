// Offline súbor: rovnaké funkcie ako okno aplikácie a dáta bez tajných údajov.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const M = require('../src/shared/models.js');
const MS = require('../src/shared/mobilesync.js');

let ok = 0;
const t = async (name, fn) => { await fn(); ok++; console.log('  ok  ' + name); };

const snap = MS.snapshotForOffline({
  settings: Object.assign({}, M.DEFAULT_SETTINGS, { markupPct: 50, ffmpegPath: 'C:\\ffmpeg.exe', watchFolder: 'C:\\Narezane' }), meta: {},
  printers: [{ id: 'p1', name: 'P1S', model: 'P1S', ip: '192.168.1.50', accessCode: 'TAJNE', serial: 'SN1', plug: { type: 'shelly', ip: '192.168.1.60' }, purchasePrice: 649, lifetimeHours: 5000 }],
  spools: [{ id: 's1', code: 'F-001', brand: 'Bambu Lab', material: 'PLA', remaining: 500, status: 'active' }, { id: 's2', status: 'archived' }],
  jobs: [{ id: 'j1' }], library: [],
  supplies: [{ id: 'd1', name: 'Neodymový magnet', variant: '6 × 3 mm', category: 'Magnety', unit: 'ks', remaining: 64, unitPrice: 0.089, purchases: [{ qty: 100, total: 8.9 }] }, { id: 'd2', name: 'Staré', archived: true }]
}, '1.9.0');

(async () => {
await t('dáta pre offline súbor bez prístupových údajov a ciest', () => {
  const txt = JSON.stringify(snap);
  assert.ok(!/TAJNE|SN1|192\.168|ffmpeg|Narezane|accessCode|"plug"|"jobs"/.test(txt), txt);
  assert.strictEqual(snap.printers[0].purchasePrice, 649);
  assert.strictEqual(snap.settings.markupPct, 50);
  assert.strictEqual(snap.spools.length, 1, 'archivované cievky sa nevkladajú');
  assert.deepStrictEqual(snap.supplies.map(x => [x.id, x.unitPrice, x.purchases.length]), [['d1', 0.089, 1]], 'doplnky aj s nákupmi, bez archivovaných');
});

await t('offline súbor má tie isté funkcie ako okno v počítači', () => {
  const pre = fs.readFileSync(path.join(__dirname, '../src/main/preload.js'), 'utf8');
  const preKeys = [...pre.matchAll(/^\s{2}(\w+):/gm)].map(m => m[1]).sort();
  const storage = {};
  const win = {
    FM: { models: M, mobileSync: MS },
    document: { getElementById: id => (id === 'fm-offline-data' ? { textContent: JSON.stringify(snap) } : null), createElement: () => ({}) },
    localStorage: { getItem: k => storage[k] || null, setItem: (k, v) => { storage[k] = v; } },
    setTimeout, console
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/offline/offline-api.js'), 'utf8'), win);
  const own = ['isOffline', 'offlineInfo', 'offlineExport', 'offlineReset'];
  const keys = Object.keys(win.api).filter(k => !own.includes(k)).sort();
  assert.deepStrictEqual(keys.filter(k => !preKeys.includes(k)), [], 'offline súbor má funkcie navyše');
  assert.deepStrictEqual(preKeys.filter(k => !keys.includes(k)), [], 'offline súboru chýbajú funkcie');
  // zmena zostatku sa zapíše s časom, zmeny sa dajú exportovať
  return win.api.upsert('spools', { id: 's1', remaining: 420 }).then(() => {
    const info = win.api.offlineInfo();
    assert.strictEqual(info.changes.changed.length, 1);
    assert.ok(info.changes.changed[0].remainingAt);
    assert.ok(storage['filamentar-offline-' + snap.id], 'zmeny sa ukladajú v prehliadači');
    // sklad doplnkov sa v offline súbore dá meniť
    return win.api.upsert('supplies', { name: 'Skrutka', variant: 'M3', category: 'Skrutky a vložky', unit: 'ks', remaining: 10, unitPrice: 0.05, purchases: [] });
  }).then(s => {
    assert.ok(s.id);
    return win.api.remove('supplies', 'd1').then(() => win.api.setSettings({ supplyCategories: ['Iné'] })).then(() => win.api.getData());
  }).then(({ data }) => {
    const sup = win.api.offlineInfo().changes.supplies;
    assert.strictEqual(data.supplies.length, 1);
    assert.strictEqual(data.settings.supplyCategories.length, 1);
    assert.deepStrictEqual([sup.added.length, sup.deleted.length], [1, 1]);
  });
});

console.log(`${ok}/2 testov prešlo`);
})().catch(e => { console.error(e); process.exit(1); });
