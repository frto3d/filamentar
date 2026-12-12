/*
 * Zostaví offline sklad ako jeden HTML súbor (štýly, písmo, knižnica aj skripty vnútri).
 * Používa ho aplikácia (tlačidlo „Stiahnuť offline sklad“) aj skript pre GitHub Pages.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(SRC, rel), 'utf8');

const SCRIPTS = [
  'shared/models.js', 'shared/library-data.js', 'shared/library.js', 'shared/mobilesync.js',
  'renderer/js/util.js', 'renderer/js/graphics.js', 'renderer/js/libpicker.js', 'offline/offline.js'
];

function inlineFonts(css) {
  return css.replace(/url\((?:\.\.\/fonts\/|\.\/)?([\w.-]+\.woff2)\)/g, (m, file) => {
    const b64 = fs.readFileSync(path.join(SRC, 'renderer', 'fonts', file)).toString('base64');
    return `url(data:font/woff2;base64,${b64})`;
  });
}

/** @param o.version verzia aplikácie, o.pages true = pre GitHub Pages (manifest a ikona vedľa) */
function buildOfflineHtml(o) {
  o = o || {};
  const css = inlineFonts(read('renderer/fonts/fonts.css')) + '\n' + read('renderer/css/app.css') + '\n' + read('offline/offline.css');
  const js = SCRIPTS.map(f => `<script>/* ${f} */\n${read(f).replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');
  const head = (o.pages ? '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon.png"><link rel="icon" href="icon.png">' : '')
    + `<meta name="generator" content="Filamentár ${String(o.version || '').replace(/[^\w.\- ]/g, '')}">`;
  return read('offline/offline.html')
    .replace('<!--HEAD-->', () => head)
    .replace('/*CSS*/', () => css.replace(/<\/style/gi, '<\\/style'))
    .replace('<!--SCRIPTS-->', () => js);
}

/** Súbory pre GitHub Pages: index.html, sw.js, manifest, ikona. */
function buildPagesSite(outDir, version) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), buildOfflineHtml({ version, pages: true }));
  fs.writeFileSync(path.join(outDir, 'sw.js'), read('offline/sw.js').replace('__VERSION__', String(version || 'dev') + '-' + Date.now().toString(36)));
  fs.writeFileSync(path.join(outDir, 'manifest.webmanifest'), JSON.stringify({
    name: 'Filamentár – offline sklad', short_name: 'Sklad', start_url: './', scope: './', display: 'standalone',
    background_color: '#eef1f5', theme_color: '#111111', icons: [{ src: 'icon.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' }]
  }));
  fs.copyFileSync(path.join(SRC, '..', 'build', 'icon.png'), path.join(outDir, 'icon.png'));
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
}

module.exports = { buildOfflineHtml, buildPagesSite };
