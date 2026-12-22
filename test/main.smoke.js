const Module = require('module');
const path = require('path');
const assert = require('assert');
const orig = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) { if (req === 'electron') return path.join(__dirname, 'electron-stub.js'); return orig.call(this, req, ...a); };
const E = require('electron');
const fsx = require('fs'), osx = require('os');
const watchDir = fsx.mkdtempSync(path.join(osx.tmpdir(), 'fm-watch-'));
const dataFile = path.join(E.__test.dir, 'filamentar-data.json');
// dáta zo staršej verzie: nešifrovaný prístupový kód, nešifrovaný token a kľúč na aktualizácie
const oldData = JSON.stringify({ settings: { watchFolder: watchDir }, updateToken: 'raw:github_pat_STARY', cloud: { email: 'a@b.sk', uid: 'u1', region: 'global', token: 'raw:STARYTOKEN' },
  printers: [{ id: 'pold', name: 'Stará', model: 'A1', ip: '127.0.0.1', serial: 'SOLD', accessCode: 'OLDCODE1', connect: false }] }, null, 1);
fsx.writeFileSync(dataFile, oldData);
fsx.mkdirSync(path.join(E.__test.dir, 'zalohy'));
fsx.writeFileSync(path.join(E.__test.dir, 'zalohy', 'filamentar-2026-12-20.json'), oldData);
fsx.writeFileSync(dataFile + '.poskodeny-123', oldData.slice(0, -5));
fsx.mkdirSync(path.join(E.__test.dir, 'Partitions', 'bambu'), { recursive: true });
fsx.writeFileSync(path.join(E.__test.dir, 'Partitions', 'bambu', 'Cookies'), 'token');
require('../src/main/main.js');
const pageUrl = 'filamentar://app/renderer/index.html';
const own = () => { const wc = E.BrowserWindow.all[0].webContents; return { sender: wc, senderFrame: { parent: null, url: pageUrl + '#sklad' } }; };
const call = (ch, ...a) => E.__test.handlers[ch](own(), ...a);
const diskText = () => fsx.readFileSync(dataFile, 'utf8');
(async () => {
  await new Promise(r => setTimeout(r, 100));
  const d = await call('data:get');
  assert.ok(d.data.settings && Array.isArray(d.data.spools));
  // prechod zo staršej verzie: tajné údaje sa zašifrujú v dátach aj v zálohách, cookies prihlásenia zmiznú
  const zal = path.join(E.__test.dir, 'zalohy');
  const files = [dataFile, dataFile + '.poskodeny-123'].concat(fsx.readdirSync(zal).map(f => path.join(zal, f)));
  assert.ok(files.length >= 3);
  files.forEach(f => assert.ok(!fsx.readFileSync(f, 'utf8').includes('OLDCODE1'), 'nešifrovaný kód ostal v ' + path.basename(f)));
  assert.ok(/"accessCode": "enc:/.test(diskText()) && /"token": "enc:/.test(diskText()), 'kód a token majú byť zašifrované');
  assert.ok(!/github_pat|STARYTOKEN|updateToken/.test(diskText()));
  assert.ok(!fsx.existsSync(path.join(E.__test.dir, 'Partitions', 'bambu')), 'cookies zo staršej verzie sa majú zmazať');
  assert.deepStrictEqual(E.__test.partitions, ['bambu'], 'prihlasovacie okno len v pamäti (bez persist:)');
  if (process.platform !== 'win32') assert.strictEqual(fsx.statSync(dataFile).mode & 0o77, 0, 'súbor s dátami číta len vlastník');
  const oldP = d.data.printers.find(x => x.id === 'pold');
  assert.ok(oldP.hasAccessCode === true && !('accessCode' in oldP) && !('tlsPins' in oldP), 'okno nedostane prístupový kód');
  // úprava bez kódu nechá uložený, nový ho nahradí, vrátená tlačiareň kód neobsahuje
  let sv = await call('item:upsert', 'printers', Object.assign({}, oldP, { name: 'Stará 2' }));
  assert.ok(sv.hasAccessCode && !sv.accessCode && sv.name === 'Stará 2');
  const before = JSON.parse(diskText()).printers.find(x => x.id === 'pold').accessCode;
  sv = await call('item:upsert', 'printers', Object.assign({}, sv, { accessCode: 'NEWCODE2' }));
  await call('data:get'); await new Promise(r => setTimeout(r, 700));
  assert.ok(sv.hasAccessCode && !JSON.stringify(sv).includes('NEWCODE2') && !diskText().includes('NEWCODE2'));
  assert.notStrictEqual(JSON.parse(diskText()).printers.find(x => x.id === 'pold').accessCode, before);
  // adresa mimo domácej siete sa neuloží
  await assert.rejects(async () => call('item:upsert', 'printers', { id: 'pold', ip: '8.8.8.8' }), /domácej sieti/);
  await assert.rejects(async () => call('item:upsert', 'printers', { id: 'pold', ip: '10.0.0.1/../x' }), /správne zapísaná/);
  // volania z cudzej stránky, vnoreného rámca alebo iného okna sa odmietnu
  for (const e of [{}, { sender: {}, senderFrame: { parent: null, url: pageUrl } }, { sender: own().sender, senderFrame: { parent: {}, url: pageUrl } }, { sender: own().sender, senderFrame: { parent: null, url: 'https://evil.example/' } }, { sender: own().sender, senderFrame: { parent: null, url: 'file:///tmp/index.html' } }, { sender: own().sender, senderFrame: { parent: null, url: 'filamentar://ine/renderer/index.html' } }, { sender: own().sender, senderFrame: null }]) {
    assert.throws(() => E.__test.handlers['data:get'](e), /Nepovolené/);
  }
  // okno: žiadne povolenia okrem kopírovania, navigácia preč sa zastaví
  const wc = E.BrowserWindow.all[0].webContents, prefs = E.BrowserWindow.all[0].opts.webPreferences;
  assert.ok(prefs.sandbox && prefs.contextIsolation && !prefs.nodeIntegration && prefs.webSecurity);
  const perm = x => { let r; wc.session.request(null, x, v => { r = v; }); return r; };
  assert.deepStrictEqual(['media', 'geolocation', 'notifications', 'clipboard-read', 'clipboard-sanitized-write'].map(perm), [false, false, false, false, true]);
  let stopped = 0; wc.emit('will-navigate', { preventDefault: () => stopped++ }, 'file:///C:/Windows/system.ini'); wc.emit('will-navigate', { preventDefault: () => stopped++ }, 'javascript:alert(1)');
  assert.strictEqual(stopped, 2);
  // stránka vidí len súbory rozhrania a okno sa nepripojí na internet
  assert.strictEqual(E.BrowserWindow.all[0].url, pageUrl);
  const getf = async u => (await E.__test.handlers['protocol:filamentar']({ method: 'GET', url: u })).status;
  assert.deepStrictEqual(await Promise.all(['renderer/index.html', 'shared/models.js', 'main/main.js', 'renderer/../main/main.js', 'renderer/%2e%2e/main/secrets.js', 'renderer/..%2f..%2fpackage.json', 'renderer/js', 'renderer/nie.js'].map(x => getf('filamentar://app/' + x))), [200, 200, 404, 404, 404, 404, 404, 404]);
  const net = u => { let r; E.__test.handlers['net:before']({ url: u }, x => { r = x.cancel; }); return r; };
  assert.deepStrictEqual(['https://example.com/x.png', 'http://192.168.1.1/', 'file:///etc/passwd', 'filamentar://app/renderer/index.html', 'data:image/png;base64,AA'].map(net), [true, true, true, false, false]);
  // nastavenia: neznáme položky a cesty k programom sa z okna neprevezmú
  const st = await call('settings:set', JSON.parse('{"markupPct":35,"ffmpegPath":"C:/evil.exe","watchFolder":"/etc","zle":1,"__proto__":{"x":1}}'));
  assert.ok(st.markupPct === 35 && st.ffmpegPath !== 'C:/evil.exe' && st.watchFolder === watchDir && !('zle' in st) && ({}).x === undefined);
  // záloha: neobsahuje tajné údaje; po obnove ostanú kódy tých istých tlačiarní, cesty zo súboru sa ignorujú
  const exp = JSON.stringify((await call('data:get')).data);
  assert.ok(!/enc:|NEWCODE2|tlsPins|"token"/.test(exp), 'export bez tajných údajov');
  const evil = JSON.parse(exp); evil.settings.ffmpegPath = 'C:/evil.exe'; evil.settings.watchFolder = '/etc'; evil.cloud = { token: 'raw:CUDZI', email: 'x' }; evil.updateToken = 'raw:z'; evil.runtime = { active: { a: 1 } };
  evil.spools = [{ id: '"><img src=x onerror=alert(1)>', brand: 'Zlá', remaining: 1 }, { id: 'ok1', brand: '<img src=x onerror=alert(1)>', colorHex: '"onmouseover="x', remaining: 1 }];
  evil.printers.push({ id: 'pnew', name: 'Cudzia', model: 'P1S', serial: 'S9', ip: '192.168.1.9', accessCode: 'STARAZALOHA' });
  await call('data:replace', evil);
  const after = JSON.parse(diskText());
  assert.ok(after.settings.ffmpegPath !== 'C:/evil.exe' && after.settings.watchFolder === watchDir && !diskText().includes('CUDZI') && !after.updateToken);
  assert.deepStrictEqual(after.spools.map(x => [x.id, x.colorHex]), [['ok1', '#999999']], 'neplatné id sa zahodí, farba sa opraví');
  assert.ok(after.printers.find(x => x.id === 'pold').accessCode.startsWith('enc:') && after.printers.find(x => x.id === 'pnew').accessCode.startsWith('enc:') && !diskText().includes('STARAZALOHA'), 'kódy ostanú alebo sa zašifrujú');
  await assert.rejects(async () => call('data:replace', { nic: 1 }), /nie je záloha/);
  // bez systémového šifrovania sa kód neuloží vôbec
  E.__test.crypt.on = false;
  await assert.rejects(async () => call('item:upsert', 'printers', { id: 'pold', accessCode: 'CITLIVE' }), /bezpečné uloženie/);
  E.__test.crypt.on = true;
  const nt = await call('item:upsert', 'spools', { id: 'ok1', notes: 'Data: kúpiť magnety' });
  assert.strictEqual(nt.notes, 'Data: kúpiť magnety', 'poznámka začínajúca na data: sa nesmie stratiť');
  await call('cloud:logout');
  assert.ok(E.__test.cleared.length >= 1);
  await call('data:replace', { settings: {}, printers: [], spools: [], jobs: [], shopping: [] });
  const p = await call('item:upsert', 'printers', { name: 'Test', model: 'A1', purchasePrice: 400, lifetimeHours: 4000, amsType: 'AMS lite', amsCount: 1, connect: false });
  const s = await call('item:upsert', 'spools', { brand: 'X', material: 'PLA', colorHex: '#ff0000', netWeight: 1000, remaining: 500, price: 20, status: 'active' });
  assert.strictEqual(s.code, 'F-001');
  let j = await call('job:save', { name: 'J', printerId: p.id, status: 'done', timeMin: 60, filaments: [{ spoolId: s.id, grams: 100 }], purgeG: 10, runs: 2, quantity: 1 }, { deduct: true });
  let sp = (await call('data:get')).data.spools[0];
  assert.strictEqual(sp.remaining, 280, 'odpočet 2 dosky × (100 + 10 g odpadu)');
  assert.ok(j.cost.cost > 0 && j.deducted.length === 1);
  j = await call('job:save', Object.assign({}, j, { runs: 1 }), { deduct: true });
  sp = (await call('data:get')).data.spools[0];
  assert.strictEqual(sp.remaining, 390, 'pri úprave sa starý odpočet vráti');
  // nová kalkulačka: 3 kusy, na dosku sa zmestia 2 → 1,5 dosky × (100 + 10 g)
  j = await call('job:save', Object.assign({}, j, { pieces: 3, quantity: 2, runs: 2 }), { deduct: true });
  sp = (await call('data:get')).data.spools[0];
  assert.strictEqual(sp.remaining, 335, 'odpočet podľa počtu kusov');
  assert.strictEqual(j.cost.totalPieces, 3);
  await call('job:remove', j.id, { restore: true });
  sp = (await call('data:get')).data.spools[0];
  assert.strictEqual(sp.remaining, 500);
  // nacenenie viacerých vecí: jeden záznam so stavom Odhad, náklady a cena spolu, sklad sa nemení
  const nq = await call('job:save', { status: 'quote', name: 'Držiak a 1 ďalšia', forWhom: 'Zuzana', filaments: [], timeMin: 0, overrides: { markupPct: 40 }, pricing: { mode: 'markup' },
    sharedExtras: [{ name: 'Balenie', cost: 2.5 }],
    items: [{ name: 'Držiak', printerId: p.id, timeMin: 60, filaments: [{ spoolId: sp.id, grams: 50 }], pieces: 2, quantity: 1 }, { name: 'Háčik', printerId: p.id, timeMin: 30, filaments: [{ spoolId: sp.id, grams: 10 }], pieces: 4, quantity: 4 }] }, { deduct: false });
  assert.ok(nq.id && nq.cost && nq.cost.quote, 'nacenenie má súhrn');
  assert.strictEqual(nq.cost.items.length, 2);
  assert.strictEqual(nq.cost.totalPieces, 6);
  assert.ok(nq.cost.priceGross > nq.cost.cost && nq.cost.sharedCost === 2.5);
  assert.strictEqual((await call('data:get')).data.spools[0].remaining, 500, 'odhad neodpočíta filament');
  await call('job:remove', nq.id, { restore: true });
  // sklad doplnkov: odpočet pri uložení, oprava pri úprave záznamu, vrátenie pri zmazaní, odhad sa neodpočítava
  const sup = await call('item:upsert', 'supplies', { name: 'Neodymový magnet', variant: '6 × 3 mm', category: 'Magnety', unit: 'ks', remaining: 50, unitPrice: 0.089, minQty: 10, purchases: [] });
  assert.ok(/^d/.test(sup.id) && sup.created, 'doplnok uložený');
  const ext = qn => [{ name: 'Neodymový magnet 6 × 3 mm', supplyId: sup.id, qty: qn, unit: 'ks', unitPrice: 0.089, cost: 0.089 * qn, per: 'piece' }, { name: 'Stuha', cost: 0.2, per: 'job' }];
  const sj = await call('job:save', { status: 'done', name: 'Magnetky', printerId: p.id, timeMin: 30, filaments: [{ spoolId: sp.id, grams: 10 }], pieces: 4, quantity: 4, extras: ext(2) }, { deduct: true });
  assert.deepStrictEqual(sj.deductedSupplies, [{ supplyId: sup.id, qty: 8 }]);
  assert.strictEqual((await call('data:get')).data.supplies.find(x => x.id === sup.id).remaining, 42);
  assert.ok(Math.abs(sj.cost.extras - (0.178 * 4 + 0.2)) < 0.006, 'cena doplnkov v zázname: množstvo × cena za kus × kusy');
  const sj2 = await call('job:save', Object.assign({}, sj, { extras: ext(3) }), { deduct: true });
  assert.strictEqual((await call('data:get')).data.supplies.find(x => x.id === sup.id).remaining, 38, 'úprava: vráti 8 a odpočíta 12');
  await call('job:save', Object.assign({}, sj2, { status: 'planned' }), { deduct: false });
  assert.strictEqual((await call('data:get')).data.supplies.find(x => x.id === sup.id).remaining, 50, 'bez odpočtu sa vráti všetko');
  const sj3 = await call('job:save', Object.assign({}, sj2, { status: 'done' }), { deduct: true });
  assert.strictEqual((await call('data:get')).data.supplies.find(x => x.id === sup.id).remaining, 38);
  await call('job:remove', sj3.id, { restore: true });
  assert.strictEqual((await call('data:get')).data.supplies.find(x => x.id === sup.id).remaining, 50, 'zmazanie s vrátením');
  const sq = await call('job:save', { status: 'quote', name: 'Odhad s magnetmi', printerId: p.id, timeMin: 30, filaments: [], pieces: 4, quantity: 4, extras: ext(2) }, { deduct: true });
  assert.strictEqual((await call('data:get')).data.supplies.find(x => x.id === sup.id).remaining, 50, 'odhad nič neodpočíta');
  assert.deepStrictEqual(sq.deductedSupplies, []);
  await call('job:remove', sq.id, { restore: true });
  await call('item:remove', 'supplies', sup.id);
  const qr = await call('qr:svg', 'F-001 test');
  assert.ok(qr.startsWith('<svg'));
  const plug = await call('plug:read', { type: 'none' });
  assert.strictEqual(plug.ok, false);
  // pripojenie na neexistujúcu tlačiareň nesmie zhodiť aplikáciu
  await call('item:upsert', 'printers', Object.assign({}, p, { ip: '127.0.0.1', serial: 'X', accessCode: '1', connect: true }));
  await new Promise(r => setTimeout(r, 1500));
  const snaps = await call('printer:snapshots');
  assert.ok(['error', 'connecting', 'offline'].includes(snaps[p.id].snap.status), snaps[p.id].snap.status);
  await call('printer:disconnect', p.id);
  await call('data:replace', { settings: {}, printers: [], spools: [{ id: 'a', remaining: 1 }], jobs: [], shopping: [] });
  assert.strictEqual((await call('data:get')).data.spools.length, 1);
  const cs = await call('cloud:status');
  assert.strictEqual(cs.loggedIn, false);
  const cl = await call('cloud:login', 'a@b.sk', 'x', 'global');
  assert.strictEqual(cl.status, 'error'); assert.ok(/nedostupný/.test(cl.message), cl.message);
  const cam = await call('item:upsert', 'printers', { name: 'C', model: 'P1S', serial: 'S1', connection: 'cloud', connect: true });
  await new Promise(r => setTimeout(r, 200));
  const sn = await call('printer:snapshots');
  assert.strictEqual(sn[cam.id].snap.status, 'error');
  assert.ok(/Bambu účtu/.test(sn[cam.id].snap.error), sn[cam.id].snap.error);
  const camRes = await call('camera:start', cam.id);
  assert.strictEqual(camRes.ok, false);
  const up = await call('update:status');
  assert.strictEqual(up.state, 'dev');
  assert.ok(!E.__test.handlers['update:setToken'], 'kľúč na aktualizácie je odstránený');
  // sledovaný priečinok: nový narezaný súbor → udalosť do okna a upozornenie
  const sample = path.join(__dirname, 'sample.gcode.3mf');
  if (fsx.existsSync(sample)) {
    fsx.copyFileSync(sample, path.join(watchDir, 'Drziak.gcode.3mf'));
    await new Promise(r => setTimeout(r, 3500));
    const ev = E.__test.sent.find(x => x[0] === 'slice:file');
    assert.ok(ev && ev[1].name === 'Drziak.gcode.3mf' && ev[1].data.length > 100, 'priečinok so súbormi zo slicera nezachytil nový súbor');
    assert.ok(E.__test.notes.some(n => /Narezané: Držiak na slúchadlá/.test(n.title) && /18 g/.test(n.body)), JSON.stringify(E.__test.notes.slice(-2)));
  }
  // vlastná knižnica filamentov sa ukladá ako kolekcia
  const lib = await call('item:upsert', 'library', { brand: 'Filament PM', material: 'PETG', subtype: '', colors: [{ name: 'Černá', hex: '#111111', code: 'PM-01' }] });
  assert.ok(lib.id && (await call('data:get')).data.library.some(x => x.id === lib.id), 'vlastný rad sa neuložil');
  assert.ok(!E.__test.handlers['web:set'] && !E.__test.handlers['web:status'], 'prístup z tabletu je odstránený');
  // ručné poradie tlačiarní a hodiny (bez Bambu účtu sa z cloudu nenačítajú)
  const pr2 = await call('item:upsert', 'printers', { name: 'Druhá', model: 'A1' });
  const pids = (await call('data:get')).data.printers.map(x => x.id);
  await call('printers:reorder', pids.slice().reverse());
  const ordered = (await call('data:get')).data.printers;
  assert.strictEqual(ordered.find(x => x.id === pids[pids.length - 1]).order, 0, 'poradie sa uloží');
  assert.strictEqual((await call('printer:refreshHours', pr2.id)).ok, false);
  // presun spotreby medzi cievkami (zle priradený slot AMS) – bez záznamov nič nemení
  const mv = await call('jobs:moveSpool', 'neexistuje', null, []);
  assert.ok(mv.ok && mv.jobs === 0 && mv.grams === 0);
  // ručne zadané natlačené hodiny sa uložia k tlačiarni
  await call('item:upsert', 'printers', { id: pr2.id, hoursManual: { hours: 1250, at: new Date().toISOString() } });
  assert.strictEqual((await call('data:get')).data.printers.find(x => x.id === pr2.id).hoursManual.hours, 1250);
  // offline súbor: jeden HTML so skladom a kalkulačkou, dáta vnútri, bez prístupových kódov tlačiarní
  await call('item:upsert', 'printers', { name: 'Offline test', model: 'P1S', ip: '192.168.1.50', accessCode: 'TAJNYKOD', serial: 'SN123', purchasePrice: 649, lifetimeHours: 5000, plug: { type: 'shelly', ip: '192.168.1.60' } });
  const offHtml = await call('offline:html');
  assert.ok(offHtml.length > 400000 && offHtml.includes('id="fm-offline-data"') && !offHtml.includes('url(../fonts/') && !offHtml.includes('<script src='), 'offline súbor má byť jeden súbor so všetkým vnútri');
  const csp = offHtml.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(/default-src 'none'/.test(csp) && /connect-src 'none'/.test(csp) && !/script-src[^;]*unsafe/.test(csp), csp);
  [...offHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].forEach(m => assert.ok(csp.includes(require('crypto').createHash('sha256').update(m[1]).digest('base64')), 'odtlačok skriptu chýba v CSP'));
  const embedded = JSON.parse(offHtml.match(/<script type="application\/json" id="fm-offline-data">([\s\S]*?)<\/script>/)[1]);
  assert.ok(embedded.spools.length > 0 && embedded.printers.some(x => x.name === 'Offline test' && x.purchasePrice === 649));
  assert.ok(!/TAJNYKOD|SN123/.test(offHtml), 'prístupový kód ani sériové číslo do offline súboru nepatria');
  assert.ok(!/192\.168\.1\.50|192\.168\.1\.60|accessCode|"plug"/.test(JSON.stringify(embedded)), 'IP adresy tlačiarne ani zásuvky do dát offline súboru nepatria');
  const mres = await call('mobile:apply', { kind: 'filamentar-zmeny', id: 'zm1', added: [{ tmpId: 'm-x', brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Red', netWeight: 1000, remaining: 900, remainingAt: new Date().toISOString() }], changed: [], deleted: [], library: [] });
  assert.strictEqual(mres.applied, 1);
  assert.ok((await call('data:get')).data.spools.some(x => x.colorName === 'Red' && x.code && x.remaining === 900));
  // sklad doplnkov z offline súboru: nový doplnok, nákup k existujúcemu a kategória; druhý import nič nezdvojí
  const m0 = await call('item:upsert', 'supplies', { name: 'Magnet', variant: '6 × 3 mm', category: 'Magnety', unit: 'ks', remaining: 50, unitPrice: 0.1, purchases: [] });
  assert.ok(JSON.parse((await call('offline:html')).match(/id="fm-offline-data">([\s\S]*?)<\/script>/)[1]).supplies.some(x => x.id === m0.id && Array.isArray(x.purchases)), 'doplnky sú v offline súbore');
  const nowS = new Date().toISOString();
  const supCh = { kind: 'filamentar-zmeny', id: 'zm2', added: [], changed: [], deleted: [], library: [], supplies: {
    added: [{ tmpId: 'o-1', name: 'Skrutka', variant: 'M3', category: 'Spojovací materiál', unit: 'ks', remaining: 100, unitPrice: 0.02, purchases: [{ id: 'k1', at: nowS, qty: 100, total: 2 }], editedAt: nowS, priceAt: nowS }],
    changed: [{ id: m0.id, purchases: [{ id: 'k2', at: nowS, qty: 25, total: 2 }] }], deleted: [], categories: { added: ['Spojovací materiál'], removed: [] } } };
  assert.strictEqual((await call('mobile:apply', supCh)).applied, 3);
  await call('mobile:apply', supCh);
  const dS = (await call('data:get')).data;
  assert.strictEqual(dS.supplies.find(x => x.id === m0.id).remaining, 75, 'nákup z offline súboru sa pripočíta raz');
  assert.strictEqual(dS.supplies.filter(x => x.name === 'Skrutka').length, 1);
  assert.ok(/^d/.test(dS.supplies.find(x => x.name === 'Skrutka').id) && dS.settings.supplyCategories.includes('Spojovací materiál'));
  // čas odpočtu: odhad ho dostane až pri zapísaní ako vytlačené
  const qd = await call('job:save', { status: 'quote', name: 'Neskôr vytlačené', timeMin: 5, filaments: [], extras: [{ name: 'Magnet', supplyId: m0.id, qty: 1, unitPrice: 0.1, per: 'job' }] }, {});
  await new Promise(r => setTimeout(r, 30));
  const qp = await call('job:save', Object.assign({}, qd, { status: 'done' }), { deduct: true });
  assert.ok(qp.deductedAt > qd.deductedAt, 'odpočet má čas zápisu, nie čas odhadu');
  const th = await call('printer:thumb', 'neexistuje');
  assert.strictEqual(th, null);
  const rs = await call('printer:retrySlice', cam.id);
  assert.strictEqual(rs.ok, false);
  console.log('main smoke ok; sent events:', E.__test.sent.length);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
