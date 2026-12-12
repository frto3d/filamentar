/*
 * Prístup z tabletu a mobilu: Filamentár v počítači sprístupní svoje rozhranie v domácej sieti.
 * - Rozhranie sa načíta z tých istých súborov ako okno aplikácie (src/renderer, src/shared).
 * - Volania idú cez POST /api/call na tie isté funkcie ako v okne, len zo zoznamu povolených.
 * - Udalosti (zmena dát, stav tlačiarne, kamera) chodia cez Server-Sent Events /api/events.
 * - Každá požiadavka na /api musí mať prístupový kľúč. Pripojiť sa dá len z lokálnej siete.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon'
};

// Funkcie, ktoré smie volať tablet. Chýbajú tu: obnova zálohy, súbory a priečinky v počítači,
// prihlásenie do Bambu účtu, aktualizácie a nastavenie samotného prístupu z tabletu.
const ALLOWED = new Set([
  'data:get', 'settings:set', 'item:upsert', 'item:remove', 'job:save', 'job:remove',
  'printer:connect', 'printer:disconnect', 'printer:command', 'printer:test', 'printer:snapshots', 'printer:finishNow',
  'printer:thumb', 'printer:retrySlice', 'camera:start', 'camera:stop', 'plug:read', 'cloud:status', 'cloud:devices', 'qr:svg',
  'mobile:snapshot', 'mobile:preview', 'mobile:apply', 'offline:html'
]);
// Nastavenia, ktoré môžu spustiť program alebo čítať súbory v počítači – z tabletu sa nemenia.
const BLOCKED_SETTINGS = ['ffmpegPath', 'watchFolder', 'webAccess'];
// Udalosti, ktoré sa tabletu neposielajú.
const NOT_FOR_WEB = new Set(['app:menu', 'update:status', 'slice:file', 'slice:open']);

function isPrivateAddress(addr) {
  let a = String(addr || '').toLowerCase();
  if (a.startsWith('::ffff:')) a = a.slice(7);
  if (a === '::1' || a === 'localhost') return true;
  if (/^127\./.test(a) || /^10\./.test(a) || /^192\.168\./.test(a) || /^169\.254\./.test(a)) return true;
  const m = a.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a)) return true; // CGNAT / Tailscale
  if (/^f[cd][0-9a-f]{2}:/.test(a) || /^fe[89ab][0-9a-f]:/.test(a)) return true; // IPv6 ULA a link-local
  return false;
}

/** Adresy počítača v domácej sieti (na zobrazenie a QR kód). */
function lanAddresses() {
  const out = [];
  const ifs = os.networkInterfaces();
  Object.keys(ifs).forEach(name => (ifs[name] || []).forEach(i => {
    if (i.internal || i.family !== 'IPv4' && i.family !== 4) return;
    if (!isPrivateAddress(i.address) || /^169\.254\./.test(i.address)) return;
    const virtual = /vEthernet|VirtualBox|VMware|docker|br-|veth|Hyper-V|WSL|utun|awdl|llw/i.test(name);
    out.push({ name, address: i.address, virtual });
  }));
  return out.sort((a, b) => (a.virtual - b.virtual) || (/^192\.168\./.test(b.address) - /^192\.168\./.test(a.address)));
}

