// Bezpečnosť: spojenia len v domácej sieti a s kontrolou certifikátu, len sledovanie, tajné údaje, cudzie súbory.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const tls = require('tls');
const net = require('net');
const JSZip = require('jszip');
const lan = require('../src/main/lan');
const { createSecrets } = require('../src/main/secrets');
const { PrinterConnection, testConnection } = require('../src/main/bambu');
const { createCameraStream, isFfmpeg } = require('../src/main/camera');
const sanitize = require('../src/shared/sanitize');
const parsers = require('../src/shared/parsers');
const models = require('../src/shared/models');

let ok = 0, bad = 0;
const t = async (name, fn) => { try { await fn(); ok++; console.log('  ok  ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 5).join('\n       ')); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const cert = f => fs.readFileSync(path.join(__dirname, 'certs', f));
const CERTS = { key: cert('key.pem'), cert: cert('cert.pem') };
const FP = new (require('crypto').X509Certificate)(CERTS.cert).fingerprint256;
const WRONG = FP.replace(/^../, FP.startsWith('00') ? '11' : '00');

(async () => {
  await t('adresa zariadenia: len domáca sieť, VPN alebo tento počítač', () => {
    ['192.168.1.5', '10.0.0.1', '172.16.0.1', '172.31.9.9', '127.0.0.1', '169.254.1.1', '100.100.1.1', 'fd00::1', 'fe80::1', '::1', '::ffff:192.168.0.9'].forEach(a => assert.ok(lan.privateAddress(a), a));
    ['8.8.8.8', '172.32.0.1', '172.15.0.1', '100.128.0.1', '192.169.0.1', '2001:4860::1', '::ffff:8.8.8.8', '0.0.0.0', ''].forEach(a => assert.ok(!lan.privateAddress(a), a));
    assert.deepStrictEqual(lan.lanHost(' http://192.168.1.60:8080/ '), { host: '192.168.1.60', port: 8080 });
    assert.strictEqual(lan.lanHost('tlaciaren.local').host, 'tlaciaren.local');
    ['8.8.8.8', '1.2.3.4:80'].forEach(a => assert.throws(() => lan.lanHost(a), e => e.code === 'NOT_LAN'));
    ['192.168.1.5/../../x', 'a@b', '10.0.0.1 -i', '999.1.1.1', '3232235777', '192.168.1.5:99999', '', 'x y', '-oProxy'].forEach(a => assert.throws(() => lan.lanHost(a), e => e.code === 'BAD_HOST', a));
  });

  await t('meno zariadenia, ktoré smeruje na internet, sa odmietne až po preklade adresy', async () => {
    const dns = require('dns'), orig = dns.lookup;
    dns.lookup = (h, o, cb) => cb(null, o && o.all ? [{ address: '192.168.1.2', family: 4 }, { address: '93.184.216.34', family: 4 }] : '93.184.216.34', 4);
    try {
      await assert.rejects(new Promise((res, rej) => lan.lanLookup('tlaciaren.example', {}, (e, a) => (e ? rej(e) : res(a)))), e => e.code === 'NOT_LAN');
      await assert.rejects(new Promise((res, rej) => lan.lanLookup('tlaciaren.example', { all: true }, (e, a) => (e ? rej(e) : res(a)))), e => e.code === 'NOT_LAN', 'stačí jedna verejná adresa');
    } finally { dns.lookup = orig; }
  });

  // tlačiareň, ktorá zaznamená všetko, čo jej klient pošle
  const got = [];
  const server = tls.createServer(CERTS, s => { s.on('data', d => got.push(d)); s.on('error', () => {}); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  await t('certifikát: prvé spojenie si ho zapamätá, iný certifikát nedostane ani bajt', async () => {
    let pin = null;
    await new Promise((res, rej) => { const s = lan.connectPinned({ host: '127.0.0.1', port, onPin: fp => { pin = fp; } }, () => {}); s.on('error', rej); s.write('TAJNYKOD'); setTimeout(() => { s.destroy(); res(); }, 200); });
    assert.strictEqual(pin, FP); assert.strictEqual(Buffer.concat(got).toString(), 'TAJNYKOD');
    got.length = 0;
    await new Promise((res, rej) => { const s = lan.connectPinned({ host: '127.0.0.1', port, pin: FP }, () => {}); s.on('error', rej); s.write('ZNOVA'); setTimeout(() => { s.destroy(); res(); }, 200); });
    assert.strictEqual(Buffer.concat(got).toString(), 'ZNOVA');
    got.length = 0;
    const e = await new Promise(res => { const s = lan.connectPinned({ host: '127.0.0.1', port, pin: WRONG }, () => res(null)); s.on('error', res); s.write('TAJNYKOD'); });
    await wait(200);
    assert.ok(e && e.code === 'CERT_CHANGED'); assert.strictEqual(Buffer.concat(got).length, 0, 'kód nesmie odísť');
    await assert.rejects(lan.probe({ host: '127.0.0.1', port, pin: WRONG }), x => x.code === 'CERT_CHANGED');
  });

  await t('MQTT: pri inom certifikáte sa prístupový kód nepošle a spojenie sa neopakuje', async () => {
    got.length = 0;
    const r = await testConnection({ connection: 'lan', ip: '127.0.0.1', mqttPort: port, serial: 'S', accessCode: 'TAJNYKOD', tlsPins: { mqtt: WRONG } }, 3000);
    assert.ok(!r.ok && /certifikát/.test(r.message), r.message);
    const c = new PrinterConnection({ id: 'x', connection: 'lan', ip: '127.0.0.1', mqttPort: port, serial: 'S', accessCode: 'TAJNYKOD', tlsPins: { mqtt: WRONG } });
    c.connect(); await wait(600);
    assert.ok(c.status === 'error' && c.client.disconnecting !== false, c.status);
    c.disconnect();
    assert.strictEqual(Buffer.concat(got).length, 0);
  });

  await t('kamera: pri inom certifikáte sa kód nepošle', async () => {
    const net6000 = await new Promise(res => { const s = tls.createServer(CERTS, x => { x.on('data', d => got.push(d)); x.on('error', () => {}); }); s.on('error', () => res(null)); s.listen(6000, '127.0.0.1', () => res(s)); });
    if (!net6000) return; // port je obsadený
    got.length = 0;
    const cam = createCameraStream({ model: 'P1S', ip: '127.0.0.1', accessCode: 'TAJNYKOD', tlsPins: { cam: WRONG } }, models, {});
    const msg = await new Promise(res => { cam.on('error', e => res(e.message || String(e))); cam.on('frame', () => res('obraz')); cam.start(); setTimeout(() => res('nič'), 2500); });
    cam.stop(); net6000.close();
    assert.ok(/certifikát/.test(msg), msg); assert.strictEqual(Buffer.concat(got).length, 0);
  });
  server.close();

  await t('len sledovanie a Bambu účet: tlačiarni ide iba žiadosť o stav', () => {
    for (const cfg of [{ connection: 'lan', readOnly: true }, { connection: 'cloud' }]) {
      const c = new PrinterConnection(Object.assign({ serial: 'S' }, cfg)); const out = [];
      c.client = { connected: true, publish: (tp, m) => out.push(JSON.parse(m)) };
      ['pause', 'resume', 'stop', 'light', 'speed'].forEach(k => assert.strictEqual(c.command(k, 1), false, k));
      assert.strictEqual(c.send({ print: { sequence_id: '1', command: 'gcode_line', param: 'M112' } }), false);
      assert.strictEqual(c.send({ pushing: { command: 'pushall' }, print: { command: 'stop' } }), false, 'príkaz sa nedá pribaliť');
      assert.strictEqual(out.length, 0);
      assert.ok(c.pushAll() && out.length === 1 && out[0].pushing.command === 'pushall');
    }
    const full = new PrinterConnection({ serial: 'S', connection: 'lan' }); full.client = { connected: true, publish() {} };
    assert.strictEqual(full.command('pause'), true, 'plný režim v sieti ostáva');
  });

  await t('správa z tlačiarne neprepíše vlastnosti objektov', () => {
    const c = new PrinterConnection({ serial: 'S', connection: 'lan' });
    c._onMessage(Buffer.from('{"print":{"command":"push_status","msg":1,"mc_percent":7,"__proto__":{"zle":1},"ams":{"__proto__":{"zle":1}},"constructor":{"prototype":{"zle":1}}}}'));
    c._onMessage(Buffer.from('{"print":{"command":"push_status","msg":1,"ams":{"__proto__":{"zle":1},"ams":[{"id":"0","__proto__":{"zle":1}}]}}}'));
    ['null', '[]', '"x"', '{', '5'].forEach(x => c._onMessage(Buffer.from(x)));
    assert.strictEqual(({}).zle, undefined); assert.strictEqual(c.raw.print.mc_percent, 7);
  });

  await t('tajné údaje: šifrovanie, starší súbor a nedostupné šifrovanie', () => {
    let on = true;
    const s = createSecrets({ isEncryptionAvailable: () => on, encryptString: x => Buffer.from(Buffer.from(x).toString('hex')), decryptString: b => Buffer.from(b.toString(), 'hex').toString() });
    const e = s.encrypt('12345678');
    assert.ok(s.isEncrypted(e) && !e.includes('12345678')); assert.strictEqual(s.decrypt(e), '12345678');
    assert.strictEqual(s.decrypt('raw:abc'), 'abc'); assert.strictEqual(s.decrypt('stary'), 'stary'); assert.strictEqual(s.decrypt(''), null);
    const src = JSON.stringify({ printers: [{ accessCode: 'KOD"1\\' }, { accessCode: '' }, { accessCode: e }], note: 'accessCode' }, null, 1);
    const out = JSON.parse(s.scrubText(src));
    assert.strictEqual(s.decrypt(out.printers[0].accessCode), 'KOD"1\\'); assert.strictEqual(out.printers[1].accessCode, ''); assert.strictEqual(out.printers[2].accessCode, e);
    assert.strictEqual(s.scrubText(JSON.stringify(out)), null, 'druhýkrát už niet čo meniť');
    on = false; assert.strictEqual(s.encrypt('x'), null);
  });

  await t('cudzie súbory: nebezpečné kľúče, identifikátory, farby a obrázky', () => {
    const v = sanitize.clean(JSON.parse('{"id":"a\\" onclick=x","colorHex":"red;x","hex":"#FF0000","colors":["#abc","zle\\""],"note":"<b>ok</b>\\u0000","image":"data:text/html;base64,AAAA","photo":"data:image/png;base64,iVBORw0KGgo=","svg":"data:image/svg+xml;base64,AAAA","n":1e999,"__proto__":{"x":1},"a":{"constructor":{"prototype":{"y":1}}}}'));
    assert.deepStrictEqual(v, { id: '', colorHex: '#999999', hex: '#FF0000', colors: ['#abc', '#999999'], note: '<b>ok</b>', image: '', photo: 'data:image/png;base64,iVBORw0KGgo=', svg: '', n: 0, a: {} });
    assert.strictEqual(({}).x, undefined);
    // poznámky, ktoré sa len začínajú na „data:“, sú obyčajný text a nesmú zmiznúť
    ['Data: kúpiť magnety', 'data: 1, 2, 3', 'Data:15,5 g', 'data:', 'DATA: cievka 3, čierna', 'data:text bez čiarky'].forEach(x => assert.strictEqual(sanitize.clean({ note: x }).note, x, x));
    ['data:text/html,<b>x</b>', 'data:text/html;charset=utf-8;base64,PGI+', ' data:image/svg+xml,<svg/>', 'data:;base64,AA', 'DATA:text/html;base64,AA'].forEach(x => assert.strictEqual(sanitize.clean({ note: x }).note, '', x));
    let deep = {}; let p = deep; for (let i = 0; i < 5000; i++) { p.a = {}; p = p.a; }
    assert.ok(JSON.stringify(sanitize.clean(deep)).length < 500, 'veľmi vnorené dáta sa orežú');
    const patch = sanitize.settingsPatch({ markupPct: 5, ffmpegPath: 'x', watchFolder: 'y', cudzie: 1 }, models.DEFAULT_SETTINGS);
    assert.deepStrictEqual(patch, { markupPct: 5 });
  });

  await t('ffmpeg: len súbor s týmto menom na presnej ceste', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-ff-'));
    const good = path.join(d, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), evil = path.join(d, 'ine.exe');
    fs.writeFileSync(good, ''); fs.writeFileSync(evil, '');
    assert.ok(isFfmpeg(good) && !isFfmpeg(evil) && !isFfmpeg('ffmpeg') && !isFfmpeg(d) && !isFfmpeg('') && !isFfmpeg(path.join(d, 'nie', 'ffmpeg')));
  });

  await t('3MF, ktoré sa po rozbalení zväčší na gigabajty, aplikáciu nezahltí', async () => {
    const zip = new JSZip();
    zip.file('3D/3dmodel.model', '<model/>');
    zip.file('Metadata/plate_1.png', Buffer.alloc(40 * 1024 * 1024)); // náhľad má strop 30 MB
    zip.file('Metadata/slice_info.config', '<config><plate><metadata key="index" value="1"/><metadata key="prediction" value="600"/><metadata key="weight" value="5"/><filament id="1" type="PLA" color="#FF0000" used_m="1" used_g="5"/></plate></config>');
    const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    assert.ok(buf.length < 200 * 1024);
    await assert.rejects(parsers.parse3mf(buf), /priveľký/);
    const r = await parsers.parse3mf(buf, { thumbnails: false });
    assert.strictEqual(r.plates[0].weightG, 5);
  });

  console.log(`\n${ok}/${ok + bad} testov prešlo`);
  process.exit(bad ? 1 : 0);
})();
