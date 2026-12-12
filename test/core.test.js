/*
 * Testy jadra bez Electronu: výpočet nákladov, čítanie 3MF/G-kódu,
 * MQTT pripojenie proti simulovanej tlačiarni, kamera (port 6000) a záznam tlače.
 * Spustenie: node test/core.test.js
 */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const tls = require('tls');
const JSZip = require('jszip');

const models = require('../src/shared/models');
const calc = require('../src/shared/calc');
const parsers = require('../src/shared/parsers');

let passed = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); passed++; results.push('  ok  ' + name); }
  catch (e) { results.push('  FAIL ' + name + '\n       ' + (e.stack || e).toString().split('\n').slice(0, 9).join('\n       ')); process.exitCode = 1; }
}
const close = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

(async () => {
  // ---------- Výpočet ----------
  await test('výpočet nákladov – ručne overený príklad', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { tariff: { mode: 'single', price: 0.20 }, laborRate: 12, markupPct: 50, failurePct: 10, vatEnabled: true, vatPct: 23, platformFeePct: 0, roundPriceTo: 0 });
    const printer = Object.assign(models.defaultPrinter('P1S'), { id: 'p1', purchasePrice: 600, lifetimeHours: 6000, maintenancePerHour: 0.02, amsType: 'AMS', amsCount: 1 });
    const spools = [{ id: 's1', material: 'PLA', price: 20, netWeight: 1000, remaining: 800 }, { id: 's2', material: 'PLA', price: 30, netWeight: 1000, remaining: 50 }];
    const job = { timeMin: 120, filaments: [{ spoolId: 's1', grams: 100 }, { spoolId: 's2', grams: 60 }], purgeG: 20, quantity: 4, runs: 1, prepMin: 10, postMin: 5, extras: [{ name: 'magnety', cost: 0.1, per: 'piece' }, { name: 'krabica', cost: 0.5, per: 'job' }] };
    const r = calc.computeJob(job, { settings, printer, spools });
    // filament 2.00 + 1.80 = 3.80; purge 20 g × (3.80/160) = 0.475
    // energia (105 + 5.8) W × 2 h = 0.2216 kWh × 0.20 = 0.04432
    // stroj 600/6000 × 2 = 0.20 + 0.04 = 0.24
    const base = 3.8 + 0.475 + 0.04432 + 0.24;
    const failure = base * 0.1 / 0.9;
    const labor = (10 + 5 * 4) / 60 * 12; // 6.00
    const extras = 0.1 * 4 + 0.5;          // 0.90
    const cost = base + failure + labor + extras;
    close(r.material, 4.275); close(r.energy, 0.04); close(r.machine, 0.24);
    close(r.labor, 6); close(r.extras, 0.9); close(r.cost, cost);
    close(r.energyKWh, 0.2216, 0.0001);
    close(r.priceGross, cost * 1.5 * 1.23, 0.02);
    close(r.costPerPiece, cost / 4);
    assert.ok(r.warnings.some(w => w.type === 'stock' && w.spoolId === 's2'), 'chýba upozornenie na nedostatok filamentu');
  });

  await test('dvojtarifa – podiel nízkej tarify', () => {
    const f = calc.lowTariffFraction('2026-01-10T20:00:00', 4, '22:00-06:00');
    close(f, 0.5, 0.01);
    const s = { tariff: { mode: 'dual', high: 0.30, low: 0.10, lowWindows: '22:00-06:00' } };
    close(calc.electricityPrice(s, '2026-01-10T20:00:00', 4).price, 0.20, 0.005);
  });

  await test('zaokrúhlenie ceny za kus a poplatok platformy', () => {
    const settings = Object.assign({}, models.DEFAULT_SETTINGS, { markupPct: 0, failurePct: 0, laborRate: 0, platformFeePct: 10, vatEnabled: false, roundPriceTo: 0.5 });
    const r = calc.computeJob({ timeMin: 0, filaments: [{ material: 'PLA', grams: 100, pricePerKg: 20 }], quantity: 1 }, { settings, printer: null });
    // náklad 2.00 → /0.9 = 2.222 → zaokrúhlené nahor na 2.50
    close(r.piecePrice, 2.5); close(r.platformFee, 0.25); close(r.profit, 0.25);
  });

  await test('materiály a príkon podľa modelu', () => {
    assert.strictEqual(models.materialBase('PLA Basic'), 'PLA');
    assert.strictEqual(models.materialBase('PETG HF'), 'PETG');
    assert.strictEqual(models.materialBase('PA6-CF'), 'PA-CF');
    assert.strictEqual(models.materialBase('ASA'), 'ASA');
    const a1 = Object.assign(models.defaultPrinter('A1'), { amsType: 'none' });
    assert.strictEqual(models.printerPowerW(a1, 'PLA'), 95);
    assert.strictEqual(models.printerPowerW(a1, 'PETG'), 95); // fallback na PLA
    const h2d = Object.assign(models.defaultPrinter('H2D'), { amsType: 'none' });
    assert.strictEqual(models.printerPowerW(h2d, 'PC'), 395);
    const p3c = models.defaultPrinter('P3C');
    assert.strictEqual(p3c.amsType, 'AMS 3P'); assert.strictEqual(models.modelProfile('P3C').tools, 7); assert.strictEqual(models.modelProfile('H3C').tools, 9);
    const ov = Object.assign(models.defaultPrinter('P1S'), { amsType: 'none', powerOverride: { PLA: 90 } });
    assert.strictEqual(models.printerPowerW(ov, 'PLA'), 90);
  });

  // ---------- Parsery ----------
  const sliceInfo = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header><header_item key="X-BBL-Client-Version" value="02.03.00.70"/></header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="4823"/>
    <metadata key="weight" value="18.46"/>
    <metadata key="printer_model_id" value="C12"/>
    <object identify_id="1" name="Držiak.stl" skipped="false"/>
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#FF0000" used_m="4.823" used_g="14.21"/>
    <filament id="3" tray_info_idx="GFA00" type="PLA" color="#FFFFFFFF" used_m="1.432" used_g="4.25"/>
  </plate>
  <plate>
    <metadata key="index" value="2"/>
    <metadata key="prediction" value="600"/>
    <metadata key="weight" value="3.1"/>
    <filament id="2" type="PETG" color="#00AA00" used_m="1" used_g="3.1"/>
  </plate>