/** Binárne dáta (Buffer, Uint8Array) prenesie ako { __b64 }. */
function encode(v) {
  if (v === null || v === undefined) return v;
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __b64: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') };
  if (v instanceof ArrayBuffer) return { __b64: Buffer.from(v).toString('base64') };
  if (Array.isArray(v)) return v.map(encode);
  if (typeof v === 'object') { if (v instanceof Date) return v.toISOString(); const o = {}; Object.keys(v).forEach(k => { o[k] = encode(v[k]); }); return o; }
  return v;
}
function decode(v) {
  if (v === null || v === undefined || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(decode);
  if (typeof v.__b64 === 'string' && Object.keys(v).length === 1) return new Uint8Array(Buffer.from(v.__b64, 'base64'));
  const o = {}; Object.keys(v).forEach(k => { o[k] = decode(v[k]); }); return o;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

const newKey = () => crypto.randomBytes(24).toString('base64url');

class WebServer {
  /**
   * @param o.handlers Map kanál → funkcia (e, ...args) – tie isté ako pre okno aplikácie
   * @param o.getKey   () => aktuálny prístupový kľúč
   * @param o.rendererDir, o.sharedDir, o.iconPath
   */
  constructor(o) {
    this.o = o;
    this.server = null;
    this.port = null;
    this.error = '';
    this.clients = new Map(); // id → { res, cams: Set }
    this.failures = new Map();
  }

  get running() { return !!(this.server && this.server.listening); }

  start(port) {
    return new Promise(resolve => {
      this.stop();
      this.error = '';
      const srv = http.createServer((req, res) => this.handle(req, res).catch(err => {
        if (!res.headersSent) this.json(res, 500, { error: 'Chyba servera: ' + (err && err.message || err) });
      }));
      srv.on('error', err => {
        this.error = err.code === 'EADDRINUSE' ? `Port ${port} už používa iný program. Zvoľ iný port.` : 'Server sa nepodarilo spustiť: ' + err.message;
        this.server = null;
        resolve(false);
      });
      srv.listen(port, '0.0.0.0', () => { this.server = srv; this.port = srv.address().port; resolve(true); });
    });
  }

  stop() {
    this.clients.forEach(c => { try { c.res.end(); } catch (e) { /* */ } });
    this.clients.clear();
    if (this.server) { try { this.server.close(); } catch (e) { /* */ } }
    this.server = null;
  }

  status() {
    return { running: this.running, port: this.port, error: this.error, clients: this.clients.size };
  }

  /** Udalosť z hlavného procesu → všetkým pripojeným tabletom. */
  broadcast(channel, args) {
    if (!this.clients.size || NOT_FOR_WEB.has(channel)) return;
    let payload = null;
    this.clients.forEach(c => {
      if ((channel === 'camera:frame' || channel === 'camera:status') && !c.cams.has(String(args[0]))) return;
      if (!payload) payload = `data: ${JSON.stringify({ ch: channel, args: encode(args) })}\n\n`;
      try { c.res.write(payload); } catch (e) { /* klient sa odpojil */ }
    });
  }

  json(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  }

  authorized(req, url) {
    const key = this.o.getKey();
    const given = req.headers['x-filamentar-key'] || url.searchParams.get('k');
    const ip = req.socket.remoteAddress || '';
    const f = this.failures.get(ip);
    if (f && f.n >= 10 && Date.now() - f.t < 60000) return false; // po 10 zlých pokusoch minúta pauza
    if (key && safeEqual(given, key)) { this.failures.delete(ip); return true; }
    this.failures.set(ip, { n: (f && Date.now() - f.t < 60000 ? f.n : 0) + 1, t: Date.now() });
    return false;
  }

  async handle(req, res) {
    if (!isPrivateAddress(req.socket.remoteAddress)) { res.writeHead(403); res.end('Len z domácej siete.'); return; }
    const url = new URL(req.url, 'http://localhost');
    const p = decodeURIComponent(url.pathname);

    if (p === '/api/call' && req.method === 'POST') return this.apiCall(req, res, url);
    if (p === '/api/events' && req.method === 'GET') return this.events(req, res, url);
    if (p.startsWith('/api/')) return this.json(res, 404, { error: 'Neznáma požiadavka.' });
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }

    if (p === '/manifest.webmanifest') {
      res.writeHead(200, { 'Content-Type': MIME['.webmanifest'] });
      res.end(JSON.stringify({ name: 'Filamentár', short_name: 'Filamentár', start_url: '/', display: 'standalone', background_color: '#eef1f5', theme_color: '#111111', icons: [{ src: '/icon.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' }] }));
      return;
    }
    if (p === '/icon.png' || p === '/favicon.ico') return this.file(res, this.o.iconPath, '.png');
    if (p === '/' || p === '/index.html') return this.index(res);
    if (p.startsWith('/shared/')) return this.file(res, this.inside(this.o.sharedDir, p.slice(8)));
    return this.file(res, this.inside(this.o.rendererDir, p.slice(1)));
  }

  inside(dir, rel) {
    const full = path.resolve(dir, rel);
    return full.startsWith(path.resolve(dir) + path.sep) ? full : null;
  }

  file(res, full, ext) {
    if (!full) { res.writeHead(404); res.end(); return; }
    fs.readFile(full, (err, buf) => {
      if (err) { res.writeHead(404); res.end('Nenájdené'); return; }
      res.writeHead(200, { 'Content-Type': MIME[ext || path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(buf);
    });
  }

  index(res) {
    fs.readFile(path.join(this.o.rendererDir, 'index.html'), 'utf8', (err, html) => {
      if (err) { res.writeHead(500); res.end(); return; }
      const head = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon.png"><link rel="icon" href="/icon.png">
  <meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Filamentár"><meta name="theme-color" content="#111111">`;
      html = html.replace('</head>', head + '\n</head>').replace('<script src="js/demo.js"></script>', '<script src="js/web-api.js"></script>\n  <script src="js/demo.js"></script>');
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
      res.end(html);
    });
  }

  readBody(req, limit) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('Požiadavka je príliš veľká.')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', reject);
    });
  }

  async apiCall(req, res, url) {
    if (!this.authorized(req, url)) return this.json(res, 401, { error: 'Neplatný prístupový kľúč. Naskenuj QR kód v Nastaveniach Filamentára v počítači.' });
    if (!/application\/json/.test(req.headers['content-type'] || '')) return this.json(res, 415, { error: 'Očakávam JSON.' });
    let msg;
    try { msg = JSON.parse(await this.readBody(req, 8 * 1024 * 1024)); } catch (e) { return this.json(res, 400, { error: e.message }); }
    const ch = String(msg.ch || '');
    if (!ALLOWED.has(ch)) return this.json(res, 403, { error: 'Toto sa dá urobiť len v počítači.' });
    const fn = this.o.handlers.get(ch);
    if (!fn) return this.json(res, 404, { error: 'Neznáma funkcia.' });
    let args = decode(Array.isArray(msg.args) ? msg.args : []);
    if (ch === 'settings:set' && args[0] && typeof args[0] === 'object') {
      args = [Object.assign({}, args[0])];
      BLOCKED_SETTINGS.forEach(k => delete args[0][k]);
    }
    const cid = String(req.headers['x-filamentar-client'] || '');
    const client = this.clients.get(cid);
    if (client && ch === 'camera:start') client.cams.add(String(args[0]));
    if (client && ch === 'camera:stop') client.cams.delete(String(args[0]));
    try {
      const result = await fn({ web: true, sender: null }, ...args);
      this.json(res, 200, { ok: true, result: encode(result === undefined ? null : result) });
    } catch (e) {
      this.json(res, 200, { ok: false, error: String(e && e.message || e) });
    }
  }

  events(req, res, url) {
    if (!this.authorized(req, url)) { res.writeHead(401); res.end(); return; }
    const cid = String(url.searchParams.get('cid') || crypto.randomBytes(6).toString('hex')).slice(0, 40);
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`retry: 3000\ndata: ${JSON.stringify({ ch: 'web:hello', args: [] })}\n\n`);
    const old = this.clients.get(cid);
    if (old) { try { old.res.end(); } catch (e) { /* */ } }
    const client = { res, cams: old ? old.cams : new Set() };
    this.clients.set(cid, client);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { /* */ } }, 25000);
    req.on('close', () => { clearInterval(ping); if (this.clients.get(cid) === client) this.clients.delete(cid); if (this.o.onClients) this.o.onClients(this.clients.size); });
    if (this.o.onClients) this.o.onClients(this.clients.size);
  }
}

module.exports = { WebServer, isPrivateAddress, lanAddresses, encode, decode, newKey, ALLOWED, BLOCKED_SETTINGS };
