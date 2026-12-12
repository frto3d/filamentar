// Prístup z tabletu: webový server, kľúč, povolené funkcie, udalosti a zhoda s preload.js.
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { WebServer, isPrivateAddress, encode, decode, newKey } = require('../src/main/webserver.js');

let ok = 0;
const t = async (name, fn) => { await fn(); ok++; console.log('  ok  ' + name); };

function request(port, p, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

(async () => {
  await t('súkromné adresy', () => {
    ['127.0.0.1', '::1', '::ffff:192.168.1.20', '10.0.0.5', '172.20.1.1', '100.101.102.103', 'fe80::1', 'fd12::3'].forEach(a => assert.ok(isPrivateAddress(a), a));
    ['8.8.8.8', '172.32.0.1', '::ffff:93.184.216.34', '2a00:1450::1', ''].forEach(a => assert.ok(!isPrivateAddress(a), a));
  });

  await t('binárne dáta tam aj späť', () => {
    const v = { a: Buffer.from([1, 2, 3]), b: [new Uint8Array([250, 0])], c: 'x' };
    const back = decode(JSON.parse(JSON.stringify(encode(v))));
    assert.deepStrictEqual([...back.a], [1, 2, 3]);
    assert.deepStrictEqual([...back.b[0]], [250, 0]);
    assert.strictEqual(back.c, 'x');
  });

  const key = newKey();
  const got = {};
  const handlers = new Map([
    ['data:get', () => ({ data: { spools: [] } })],
    ['settings:set', (e, patch) => { got.patch = patch; got.web = e.web; return patch; }],
    ['qr:svg', () => Buffer.from('ahoj')],
    ['camera:start', () => ({ ok: true })],
    ['item:upsert', () => { throw new Error('Chyba v obsluhe'); }],
    ['data:replace', () => { got.replaced = true; }]
  ]);
  const srv = new WebServer({ handlers, getKey: () => key, rendererDir: path.join(__dirname, '../src/renderer'), sharedDir: path.join(__dirname, '../src/shared'), iconPath: path.join(__dirname, '../build/icon.png') });
  assert.ok(await srv.start(0));
  const port = srv.port;
  const api = (ch, args, k = key, extra = {}) => request(port, '/api/call', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'X-Filamentar-Key': k }, extra), body: JSON.stringify({ ch, args: args || [] }) });

  await t('stránka pre tablet a súbory', async () => {
    const r = await request(port, '/');
    assert.strictEqual(r.status, 200);
    assert.ok(r.text.includes('<script src="js/web-api.js"></script>') && r.text.includes('manifest.webmanifest'));
    assert.ok(r.text.indexOf('web-api.js') < r.text.indexOf('js/demo.js'), 'web-api.js musí byť pred demo.js');
    assert.strictEqual((await request(port, '/shared/library.js')).status, 200);
    assert.strictEqual((await request(port, '/js/web-api.js')).headers['content-type'].split(';')[0], 'text/javascript');
    assert.strictEqual((await request(port, '/icon.png')).status, 200);
    assert.ok(JSON.parse((await request(port, '/manifest.webmanifest')).text).name === 'Filamentár');
    for (const bad of ['/%2e%2e/%2e%2e/package.json', '/shared/..%2f..%2fpackage.json', '/..%5c..%5cpackage.json']) assert.strictEqual((await request(port, bad)).status, 404, bad);
  });

  await t('bez kľúča nič, so zlým kľúčom nič', async () => {
    assert.strictEqual((await api('data:get', [], '')).status, 401);
    assert.strictEqual((await api('data:get', [], 'zly-kluc-zly-kluc-zly')).status, 401);
    const r = await api('data:get');
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(JSON.parse(r.text).result, { data: { spools: [] } });
  });

  await t('len povolené funkcie a bezpečné nastavenia', async () => {
    assert.strictEqual((await api('data:replace', [{}])).status, 403);
    assert.ok(!got.replaced);
    for (const ch of ['file:open', 'shell:open', 'cloud:login', 'update:install', 'web:set', 'web:newKey', 'backup:export']) assert.strictEqual((await api(ch, [])).status, 403, ch);
    await api('settings:set', [{ laborRate: 12, ffmpegPath: 'C:\\zly.exe', watchFolder: 'C:\\', webAccess: { enabled: false } }]);
    assert.deepStrictEqual(got.patch, { laborRate: 12 });
    assert.strictEqual(got.web, true);
    const err = JSON.parse((await api('item:upsert', [{}])).text);
    assert.strictEqual(err.ok, false); assert.strictEqual(err.error, 'Chyba v obsluhe');
    const bin = JSON.parse((await api('qr:svg', ['x'])).text);
    assert.strictEqual(Buffer.from(bin.result.__b64, 'base64').toString(), 'ahoj');
  });

  await t('udalosti cez Server-Sent Events', async () => {
    const lines = [];
    const req = http.get({ host: '127.0.0.1', port, path: `/api/events?k=${key}&cid=tablet1` }, res => res.on('data', c => lines.push(c.toString())));
    await new Promise(r => setTimeout(r, 150));
    assert.strictEqual(srv.status().clients, 1);
    srv.broadcast('data:changed', ['spools']);
    srv.broadcast('camera:frame', ['p1', Buffer.from([1])]); // tablet kameru nesleduje
    srv.broadcast('app:menu', ['x']); // len pre počítač
    await api('camera:start', ['p2'], key, { 'X-Filamentar-Client': 'tablet1' });
    srv.broadcast('camera:frame', ['p2', Buffer.from([9])]);
    await new Promise(r => setTimeout(r, 150));
    const msgs = lines.join('').split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)));
    assert.deepStrictEqual(msgs.map(m => m.ch), ['web:hello', 'data:changed', 'camera:frame']);
    assert.strictEqual(msgs[2].args[0], 'p2');
    req.destroy();
    assert.strictEqual((await request(port, '/api/events?k=zly')).status, 401);
  });

  await t('po 10 zlých pokusoch pauza', async () => {
    for (let i = 0; i < 10; i++) await api('data:get', [], 'x'.repeat(32));
    assert.strictEqual((await api('data:get')).status, 401, 'aj správny kľúč počká');
    srv.failures.clear();
    assert.strictEqual((await api('data:get')).status, 200);
  });
  srv.stop();

  await t('tablet má tie isté funkcie ako okno v počítači', () => {
    const pre = fs.readFileSync(path.join(__dirname, '../src/main/preload.js'), 'utf8');
    const preKeys = [...pre.matchAll(/^\s{2}(\w+):/gm)].map(m => m[1]).sort();
    const src = fs.readFileSync(path.join(__dirname, '../src/renderer/js/web-api.js'), 'utf8');
    const storage = { 'filamentar-web-key': 'k'.repeat(24) };
    const win = {
      location: { protocol: 'http:', hash: '', pathname: '/' }, history: { replaceState() {} },
      localStorage: { getItem: k => storage[k] || null, setItem: (k, v) => { storage[k] = v; }, removeItem: k => { delete storage[k]; } },
      EventSource: function () { this.close = () => {}; }, fetch: () => new Promise(() => {}), document: { readyState: 'complete' }, console
    };
    win.window = win;
    vm.runInNewContext(src, win);
    const webKeys = Object.keys(win.api).filter(k => !k.startsWith('_') && k !== 'isWeb').sort();
    assert.deepStrictEqual(webKeys.filter(k => !preKeys.includes(k)), [], 'tablet má funkcie navyše');
    assert.deepStrictEqual(preKeys.filter(k => !webKeys.includes(k)), [], 'tabletu chýbajú funkcie');
    const { ALLOWED } = require('../src/main/webserver.js');
    Object.values(win.api._web.CALLS).forEach(ch => assert.ok(ALLOWED.has(ch), 'tablet volá nepovolenú funkciu ' + ch));
  });

  console.log(`${ok}/8 testov prešlo`);
})().catch(e => { console.error(e); process.exit(1); });
