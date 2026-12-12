/*
 * Samostatný offline súbor Filamentára: jedna stránka HTML so skladom, knižnicou filamentov
 * a kalkulačkou. Vznikne z rozhrania aplikácie (src/renderer) – skripty, štýly, písmo
 * aj dáta skladu sú vložené priamo v súbore. Nepotrebuje internet, server ani inštaláciu:
 * otvorí sa dvojklikom v ľubovoľnom prehliadači.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..');
const RENDERER = path.join(SRC, 'renderer');
const read = file => fs.readFileSync(file, 'utf8');

function inlineFonts(css) {
  return css.replace(/url\((?:\.\.\/fonts\/|\.\/)?([\w.-]+\.woff2)\)/g, (m, file) =>
    `url(data:font/woff2;base64,${fs.readFileSync(path.join(RENDERER, 'fonts', file)).toString('base64')})`);
}

const script = (name, code) => `<script>/* ${name} */\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`;

/**
 * @param o.version  verzia aplikácie
 * @param o.snapshot dáta skladu (mobileSync.snapshotForOffline)
 */
function buildOfflineHtml(o) {
  o = o || {};
  let html = read(path.join(RENDERER, 'index.html'));
  // vložené skripty – politika „len súbory z aplikácie“ by ich zablokovala
  html = html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/i, '');
  html = html.replace(/<title>[^<]*<\/title>/, `<title>Filamentár – offline sklad a kalkulačka</title>\n  <meta name="generator" content="Filamentár ${String(o.version || '').replace(/[^\w.\- ]/g, '')}">`);
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
    const css = read(path.join(RENDERER, href));
    return `<style>${(href.includes('fonts') ? inlineFonts(css) : css).replace(/<\/style/gi, '<\\/style')}</style>`;
  });
  // dáta skladu: znak < sa zakóduje, aby text v poznámkach nemohol ukončiť značku <script>
  const data = JSON.stringify(o.snapshot || null).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
    if (src === 'js/demo.js') {
      return `<script type="application/json" id="fm-offline-data">${data}</script>\n  ${script('offline-api.js', read(path.join(SRC, 'offline', 'offline-api.js')))}`;
    }
    return script(src, read(path.resolve(RENDERER, src)));
  });
  if (!html.includes('id="fm-offline-data"')) throw new Error('Offline súbor sa nepodarilo zostaviť (chýba miesto pre dáta).');
  return html;
}

module.exports = { buildOfflineHtml };
