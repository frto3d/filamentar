/* Testy pripojenia cez Bambu účet (bez skutočného cloudu) */
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { BambuCloud, mapModel } = require('../src/main/cloud');
const { mqttTarget } = require('../src/main/bambu');
const { Store } = require('../src/main/store');
const { JobTracker } = require('../src/main/tracker');
const models = require('../src/shared/models');

let passed = 0; const out = [];
async function test(name, fn) { try { await fn(); passed++; out.push('  ok  ' + name); } catch (e) { out.push('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 3).join('\n       ')); process.exitCode = 1; } }
const mkStore = () => { const s = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'fmc-'))); s.load(); return s; };

/** Simulovaný Bambu cloud */
function fakeCloud(mode) {
  const calls = [];
  const res = (status, obj) => ({ ok: status < 400, status, text: async () => JSON.stringify(obj) });
  const fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init && init.method, body, auth: init && init.headers && init.headers.Authorization });
    if (url.endsWith('/v1/user-service/user/login')) {
      if (body.password === 'zle') return res(400, { code: 1, error: 'Incorrect password' });
      if (body.code) return body.code === '123456' ? res(200, { accessToken: 'TOKEN-ABC', refreshToken: 'TOKEN-ABC', expiresIn: 7776000, loginType: '' }) : res(400, { error: 'Invalid code' });
      if (mode === 'code') return res(200, { accessToken: '', loginType: 'verifyCode' });
      if (mode === 'tfa') return res(200, { accessToken: '', loginType: 'tfa', tfaKey: 'K1' });
      return res(200, { accessToken: 'TOKEN-ABC', expiresIn: 7776000 });
    }
    if (url.endsWith('/sendemail/code')) return res(200, {});
    if (url.endsWith('/api/sign-in/tfa')) return res(200, {});
    if (url.endsWith('/my/preference')) return init.headers.Authorization === 'Bearer TOKEN-ABC' ? res(200, { uid: 1234567 }) : res(401, {});
    if (url.includes('/iot-service/api/user/bind')) return res(200, { devices: [
      { dev_id: '01P00C123', name: 'Dielňa', online: true, print_status: 'RUNNING', dev_product_name: 'P1S', dev_model_name: 'C12', dev_access_code: '12345678' },
      { dev_id: '0300AA456', name: 'Mini', online: false, dev_product_name: 'A1 mini', dev_model_name: 'N1', dev_access_code: '87654321' }] });
    if (url.includes('/my/tasks')) return res(200, { total: 2, hits: [
      { id: 1, title: 'Iná tlač', deviceId: '01P00C123', startTime: new Date(Date.now() - 86400000).toISOString(), weight: 99, costTime: 3600, amsDetailMapping: [] },
      { id: 2, title: 'Držiak na slúchadlá', deviceId: '01P00C123', startTime: new Date(Date.now() - 3600000).toISOString(), weight: 42.5, costTime: 5400, cover: 'https://cdn/x.png',
        amsDetailMapping: [{ ams: 1, amsId: 0, slotId: 1, sourceColor: 'FF0000FF', targetColor: 'FF0000FF', filamentType: 'PLA', targetFilamentType: 'PLA', weight: 30.2 },
                           { ams: 3, sourceColor: '00FF00FF', targetColor: '00FF00FF', filamentType: 'PETG', weight: 12.3 }] }] });
    return res(404, { error: 'not found' });
  };
  return { fetch, calls };
}