</config>`;
  const png = Buffer.from('89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F8CFC0F01F0005000201A5A2E8D80000000049454E44AE426082', 'hex');
  const zip = new JSZip();
  zip.file('3D/3dmodel.model', '<model><metadata name="Application">BambuStudio-02.03.00.70</metadata><metadata name="Title">Držiak na slúchadlá</metadata></model>');
  zip.file('Metadata/slice_info.config', sliceInfo);
  zip.file('Metadata/plate_1.png', png);
  zip.file('Metadata/plate_1.gcode', '; dummy');
  const buf3mf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(path.join(__dirname, 'sample.gcode.3mf'), buf3mf);

  await test('čítanie .gcode.3mf (slice_info, viac dosiek, náhľad)', async () => {
    const r = await parsers.parse3mf(buf3mf);
    assert.ok(r.sliced);
    assert.strictEqual(r.plates.length, 2);
    assert.strictEqual(r.plates[0].timeS, 4823);
    close(r.plates[0].weightG, 18.46);
    assert.strictEqual(r.plates[0].filaments[1].color, '#FFFFFF');
    assert.strictEqual(r.plates[0].filaments[1].id, 3);
    assert.ok(r.plates[0].thumbnail && r.plates[0].thumbnail.length === png.length);
    assert.strictEqual(r.projectName, 'Držiak na slúchadlá');
  });

  await test('nenarezaný projekt vráti zrozumiteľnú správu', async () => {
    const z = new JSZip();
    z.file('3D/3dmodel.model', '<model/>');
    z.file('Metadata/project_settings.config', JSON.stringify({ filament_type: ['PLA', 'PETG'], filament_colour: ['#112233', '#445566'] }));
    const r = await parsers.parse3mf(await z.generateAsync({ type: 'nodebuffer' }));
    assert.strictEqual(r.sliced, false);
    assert.ok(/Exportovať/.test(r.message));
    assert.strictEqual(r.projectFilaments.length, 2);
  });

  await test('G-kód – Bambu Studio hlavička', () => {
    const head = `; HEADER_BLOCK_START
