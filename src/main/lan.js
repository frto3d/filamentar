/*
 * Spojenia so zariadeniami v domácej sieti (tlačiareň, kamera, smart zásuvka).
 *  - adresa musí patriť do domácej siete (alebo VPN) – prístupový kód nikdy neodíde na internet,
 *  - tlačiareň má vlastný certifikát, ktorý sa nedá overiť u verejnej autority. Pri prvom spojení si preto
 *    aplikácia zapamätá jeho odtlačok a nabudúce sa prihlási len k zariadeniu s tým istým odtlačkom.
 *    Kým sa odtlačok neskontroluje, neodošle sa nič (ani prístupový kód).
 */
const net = require('net');
const tls = require('tls');
const dns = require('dns');
const http = require('http');

const err = (code, message) => Object.assign(new Error(message), { code });

/** Adresa domácej siete, VPN alebo tohto počítača. */
function privateAddress(ip) {
  const v = String(ip || '').toLowerCase().replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (mapped) return privateAddress(mapped[1]);
  if (net.isIPv4(v)) {
    const [a, b] = v.split('.').map(Number);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(v)) return v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  return false;
}

/** „http://192.168.1.60:80/“ → { host, port }; čokoľvek, čo nie je adresa ani meno zariadenia → null. */
function parseHost(text) {
  let v = String(text || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (net.isIPv6(v)) return { host: v, port: null };
  const m = /^(.*?)(?::(\d{1,5}))?$/.exec(v);
  const host = m[1], port = m[2] ? Number(m[2]) : null;
  if (port !== null && !(port > 0 && port < 65536)) return null;
  if (net.isIPv4(host)) return { host, port };
  if (!host || host.length > 253 || /^[\d.]+$/.test(host)) return null;
  return host.split('.').every(p => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(p)) ? { host, port } : null;
}

const NOT_LAN = 'Táto adresa nie je v domácej sieti. Filamentár sa k tlačiarni ani zásuvke cez internet nepripája, aby prístupový kód neodišiel von.';

/** Overí zápis adresy. Pri mene zariadenia sa výsledná IP adresa skontroluje ešte pri spojení (lanLookup). */
function lanHost(text) {
  const h = parseHost(text);
  if (!h) throw err('BAD_HOST', 'Adresa zariadenia nie je správne zapísaná. Zadaj ju ako 192.168.1.50.');
  if (net.isIP(h.host) && !privateAddress(h.host)) throw err('NOT_LAN', NOT_LAN);
  return h;
}

function lanLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(hostname, options, (e, address, family) => {
    if (e) return cb(e);
    const list = Array.isArray(address) ? address.map(a => a.address) : [address];
    if (!list.length || !list.every(privateAddress)) return cb(err('NOT_LAN', NOT_LAN));
    cb(null, address, family);
  });
}

const CERT_CHANGED = 'Zariadenie na tejto adrese sa hlási iným certifikátom ako tvoja tlačiareň, preto som sa neprihlásil. Ak si aktualizoval firmvér alebo menil tlačiareň či IP adresu, klikni na „Dôverovať tlačiarni znova“.';

/** Skontroluje odtlačok certifikátu; pri prvom spojení ho odovzdá na zapamätanie. */
function checkPin(socket, pin, onPin) {
  const cert = socket.getPeerCertificate() || {};
  const fp = cert.fingerprint256 || '';
  if (!fp) return err('CERT_CHANGED', 'Zariadenie sa nepreukázalo certifikátom.');
  if (pin && pin !== fp) return err('CERT_CHANGED', CERT_CHANGED);
  if (!pin && onPin) onPin(fp, String((cert.subject && cert.subject.CN) || ''));
  return null;
}

/** Šifrované spojenie s kontrolou odtlačku. Zápis čaká (cork), kým kontrola neprejde. */
function connectPinned({ host, port, pin, onPin, timeout }, onReady) {
  const h = lanHost(host);
  const s = tls.connect(Object.assign({ host: h.host, port, lookup: lanLookup, rejectUnauthorized: false }, timeout ? { timeout } : {}));
  s.cork();
  s.once('secureConnect', () => {
    const bad = checkPin(s, pin, onPin);
    if (bad) { s.destroy(bad); return; }
    s.uncork();
    if (onReady) onReady(s);
  });
  return s;
}

/** Len overí zariadenie (napr. pred spustením ffmpeg) a spojenie zavrie. */
function probe(opts) {
  return new Promise((resolve, reject) => {
    let s;
    try { s = connectPinned(Object.assign({ timeout: 8000 }, opts), sock => { sock.destroy(); resolve(true); }); } catch (e) { reject(e); return; }
    s.on('timeout', () => s.destroy(err('ETIMEDOUT', 'Zariadenie neodpovedá.')));
    s.on('error', reject);
  });
}

/** Krátka odpoveď JSON zo zariadenia v domácej sieti. Presmerovania sa nenasledujú. */
function lanJson(address, path, timeoutMs) {
  return new Promise((resolve, reject) => {
    const h = lanHost(address);
    const req = http.get({ host: h.host, port: h.port || 80, path, lookup: lanLookup, timeout: timeoutMs || 4000, headers: { Accept: 'application/json' } }, res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      let size = 0; const chunks = [];
      res.on('data', c => { size += c.length; if (size > 512 * 1024) req.destroy(new Error('Odpoveď je príliš veľká.')); else chunks.push(c); });
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new Error('Zariadenie neodpovedalo údajmi zásuvky.')); } });
    });
    req.on('timeout', () => req.destroy(new Error('Zariadenie neodpovedá.')));
    req.on('error', reject);
  });
}

module.exports = { privateAddress, parseHost, lanHost, lanLookup, checkPin, connectPinned, probe, lanJson };