(async () => {
  await test('prihlásenie heslom a uloženie zašifrovaného tokenu', async () => {
    const store = mkStore(); const f = fakeCloud('plain');
    const c = new BambuCloud({ store, fetch: f.fetch, encrypt: t => 'enc:' + Buffer.from(t).toString('base64'), decrypt: s => Buffer.from(s.slice(4), 'base64').toString() });
    const r = await c.login('ja@example.com', 'tajne', 'global');
    assert.strictEqual(r.status, 'ok');
    assert.ok(!JSON.stringify(store.data).includes('tajne'), 'heslo sa nesmie uložiť');
    assert.ok(store.data.cloud.token.startsWith('enc:') && !store.data.cloud.token.includes('TOKEN-ABC'));
    assert.deepStrictEqual(c.mqttCredentials(), { host: 'us.mqtt.bambulab.com', username: 'u_1234567', password: 'TOKEN-ABC' });
    const snap = store.snapshot();
    assert.strictEqual(snap.cloud.loggedIn, true);
    assert.ok(!JSON.stringify(snap).includes('enc:'), 'token nesmie ísť do okna ani do zálohy');
    c.logout();
    assert.strictEqual(c.mqttCredentials(), null);
  });

  await test('prihlásenie s kódom z e-mailu', async () => {
    const store = mkStore(); const f = fakeCloud('code');
    const c = new BambuCloud({ store, fetch: f.fetch });
    const r1 = await c.login('ja@example.com', 'tajne');
    assert.strictEqual(r1.status, 'code');
    assert.ok(f.calls.some(x => x.url.endsWith('/sendemail/code') && x.body.type === 'codeLogin'));
    const bad = await c.loginWithCode('000000');
    assert.strictEqual(bad.status, 'error');
    const ok = await c.loginWithCode('123456');
    assert.strictEqual(ok.status, 'ok');
    assert.strictEqual(store.data.cloud.uid, '1234567');
  });

  await test('prihlásenie s 2FA (token v cookie)', async () => {
    const store = mkStore(); const f = fakeCloud('tfa');
    const c = new BambuCloud({ store, fetch: f.fetch, getCookie: async n => (n === 'token' ? 'TOKEN-ABC' : null) });
    assert.strictEqual((await c.login('ja@example.com', 'tajne')).status, 'tfa');
    assert.strictEqual((await c.loginWithTfa('654321')).status, 'ok');
    assert.ok(f.calls.some(x => x.url === 'https://bambulab.com/api/sign-in/tfa' && x.body.tfaKey === 'K1'));
  });

  await test('zlé heslo vráti zrozumiteľnú správu', async () => {
    const c = new BambuCloud({ store: mkStore(), fetch: fakeCloud('plain').fetch });
    const r = await c.login('ja@example.com', 'zle');
    assert.strictEqual(r.status, 'error'); assert.strictEqual(r.message, 'Nesprávny e-mail alebo heslo.');
  });

  await test('tlačiarne z účtu a rozpoznanie modelov', async () => {
    const store = mkStore(); const c = new BambuCloud({ store, fetch: fakeCloud('plain').fetch });
    await c.login('ja@example.com', 'tajne');
    const d = await c.devices();
    assert.strictEqual(d.length, 2); assert.strictEqual(d[0].model, 'P1S'); assert.strictEqual(d[1].model, 'A1 mini'); assert.strictEqual(d[0].serial, '01P00C123');
    assert.strictEqual(mapModel('X1 Carbon'), 'X1C'); assert.strictEqual(mapModel('A1'), 'A1'); assert.strictEqual(mapModel('H2D Pro'), 'H2D Pro'); assert.strictEqual(mapModel('', 'N2S'), 'A1'); assert.strictEqual(mapModel('X1E'), 'X1E'); assert.strictEqual(mapModel('P3C'), 'P3C'); assert.strictEqual(mapModel('H3C'), 'H3C');
  });

  await test('MQTT cez účet vs. priamo v sieti', () => {
    const cl = mqttTarget({ connection: 'cloud', serial: 'S' }, { host: 'us.mqtt.bambulab.com', username: 'u_1', password: 'T' });
    assert.strictEqual(cl.url, 'mqtts://us.mqtt.bambulab.com:8883'); assert.strictEqual(cl.options.username, 'u_1'); assert.strictEqual(cl.options.rejectUnauthorized, true);
    assert.ok(/Bambu účtu/.test(mqttTarget({ connection: 'cloud', serial: 'S' }, null).error));
    const lan = mqttTarget({ connection: 'lan', ip: '192.168.1.4', serial: 'S', accessCode: 'A' });
    assert.strictEqual(lan.options.username, 'bblp'); assert.strictEqual(lan.cloud, false);
    assert.ok(/domácej sieti/.test(mqttTarget({ connection: 'lan', ip: '1.2.3.4', serial: 'S', accessCode: 'A' }).error), 'na internet sa kód nepošle');
  });

  await test('záznam tlače cez účet: spotreba z cloudu podľa slotu AMS, jeden dopyt', async () => {
    const store = mkStore(); const f = fakeCloud('plain');
    const c = new BambuCloud({ store, fetch: f.fetch });
    await c.login('ja@example.com', 'tajne');
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P1S'), { name: 'Dielňa', serial: '01P00C123', connection: 'cloud', connect: true }));
    const red = store.upsert('spools', { material: 'PLA', colorHex: '#EE1111', netWeight: 1000, remaining: 500, price: 20, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '1' } });
    const green = store.upsert('spools', { material: 'PETG', colorHex: '#00FF00', netWeight: 1000, remaining: 300, price: 20, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '3' } });
    const tr = new JobTracker({ store, notify: () => {}, readPlug: async () => null, fetchCloudInfo: (p, a) => c.printInfo(p, a), fetchImage: async () => 'data:img' });
    const st = (gs, pct) => ({ gcodeState: gs, percent: pct, subtaskName: 'Držiak na slúchadlá', trayNow: '1', ams: [{ id: '0', trays: [
      { id: '0', empty: true }, { id: '1', empty: false, type: 'PLA', color: '#FF0000', remain: -1, uid: '' }, { id: '2', empty: true }, { id: '3', empty: false, type: 'PETG', color: '#00FF00', remain: -1, uid: '' }] }] });
    await tr.handleUpdate(printer, st('IDLE', 0));
    await tr.handleUpdate(printer, st('RUNNING', 1));
    store.data.runtime.active[printer.id].startedAt = Date.now() - 3600000;
    await tr.handleUpdate(printer, st('RUNNING', 60));
    await tr.handleUpdate(printer, st('FINISH', 100));
    await tr.handleUpdate(printer, st('FINISH', 100));
    const job = store.data.jobs[0];
    assert.ok(job && store.data.jobs.length === 1, 'má vzniknúť práve jeden záznam');
    assert.strictEqual(job.filamentSource, 'cloud');
    assert.strictEqual(job.filaments[0].spoolId, red.id);
    assert.strictEqual(job.filaments[1].spoolId, green.id);
    assert.strictEqual(job.thumbnail, 'data:img');
    assert.strictEqual(store.get('spools', red.id).remaining, 469.8);
    assert.strictEqual(f.calls.filter(x => x.url.includes('/my/tasks')).length, 1, 'zoznam úloh sa smie stiahnuť len raz za tlač');
  });

  await test('záznam tlače cez účet: úloha podľa čísla z tlačiarne, nikdy staršia tlač; spotreba zo slotu, z ktorého sa tlačilo', async () => {
    const now = Date.now();
    const tasks = [
      // staršia tlač toho istého súboru – červená zo slotu 1
      { id: 500, title: 'Krabička', deviceId: 'SN1', startTime: new Date(now - 3 * 3600000).toISOString(), endTime: new Date(now - 2 * 3600000).toISOString(), weight: 20, costTime: 3600,
        amsDetailMapping: [{ amsId: 0, slotId: 0, targetColor: 'D00000FF', targetFilamentType: 'PLA', weight: 20 }] },
      // táto tlač – čierna zo slotu 4
      { id: 501, title: 'Krabička', deviceId: 'SN1', startTime: new Date(now - 60000).toISOString(), weight: 18, costTime: 3000,
        amsDetailMapping: [{ amsId: 0, slotId: 3, targetColor: '000000FF', targetFilamentType: 'PLA', weight: 18 }] }];
    let listed = 1; // najprv je v cloude len staršia úloha
    const c = Object.create(BambuCloud.prototype);
    c.request = async () => ({ json: { hits: tasks.slice(0, listed).reverse() } });
    const store = mkStore();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1'), { name: 'Jednotka', serial: 'SN1', connection: 'cloud' }));
    const red = store.upsert('spools', { code: 'F-001', material: 'PLA', colorHex: '#D00000', netWeight: 1000, remaining: 500, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '0' } });
    const black = store.upsert('spools', { code: 'F-002', material: 'PLA', subtype: 'Matte', colorHex: '#000000', netWeight: 1000, remaining: 800, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '3' } });
    const tr = new JobTracker({ store, notify: () => {}, log: () => {}, readPlug: async () => null, fetchCloudInfo: (p, a) => c.printInfo(p, a), fetchImage: async () => null });
    const trays = [{ id: '0', empty: false, type: 'PLA', color: '#D00000', remain: -1, uid: '' }, { id: '1', empty: true }, { id: '2', empty: true }, { id: '3', empty: false, type: 'PLA', sub: 'PLA Matte', color: '#000000', remain: -1, uid: '' }];
    const st = (gs, pct, ids) => Object.assign({ gcodeState: gs, percent: pct, subtaskName: 'Krabička', trayNow: '3', ams: [{ id: '0', trays }] }, ids || {});
    await tr.handleUpdate(printer, st('IDLE', 0));
    await tr.handleUpdate(printer, st('RUNNING', 1));
    const act = store.data.runtime.active[printer.id];
    act.startedAt = now - 60000;
    // úloha ešte nie je v cloude: staršiu s rovnakým názvom nesmie zobrať
    await tr.loadSlice(printer, act);
    assert.strictEqual(act.slice, null, 'staršia tlač sa nesmie použiť');
    assert.strictEqual(act.sliceTried, false, 'skúsi znova');
    // tlačiareň hlási číslo úlohy, úloha sa objaví
    act.lastTick = Date.now() - 120000;
    await tr.handleUpdate(printer, st('RUNNING', 50, { taskId: '501', subtaskId: '501' }));
    assert.deepStrictEqual(act.taskIds, ['501', '501']);
    listed = 2;
    await tr.handleUpdate(printer, st('FINISH', 100, { taskId: '501' }));
    const job = store.data.jobs[0];
    assert.strictEqual(job.filamentSource, 'cloud');
    assert.strictEqual(job.filaments.length, 1);
    assert.strictEqual(job.filaments[0].spoolId, black.id, 'čierna zo slotu 4');
    assert.strictEqual(job.filaments[0].colorHex, '#000000');
    assert.strictEqual(store.get('spools', red.id).remaining, 500, 'červená nedotknutá');
    assert.strictEqual(store.get('spools', black.id).remaining, 782);
  });

  await test('záznam tlače: cloud uvádza iný slot, než z ktorého sa tlačilo – platí skutočný slot', async () => {
    const c = Object.create(BambuCloud.prototype);
    c.request = async () => ({ json: { hits: [{ id: 9, title: 'X', deviceId: 'SN2', startTime: new Date().toISOString(), weight: 10, costTime: 600,
      amsDetailMapping: [{ amsId: 0, slotId: 0, sourceColor: 'D00000FF', targetColor: 'D00000FF', targetFilamentType: 'PLA', weight: 10 }] }] } });
    const store = mkStore();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('A1'), { serial: 'SN2', connection: 'cloud' }));
    const red = store.upsert('spools', { material: 'PLA', colorHex: '#D00000', remaining: 500, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '0' } });
    const black = store.upsert('spools', { material: 'PLA', colorHex: '#111111', remaining: 500, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '3' } });
    const tr = new JobTracker({ store, notify: () => {}, log: () => {}, readPlug: async () => null, fetchCloudInfo: (p, a) => c.printInfo(p, a), fetchImage: async () => null });
    const trays = [{ id: '0', empty: false, type: 'PLA', color: '#D00000', remain: -1 }, { id: '1', empty: true }, { id: '2', empty: true }, { id: '3', empty: false, type: 'PLA', color: '#111111', remain: -1 }];
    const st = gs => ({ gcodeState: gs, percent: gs === 'FINISH' ? 100 : 50, subtaskName: 'X', trayNow: '3', taskId: '9', ams: [{ id: '0', trays }] });
    await tr.handleUpdate(printer, st('IDLE'));
    await tr.handleUpdate(printer, st('RUNNING'));
    store.data.runtime.active[printer.id].lastTick = Date.now() - 60000;
    await tr.handleUpdate(printer, st('RUNNING'));
    await tr.handleUpdate(printer, st('FINISH'));
    const job = store.data.jobs[0];
    assert.strictEqual(job.filaments[0].spoolId, black.id);
    assert.strictEqual(job.filaments[0].colorHex, '#111111');
    assert.strictEqual(store.get('spools', red.id).remaining, 500);
  });

  await test('spotreba z cloudu na P3C: sloty 37–43 patria do AMS 3P', async () => {
    const c = Object.create(BambuCloud.prototype);
    c.request = async () => ({ json: { hits: [{ id: 7, title: 'Dúha', deviceId: 'SN3', startTime: new Date().toISOString(), weight: 30, costTime: 600,
      amsDetailMapping: [37, 40, 43, 28, 16].map(ams => ({ ams, amsId: 0, slotId: 0, targetColor: 'FF0000FF', targetFilamentType: 'PLA', weight: 6 })) }] } });
    const r = await c.printInfo({ serial: 'SN3' }, { name: 'Dúha', startedAt: Date.now() - 60000, taskIds: ['7'] });
    assert.deepStrictEqual(r.filaments.map(f => `${f.unit}|${f.tray}`), ['33|0', '33|3', '33|6', '32|0', '128|0']);
  });

  await test('odpracované hodiny z celej histórie Bambu cloudu (stránkovanie, bez bežiacej tlače)', async () => {
    const day = 86400000, now = Date.now();
    const tasks = [{ id: 900, deviceId: 'SN1', startTime: new Date(now - 600000).toISOString(), endTime: new Date(now - 590000).toISOString(), costTime: 7200 }]; // práve tlačí
    for (let i = 0; i < 230; i++) { const s = now - (i + 1) * day; tasks.push({ id: 800 - i, deviceId: 'SN1', startTime: new Date(s).toISOString(), endTime: new Date(s + 3600000).toISOString(), costTime: 3500 }); }
    tasks.push({ id: 1, deviceId: 'SN1', startTime: new Date(now - 300 * day).toISOString(), endTime: new Date(now - 300 * day + 10 * 3600000).toISOString(), costTime: 3600 }); // dlhá pauza: ráta sa 1,5× odhad, nie 10 h
    tasks.push({ id: 2, deviceId: 'INA', startTime: new Date(now - 5 * day).toISOString(), endTime: new Date(now - 5 * day + 3600000).toISOString(), costTime: 3600 }); // iná tlačiareň
    const urls = [];
    const c = Object.create(BambuCloud.prototype);
    c.request = async (m, u) => {
      urls.push(u);
      const q = new URL('http://x' + u).searchParams;
      const lim = Number(q.get('limit')); const after = q.get('after');
      const start = after ? tasks.findIndex(t => String(t.id) === after) + 1 : 0;
      return { json: { total: tasks.length, hits: tasks.slice(start, start + lim) } };
    };
    const r = await c.printHours('SN1');
    assert.strictEqual(r.count, 231);
    assert.strictEqual(r.hours, 231, '230 × 1 h + pauzou predĺžená tlač len ako odhad (1 h)');
    assert.strictEqual(urls.length, 3, 'stránky po 100 úlohách');
    assert.ok(urls[1].includes('after=') && urls.every(u => u.includes('deviceId=SN1')));
  });

  console.log(out.join('\n')); console.log(`\n${passed}/${out.length} testov prešlo`);
  setTimeout(() => process.exit(process.exitCode || 0), 100);
})();