; BambuStudio 02.03.00.70
; model printing time: 1h 2m 5s; total estimated time: 1h 10m 30s
; total layer number: 120
; total filament length [mm] : 5000.12,1200.00
; total filament weight [g] : 14.91,3.58
; HEADER_BLOCK_END
; filament_type = PLA;PETG
; filament_colour = #FF8800;#000000
`;
    const r = parsers.parseGcodeText(head, '');
    assert.strictEqual(r.timeS, 4230);
    assert.strictEqual(r.filaments.length, 2);
    close(r.weightG, 18.49);
    assert.strictEqual(r.filaments[1].type, 'PETG');
    assert.strictEqual(r.slicer, 'Bambu Studio');
  });

  await test('G-kód – PrusaSlicer/Orca a Cura', () => {
    const prusa = parsers.parseGcodeText('; generated by PrusaSlicer 2.8.0\n', '; filament used [g] = 23.45\n; estimated printing time (normal mode) = 2h 3m 4s\n; filament_type = PETG\n');
    assert.strictEqual(prusa.timeS, 7384); close(prusa.weightG, 23.45); assert.strictEqual(prusa.filaments[0].type, 'PETG');
    const cura = parsers.parseGcodeText(';FLAVOR:Marlin\n;TIME:3600\n;Filament used: 2m\n;Generated with Cura_SteamEngine 5.7.0\n', '');
    assert.strictEqual(cura.timeS, 3600); close(cura.weightG, 5.96, 0.05);
  });

  // ---------- MQTT proti simulovanej tlačiarni ----------
  const aedesFactory = require('aedes');
  const createBroker = aedesFactory.createBroker || aedesFactory;
  const broker = typeof createBroker === 'function' && createBroker.length === 0 && aedesFactory.createBroker ? await aedesFactory.createBroker() : createBroker();
  const SERIAL = '01P00A000000001';
  broker.authenticate = (client, user, pass, cb) => cb(null, user === 'bblp' && String(pass) === '12345678');
  const received = [];
  broker.on('publish', (packet, client) => { if (client && packet.topic === `device/${SERIAL}/request`) received.push(JSON.parse(packet.payload.toString())); });
  const certs = { key: fs.readFileSync(path.join(__dirname, 'certs/key.pem')), cert: fs.readFileSync(path.join(__dirname, 'certs/cert.pem')) };
  const mqttServer = tls.createServer(certs, broker.handle);
  await new Promise(r => mqttServer.listen(18883, r));
  const pub = (obj) => broker.publish({ topic: `device/${SERIAL}/report`, payload: Buffer.from(JSON.stringify(obj)), qos: 0, retain: false }, () => {});

  // MQTT knižnica ide na port 8883 – presmerujeme cez náhradu adresy
  const { PrinterConnection, testConnection } = require('../src/main/bambu');

  await test('MQTT – zlý prístupový kód', async () => {
    const r = await testConnection({ ip: '127.0.0.1', mqttPort: 18883, serial: SERIAL, accessCode: 'zly' }, 6000);
    assert.strictEqual(r.ok, false);
    assert.ok(/prístup|kód/i.test(r.message), r.message);
  });

  await test('MQTT – pripojenie, pushall, zlučovanie zmien, príkazy', async () => {
    const conn = new PrinterConnection({ id: 'p1', ip: '127.0.0.1', mqttPort: 18883, serial: SERIAL, accessCode: '12345678' });
    const updates = [];
    conn.on('update', s => updates.push(s));
    await new Promise((res, rej) => { conn.on('status', s => { if (s.status === 'connected') res(); if (s.status === 'error') rej(new Error(s.error)); }); conn.connect(); });
    await new Promise(r => setTimeout(r, 200));
    assert.ok(received.some(m => m.pushing && m.pushing.command === 'pushall'), 'pushall neodišiel');
    pub({ print: { command: 'push_status', gcode_state: 'RUNNING', mc_percent: 10, nozzle_temper: 219.5, nozzle_target_temper: 220, bed_temper: 55, subtask_name: 'Test', layer_num: 3, total_layer_num: 100,
      ams: { tray_now: '1', ams: [{ id: '0', humidity: '4', temp: '24.1', tray: [{ id: '0', tray_type: 'PLA', tray_color: 'FF0000FF', remain: 80, tray_uuid: 'ABCDEF0123456789ABCDEF0123456789', tray_weight: '1000' }, { id: '1', tray_type: 'PETG', tray_color: '00FF00FF', remain: -1 }, { id: '2' }, { id: '3' }] }] } } });
    await new Promise(r => setTimeout(r, 150));
    pub({ print: { command: 'push_status', mc_percent: 42 } }); // P1/A1 posiela len zmenu
    await new Promise(r => setTimeout(r, 150));
    const last = updates[updates.length - 1];
    assert.strictEqual(last.percent, 42);
    assert.strictEqual(last.gcodeState, 'RUNNING');
    assert.strictEqual(last.nozzle.cur, 219.5);
    assert.strictEqual(last.ams[0].trays[0].color, '#FF0000');
    assert.strictEqual(last.ams[0].trays[2].empty, true);
    assert.strictEqual(last.trayNow, '1');
    conn.command('pause'); conn.command('light', true); conn.command('speed', 3);
    await new Promise(r => setTimeout(r, 200));
    assert.ok(received.some(m => m.print && m.print.command === 'pause' && m.print.param === ''));
    assert.ok(received.some(m => m.system && m.system.command === 'ledctrl' && m.system.led_mode === 'on'));
    assert.ok(received.some(m => m.print && m.print.command === 'print_speed' && m.print.param === '3'));
    conn.disconnect();
  });

  await test('H2D – zbalené teploty trysiek', () => {
    const { summarize } = require('../src/main/bambu');
    const s = summarize({ print: { device: { extruder: { info: [{ id: 0, temp: (220 << 16) | 215 }, { id: 1, temp: (0 << 16) | 38 }] }, bed: { info: { temp: (60 << 16) | 59 } } } } });
    assert.strictEqual(s.nozzle.cur, 215); assert.strictEqual(s.nozzle.target, 220);
    assert.strictEqual(s.nozzle2.cur, 38); assert.strictEqual(s.bed.cur, 59);
  });

  // ---------- Kamera ----------
  await test('kamera P1/A1 – prihlásenie a skladanie JPEG snímok', async () => {
    const { JpegStream } = require('../src/main/camera');
    let authOk = false;
    const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(5000, 7), Buffer.from([0xFF, 0xD9])]);
    const srv = tls.createServer(certs, sock => {
      sock.once('data', d => {
        authOk = d.length === 80 && d.readUInt32LE(0) === 0x40 && d.readUInt32LE(4) === 0x3000 && d.toString('ascii', 16, 20) === 'bblp' && d.toString('ascii', 48, 56) === '12345678';
        const hdr = Buffer.alloc(16); hdr.writeUInt32LE(jpeg.length, 0); hdr.writeUInt32LE(1, 8);
        const all = Buffer.concat([hdr, jpeg, hdr, jpeg]);
        // pošli po kúskoch ako skutočná tlačiareň
        let i = 0; const iv = setInterval(() => { sock.write(all.subarray(i, i + 1500)); i += 1500; if (i >= all.length) clearInterval(iv); }, 2);
      });
    });
    await new Promise(r => srv.listen(16000, r));
    const tlsLib = require('tls'); const orig = tlsLib.connect;
    tlsLib.connect = (opts, cb) => orig(Object.assign({}, opts, { port: 16000 }), cb);
    const cam = new JpegStream('127.0.0.1', '12345678');
    const frames = [];
    await new Promise(res => { cam.on('frame', f => { frames.push(f); if (frames.length === 2) res(); }); cam.start(); setTimeout(res, 3000); });
    cam.stop(); tlsLib.connect = orig; srv.close();
    assert.ok(authOk, 'prihlasovací paket nesedí');
    assert.strictEqual(frames.length, 2);
    assert.strictEqual(frames[0].length, jpeg.length);
  });

  // ---------- Záznam tlače ----------
  await test('záznam tlače – štart, sloty AMS, koniec, odpočet a náklady', async () => {
    const { Store } = require('../src/main/store');
    const { JobTracker } = require('../src/main/tracker');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-'));
    const store = new Store(dir); store.load();
    const printer = store.upsert('printers', Object.assign(models.defaultPrinter('P1S'), { name: 'P1S', connection: 'lan', ip: '1.2.3.4', serial: SERIAL, accessCode: 'x', plug: { type: 'shelly2', ip: 'x' } }));
    const red = store.upsert('spools', { brand: 'Bambu Lab', material: 'PLA', subtype: 'Basic', colorName: 'Červená', colorHex: '#FF0000', netWeight: 1000, remaining: 800, price: 20, rfid: 'ABCDEF0123456789ABCDEF0123456789', status: 'active' });
    const green = store.upsert('spools', { brand: 'Sunlu', material: 'PETG', colorName: 'Zelená', colorHex: '#00FF00', netWeight: 1000, remaining: 500, price: 18, status: 'active', ams: { printerId: printer.id, unit: '0', tray: '1' } });
    let plugKWh = 10.0;
    const notes = [];
    const tracker = new JobTracker({
      store, notify: (t, b) => notes.push(t + ' ' + b),
      readPlug: async () => ({ powerW: 100, totalKWh: plugKWh }),
      fetchPrintFile: async () => ({ ok: true, buffer: buf3mf }),
      parse3mf: b => parsers.parse3mf(b), makeThumb: () => 'data:image/png;base64,xx'
    });
    const st = (gs, extra) => Object.assign({ gcodeState: gs, percent: 0, subtaskName: 'Test', startTime: null, gcodeFile: '/data/Metadata/plate_1.gcode', trayNow: '0',
      ams: [{ id: '0', trays: [
        { id: '0', empty: false, type: 'PLA', color: '#FF0000', remain: 80, uid: 'ABCDEF0123456789ABCDEF0123456789', weight: 1000 },
        { id: '1', empty: false, type: 'PETG', color: '#00FF00', remain: -1, uid: '', weight: 1000 },
        { id: '2', empty: true }, { id: '3', empty: true }] }], vt: null }, extra || {});
    await tracker.handleUpdate(printer, st('IDLE'));
    tracker.syncAms(printer, st('IDLE'));
    assert.strictEqual(store.get('spools', red.id).remaining, 800, 'RFID cievka sa má zosynchronizovať na 80 % z 1000 g');
    assert.deepStrictEqual(store.get('spools', red.id).ams, { printerId: printer.id, unit: '0', tray: '0' });
    await tracker.handleUpdate(printer, st('PREPARE'));
    const act = store.data.runtime.active[printer.id];
    assert.ok(act && act.plugStartKWh === 10);
    act.startedAt -= 80 * 60 * 1000; // tlač trvala 80 min
    await tracker.loadSlice(printer, act);
    assert.ok(act.slice && act.slice.weightG > 18);
    act.lastTick = Date.now() - 60000; await tracker.handleUpdate(printer, st('RUNNING', { percent: 50, trayNow: '0' }));
    act.lastTick = Date.now() - 30000; await tracker.handleUpdate(printer, st('RUNNING', { percent: 90, trayNow: '1' }));
    plugKWh = 10.15;
    await tracker.handleUpdate(printer, st('FINISH', { percent: 100 }));
    const job = store.data.jobs[0];
    assert.ok(job, 'záznam nevznikol');
    assert.strictEqual(job.status, 'done');
    assert.strictEqual(job.energyMode, 'measured'); close(job.energyKWh, 0.15, 0.001);
    assert.strictEqual(job.filaments.length, 2);
    // Červená 14.21 g → RFID cievka (zostatok berieme z AMS, neodpočítava sa), biela 4.25 g → najbližší slot
    assert.strictEqual(job.filaments[0].spoolId, red.id);
    assert.strictEqual(store.get('spools', red.id).remaining, 800);
    assert.ok(job.cost.cost > 0 && job.timeMin >= 79);
    assert.ok(job.thumbnail);
    assert.ok(notes.some(n => n.startsWith('Hotovo: Test')), notes.join(' | '));
    assert.ok(!store.data.runtime.active[printer.id]);
    // Zrušená tlač: účtuje sa podľa priebehu
    await tracker.handleUpdate(printer, st('RUNNING', { subtaskName: 'Druhá', percent: 0, trayNow: '1' }));
    const act2 = store.data.runtime.active[printer.id];
    act2.slice = { timeS: 3600, weightG: 40, filaments: [{ id: 1, type: 'PETG', color: '#00FF00', usedG: 40 }] };
    await tracker.handleUpdate(printer, st('RUNNING', { subtaskName: 'Druhá', percent: 25, trayNow: '1' }));
    await tracker.handleUpdate(printer, st('IDLE', { subtaskName: 'Druhá', percent: 25 }));
    const job2 = store.data.jobs[1];
    assert.strictEqual(job2.status, 'cancelled');
    assert.strictEqual(job2.filaments[0].spoolId, green.id);
    close(job2.filaments[0].grams, 10, 0.01);
    close(store.get('spools', green.id).remaining, 490, 0.01);
    store.save(true);
  });

  await test('odpracované hodiny tlačiarne: cloud, história, ručne a bežiaca tlač', () => {
    const p = { id: 'p1', lifetimeHours: 1000, hoursOffset: 10 };
    const jobs = [{ printerId: 'p1', status: 'done', cost: { hours: 2.5 } }, { printerId: 'p1', status: 'quote', cost: { hours: 99 } }, { printerId: 'p2', status: 'done', cost: { hours: 7 } }, { printerId: 'p1', status: 'done', timeMin: 30 }];
    let h = calc.printerHours(p, jobs, 0);
    assert.strictEqual(h.source, 'history'); assert.strictEqual(h.history, 3); assert.strictEqual(h.total, 13); assert.strictEqual(h.jobs, 2);
    h = calc.printerHours(Object.assign({}, p, { hoursStats: { cloudHours: 880, cloudCount: 400, fetchedAt: new Date().toISOString() } }), jobs, 90);
    assert.strictEqual(h.source, 'cloud'); assert.strictEqual(h.total, 880 + 10 + 1.5, 'história sa s cloudom nesčíta dvakrát');
    assert.ok(h.pct > 0.89 && h.remaining > 108 && h.remaining < 109);
  });

  mqttServer.close(); broker.close();
  console.log(results.join('\n'));
  console.log(`\n${passed}/${results.length} testov prešlo`);
  setTimeout(() => process.exit(process.exitCode || 0), 300);
})();
