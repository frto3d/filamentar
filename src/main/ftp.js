/*
 * Stiahnutie práve tlačeného .3mf z tlačiarne (FTPS s implicitným TLS na porte 990,
 * používateľ bblp, heslo = prístupový kód). Z neho sa prečíta presná spotreba
 * filamentu a náhľad. Funguje, ak tlačiareň ukladá súbor do /cache alebo na SD kartu.
 */
const ftp = require('basic-ftp');
const { Writable } = require('stream');
const lan = require('./lan');

const MAX_FILE = 200 * 1024 * 1024;

const norm = s => String(s || '').toLowerCase().replace(/\.gcode\.3mf$|\.3mf$|\.gcode$/i, '').replace(/[^a-z0-9]+/g, '');

/** @param opts.onPin odtlačok certifikátu na zapamätanie (prvé spojenie) */
async function fetchPrintFile(printer, subtaskName, opts) {
  opts = opts || {};
  const client = new ftp.Client(opts.timeout || 20000);
  client.ftp.verbose = false;
  try {
    // prihlásenie až po kontrole certifikátu – prístupový kód nesmie odísť inému zariadeniu
    await client.connectImplicitTLS(lan.lanHost(printer.ip).host, 990, { rejectUnauthorized: false, lookup: lan.lanLookup });
    const bad = lan.checkPin(client.ftp.socket, (printer.tlsPins || {}).ftp, opts.onPin);
    if (bad) throw bad;
    await client.login('bblp', printer.accessCode);
    await client.useDefaultSettings();
    const target = norm(subtaskName);
    const dirs = ['/cache', '/', '/sdcard', '/model'];
    let best = null;
    for (const dir of dirs) {
      let list = [];
      try { list = await client.list(dir); } catch (e) { continue; }
      for (const f of list) {
        if (!f.isFile || !/\.3mf$/i.test(f.name)) continue;
        const n = norm(f.name);
        const score = n === target ? 3 : (target && (n.startsWith(target) || target.startsWith(n)) ? 2 : 0);
        if (!score) continue;
        const time = f.modifiedAt ? f.modifiedAt.getTime() : 0;
        if (!best || score > best.score || (score === best.score && time > best.time)) {
          best = { path: (dir === '/' ? '' : dir) + '/' + f.name, score, time, size: f.size };
        }
      }
    }
    if (!best) return { ok: false, message: 'Súbor s tlačou sa na tlačiarni nenašiel.' };
    if (best.size > MAX_FILE) return { ok: false, message: 'Súbor je príliš veľký.' };
    const chunks = []; let got = 0;
    const sink = new Writable({ write(chunk, enc, cb) { got += chunk.length; if (got > MAX_FILE) return cb(new Error('Súbor je príliš veľký.')); chunks.push(chunk); cb(); } });
    await client.downloadTo(sink, best.path);
    return { ok: true, path: best.path, buffer: Buffer.concat(chunks) };
  } catch (e) {
    return { ok: false, message: 'FTP: ' + (e && e.message || e) };
  } finally {
    client.close();
  }
}

module.exports = { fetchPrintFile, norm };
