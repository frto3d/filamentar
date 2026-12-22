/*
 * Adresa, pod ktorou okno načíta rozhranie aplikácie: filamentar://app/…
 * Namiesto file:// – stránka tak nemá prístup k iným súborom v počítači, len k súborom rozhrania v aplikácii,
 * a okno nemá prístup na internet vôbec (všetko cez sieť robí hlavný proces).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PAGE_URL = 'filamentar://app/renderer/index.html';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };

/** Adresa → súbor rozhrania, alebo null (iný priečinok, iný typ súboru, únik cez ..). */
function fileFor(url) {
  let u, p;
  try { u = new URL(url); p = decodeURIComponent(u.pathname); } catch (e) { return null; }
  if (u.protocol !== 'filamentar:' || u.host !== 'app') return null;
  if (!/^\/(renderer|shared)\/[\w./-]+$/.test(p) || p.includes('..') || !TYPES[path.extname(p)]) return null;
  return path.join(ROOT, p);
}

function register(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: 'filamentar', privileges: { standard: true, secure: true } }]);
}

function serve(protocol, session) {
  protocol.handle('filamentar', async req => {
    const file = req.method === 'GET' ? fileFor(req.url) : null;
    if (!file) return new Response('', { status: 404 });
    try {
      return new Response(await fs.promises.readFile(file), { headers: { 'Content-Type': TYPES[path.extname(file)], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
    } catch (e) { return new Response('', { status: 404 }); }
  });
  // okno aplikácie sa nepripája nikam – ani keby sa do neho dostal cudzí text s odkazom na obrázok
  session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(filamentar:\/\/app\/|data:|blob:|devtools:)/i.test(d.url) }));
}

module.exports = { PAGE_URL, fileFor, register, serve };
