/*
 * Stiahnutie práve tlačeného .3mf z tlačiarne (FTPS s implicitným TLS na porte 990,
 * používateľ bblp, heslo = prístupový kód). Z neho sa prečíta presná spotreba
 * filamentu a náhľad. Funguje, ak tlačiareň ukladá súbor do /cache alebo na SD kartu.
 */
const ftp = require('basic-ftp');
const { Writable } = require('stream');

const norm = s => String(s || '').toLowerCase().replace(/\.gcode\.3mf$|\.3mf$|\.gcode$/i, '').replace(/[^a-z0-9]+/g, '');

async function fetchPrintFile(printer, subtaskName, opts) {
  opts = opts || {};
  const client = new ftp.Client(opts.timeout || 20000);
  client.ftp.verbose = false;
  try {
    await client.access({
      host: printer.ip, port: 990, user: 'bblp', password: printer.accessCode,
      secure: 'implicit', secureOptions: { rejectUnauthorized: false }
    });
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
    if (best.size > 200 * 1024 * 1024) return { ok: false, message: 'Súbor je príliš veľký.' };
    const chunks = [];
    const sink = new Writable({ write(chunk, enc, cb) { chunks.push(chunk); cb(); } });
    await client.downloadTo(sink, best.path);
    return { ok: true, path: best.path, buffer: Buffer.concat(chunks) };
  } catch (e) {
    return { ok: false, message: 'FTP: ' + (e && e.message || e) };
  } finally {
    client.close();
  }
}

module.exports = { fetchPrintFile, norm };
